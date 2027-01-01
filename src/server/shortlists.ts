import type { User } from "@prisma/client";
import { z } from "zod";
import { db } from "./db";
import { assert } from "./errors";
import { resolveAdvertiserWorkspace } from "./workspaces";
import { sendCampaignInvitation } from "./directory-ugc";
import { userAvatarUrl } from "./avatars";
import { buildCsv } from "./export";

const createShortlistSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    description: z.string().trim().max(240).optional().default(""),
  })
  .strict();

const addShortlistItemSchema = z
  .object({
    creatorId: z.string().trim().min(1).max(128),
    note: z.string().trim().max(240).optional().default(""),
  })
  .strict();

const bulkInviteSchema = z
  .object({
    campaignId: z.string().trim().min(1).max(128),
    message: z.string().trim().max(500).optional().default(""),
  })
  .strict();

const saveTemplateSchema = z
  .object({
    fromCampaignId: z.string().trim().min(1).max(128).optional(),
    name: z.string().trim().min(2).max(80),
    category: z.string().trim().max(50).optional().default("General"),
    objective: z.enum(["CLICK", "QUALIFIED_VIEW", "CONVERSION", "SPONSORED_MISSION"]).optional(),
    deliveryMode: z.enum(["OPEN", "INVITE_ONLY", "APPLICATION"]).optional().default("OPEN"),
    description: z.string().trim().min(5).max(600).optional(),
    creativeBrief: z.string().trim().max(1200).optional().default(""),
    unitPriceMinor: z.coerce.bigint().min(1n).max(10_000_000n).optional(),
    dailyCapMinor: z.coerce.bigint().min(1n).max(100_000_000n).optional(),
    suggestedBudgetMinor: z.coerce.bigint().min(1n).max(1_000_000_000n).optional(),
    targetCountries: z
      .array(
        z
          .string()
          .trim()
          .regex(/^[A-Z]{2}$/),
      )
      .max(30)
      .optional()
      .default([]),
    targetPlatforms: z.array(z.string().trim().min(1).max(30)).max(12).optional().default([]),
    minFollowers: z.coerce.number().int().min(0).max(100_000_000).optional().default(0),
  })
  .strict();

/** Lists saved creator shortlists for the resolved advertiser workspace. */
export async function listCreatorShortlists(user: User, workspaceId?: string) {
  const ws = await resolveAdvertiserWorkspace(user, workspaceId, "VIEW");
  const rows = await db.creatorShortlist.findMany({
    where: { ownerId: ws.ownerId },
    orderBy: [{ updatedAt: "desc" }],
    include: {
      items: {
        orderBy: { createdAt: "desc" },
        include: {
          creator: {
            select: {
              id: true,
              displayName: true,
              handle: true,
              category: true,
              followers: true,
              audienceStatus: true,
              avatarStorageKey: true,
            },
          },
        },
      },
    },
  });

  return {
    shortlists: rows.map((row) => ({
      id: row.id,
      name: row.name,
      description: row.description,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      items: row.items.map((item) => ({
        id: item.id,
        creatorId: item.creatorId,
        note: item.note,
        createdAt: item.createdAt.toISOString(),
        creator: {
          id: item.creator.id,
          displayName: item.creator.displayName,
          handle: item.creator.handle,
          category: item.creator.category,
          followers: item.creator.followers,
          audienceStatus: item.creator.audienceStatus,
          avatarUrl: userAvatarUrl(item.creator.handle, item.creator.avatarStorageKey),
        },
      })),
    })),
  };
}

export async function createCreatorShortlist(user: User, input: unknown, workspaceId?: string) {
  const ws = await resolveAdvertiserWorkspace(user, workspaceId, "MANAGE_CAMPAIGNS");
  const value = createShortlistSchema.parse(input);
  const [existingCount, sub] = await Promise.all([
    db.creatorShortlist.count({ where: { ownerId: ws.ownerId } }),
    db.workspaceSubscription.findUnique({
      where: { ownerId: ws.ownerId },
      select: { planCode: true, status: true },
    }),
  ]);
  const planCode = sub?.status === "ACTIVE" ? sub.planCode : "FREE";
  const maxShortlists = planCode === "AGENCY" ? 100 : planCode === "PRO" ? 20 : 5;
  assert(
    existingCount < maxShortlists,
    "SHORTLIST_LIMIT_REACHED",
    `Maximum ${maxShortlists} creator shortlists for your ${planCode} workspace plan.`,
    409,
  );
  const created = await db.creatorShortlist.create({
    data: {
      ownerId: ws.ownerId,
      name: value.name,
      description: value.description,
    },
  });
  return {
    shortlist: {
      id: created.id,
      name: created.name,
      description: created.description,
      createdAt: created.createdAt.toISOString(),
      updatedAt: created.updatedAt.toISOString(),
      items: [],
    },
  };
}

export async function deleteCreatorShortlist(
  user: User,
  shortlistId: string,
  workspaceId?: string,
) {
  const ws = await resolveAdvertiserWorkspace(user, workspaceId, "MANAGE_CAMPAIGNS");
  const existing = await db.creatorShortlist.findUnique({ where: { id: shortlistId } });
  assert(
    existing && existing.ownerId === ws.ownerId,
    "SHORTLIST_NOT_FOUND",
    "Shortlist not found in this workspace.",
    404,
  );
  await db.creatorShortlist.delete({ where: { id: shortlistId } });
  return { deleted: true, id: shortlistId };
}

export async function addCreatorToShortlist(
  user: User,
  shortlistId: string,
  input: unknown,
  workspaceId?: string,
) {
  const ws = await resolveAdvertiserWorkspace(user, workspaceId, "MANAGE_CAMPAIGNS");
  const value = addShortlistItemSchema.parse(input);
  const shortlist = await db.creatorShortlist.findUnique({ where: { id: shortlistId } });
  assert(
    shortlist && shortlist.ownerId === ws.ownerId,
    "SHORTLIST_NOT_FOUND",
    "Shortlist not found in this workspace.",
    404,
  );
  const creator = await db.user.findUnique({
    where: { id: value.creatorId },
    select: { id: true, suspended: true, anonymizedAt: true, onboarded: true, handle: true },
  });
  assert(
    creator && creator.onboarded && !creator.suspended && !creator.anonymizedAt && creator.handle,
    "PROFILE_NOT_FOUND",
    "Creator profile is unavailable.",
    404,
  );
  const item = await db.creatorShortlistItem.upsert({
    where: { shortlistId_creatorId: { shortlistId, creatorId: creator.id } },
    create: { shortlistId, creatorId: creator.id, note: value.note },
    update: { note: value.note },
  });
  await db.creatorShortlist.update({
    where: { id: shortlistId },
    data: { updatedAt: new Date() },
  });
  return {
    item: {
      id: item.id,
      shortlistId: item.shortlistId,
      creatorId: item.creatorId,
      note: item.note,
      createdAt: item.createdAt.toISOString(),
    },
  };
}

export async function removeCreatorFromShortlist(
  user: User,
  shortlistId: string,
  creatorId: string,
  workspaceId?: string,
) {
  const ws = await resolveAdvertiserWorkspace(user, workspaceId, "MANAGE_CAMPAIGNS");
  const shortlist = await db.creatorShortlist.findUnique({ where: { id: shortlistId } });
  assert(
    shortlist && shortlist.ownerId === ws.ownerId,
    "SHORTLIST_NOT_FOUND",
    "Shortlist not found in this workspace.",
    404,
  );
  await db.creatorShortlistItem.deleteMany({
    where: { shortlistId, creatorId },
  });
  return { removed: true, shortlistId, creatorId };
}

/**
 * Invites all creators in a shortlist to an advertiser campaign sequentially
 * so PostgreSQL SERIALIZABLE transactions never contend. Idempotent on already-invited creators.
 */
export async function bulkInviteShortlistToCampaign(
  user: User,
  shortlistId: string,
  input: unknown,
  workspaceId?: string,
) {
  const ws = await resolveAdvertiserWorkspace(user, workspaceId, "MANAGE_CAMPAIGNS");
  const value = bulkInviteSchema.parse(input);
  const shortlist = await db.creatorShortlist.findUnique({
    where: { id: shortlistId },
    include: { items: { select: { creatorId: true } } },
  });
  assert(
    shortlist && shortlist.ownerId === ws.ownerId,
    "SHORTLIST_NOT_FOUND",
    "Shortlist not found in this workspace.",
    404,
  );

  let invited = 0;
  let skipped = 0;
  for (const item of shortlist.items) {
    try {
      await sendCampaignInvitation(
        user,
        value.campaignId,
        { creatorId: item.creatorId, message: value.message },
        workspaceId,
      );
      invited += 1;
    } catch {
      skipped += 1;
    }
  }

  return {
    shortlistId,
    campaignId: value.campaignId,
    total: shortlist.items.length,
    invited,
    skipped,
  };
}

/** Lists personal reusable campaign templates saved by the advertiser workspace. */
export async function listAdvertiserTemplates(user: User, workspaceId?: string) {
  const ws = await resolveAdvertiserWorkspace(user, workspaceId, "VIEW");
  const rows = await db.advertiserCampaignTemplate.findMany({
    where: { ownerId: ws.ownerId },
    orderBy: [{ updatedAt: "desc" }],
  });
  return {
    templates: rows.map((row) => ({
      id: row.id,
      name: row.name,
      category: row.category,
      objective: row.objective,
      deliveryMode: row.deliveryMode,
      description: row.description,
      creativeBrief: row.creativeBrief,
      unitPriceMinor: row.unitPriceMinor.toString(),
      dailyCapMinor: row.dailyCapMinor.toString(),
      suggestedBudgetMinor: row.suggestedBudgetMinor.toString(),
      targetCountries: row.targetCountries,
      targetPlatforms: row.targetPlatforms,
      minFollowers: row.minFollowers,
      createdAt: row.createdAt.toISOString(),
    })),
  };
}

export async function saveAdvertiserTemplate(user: User, input: unknown, workspaceId?: string) {
  const ws = await resolveAdvertiserWorkspace(user, workspaceId, "MANAGE_CAMPAIGNS");
  const value = saveTemplateSchema.parse(input);

  const count = await db.advertiserCampaignTemplate.count({ where: { ownerId: ws.ownerId } });
  assert(
    count < 25,
    "TEMPLATE_LIMIT_REACHED",
    "Maximum 25 personal campaign templates per workspace.",
    409,
  );

  let objective = value.objective ?? "QUALIFIED_VIEW";
  let deliveryMode = value.deliveryMode ?? "OPEN";
  let description = value.description ?? "";
  let creativeBrief = value.creativeBrief ?? "";
  let unitPriceMinor = value.unitPriceMinor ?? 50n;
  let dailyCapMinor = value.dailyCapMinor ?? 2500n;
  let suggestedBudgetMinor = value.suggestedBudgetMinor ?? 10000n;
  let targetCountries = value.targetCountries;
  let targetPlatforms = value.targetPlatforms;
  let minFollowers = value.minFollowers;

  if (value.fromCampaignId) {
    const camp = await db.campaign.findUnique({ where: { id: value.fromCampaignId } });
    assert(
      camp && camp.advertiserId === ws.ownerId,
      "CAMPAIGN_NOT_FOUND",
      "Campaign not found in your workspace.",
      404,
    );
    objective =
      camp.objective === "CLICK" ||
      camp.objective === "QUALIFIED_VIEW" ||
      camp.objective === "CONVERSION" ||
      camp.objective === "SPONSORED_MISSION"
        ? camp.objective
        : "QUALIFIED_VIEW";
    deliveryMode = camp.deliveryMode === "UGC_BRIEF" ? "APPLICATION" : "OPEN";
    description = value.description || camp.description || camp.name;
    const briefObj = camp.creativeBrief as { headline?: string; cta?: string } | null;
    creativeBrief =
      value.creativeBrief || [briefObj?.headline, briefObj?.cta].filter(Boolean).join(" — ") || "";
    unitPriceMinor = camp.unitCostMinor > 0n ? camp.unitCostMinor : 50n;
    dailyCapMinor = camp.dailyBudgetMinor > 0n ? camp.dailyBudgetMinor : 2500n;
    suggestedBudgetMinor = camp.budgetMinor > 0n ? camp.budgetMinor : 10000n;
    targetCountries = camp.allowedCountries;
    targetPlatforms = camp.allowedPlatforms;
    minFollowers = camp.minimumCreatorFollowers;
  }

  assert(
    description.trim().length >= 5,
    "VALIDATION_ERROR",
    "Provide a template description or source campaign.",
    400,
  );

  const created = await db.advertiserCampaignTemplate.create({
    data: {
      ownerId: ws.ownerId,
      name: value.name,
      category: value.category,
      objective,
      deliveryMode,
      description: description.slice(0, 600),
      creativeBrief: creativeBrief.slice(0, 1200),
      unitPriceMinor,
      dailyCapMinor,
      suggestedBudgetMinor,
      targetCountries,
      targetPlatforms,
      minFollowers,
    },
  });

  return {
    template: {
      id: created.id,
      name: created.name,
      category: created.category,
      objective: created.objective,
      deliveryMode: created.deliveryMode,
      description: created.description,
      creativeBrief: created.creativeBrief,
      unitPriceMinor: created.unitPriceMinor.toString(),
      dailyCapMinor: created.dailyCapMinor.toString(),
      suggestedBudgetMinor: created.suggestedBudgetMinor.toString(),
      targetCountries: created.targetCountries,
      targetPlatforms: created.targetPlatforms,
      minFollowers: created.minFollowers,
      createdAt: created.createdAt.toISOString(),
    },
  };
}

export async function deleteAdvertiserTemplate(
  user: User,
  templateId: string,
  workspaceId?: string,
) {
  const ws = await resolveAdvertiserWorkspace(user, workspaceId, "MANAGE_CAMPAIGNS");
  const existing = await db.advertiserCampaignTemplate.findUnique({ where: { id: templateId } });
  assert(
    existing && existing.ownerId === ws.ownerId,
    "TEMPLATE_NOT_FOUND",
    "Personal campaign template not found.",
    404,
  );
  await db.advertiserCampaignTemplate.delete({ where: { id: templateId } });
  return { deleted: true, id: templateId };
}

/** Inline update of shortlist name and description for workspace editors. */
export async function updateCreatorShortlist(
  user: User,
  shortlistId: string,
  input: unknown,
  workspaceId?: string,
) {
  const ws = await resolveAdvertiserWorkspace(user, workspaceId, "MANAGE_CAMPAIGNS");
  const value = createShortlistSchema.parse(input);
  const existing = await db.creatorShortlist.findUnique({ where: { id: shortlistId } });
  assert(
    existing && existing.ownerId === ws.ownerId,
    "SHORTLIST_NOT_FOUND",
    "Shortlist not found in this workspace.",
    404,
  );
  const updated = await db.creatorShortlist.update({
    where: { id: shortlistId },
    data: { name: value.name, description: value.description },
  });
  return {
    shortlist: {
      id: updated.id,
      name: updated.name,
      description: updated.description,
      updatedAt: updated.updatedAt.toISOString(),
    },
  };
}

/** Formula-safe CSV export of all creators in a workspace shortlist. */
export async function exportCreatorShortlistCsv(
  user: User,
  shortlistId: string,
  workspaceId?: string,
): Promise<{ filename: string; csv: string }> {
  const ws = await resolveAdvertiserWorkspace(user, workspaceId, "VIEW");
  const shortlist = await db.creatorShortlist.findUnique({
    where: { id: shortlistId },
    include: {
      items: {
        orderBy: { createdAt: "desc" },
        include: {
          creator: {
            select: {
              handle: true,
              displayName: true,
              category: true,
              country: true,
              followers: true,
              audienceStatus: true,
            },
          },
        },
      },
    },
  });
  assert(
    shortlist && shortlist.ownerId === ws.ownerId,
    "SHORTLIST_NOT_FOUND",
    "Shortlist not found in this workspace.",
    404,
  );
  const safeSlug = shortlist.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  const csv = buildCsv(
    [
      "creator_handle",
      "display_name",
      "category",
      "country",
      "followers",
      "audience_status",
      "shortlist_note",
      "profile_path",
      "media_kit_path",
    ],
    shortlist.items.map((item) => [
      item.creator.handle ? `@${item.creator.handle}` : "",
      item.creator.displayName,
      item.creator.category ?? "",
      item.creator.country ?? "",
      String(item.creator.followers),
      item.creator.audienceStatus,
      item.note,
      item.creator.handle ? `/@${item.creator.handle}` : "",
      item.creator.handle ? `/media-kit/${item.creator.handle}` : "",
    ]),
  );
  return {
    filename: `ruvora-shortlist-${safeSlug || shortlist.id.slice(0, 8)}.csv`,
    csv,
  };
}

/** 1-click duplicate of a personal reusable advertiser campaign template. */
export async function duplicateAdvertiserTemplate(
  user: User,
  templateId: string,
  workspaceId?: string,
) {
  const ws = await resolveAdvertiserWorkspace(user, workspaceId, "MANAGE_CAMPAIGNS");
  const existing = await db.advertiserCampaignTemplate.findUnique({ where: { id: templateId } });
  assert(
    existing && existing.ownerId === ws.ownerId,
    "TEMPLATE_NOT_FOUND",
    "Personal campaign template not found.",
    404,
  );
  const count = await db.advertiserCampaignTemplate.count({ where: { ownerId: ws.ownerId } });
  assert(
    count < 25,
    "TEMPLATE_LIMIT_REACHED",
    "Maximum 25 personal campaign templates per workspace.",
    409,
  );
  const copyName = `${existing.name.slice(0, 72)} (Copy)`;
  const created = await db.advertiserCampaignTemplate.create({
    data: {
      ownerId: ws.ownerId,
      name: copyName,
      category: existing.category,
      objective: existing.objective,
      deliveryMode: existing.deliveryMode,
      description: existing.description,
      creativeBrief: existing.creativeBrief,
      unitPriceMinor: existing.unitPriceMinor,
      dailyCapMinor: existing.dailyCapMinor,
      suggestedBudgetMinor: existing.suggestedBudgetMinor,
      targetCountries: existing.targetCountries,
      targetPlatforms: existing.targetPlatforms,
      minFollowers: existing.minFollowers,
    },
  });
  return {
    template: {
      id: created.id,
      name: created.name,
      category: created.category,
      objective: created.objective,
      deliveryMode: created.deliveryMode,
      description: created.description,
      creativeBrief: created.creativeBrief,
      unitPriceMinor: created.unitPriceMinor.toString(),
      dailyCapMinor: created.dailyCapMinor.toString(),
      suggestedBudgetMinor: created.suggestedBudgetMinor.toString(),
      targetCountries: created.targetCountries,
      targetPlatforms: created.targetPlatforms,
      minFollowers: created.minFollowers,
      createdAt: created.createdAt.toISOString(),
    },
  };
}
