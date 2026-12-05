import { randomUUID } from "node:crypto";
import type { User } from "@prisma/client";
import { z } from "zod";
import { db } from "./db";
import { assert } from "./errors";
import { limitRate } from "./auth";
import { isDevelopment } from "./environment";
import { openSecret, sealSecret, validateEncryptionKey } from "./security/crypto";
import { notifyUser } from "./notifications";
import { buildCsv } from "./export";

import { BRAND_INQUIRY_STATUSES } from "../lib/pass14";

export const BUDGET_RANGES = ["UNDER_500", "500_2000", "2000_5000", "OVER_5000", "CUSTOM"] as const;

const submitInquirySchema = z
  .object({
    brandName: z.string().trim().min(2).max(100),
    contactEmail: z
      .email()
      .max(254)
      .transform((v) => v.toLowerCase().trim()),
    network: z.string().trim().min(2).max(60).default("Multi"),
    budgetRange: z.enum(BUDGET_RANGES).optional().default("CUSTOM"),
    message: z.string().trim().min(15).max(1200),
  })
  .strict();

const optionalFollowUpDate = z
  .union([z.iso.datetime(), z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.literal(""), z.null()])
  .optional()
  .transform((v) => {
    if (v === undefined) return undefined;
    if (v === null || v === "") return null;
    return v.length === 10 ? new Date(`${v}T10:00:00.000Z`) : new Date(v);
  });

const updateInquirySchema = z
  .object({
    status: z.enum(BRAND_INQUIRY_STATUSES),
    creatorNote: z.string().trim().max(500).optional(),
    agreedEstimateLabel: z.string().trim().max(120).optional(),
    followUpAt: optionalFollowUpDate,
  })
  .strict();

function inquiryAad(creatorId: string, inquiryId: string): string {
  return `brand-inquiry-email:${creatorId}:${inquiryId}`;
}

function mapNetworkToSocialChannel(network: string): string {
  const n = network.toLowerCase();
  if (n.includes("tiktok")) return "TIKTOK_BIO";
  if (n.includes("youtube")) return "YOUTUBE_DESCRIPTION";
  if (n.includes("twitch")) return "TWITCH_PANEL";
  if (n.includes("discord")) return "DISCORD_COMMUNITY";
  if (n.includes("x") || n.includes("twitter")) return "X_POST";
  return "INSTAGRAM_STORY";
}

/**
 * Public opt-in sponsorship / collaboration inquiry submitted to a creator's inbox.
 * Contact email is encrypted at rest with AES-256-GCM. Strictly 0 EUR / 0 RU.
 */
export async function submitBrandInquiry(rawHandle: string, input: unknown, ip: string) {
  const handle = rawHandle.replace(/^@/, "").trim().toLowerCase();
  const value = submitInquirySchema.parse(input);
  await limitRate("brand-inquiry-ip", ip, 10, 3600);
  validateEncryptionKey();

  const creator = await db.user.findUnique({
    where: { handle },
    select: {
      id: true,
      handle: true,
      displayName: true,
      suspended: true,
      isDemo: true,
      brandInquiriesEnabled: true,
    },
  });
  assert(
    creator && !creator.suspended && (isDevelopment() || !creator.isDemo),
    "PROFILE_NOT_FOUND",
    "Creator profile not found.",
    404,
  );
  assert(
    creator.brandInquiriesEnabled,
    "BRAND_INQUIRIES_DISABLED",
    "This creator is not currently accepting public collaboration inquiries.",
    403,
  );

  await limitRate("brand-inquiry-creator", creator.id, 25, 86400);

  const id = randomUUID();
  const contactEmailCiphertext = sealSecret(value.contactEmail, inquiryAad(creator.id, id));

  const created = await db.brandInquiry.create({
    data: {
      id,
      creatorId: creator.id,
      brandName: value.brandName,
      contactEmailCiphertext,
      network: value.network,
      budgetRange: value.budgetRange,
      message: value.message,
      status: "NEW",
    },
  });

  await notifyUser(db, {
    userId: creator.id,
    kind: "BRAND_INQUIRY",
    titleKey: "p12InquiryInboxTitle",
    bodyParams: { brand: value.brandName, network: value.network },
    href: "/app/creator",
  }).catch(() => {});

  return {
    id: created.id,
    status: created.status,
    createdAt: created.createdAt.toISOString(),
  };
}

/** Lists inbound brand partnership inquiries owned by the authenticated creator. */
export async function listCreatorBrandInquiries(user: User) {
  const rows = await db.brandInquiry.findMany({
    where: { creatorId: user.id },
    orderBy: [{ createdAt: "desc" }],
    take: 50,
  });

  return {
    inquiries: rows.map((row) => {
      let contactEmail = "";
      try {
        contactEmail = openSecret(row.contactEmailCiphertext, inquiryAad(user.id, row.id));
      } catch {
        contactEmail = "";
      }
      return {
        id: row.id,
        brandName: row.brandName,
        contactEmail,
        network: row.network,
        budgetRange: row.budgetRange,
        message: row.message,
        status: row.status,
        creatorNote: row.creatorNote,
        agreedEstimateLabel: row.agreedEstimateLabel,
        followUpAt: row.followUpAt?.toISOString() ?? null,
        linkedPostPlanId: row.linkedPostPlanId,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      };
    }),
  };
}

/** Updates inquiry CRM V3 stage, private note, agreed indicative estimate, and follow-up date. */
export async function updateBrandInquiryStatus(user: User, inquiryId: string, input: unknown) {
  const value = updateInquirySchema.parse(input);
  const existing = await db.brandInquiry.findUnique({ where: { id: inquiryId } });
  assert(
    existing && existing.creatorId === user.id,
    "INQUIRY_NOT_FOUND",
    "This collaboration inquiry could not be found.",
    404,
  );

  const updated = await db.brandInquiry.update({
    where: { id: inquiryId },
    data: {
      status: value.status,
      ...(value.creatorNote !== undefined ? { creatorNote: value.creatorNote } : {}),
      ...(value.agreedEstimateLabel !== undefined
        ? { agreedEstimateLabel: value.agreedEstimateLabel }
        : {}),
      ...(value.followUpAt !== undefined ? { followUpAt: value.followUpAt } : {}),
    },
  });

  return {
    id: updated.id,
    status: updated.status,
    creatorNote: updated.creatorNote,
    agreedEstimateLabel: updated.agreedEstimateLabel,
    followUpAt: updated.followUpAt?.toISOString() ?? null,
    linkedPostPlanId: updated.linkedPostPlanId,
    updatedAt: updated.updatedAt.toISOString(),
  };
}

/**
 * 1-click conversion from a Brand Inquiry to a pre-filled CreatorPostPlan entry in Post Planner.
 * Idempotent if already linked to an existing post plan. Strictly 0 EUR / 0 RU.
 */
export async function schedulePostPlanFromInquiry(user: User, inquiryId: string) {
  const existing = await db.brandInquiry.findUnique({ where: { id: inquiryId } });
  assert(
    existing && existing.creatorId === user.id,
    "INQUIRY_NOT_FOUND",
    "This collaboration inquiry could not be found.",
    404,
  );

  if (existing.linkedPostPlanId) {
    const existingPlan = await db.creatorPostPlan.findUnique({
      where: { id: existing.linkedPostPlanId },
    });
    if (existingPlan && existingPlan.userId === user.id) {
      return {
        alreadyScheduled: true,
        postPlan: {
          id: existingPlan.id,
          title: existingPlan.title,
          socialChannel: existingPlan.socialChannel,
          scheduledFor: existingPlan.scheduledFor.toISOString(),
          status: existingPlan.status,
        },
        linkedPostPlanId: existingPlan.id,
      };
    }
  }

  const count = await db.creatorPostPlan.count({ where: { userId: user.id } });
  assert(count < 100, "POST_PLAN_LIMIT", "Maximum 100 scheduled posts reached.", 409);

  const scheduledFor =
    existing.followUpAt && existing.followUpAt.getTime() > Date.now()
      ? existing.followUpAt
      : new Date(Date.now() + 3 * 86_400_000);

  const title = `${existing.brandName} · ${existing.network}`.slice(0, 120);
  const noteParts = [
    existing.agreedEstimateLabel ? `Scope: ${existing.agreedEstimateLabel}` : null,
    existing.creatorNote || existing.message.slice(0, 220),
  ].filter(Boolean);

  const plan = await db.creatorPostPlan.create({
    data: {
      userId: user.id,
      socialChannel: mapNetworkToSocialChannel(existing.network),
      title,
      scheduledFor,
      status: "PLANNED",
      note: noteParts.join(" — ").slice(0, 400),
      checklist: {
        linkReady: false,
        codeCopied: false,
        disclosureIncluded: true,
      },
    },
  });

  await db.brandInquiry.update({
    where: { id: existing.id },
    data: {
      linkedPostPlanId: plan.id,
      ...(existing.status === "NEW" || existing.status === "REPLIED" ? { status: "ACCEPTED" } : {}),
    },
  });

  return {
    alreadyScheduled: false,
    postPlan: {
      id: plan.id,
      title: plan.title,
      socialChannel: plan.socialChannel,
      scheduledFor: plan.scheduledFor.toISOString(),
      status: plan.status,
    },
    linkedPostPlanId: plan.id,
  };
}

/** Formula-safe CSV export of the creator's inbound brand partnership inquiries. */
export async function exportBrandInquiriesCsv(user: User): Promise<string> {
  const { inquiries } = await listCreatorBrandInquiries(user);
  return buildCsv(
    [
      "inquiry_id",
      "brand_name",
      "contact_email",
      "network",
      "budget_range",
      "status",
      "message",
      "creator_note",
      "agreed_estimate",
      "follow_up_at",
      "created_at",
    ],
    inquiries.map((inq) => [
      inq.id,
      inq.brandName,
      inq.contactEmail,
      inq.network,
      inq.budgetRange,
      inq.status,
      inq.message,
      inq.creatorNote,
      inq.agreedEstimateLabel,
      inq.followUpAt ?? "",
      inq.createdAt,
    ]),
  );
}
