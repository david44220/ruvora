/**
 * Pass 16 pure domain helpers (strictly 0 EUR / 0 RU, zero database imports):
 * - Legal Disclosure Assistant (#ad / Loi Influenceurs FR n°2023-451 / FTC / ASA)
 * - Ruvora Link Health Score (0-100)
 * - 3-Scenario "What-If" Budget Comparator (exact BigInt)
 * - Unified Editorial Calendar Month Grid & RFC 5545 .ics export
 * - Zero-PII RFC 6350 Creator vCard (.vcf) builder
 * - Notifications V3 chronological date grouping
 * - Multi-Creator Comparator V2 URL sync & formula-safe CSV export
 * - Ledger & Activity V3 filtering, sorting & pagination
 * - Command Palette V3 recent command IDs persistence
 */

import { escapeIcsText, formatUtcIcsDate } from "./ics";

export type DisclosureRegion = "FR" | "EU" | "US" | "UK";

export interface LegalDisclosureSpec {
  region: DisclosureRegion;
  shortTag: string;
  phrase: string;
  guidanceKey:
    | "p16DisclosureGuideFr"
    | "p16DisclosureGuideEu"
    | "p16DisclosureGuideUs"
    | "p16DisclosureGuideUk";
}

export function buildLegalDisclosure(input: {
  country?: string | null;
  locale: "en" | "fr";
  channel?: string | null;
}): LegalDisclosureSpec {
  const c = (input.country || "").trim().toUpperCase();
  const ch = (input.channel || "").trim().toLowerCase();
  const isShortVideo = ch === "tiktok" || ch === "instagram" || ch === "youtube";

  if (c === "FR" || (!c && input.locale === "fr")) {
    return {
      region: "FR",
      shortTag: "#Publicité #CollaborationCommerciale",
      phrase: isShortVideo
        ? "Collaboration commerciale · Publicité (#partenariat)"
        : "Publicité · Collaboration commerciale (#partenariat)",
      guidanceKey: "p16DisclosureGuideFr",
    };
  }
  if (c === "GB" || c === "UK") {
    return {
      region: "UK",
      shortTag: "#ad",
      phrase: "#ad · Paid partnership",
      guidanceKey: "p16DisclosureGuideUk",
    };
  }
  if (c === "US" || c === "CA") {
    return {
      region: "US",
      shortTag: "#ad #sponsored",
      phrase: "#ad · Sponsored partnership",
      guidanceKey: "p16DisclosureGuideUs",
    };
  }
  return {
    region: "EU",
    shortTag: input.locale === "fr" ? "#Publicité #Partenariat" : "#ad #partner",
    phrase:
      input.locale === "fr"
        ? "Publicité · Partenariat rémunéré (#partenariat)"
        : "#ad · Paid partnership (#partner)",
    guidanceKey: "p16DisclosureGuideEu",
  };
}

const DISCLOSURE_PATTERNS = [
  /(^|[\s([{#])ad(\b|$)/i,
  /#ad\b/i,
  /#pub\b/i,
  /#publicite\b/i,
  /#partenariat\b/i,
  /#sponsorise\b/i,
  /#sponsored\b/i,
  /#partner\b/i,
  /collaboration\s+commerciale/i,
  /paid\s+partnership/i,
  /sponsored\s+partnership/i,
  /partenariat\s+remunere/i,
  /\bpublicite\b/i,
];

export function hasLegalDisclosure(caption: string): boolean {
  const trimmed = caption.trim();
  if (!trimmed) return false;
  const normalized = trimmed.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return DISCLOSURE_PATTERNS.some((re) => re.test(normalized));
}

export function ensureCaptionWithDisclosure(caption: string, phrase: string): string {
  const trimmed = caption.trim();
  if (!trimmed) return phrase;
  if (hasLegalDisclosure(trimmed)) return trimmed;
  return `${phrase}\n\n${trimmed}`;
}

// ============================================================================
// 2. Ruvora Link Health Score (0-100)
// ============================================================================

export interface ProfileHealthInput {
  avatarUrl?: string | null;
  bio?: string | null;
  socialLinksCount: number;
  customLinks: ReadonlyArray<{
    title?: string;
    url: string;
    endsAt?: string | null;
  }>;
  spotlightBanner?: { title?: string; expiresAt?: string | null } | null;
  serviceOffersCount: number;
  audienceStatus?: string | null;
  nowMs?: number;
}

export interface ProfileHealthCheck {
  id: "avatar" | "bio" | "socials" | "links" | "spotlight" | "rate_card" | "audience_verified";
  passed: boolean;
  warning?: boolean;
  points: number;
  maxPoints: number;
  sectionTarget: "identity" | "links" | "monetization" | "audience";
  labelKey: string;
}

export interface ProfileHealthResult {
  score: number;
  tier: "EXCELLENT" | "GOOD" | "NEEDS_ATTENTION";
  checks: ProfileHealthCheck[];
  expiredLinksCount: number;
  insecureLinksCount: number;
  spotlightExpired: boolean;
}

export function computeProfileLinkHealth(input: ProfileHealthInput): ProfileHealthResult {
  const now = input.nowMs ?? Date.now();
  const hasAvatar = Boolean(input.avatarUrl && input.avatarUrl.trim().length > 0);
  const hasBio = Boolean(input.bio && input.bio.trim().length >= 20);
  const hasSocials = input.socialLinksCount > 0;

  let expiredLinksCount = 0;
  let insecureLinksCount = 0;
  for (const link of input.customLinks) {
    if (!/^https:\/\//i.test(link.url.trim())) insecureLinksCount += 1;
    if (link.endsAt) {
      const end = new Date(link.endsAt).getTime();
      if (Number.isFinite(end) && end < now) expiredLinksCount += 1;
    }
  }
  const linksHealthy =
    input.customLinks.length > 0 && expiredLinksCount === 0 && insecureLinksCount === 0;

  const hasSpotlight = Boolean(input.spotlightBanner?.title?.trim());
  const spotlightExpired = Boolean(
    hasSpotlight &&
    input.spotlightBanner?.expiresAt &&
    Number.isFinite(new Date(input.spotlightBanner.expiresAt).getTime()) &&
    new Date(input.spotlightBanner.expiresAt).getTime() < now,
  );
  const spotlightHealthy = !spotlightExpired && hasSpotlight;

  const hasRateCard = input.serviceOffersCount > 0;
  const audienceVerified = input.audienceStatus === "VERIFIED";

  const checks: ProfileHealthCheck[] = [
    {
      id: "avatar",
      passed: hasAvatar,
      points: hasAvatar ? 15 : 0,
      maxPoints: 15,
      sectionTarget: "identity",
      labelKey: "p16HealthCheckAvatar",
    },
    {
      id: "bio",
      passed: hasBio,
      points: hasBio ? 15 : 0,
      maxPoints: 15,
      sectionTarget: "identity",
      labelKey: "p16HealthCheckBio",
    },
    {
      id: "socials",
      passed: hasSocials,
      points: hasSocials ? 15 : 0,
      maxPoints: 15,
      sectionTarget: "links",
      labelKey: "p16HealthCheckSocials",
    },
    {
      id: "links",
      passed: linksHealthy,
      warning: expiredLinksCount > 0 || insecureLinksCount > 0,
      points: linksHealthy ? 15 : input.customLinks.length > 0 ? 7 : 0,
      maxPoints: 15,
      sectionTarget: "links",
      labelKey:
        expiredLinksCount > 0 || insecureLinksCount > 0
          ? "p16HealthCheckLinksWarn"
          : "p16HealthCheckLinks",
    },
    {
      id: "spotlight",
      passed: spotlightHealthy,
      warning: spotlightExpired,
      points: spotlightHealthy ? 10 : spotlightExpired ? 0 : 5,
      maxPoints: 10,
      sectionTarget: "monetization",
      labelKey: spotlightExpired ? "p16HealthCheckSpotlightExpired" : "p16HealthCheckSpotlight",
    },
    {
      id: "rate_card",
      passed: hasRateCard,
      points: hasRateCard ? 15 : 0,
      maxPoints: 15,
      sectionTarget: "monetization",
      labelKey: "p16HealthCheckRateCard",
    },
    {
      id: "audience_verified",
      passed: audienceVerified,
      points: audienceVerified ? 15 : 0,
      maxPoints: 15,
      sectionTarget: "audience",
      labelKey: "p16HealthCheckAudience",
    },
  ];

  const score = Math.min(
    100,
    checks.reduce((sum, c) => sum + c.points, 0),
  );
  const tier = score >= 80 ? "EXCELLENT" : score >= 50 ? "GOOD" : "NEEDS_ATTENTION";

  return {
    score,
    tier,
    checks,
    expiredLinksCount,
    insecureLinksCount,
    spotlightExpired,
  };
}

// ============================================================================
// 3. 3-Scenario "What-If" Advertiser Budget Comparator (exact BigInt)
// ============================================================================

export interface WhatIfScenarioRow {
  key: "CONSERVATIVE" | "BALANCED" | "ACCELERATED";
  multiplierPct: number;
  budgetMinor: string;
  dailyBudgetMinor: string;
  unitCostMinor: string;
  maxFundedActions: number;
  dailyActionCap: number;
  durationDays: number;
}

export function computeWhatIfScenarios(input: {
  baseBudgetMinor: bigint;
  unitCostMinor: bigint;
  durationDays: number;
}): WhatIfScenarioRow[] {
  const baseBudget = input.baseBudgetMinor > 0n ? input.baseBudgetMinor : 10_000n;
  const unit = input.unitCostMinor > 0n ? input.unitCostMinor : 100n;
  const days = Math.max(1, Math.min(365, Math.floor(input.durationDays || 14)));

  const defs: Array<{ key: WhatIfScenarioRow["key"]; num: bigint; den: bigint; pct: number }> = [
    { key: "CONSERVATIVE", num: 1n, den: 2n, pct: 50 },
    { key: "BALANCED", num: 1n, den: 1n, pct: 100 },
    { key: "ACCELERATED", num: 2n, den: 1n, pct: 200 },
  ];

  return defs.map((d) => {
    const rawBudget = (baseBudget * d.num) / d.den;
    const budgetMinor = rawBudget < unit ? unit : rawBudget;
    const daily = budgetMinor / BigInt(days);
    const dailyBudgetMinor = daily < unit ? unit : daily;
    const maxActionsBig = budgetMinor / unit;
    const dailyCapBig = dailyBudgetMinor / unit;
    return {
      key: d.key,
      multiplierPct: d.pct,
      budgetMinor: budgetMinor.toString(),
      dailyBudgetMinor: dailyBudgetMinor.toString(),
      unitCostMinor: unit.toString(),
      maxFundedActions: Number(maxActionsBig > 10_000_000n ? 10_000_000n : maxActionsBig),
      dailyActionCap: Number(dailyCapBig > 10_000_000n ? 10_000_000n : dailyCapBig),
      durationDays: days,
    };
  });
}

// ============================================================================
// 4. Unified Editorial Calendar Month Grid & RFC 5545 .ics export
// ============================================================================

export type EditorialCalendarItemKind = "POST_PLAN" | "CRM_FOLLOWUP" | "EVENT_DEADLINE";

export interface EditorialCalendarItem {
  id: string;
  kind: EditorialCalendarItemKind;
  title: string;
  dateIso: string;
  subtitle?: string;
  href?: string;
}

export interface EditorialCalendarCell {
  dateKey: string; // YYYY-MM-DD
  dayOfMonth: number;
  inCurrentMonth: boolean;
  items: EditorialCalendarItem[];
}

function toUtcDateKey(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function buildEditorialCalendarMonth(input: {
  year: number;
  monthIndex: number; // 0..11
  items: ReadonlyArray<EditorialCalendarItem>;
}): {
  year: number;
  monthIndex: number;
  cells: EditorialCalendarCell[];
  countsByKind: Record<EditorialCalendarItemKind, number>;
} {
  const countsByKind: Record<EditorialCalendarItemKind, number> = {
    POST_PLAN: 0,
    CRM_FOLLOWUP: 0,
    EVENT_DEADLINE: 0,
  };
  const byDay = new Map<string, EditorialCalendarItem[]>();

  for (const item of input.items) {
    const dt = new Date(item.dateIso);
    if (!Number.isFinite(dt.getTime())) continue;
    const key = toUtcDateKey(dt);
    const arr = byDay.get(key) ?? [];
    arr.push(item);
    byDay.set(key, arr);
    if (dt.getUTCFullYear() === input.year && dt.getUTCMonth() === input.monthIndex) {
      countsByKind[item.kind] += 1;
    }
  }

  const firstOfMonth = new Date(Date.UTC(input.year, input.monthIndex, 1));
  // Monday-first grid (0=Mon .. 6=Sun)
  const firstWeekday = (firstOfMonth.getUTCDay() + 6) % 7;
  const startGrid = new Date(Date.UTC(input.year, input.monthIndex, 1 - firstWeekday));

  const cells: EditorialCalendarCell[] = [];
  for (let i = 0; i < 42; i++) {
    const cur = new Date(startGrid.getTime() + i * 86_400_000);
    const key = toUtcDateKey(cur);
    const dayItems = (byDay.get(key) ?? []).sort((a, b) => a.dateIso.localeCompare(b.dateIso));
    cells.push({
      dateKey: key,
      dayOfMonth: cur.getUTCDate(),
      inCurrentMonth: cur.getUTCMonth() === input.monthIndex,
      items: dayItems,
    });
  }

  return {
    year: input.year,
    monthIndex: input.monthIndex,
    cells,
    countsByKind,
  };
}

export function buildUnifiedCalendarIcs(
  items: ReadonlyArray<EditorialCalendarItem>,
  calendarName = "Ruvora Editorial Calendar",
): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Ruvora//Editorial Calendar//EN",
    "CALSCALE:GREGORIAN",
    `X-WR-CALNAME:${escapeIcsText(calendarName)}`,
  ];

  const nowStamp = formatUtcIcsDate(new Date());
  for (const item of items) {
    const start = new Date(item.dateIso);
    if (!Number.isFinite(start.getTime())) continue;
    const end = new Date(start.getTime() + 60 * 60_000);
    const prefix =
      item.kind === "POST_PLAN" ? "[Post]" : item.kind === "CRM_FOLLOWUP" ? "[CRM]" : "[Event]";
    lines.push("BEGIN:VEVENT");
    lines.push(
      `UID:${item.kind.toLowerCase()}-${item.id.replace(/[^a-zA-Z0-9_-]/g, "")}@ruvora.app`,
    );
    lines.push(`DTSTAMP:${nowStamp}`);
    lines.push(`DTSTART:${formatUtcIcsDate(start)}`);
    lines.push(`DTEND:${formatUtcIcsDate(end)}`);
    lines.push(`SUMMARY:${escapeIcsText(`${prefix} ${item.title}`)}`);
    if (item.subtitle) {
      lines.push(`DESCRIPTION:${escapeIcsText(item.subtitle)}`);
    }
    lines.push("END:VEVENT");
  }

  lines.push("END:VCALENDAR");
  return `${lines.join("\r\n")}\r\n`;
}

// ============================================================================
// 5. RFC 6350 Zero-PII Creator vCard (.vcf) Generator
// ============================================================================

function escapeVcardValue(raw: string): string {
  return raw
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

export function buildCreatorVcard(input: {
  displayName: string;
  handle: string;
  category?: string | null;
  bio?: string | null;
  city?: string | null;
  country?: string | null;
  profileUrl: string;
  mediaKitUrl: string;
  socialUrls?: ReadonlyArray<string>;
}): string {
  const cleanName = input.displayName.trim() || `@${input.handle}`;
  const cleanHandle = input.handle.trim().replace(/^@/, "");
  const noteParts: string[] = [];
  if (input.bio?.trim()) noteParts.push(input.bio.trim());
  if (input.city || input.country) {
    noteParts.push([input.city, input.country].filter(Boolean).join(", "));
  }
  if (input.socialUrls && input.socialUrls.length > 0) {
    noteParts.push(`Socials: ${input.socialUrls.slice(0, 5).join(" | ")}`);
  }
  noteParts.push(`Media Kit: ${input.mediaKitUrl}`);

  // Strictly zero private email or phone PII included in public vCard.
  const lines = [
    "BEGIN:VCARD",
    "VERSION:3.0",
    `FN:${escapeVcardValue(cleanName)}`,
    `N:;${escapeVcardValue(cleanName)};;;`,
    `NICKNAME:@${escapeVcardValue(cleanHandle)}`,
    "ORG:Ruvora",
  ];
  if (input.category?.trim()) {
    lines.push(`TITLE:${escapeVcardValue(input.category.trim())}`);
  }
  lines.push(`URL:${input.profileUrl}`);
  lines.push(`URL;TYPE=MEDIAKIT:${input.mediaKitUrl}`);
  if (noteParts.length > 0) {
    lines.push(`NOTE:${escapeVcardValue(noteParts.join(" — "))}`);
  }
  lines.push("END:VCARD");
  return `${lines.join("\r\n")}\r\n`;
}

// ============================================================================
// 6. Notifications V3 Chronological Date Grouping
// ============================================================================

export type NotificationDateBucket = "TODAY" | "THIS_WEEK" | "EARLIER";

export function groupNotificationsByDate<T extends { createdAt: string }>(
  items: ReadonlyArray<T>,
  nowMs: number,
): Array<{ bucket: NotificationDateBucket; items: T[] }> {
  const todayStart = new Date(nowMs);
  todayStart.setUTCHours(0, 0, 0, 0);
  const todayCutoff = todayStart.getTime();
  const weekCutoff = todayCutoff - 6 * 86_400_000;

  const buckets: Record<NotificationDateBucket, T[]> = {
    TODAY: [],
    THIS_WEEK: [],
    EARLIER: [],
  };

  for (const item of items) {
    const ts = new Date(item.createdAt).getTime();
    if (!Number.isFinite(ts) || ts >= todayCutoff) buckets.TODAY.push(item);
    else if (ts >= weekCutoff) buckets.THIS_WEEK.push(item);
    else buckets.EARLIER.push(item);
  }

  const ordered: NotificationDateBucket[] = ["TODAY", "THIS_WEEK", "EARLIER"];
  return ordered
    .filter((b) => buckets[b].length > 0)
    .map((bucket) => ({ bucket, items: buckets[bucket] }));
}

// ============================================================================
// 7. Multi-Creator Comparator V2 URL Sync & Formula-Safe CSV
// ============================================================================

export function parseCompareHandlesParam(raw: string | null | undefined): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(",")) {
    const clean = part.trim().toLowerCase().replace(/^@/, "");
    if (!/^[a-z0-9_-]{3,28}$/.test(clean)) continue;
    if (seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= 3) break;
  }
  return out;
}

export function serializeCompareHandlesParam(handles: ReadonlyArray<string>): string {
  return parseCompareHandlesParam(handles.join(",")).join(",");
}

function csvCellSafe(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function buildCreatorCompareCsv(
  creators: ReadonlyArray<{
    handle: string;
    displayName: string;
    category: string;
    country: string | null;
    followers: number;
    audienceStatus: string;
    platforms: ReadonlyArray<string>;
    brandInquiriesEnabled: boolean;
    serviceOffers?: ReadonlyArray<{ title: string; indicativePriceLabel: string }>;
  }>,
): string {
  const headers = [
    "handle",
    "display_name",
    "category",
    "country",
    "declared_followers",
    "audience_status",
    "platforms",
    "open_to_brands",
    "indicative_formats",
  ];
  const rows = creators.map((c) =>
    [
      `@${c.handle}`,
      c.displayName,
      c.category,
      c.country ?? "",
      c.followers,
      c.audienceStatus,
      c.platforms.join(" / "),
      c.brandInquiriesEnabled ? "YES" : "NO",
      (c.serviceOffers ?? [])
        .slice(0, 4)
        .map((o) => `${o.title} (${o.indicativePriceLabel})`)
        .join(" ; "),
    ]
      .map(csvCellSafe)
      .join(","),
  );
  return `${headers.join(",")}\n${rows.join("\n")}\n`;
}

// ============================================================================
// 8. Ledger & Activity V3 Filtering, Sorting & Pagination
// ============================================================================

export type LedgerKindFilter = "ALL" | "DISTRIBUTION" | "PRIZE" | "DEPOSIT" | "PAYOUT" | "OTHER";
export type LedgerDirectionFilter = "ALL" | "CREDIT" | "DEBIT";
export type LedgerSortMode = "date_desc" | "date_asc" | "amount_desc" | "amount_asc";

export function classifyLedgerKind(
  kind: string | undefined | null,
): Exclude<LedgerKindFilter, "ALL"> {
  const k = (kind || "").toUpperCase();
  if (k.includes("DISTRIBUTION")) return "DISTRIBUTION";
  if (k.includes("PRIZE")) return "PRIZE";
  if (k.includes("DEPOSIT") || k.includes("REFUND") || k.includes("CHARGEBACK")) return "DEPOSIT";
  if (k.includes("PAYOUT")) return "PAYOUT";
  return "OTHER";
}

export function filterSortPaginateLedger<
  T extends {
    id: string;
    amountMinor: string;
    createdAt: string;
    transaction: { id: string; description?: string; kind?: string; reference?: string };
  },
>(
  entries: ReadonlyArray<T>,
  opts: {
    query?: string;
    kind?: LedgerKindFilter;
    direction?: LedgerDirectionFilter;
    sort?: LedgerSortMode;
    page?: number;
    pageSize?: number;
  },
): {
  items: T[];
  totalItems: number;
  page: number;
  totalPages: number;
} {
  const needle = (opts.query || "").trim().toLowerCase();
  const kind = opts.kind || "ALL";
  const direction = opts.direction || "ALL";
  const sort = opts.sort || "date_desc";
  const pageSize = Math.max(1, Math.min(100, opts.pageSize ?? 10));

  const filtered = entries.filter((entry) => {
    if (kind !== "ALL" && classifyLedgerKind(entry.transaction.kind) !== kind) return false;
    if (direction === "CREDIT" && BigInt(entry.amountMinor) <= 0n) return false;
    if (direction === "DEBIT" && BigInt(entry.amountMinor) >= 0n) return false;
    if (!needle) return true;
    const hay =
      `${entry.transaction.description || ""} ${entry.transaction.kind || ""} ${entry.transaction.reference || ""} ${entry.transaction.id} ${entry.id}`.toLowerCase();
    return hay.includes(needle);
  });

  const sorted = [...filtered].sort((a, b) => {
    if (sort === "date_asc") return a.createdAt.localeCompare(b.createdAt);
    if (sort === "amount_desc") {
      const diff = BigInt(b.amountMinor) - BigInt(a.amountMinor);
      return diff > 0n ? 1 : diff < 0n ? -1 : b.createdAt.localeCompare(a.createdAt);
    }
    if (sort === "amount_asc") {
      const diff = BigInt(a.amountMinor) - BigInt(b.amountMinor);
      return diff > 0n ? 1 : diff < 0n ? -1 : b.createdAt.localeCompare(a.createdAt);
    }
    return b.createdAt.localeCompare(a.createdAt);
  });

  const totalItems = sorted.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const page = Math.max(1, Math.min(totalPages, opts.page ?? 1));
  const start = (page - 1) * pageSize;
  return {
    items: sorted.slice(start, start + pageSize),
    totalItems,
    page,
    totalPages,
  };
}

// ============================================================================
// 9. Command Palette V3 Recents Ring Buffer
// ============================================================================

const RECENT_CMD_STORAGE_KEY = "ruvora_cmd_recents_v1";
const MAX_RECENT_CMDS = 5;

export function readRecentPaletteIds(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_CMD_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x): x is string => typeof x === "string").slice(0, MAX_RECENT_CMDS);
  } catch {
    return [];
  }
}

export function pushRecentPaletteId(id: string): string[] {
  const existing = readRecentPaletteIds().filter((item) => item !== id);
  const next = [id, ...existing].slice(0, MAX_RECENT_CMDS);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(RECENT_CMD_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage restrictions
    }
  }
  return next;
}
