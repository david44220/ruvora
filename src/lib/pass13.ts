import { z } from "zod";
import { allocateLargestRemainder } from "../domains/economy/distribution";
import type { Locale } from "../i18n/messages";

const safeOptionalHttpsUrl = z
  .string()
  .trim()
  .max(300)
  .refine(
    (raw) => {
      if (!raw) return true;
      try {
        const parsed = new URL(raw);
        return parsed.protocol === "https:" || parsed.protocol === "http:";
      } catch {
        return false;
      }
    },
    { message: "URL must start with https:// or http://" },
  );

export const spotlightBannerSchema = z
  .object({
    title: z.string().trim().min(3).max(90),
    ctaLabel: z.string().trim().max(40).optional().default(""),
    ctaUrl: safeOptionalHttpsUrl.optional().default(""),
    expiresAt: z
      .union([z.iso.datetime(), z.literal(""), z.null()])
      .optional()
      .transform((v) => (v && v.length > 0 ? v : null)),
  })
  .strict();

export type SpotlightBanner = z.infer<typeof spotlightBannerSchema>;

export const creatorServiceOfferSchema = z
  .object({
    id: z
      .string()
      .trim()
      .regex(/^[a-zA-Z0-9_-]{3,40}$/)
      .optional(),
    title: z.string().trim().min(3).max(70),
    platform: z.string().trim().min(2).max(40),
    turnaroundDays: z.number().int().min(1).max(60).default(5),
    indicativePriceLabel: z.string().trim().min(2).max(40),
    description: z.string().trim().max(200).optional().default(""),
  })
  .strict();

export type CreatorServiceOffer = z.infer<typeof creatorServiceOfferSchema> & { id: string };

export function normalizeSpotlightBanner(raw: unknown): SpotlightBanner | null {
  if (!raw || typeof raw !== "object") return null;
  const parsed = spotlightBannerSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function isSpotlightActive(banner: SpotlightBanner | null, now = new Date()): boolean {
  if (!banner) return false;
  if (!banner.expiresAt) return true;
  const ts = Date.parse(banner.expiresAt);
  if (!Number.isFinite(ts)) return false;
  return ts > now.getTime();
}

export function normalizeServiceOffers(raw: unknown): CreatorServiceOffer[] {
  if (!Array.isArray(raw)) return [];
  const out: CreatorServiceOffer[] = [];
  for (let i = 0; i < Math.min(raw.length, 6); i++) {
    const parsed = creatorServiceOfferSchema.safeParse(raw[i]);
    if (parsed.success) {
      out.push({
        ...parsed.data,
        id: parsed.data.id || `svc_${i + 1}`,
      });
    }
  }
  return out;
}

export interface InquiryReplyTemplate {
  key: "ACCEPT_MEDIA_KIT" | "ASK_BRIEF" | "POLITE_DECLINE";
  subject: string;
  body: string;
}

export function buildInquiryReplyTemplates(input: {
  locale: Locale;
  creatorName: string;
  handle: string;
  brandName: string;
  mediaKitUrl: string;
}): InquiryReplyTemplate[] {
  const { locale, creatorName, brandName, mediaKitUrl } = input;
  if (locale === "fr") {
    return [
      {
        key: "ACCEPT_MEDIA_KIT",
        subject: `Collaboration ${brandName} × ${creatorName}`,
        body: `Bonjour l’équipe ${brandName},\n\nMerci pour votre proposition ! Votre projet correspond bien à mon univers éditorial. Vous trouverez mon Media Kit complet ici : ${mediaKitUrl}\n\nNous pouvons avancer dès que vous m’aurez partagé le brief et le calendrier souhaité.\n\nBien cordialement,\n${creatorName}`,
      },
      {
        key: "ASK_BRIEF",
        subject: `Précisions sur le brief — ${brandName} × ${creatorName}`,
        body: `Bonjour l’équipe ${brandName},\n\nMerci pour votre message. Avant de vous confirmer mes disponibilités, pourriez-vous me préciser les livrables attendus, les droits d’usage souhaités et la fenêtre de publication ?\n\nÀ très vite,\n${creatorName}`,
      },
      {
        key: "POLITE_DECLINE",
        subject: `Suite à votre proposition — ${brandName}`,
        body: `Bonjour l’équipe ${brandName},\n\nMerci beaucoup d’avoir pensé à moi pour cette campagne. Mon planning éditorial actuel ne me permet malheureusement pas d’y répondre favorablement, mais je serai ravi(e) d’échanger sur une prochaine activation.\n\nBien cordialement,\n${creatorName}`,
      },
    ];
  }
  return [
    {
      key: "ACCEPT_MEDIA_KIT",
      subject: `Partnership ${brandName} × ${creatorName}`,
      body: `Hi ${brandName} team,\n\nThanks for reaching out! Your brief aligns well with my audience. You can review my full verified Media Kit here: ${mediaKitUrl}\n\nLet me know your target timeline and deliverables so we can move forward.\n\nBest,\n${creatorName}`,
    },
    {
      key: "ASK_BRIEF",
      subject: `Quick brief details — ${brandName} × ${creatorName}`,
      body: `Hi ${brandName} team,\n\nThanks for your note. Before confirming availability, could you share the exact deliverables, usage rights, and preferred publishing window?\n\nBest,\n${creatorName}`,
    },
    {
      key: "POLITE_DECLINE",
      subject: `Regarding your partnership inquiry — ${brandName}`,
      body: `Hi ${brandName} team,\n\nThank you for thinking of me for this campaign. My editorial calendar is full for this cycle so I will have to pass for now, but please keep me in mind for future launches.\n\nBest,\n${creatorName}`,
    },
  ];
}

export type BudgetPacingStatus =
  "ON_TRACK" | "UNDER_PACING" | "FAST_BURN" | "DEPLETED" | "COMPLETED";

export interface BudgetPacingResult {
  campaignId: string;
  campaignName: string;
  state: string;
  budgetMinor: bigint;
  spentMinor: bigint;
  remainingBudgetMinor: bigint;
  utilizationPct: number;
  elapsedDays: number;
  remainingDays: number;
  dailyBurnMinor: bigint;
  idealDailyMinor: bigint;
  projectedDepletionDate: string | null;
  status: BudgetPacingStatus;
}

/**
 * Pure exact-integer campaign budget pacing calculator.
 * Uses only validated spend and financed budget minor units (BigInt).
 */
export function computeBudgetPacing(input: {
  campaignId: string;
  campaignName: string;
  state: string;
  budgetMinor: bigint;
  spentMinor: bigint;
  startAt: Date;
  endAt: Date;
  now?: Date;
}): BudgetPacingResult {
  const now = input.now ?? new Date();
  const dayMs = 86_400_000;
  const totalMs = Math.max(dayMs, input.endAt.getTime() - input.startAt.getTime());
  const elapsedMs = Math.max(0, Math.min(totalMs, now.getTime() - input.startAt.getTime()));
  const remainingMs = Math.max(0, input.endAt.getTime() - now.getTime());

  const totalDays = Math.max(1, Math.ceil(totalMs / dayMs));
  const elapsedDays = Math.max(1, Math.ceil(elapsedMs / dayMs));
  const remainingDays = Math.ceil(remainingMs / dayMs);

  const remainingBudgetMinor =
    input.budgetMinor > input.spentMinor ? input.budgetMinor - input.spentMinor : 0n;
  const utilizationPct =
    input.budgetMinor > 0n
      ? Math.min(100, Number((input.spentMinor * 1000n) / input.budgetMinor) / 10)
      : 0;

  const dailyBurnMinor = elapsedMs > 0 ? input.spentMinor / BigInt(elapsedDays) : 0n;
  const idealDailyMinor = input.budgetMinor / BigInt(totalDays);

  let projectedDepletionDate: string | null = null;
  if (dailyBurnMinor > 0n && remainingBudgetMinor > 0n) {
    const daysToDeplete = Number(remainingBudgetMinor / dailyBurnMinor);
    const boundedDays = Math.min(3650, Math.max(1, daysToDeplete));
    projectedDepletionDate = new Date(now.getTime() + boundedDays * dayMs).toISOString();
  }

  let status: BudgetPacingStatus = "ON_TRACK";
  if (input.state === "COMPLETED" || remainingMs === 0) {
    status = "COMPLETED";
  } else if (remainingBudgetMinor === 0n && input.budgetMinor > 0n) {
    status = "DEPLETED";
  } else if (idealDailyMinor > 0n) {
    // Compare burn velocity with ideal linear burn using exact integer ratio
    if (dailyBurnMinor * 100n >= idealDailyMinor * 135n) {
      status = "FAST_BURN";
    } else if (elapsedDays >= 2 && dailyBurnMinor * 100n <= idealDailyMinor * 55n) {
      status = "UNDER_PACING";
    }
  }

  return {
    campaignId: input.campaignId,
    campaignName: input.campaignName,
    state: input.state,
    budgetMinor: input.budgetMinor,
    spentMinor: input.spentMinor,
    remainingBudgetMinor,
    utilizationPct,
    elapsedDays,
    remainingDays,
    dailyBurnMinor,
    idealDailyMinor,
    projectedDepletionDate,
    status,
  };
}

export interface SimulatedPrizeTier {
  fromRank: number;
  toRank: number;
  shareBps: number;
  slots: number;
  tierPoolMinor: bigint;
  perSlotMinMinor: bigint;
  perSlotMaxMinor: bigint;
}

export interface EventPrizeSimulation {
  prizeBudgetMinor: bigint;
  allocatedBps: number;
  unallocatedBps: number;
  unallocatedMinor: bigint;
  tiers: SimulatedPrizeTier[];
  topSlots: { rank: number; amountMinor: bigint }[];
}

/**
 * Exact deterministic preview of event prize split using the exact same
 * largest-remainder engine (`allocateLargestRemainder`) as `previewEventSettlement`.
 */
export function simulateEventPrizeSplit(input: {
  prizeBudgetMinor: bigint;
  participantCap: number;
  rewardTiers: readonly { fromRank: number; toRank: number; shareBps: number }[];
}): EventPrizeSimulation {
  const budget = input.prizeBudgetMinor < 0n ? 0n : input.prizeBudgetMinor;
  const sorted = [...input.rewardTiers]
    .filter((t) => t.fromRank >= 1 && t.toRank >= t.fromRank && t.shareBps > 0)
    .sort((a, b) => a.fromRank - b.fromRank);

  const allocatedBps = Math.min(
    10_000,
    sorted.reduce((sum, t) => sum + t.shareBps, 0),
  );
  const unallocatedBps = Math.max(0, 10_000 - allocatedBps);

  const tierKey = (idx: number) => `tier:${String(idx).padStart(4, "0")}`;
  const shares: Readonly<Record<string, bigint>> =
    budget > 0n
      ? allocateLargestRemainder(budget, [
          ...sorted.map((t, idx) => ({ key: tierKey(idx), weight: BigInt(t.shareBps) })),
          ...(unallocatedBps > 0 ? [{ key: "unused", weight: BigInt(unallocatedBps) }] : []),
        ])
      : {};

  const tiers: SimulatedPrizeTier[] = [];
  const topSlots: { rank: number; amountMinor: bigint }[] = [];

  for (let idx = 0; idx < sorted.length; idx++) {
    const tier = sorted[idx]!;
    const cappedTo = Math.min(tier.toRank, Math.max(tier.fromRank, input.participantCap));
    const slots = cappedTo - tier.fromRank + 1;
    const tierPoolMinor = shares[tierKey(idx)] ?? 0n;
    const perSlotShares: Readonly<Record<string, bigint>> =
      tierPoolMinor > 0n
        ? allocateLargestRemainder(
            tierPoolMinor,
            Array.from({ length: slots }, (_, offset) => ({
              key: `rank:${String(tier.fromRank + offset).padStart(5, "0")}`,
              weight: 1n,
            })),
          )
        : {};

    let minSlot = tierPoolMinor;
    let maxSlot = 0n;
    for (let rank = tier.fromRank; rank <= cappedTo; rank++) {
      const amountMinor = perSlotShares[`rank:${String(rank).padStart(5, "0")}`] ?? 0n;
      if (amountMinor < minSlot) minSlot = amountMinor;
      if (amountMinor > maxSlot) maxSlot = amountMinor;
      if (topSlots.length < 10) {
        topSlots.push({ rank, amountMinor });
      }
    }
    tiers.push({
      fromRank: tier.fromRank,
      toRank: cappedTo,
      shareBps: tier.shareBps,
      slots,
      tierPoolMinor,
      perSlotMinMinor: slots > 0 ? minSlot : 0n,
      perSlotMaxMinor: slots > 0 ? maxSlot : 0n,
    });
  }

  return {
    prizeBudgetMinor: budget,
    allocatedBps,
    unallocatedBps,
    unallocatedMinor: shares.unused ?? 0n,
    tiers,
    topSlots,
  };
}

export type NotificationCategory = "PARTNERSHIPS" | "ECONOMY" | "SYSTEM";

export function notificationCategory(kind: string): NotificationCategory {
  const upper = kind.toUpperCase();
  if (
    upper.includes("INQUIRY") ||
    upper.includes("INVITATION") ||
    upper.includes("UGC") ||
    upper.includes("AUDIENCE") ||
    upper.includes("CAMPAIGN")
  ) {
    return "PARTNERSHIPS";
  }
  if (
    upper.includes("PAYOUT") ||
    upper.includes("DISTRIBUTION") ||
    upper.includes("LEDGER") ||
    upper.includes("ACTIVITY") ||
    upper.includes("DISPUTE") ||
    upper.includes("REWARD") ||
    upper.includes("EVENT")
  ) {
    return "ECONOMY";
  }
  return "SYSTEM";
}

export function notificationTargetHref(input: {
  kind: string;
  href?: string | null;
}): string | null {
  if (input.href && input.href.startsWith("/")) return input.href;
  const upper = input.kind.toUpperCase();
  if (upper.includes("BRAND_INQUIRY")) return "/app/creator";
  if (upper.includes("INVITATION")) return "/app/opportunities";
  if (upper.includes("UGC")) return "/app/opportunities";
  if (upper.includes("PAYOUT") || upper.includes("DISTRIBUTION")) return "/app/wallet";
  if (upper.includes("DISPUTE") || upper.includes("ACTIVITY")) return "/app/activity";
  if (upper.includes("AUDIENCE")) return "/app/promote?tab=audience";
  if (upper.includes("EVENT")) return "/events";
  if (upper.includes("QUEST") || upper.includes("GOAL")) return "/app";
  return "/app";
}
