import { z } from "zod";
import { csvSafeCell, partnershipAvailabilitySchema, type PartnershipAvailability } from "./pass18";
import { checkPasswordDenylist } from "./pass21";
import type { CreatorServiceOffer, SpotlightBanner } from "./pass13";
import type { Activity, RuvoraEvent } from "./types";

// ============================================================================
// #1 Anti-ATO 60-Minute Post-Credential-Change Payout Cooldown
// ============================================================================

export const PAYOUT_COOLDOWN_MINUTES = 60;
export const PAYOUT_COOLDOWN_MS = PAYOUT_COOLDOWN_MINUTES * 60_000;

export const CREDENTIAL_CHANGE_AUDIT_ACTIONS = [
  "PASSWORD_CHANGED",
  "PASSWORD_CHANGED_OTHER_SESSIONS_REVOKED",
  "PASSWORD_RESET",
  "PASSWORD_RESET_SESSIONS_REVOKED",
  "MFA_RECOVERED_SESSIONS_REVOKED",
  "EMAIL_CHANGED",
] as const;

export interface PayoutCooldownState {
  active: boolean;
  remainingMs: number;
  remainingMinutes: number;
  endsAtIso: string | null;
  triggerAction: string | null;
}

export function computePayoutCooldownState(
  lastEvent: { action: string; createdAt: Date | string } | null | undefined,
  nowMs: number = Date.now(),
  cooldownMs: number = PAYOUT_COOLDOWN_MS,
): PayoutCooldownState {
  if (!lastEvent) {
    return {
      active: false,
      remainingMs: 0,
      remainingMinutes: 0,
      endsAtIso: null,
      triggerAction: null,
    };
  }
  const eventMs =
    lastEvent.createdAt instanceof Date
      ? lastEvent.createdAt.getTime()
      : new Date(lastEvent.createdAt).getTime();
  if (!Number.isFinite(eventMs)) {
    return {
      active: false,
      remainingMs: 0,
      remainingMinutes: 0,
      endsAtIso: null,
      triggerAction: null,
    };
  }
  const endsAtMs = eventMs + cooldownMs;
  const remainingMs = Math.max(0, endsAtMs - nowMs);
  if (remainingMs <= 0) {
    return {
      active: false,
      remainingMs: 0,
      remainingMinutes: 0,
      endsAtIso: null,
      triggerAction: null,
    };
  }
  return {
    active: true,
    remainingMs,
    remainingMinutes: Math.max(1, Math.ceil(remainingMs / 60_000)),
    endsAtIso: new Date(endsAtMs).toISOString(),
    triggerAction: lastEvent.action,
  };
}

// ============================================================================
// #5 Admin MFA 15-Minute Fresh Step-Up Countdown Helper
// ============================================================================

export interface MfaWindowRemaining {
  active: boolean;
  remainingSeconds: number;
  formattedMmSs: string;
}

export function computeMfaWindowRemaining(
  freshUntilIso: string | null | undefined,
  nowMs: number = Date.now(),
): MfaWindowRemaining {
  if (!freshUntilIso) {
    return { active: false, remainingSeconds: 0, formattedMmSs: "00:00" };
  }
  const targetMs = new Date(freshUntilIso).getTime();
  if (!Number.isFinite(targetMs)) {
    return { active: false, remainingSeconds: 0, formattedMmSs: "00:00" };
  }
  const remainingSeconds = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
  if (remainingSeconds <= 0) {
    return { active: false, remainingSeconds: 0, formattedMmSs: "00:00" };
  }
  const mins = Math.floor(remainingSeconds / 60);
  const secs = remainingSeconds % 60;
  return {
    active: true,
    remainingSeconds,
    formattedMmSs: `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`,
  };
}

// ============================================================================
// #12 Secure Password Strength & Checklist Evaluator
// ============================================================================

export type PasswordStrengthTier = "EMPTY" | "WEAK" | "FAIR" | "GOOD" | "STRONG";

export interface PasswordStrengthReport {
  score: 0 | 1 | 2 | 3 | 4;
  tier: PasswordStrengthTier;
  denylistFlag: boolean;
  checks: {
    length12: boolean;
    lower: boolean;
    upper: boolean;
    digit: boolean;
    symbol: boolean;
  };
}

export function evaluatePasswordStrength(raw: string, email?: string): PasswordStrengthReport {
  const password = typeof raw === "string" ? raw : "";
  const checks = {
    length12: password.length >= 12,
    lower: /[a-z]/.test(password),
    upper: /[A-Z]/.test(password),
    digit: /[0-9]/.test(password),
    symbol: /[^A-Za-z0-9]/.test(password),
  };
  if (password.length === 0) {
    return { score: 0, tier: "EMPTY", denylistFlag: false, checks };
  }
  const denylist = checkPasswordDenylist(password, email);
  if (denylist.compromised) {
    return { score: 1, tier: "WEAK", denylistFlag: true, checks };
  }
  const classes =
    Number(checks.lower) + Number(checks.upper) + Number(checks.digit) + Number(checks.symbol);
  let rawScore = 1;
  if (checks.length12 && classes >= 2) rawScore = 2;
  if (checks.length12 && classes >= 3) rawScore = 3;
  if (password.length >= 14 && classes === 4) rawScore = 4;
  else if (checks.length12 && classes === 4 && password.length >= 12) rawScore = 4;

  const score = rawScore as 1 | 2 | 3 | 4;
  const tier: PasswordStrengthTier =
    score === 4 ? "STRONG" : score === 3 ? "GOOD" : score === 2 ? "FAIR" : "WEAK";
  return { score, tier, denylistFlag: false, checks };
}

// ============================================================================
// #10 Advertiser Exact BigInt Campaign Burn-Rate Guardrail (80% / 95%)
// ============================================================================

export type CampaignBurnSeverity = "HEALTHY" | "WARNING_80" | "CRITICAL_95" | "DEPLETED";

export interface CampaignBurnGuardrailResult {
  budgetMinor: string;
  spentMinor: string;
  remainingMinor: string;
  utilizationPct: number;
  dailyBurnMinor: string;
  estimatedRunwayDays: number | null;
  estimatedDepletionDateIso: string | null;
  severity: CampaignBurnSeverity;
}

export function computeCampaignBurnGuardrail(input: {
  budgetMinor: string | bigint;
  spentMinor: string | bigint;
  dailyBudgetMinor?: string | bigint | null;
  createdAtIso?: string | null;
  nowMs?: number;
}): CampaignBurnGuardrailResult {
  const toSafeBigInt = (v: string | bigint | null | undefined): bigint => {
    try {
      const b = typeof v === "bigint" ? v : BigInt(String(v ?? "0"));
      return b < 0n ? 0n : b;
    } catch {
      return 0n;
    }
  };

  const budget = toSafeBigInt(input.budgetMinor);
  const spent = toSafeBigInt(input.spentMinor);
  const dailyCap = toSafeBigInt(input.dailyBudgetMinor);
  const remaining = budget > spent ? budget - spent : 0n;

  const utilizationBps = budget > 0n ? Number((spent * 10_000n) / budget) : 0;
  const utilizationPct = Math.min(100, Math.round(utilizationBps / 100));

  const nowMs = input.nowMs ?? Date.now();
  const createdMs = input.createdAtIso ? new Date(input.createdAtIso).getTime() : NaN;
  const elapsedDaysBig =
    Number.isFinite(createdMs) && nowMs > createdMs
      ? BigInt(Math.max(1, Math.min(7, Math.ceil((nowMs - createdMs) / 86_400_000))))
      : 1n;

  // Use observed daily burn rate when spend > 0, otherwise fall back to configured daily cap
  const observedDailyBurn = spent > 0n ? (spent + elapsedDaysBig - 1n) / elapsedDaysBig : 0n;
  const effectiveDailyBurn = observedDailyBurn > 0n ? observedDailyBurn : dailyCap;

  let estimatedRunwayDays: number | null = null;
  let estimatedDepletionDateIso: string | null = null;
  if (remaining === 0n && budget > 0n) {
    estimatedRunwayDays = 0;
    estimatedDepletionDateIso = new Date(nowMs).toISOString().slice(0, 10);
  } else if (effectiveDailyBurn > 0n && remaining > 0n) {
    const daysBig = (remaining + effectiveDailyBurn - 1n) / effectiveDailyBurn;
    estimatedRunwayDays = Number(daysBig > 3650n ? 3650n : daysBig);
    estimatedDepletionDateIso = new Date(nowMs + estimatedRunwayDays * 86_400_000)
      .toISOString()
      .slice(0, 10);
  }

  let severity: CampaignBurnSeverity = "HEALTHY";
  if (budget > 0n && remaining === 0n) severity = "DEPLETED";
  else if (utilizationBps >= 9500) severity = "CRITICAL_95";
  else if (utilizationBps >= 8000) severity = "WARNING_80";

  return {
    budgetMinor: budget.toString(),
    spentMinor: spent.toString(),
    remainingMinor: remaining.toString(),
    utilizationPct,
    dailyBurnMinor: effectiveDailyBurn.toString(),
    estimatedRunwayDays,
    estimatedDepletionDateIso,
    severity,
  };
}

// ============================================================================
// #7 Portable Ruvora Link Backup & Diff Restore (ruvora.profile_backup.v1)
// ============================================================================

const httpsPublicUrlSchema = z
  .string()
  .trim()
  .url()
  .max(500)
  .refine((u) => {
    try {
      const parsed = new URL(u);
      return parsed.protocol === "https:" && !parsed.username && !parsed.password;
    } catch {
      return false;
    }
  }, "HTTPS URL required");

export const profileBackupSchema = z
  .object({
    schema: z.literal("ruvora.profile_backup.v1"),
    exportedAt: z.string().min(10).max(40),
    profile: z
      .object({
        bio: z.string().max(400).default(""),
        category: z.string().max(60).default(""),
        profileTheme: z
          .enum(["obsidian", "champagne", "emerald-dusk", "amber-glow"])
          .default("obsidian"),
        socialLinks: z
          .array(
            z
              .object({
                platform: z.string().trim().min(1).max(40),
                url: httpsPublicUrlSchema,
                followers: z.number().int().min(0).max(100_000_000).default(0),
              })
              .strict(),
          )
          .max(12)
          .default([]),
        customLinks: z
          .array(
            z
              .object({
                title: z.string().trim().min(1).max(80),
                url: httpsPublicUrlSchema,
                pinned: z.boolean().optional().default(false),
                startsAt: z.string().max(40).nullable().optional(),
                endsAt: z.string().max(40).nullable().optional(),
              })
              .strict(),
          )
          .max(20)
          .default([]),
        spotlightBanner: z
          .object({
            title: z.string().trim().min(1).max(120),
            ctaLabel: z.string().trim().max(48).default(""),
            ctaUrl: httpsPublicUrlSchema,
            expiresAt: z.string().max(40).nullable().optional(),
          })
          .strict()
          .nullable()
          .optional(),
        serviceOffers: z
          .array(
            z
              .object({
                title: z.string().trim().min(1).max(80),
                platform: z.string().trim().min(1).max(40),
                turnaroundDays: z.number().int().min(1).max(60).default(5),
                indicativePriceLabel: z.string().trim().min(1).max(40),
                description: z.string().trim().max(240).default(""),
              })
              .strict(),
          )
          .max(8)
          .default([]),
        partnershipAvailability: partnershipAvailabilitySchema.nullable().optional(),
      })
      .strict(),
  })
  .strict();

export type ProfileBackupV1 = z.infer<typeof profileBackupSchema>;

export interface ProfileBackupDraftInput {
  bio: string;
  category: string;
  profileTheme: "obsidian" | "champagne" | "emerald-dusk" | "amber-glow";
  socialLinks: { platform: string; url: string; followers: number }[];
  customLinks: {
    title: string;
    url: string;
    pinned?: boolean;
    startsAt?: string | null;
    endsAt?: string | null;
  }[];
  spotlightBanner: SpotlightBanner | null;
  serviceOffers: CreatorServiceOffer[];
  partnershipAvailability: PartnershipAvailability | null;
}

export function buildProfileBackupJson(draft: ProfileBackupDraftInput): ProfileBackupV1 {
  const validSocials = draft.socialLinks.filter((s) => {
    try {
      return new URL(s.url).protocol === "https:";
    } catch {
      return false;
    }
  });
  const validLinks = draft.customLinks.filter((l) => {
    try {
      return Boolean(l.title.trim()) && new URL(l.url).protocol === "https:";
    } catch {
      return false;
    }
  });
  let validSpotlight: ProfileBackupV1["profile"]["spotlightBanner"] = null;
  if (draft.spotlightBanner?.title?.trim() && draft.spotlightBanner?.ctaUrl?.trim()) {
    try {
      if (new URL(draft.spotlightBanner.ctaUrl).protocol === "https:") {
        validSpotlight = {
          title: draft.spotlightBanner.title.trim(),
          ctaLabel: draft.spotlightBanner.ctaLabel?.trim() ?? "",
          ctaUrl: draft.spotlightBanner.ctaUrl.trim(),
          expiresAt: draft.spotlightBanner.expiresAt ?? null,
        };
      }
    } catch {
      validSpotlight = null;
    }
  }
  const validOffers = draft.serviceOffers
    .filter((o) => o.title.trim() && o.indicativePriceLabel.trim())
    .slice(0, 8)
    .map((o) => ({
      title: o.title.trim(),
      platform: o.platform.trim() || "Instagram",
      turnaroundDays: Math.max(1, Math.min(60, Math.round(Number(o.turnaroundDays) || 5))),
      indicativePriceLabel: o.indicativePriceLabel.trim(),
      description: o.description.trim().slice(0, 240),
    }));

  return {
    schema: "ruvora.profile_backup.v1",
    exportedAt: new Date().toISOString(),
    profile: {
      bio: draft.bio.slice(0, 400),
      category: draft.category.slice(0, 60),
      profileTheme: draft.profileTheme,
      socialLinks: validSocials.slice(0, 12).map((s) => ({
        platform: s.platform.trim(),
        url: s.url.trim(),
        followers: Math.max(0, Math.min(100_000_000, Math.round(s.followers || 0))),
      })),
      customLinks: validLinks.slice(0, 20).map((l) => ({
        title: l.title.trim(),
        url: l.url.trim(),
        pinned: Boolean(l.pinned),
        startsAt: l.startsAt || null,
        endsAt: l.endsAt || null,
      })),
      spotlightBanner: validSpotlight,
      serviceOffers: validOffers,
      partnershipAvailability: draft.partnershipAvailability,
    },
  };
}

export interface ProfileBackupDiffEntry {
  field: string;
  currentValue: string;
  incomingValue: string;
  changed: boolean;
}

export function parseAndDiffProfileBackup(
  rawJson: string,
  current: ProfileBackupDraftInput,
):
  | { ok: true; backup: ProfileBackupV1; diffs: ProfileBackupDiffEntry[] }
  | { ok: false; error: string } {
  try {
    const raw = JSON.parse(rawJson) as unknown;
    const parsed = profileBackupSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Invalid ruvora.profile_backup.v1 payload",
      };
    }
    const inc = parsed.data.profile;
    const diffs: ProfileBackupDiffEntry[] = [
      {
        field: "profileTheme",
        currentValue: current.profileTheme,
        incomingValue: inc.profileTheme,
        changed: current.profileTheme !== inc.profileTheme,
      },
      {
        field: "bio",
        currentValue: current.bio.trim() || "—",
        incomingValue: inc.bio.trim() || "—",
        changed: current.bio.trim() !== inc.bio.trim(),
      },
      {
        field: "category",
        currentValue: current.category.trim() || "—",
        incomingValue: inc.category.trim() || "—",
        changed: current.category.trim() !== inc.category.trim(),
      },
      {
        field: "socialLinks",
        currentValue: `${current.socialLinks.filter((s) => s.url.trim()).length}`,
        incomingValue: `${inc.socialLinks.length}`,
        changed:
          JSON.stringify(
            current.socialLinks.map((s) => `${s.platform}|${s.url}|${s.followers}`),
          ) !== JSON.stringify(inc.socialLinks.map((s) => `${s.platform}|${s.url}|${s.followers}`)),
      },
      {
        field: "customLinks",
        currentValue: `${current.customLinks.filter((l) => l.title.trim() && l.url.trim()).length}`,
        incomingValue: `${inc.customLinks.length}`,
        changed:
          JSON.stringify(
            current.customLinks.map((l) => `${l.title}|${l.url}|${Boolean(l.pinned)}`),
          ) !==
          JSON.stringify(inc.customLinks.map((l) => `${l.title}|${l.url}|${Boolean(l.pinned)}`)),
      },
      {
        field: "serviceOffers",
        currentValue: `${current.serviceOffers.filter((o) => o.title.trim()).length}`,
        incomingValue: `${inc.serviceOffers.length}`,
        changed:
          JSON.stringify(
            current.serviceOffers.map((o) => `${o.title}|${o.indicativePriceLabel}`),
          ) !==
          JSON.stringify(inc.serviceOffers.map((o) => `${o.title}|${o.indicativePriceLabel}`)),
      },
      {
        field: "partnershipAvailability",
        currentValue: current.partnershipAvailability?.status ?? "OPEN",
        incomingValue: inc.partnershipAvailability?.status ?? "OPEN",
        changed:
          (current.partnershipAvailability?.status ?? "OPEN") !==
            (inc.partnershipAvailability?.status ?? "OPEN") ||
          (current.partnershipAvailability?.note ?? "") !==
            (inc.partnershipAvailability?.note ?? ""),
      },
    ];
    return { ok: true, backup: parsed.data, diffs };
  } catch {
    return { ok: false, error: "Invalid JSON syntax" };
  }
}

// ============================================================================
// #8 Public /events Comparator (?compare= SSR + OWASP CSV)
// ============================================================================

export function parseEventCompareSlugs(raw: string | null | undefined, maxItems = 3): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(",")) {
    const slug = part.trim().toLowerCase();
    if (!slug || !/^[a-z0-9-]{2,80}$/.test(slug) || seen.has(slug)) continue;
    seen.add(slug);
    out.push(slug);
    if (out.length >= maxItems) break;
  }
  return out;
}

export function buildEventCompareCsv(events: RuvoraEvent[], locale: "en" | "fr"): string {
  const headers =
    locale === "fr"
      ? ["Slug", "Titre", "Statut", "Cagnotte EUR", "Participants", "Paliers bps", "Clôture UTC"]
      : ["Slug", "Title", "Status", "Prize Pool EUR", "Participants", "Tiers bps", "Ends At UTC"];
  const rows = events.map((ev) => {
    const title = ev.localizedContent?.[locale]?.title || ev.title;
    const prizeEur = (Number(BigInt(ev.prizeBudgetMinor || "0")) / 100).toFixed(2);
    const tiers = (ev.configuration?.rewardTiers ?? [])
      .map((tier) => `#${tier.fromRank}-${tier.toRank}:${tier.shareBps}`)
      .join(" | ");
    return [
      csvSafeCell(ev.slug),
      csvSafeCell(title),
      csvSafeCell(ev.state),
      csvSafeCell(prizeEur),
      csvSafeCell(String(ev._count?.memberships ?? 0)),
      csvSafeCell(tiers || "—"),
      csvSafeCell(ev.endAt),
    ].join(",");
  });
  return [headers.map(csvSafeCell).join(","), ...rows].join("\n");
}

// ============================================================================
// #9 Offline Browser WebCrypto HMAC-SHA256 Webhook Signature Parser & Replay Check
// ============================================================================

export interface ParsedWebhookSig {
  validFormat: boolean;
  timestampSec: number | null;
  v1Hex: string | null;
}

export function parseWebhookSignatureHeader(raw: string): ParsedWebhookSig {
  const parts = raw
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  let timestampSec: number | null = null;
  let v1Hex: string | null = null;
  for (const part of parts) {
    const [k, ...rest] = part.split("=");
    const val = rest.join("=").trim();
    if (k === "t" && /^\d{9,13}$/.test(val)) {
      timestampSec = Number.parseInt(val, 10);
    } else if (k === "v1" && /^[0-9a-fA-F]{64}$/.test(val)) {
      v1Hex = val.toLowerCase();
    }
  }
  return {
    validFormat: timestampSec !== null && v1Hex !== null,
    timestampSec,
    v1Hex,
  };
}

export function evaluateWebhookReplayWindow(
  timestampSec: number,
  nowSec: number = Math.floor(Date.now() / 1000),
  toleranceSec: number = 300,
): { withinWindow: boolean; skewSeconds: number } {
  const skewSeconds = Math.abs(nowSec - timestampSec);
  return {
    withinWindow: skewSeconds <= toleranceSec,
    skewSeconds,
  };
}

// ============================================================================
// #13 Admin Ops/Audit Filters & #14 Activity 4-System Chromatic Classifier
// ============================================================================

export type AdminOpsWebhookStatusFilter = "ALL" | "RETRY" | "DEAD_LETTER";

export function filterAdminOpsWebhooks<
  T extends { attempts: number; lastErrorCode: string | null },
>(items: T[], filter: AdminOpsWebhookStatusFilter): T[] {
  if (filter === "ALL") return items;
  if (filter === "DEAD_LETTER") return items.filter((w) => w.attempts >= 5);
  return items.filter((w) => w.attempts < 5);
}

export type AdminAuditCategoryFilter = "ALL" | "SECURITY" | "FINANCE" | "MODERATION";

export function classifyAdminAuditCategory(
  action: string,
): Exclude<AdminAuditCategoryFilter, "ALL"> {
  const upper = action.toUpperCase();
  if (
    upper.includes("LOGIN") ||
    upper.includes("MFA") ||
    upper.includes("PASSKEY") ||
    upper.includes("PASSWORD") ||
    upper.includes("SESSION") ||
    upper.includes("GDPR") ||
    upper.includes("EMAIL") ||
    upper.includes("WEBHOOK")
  ) {
    return "SECURITY";
  }
  if (
    upper.includes("PAYOUT") ||
    upper.includes("DEPOSIT") ||
    upper.includes("FUND") ||
    upper.includes("SETTLE") ||
    upper.includes("DISTRIBUTION") ||
    upper.includes("REFUND") ||
    upper.includes("CHARGEBACK") ||
    upper.includes("TOP_UP") ||
    upper.includes("RULE")
  ) {
    return "FINANCE";
  }
  return "MODERATION";
}

export type ActivitySystemFilter = "ALL" | "money" | "ru" | "xp" | "event";

export function matchesActivitySystemFilter(
  activity: Pick<Activity, "state" | "type">,
  filter: ActivitySystemFilter,
): boolean {
  if (filter === "ALL") return true;
  if (filter === "money") {
    return activity.state === "VALIDATED" || activity.state === "REVERSED";
  }
  if (filter === "ru") {
    return activity.state === "VALIDATED";
  }
  if (filter === "xp") {
    return activity.state === "VALIDATED" || activity.state === "PENDING_REVIEW";
  }
  if (filter === "event") {
    return (
      activity.type === "EVENT_PARTICIPATION" ||
      activity.type === "SPONSORED_ACTION" ||
      activity.state === "VALIDATED"
    );
  }
  return true;
}
