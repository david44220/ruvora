import type { Role } from "./types";
import { xpLevel } from "./retention";
import { hasLegalDisclosure, type EditorialCalendarItem } from "./pass16";

// ============================================================================
// 1. Privacy Eye & Sidebar Rail External Store Helpers
// ============================================================================

export const PRIVACY_EYE_STORAGE_KEY = "ruvora_privacy_eye";
export const PRIVACY_EYE_EVENT = "ruvora-privacy-eye-change";
export const SIDEBAR_COLLAPSED_STORAGE_KEY = "ruvora_sidebar_collapsed";
export const SIDEBAR_COLLAPSED_EVENT = "ruvora-sidebar-change";

export function subscribePrivacyEye(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => onStoreChange();
  window.addEventListener("storage", handler);
  window.addEventListener(PRIVACY_EYE_EVENT, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(PRIVACY_EYE_EVENT, handler);
  };
}

export function getPrivacyEyeSnapshot(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(PRIVACY_EYE_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function getPrivacyEyeServerSnapshot(): boolean {
  return false;
}

export function togglePrivacyEyeStore(): boolean {
  if (typeof window === "undefined") return false;
  const next = !getPrivacyEyeSnapshot();
  try {
    window.localStorage.setItem(PRIVACY_EYE_STORAGE_KEY, next ? "1" : "0");
    window.dispatchEvent(new Event(PRIVACY_EYE_EVENT));
  } catch {
    // Ignore storage access restrictions in private mode
  }
  return next;
}

export function subscribeSidebarCollapsed(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => onStoreChange();
  window.addEventListener("storage", handler);
  window.addEventListener(SIDEBAR_COLLAPSED_EVENT, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(SIDEBAR_COLLAPSED_EVENT, handler);
  };
}

export function getSidebarCollapsedSnapshot(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function getSidebarCollapsedServerSnapshot(): boolean {
  return false;
}

export function toggleSidebarCollapsedStore(): boolean {
  if (typeof window === "undefined") return false;
  const next = !getSidebarCollapsedSnapshot();
  try {
    window.localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, next ? "1" : "0");
    window.dispatchEvent(new Event(SIDEBAR_COLLAPSED_EVENT));
  } catch {
    // Ignore storage access restrictions
  }
  return next;
}

export function maskSensitiveAmount(
  formatted: string,
  privacyHidden: boolean,
  kind: "money" | "ru" = "money",
): string {
  if (!privacyHidden) return formatted;
  return kind === "ru" ? "••• RU" : "•••,•• €";
}

// ============================================================================
// 2. Four Separate Value Systems Visual Tokens & SVG XP Level Ring
// ============================================================================

export type ValueSystemKind = "money" | "ru" | "xp" | "event";

export interface XpLevelProgress {
  totalXp: number;
  level: number;
  levelFloorXp: number;
  nextLevelCeilingXp: number;
  currentSpanXp: number;
  requiredSpanXp: number;
  progressPct: number;
  xpToNextLevel: number;
}

/**
 * Matches `xpLevel(totalXp) = floor(sqrt(totalXp / 100)) + 1`.
 * Level L spans from `(L - 1)^2 * 100` (inclusive) to `L^2 * 100` (exclusive).
 */
export function computeXpLevelProgress(rawXp: number): XpLevelProgress {
  const totalXp = Math.max(0, Math.floor(Number.isFinite(rawXp) ? rawXp : 0));
  const level = xpLevel(totalXp);
  const levelFloorXp = (level - 1) * (level - 1) * 100;
  const nextLevelCeilingXp = level * level * 100;
  const requiredSpanXp = Math.max(100, nextLevelCeilingXp - levelFloorXp);
  const currentSpanXp = Math.max(0, totalXp - levelFloorXp);
  const progressPct = Math.min(
    100,
    Math.max(0, Math.round((currentSpanXp / requiredSpanXp) * 100)),
  );
  const xpToNextLevel = Math.max(0, nextLevelCeilingXp - totalXp);
  return {
    totalXp,
    level,
    levelFloorXp,
    nextLevelCeilingXp,
    currentSpanXp,
    requiredSpanXp,
    progressPct,
    xpToNextLevel,
  };
}

// ============================================================================
// 3. Branded Luxury Warm Futurism QR Card Vector (.svg) Builder
// ============================================================================

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export function buildBrandedQrCardSvg(input: {
  qrViewBox: string;
  qrSvgPath: string;
  title: string;
  subtitleUrl: string;
  badgeText?: string;
}): string {
  const safeTitle = escapeXml(input.title.trim().slice(0, 46) || "Ruvora Link");
  const cleanUrl = escapeXml(
    input.subtitleUrl
      .trim()
      .replace(/^https?:\/\//i, "")
      .slice(0, 62) || "ruvora.app",
  );
  const safeBadge = escapeXml((input.badgeText ?? "RUVORA LINK").trim().slice(0, 32));
  const parts = input.qrViewBox.trim().split(/\s+/).map(Number);
  const vbSize = parts.length === 4 && Number.isFinite(parts[2]) && parts[2]! > 0 ? parts[2]! : 37;
  const qrBoxPx = 380;
  const scale = (qrBoxPx / vbSize).toFixed(4);

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="760" viewBox="0 0 640 760" role="img" aria-label="' +
      safeTitle +
      '">',
    "  <defs>",
    '    <linearGradient id="ruvoraBg" x1="0" y1="0" x2="1" y2="1">',
    '      <stop offset="0%" stop-color="#14110f" />',
    '      <stop offset="100%" stop-color="#0b0a09" />',
    "    </linearGradient>",
    '    <linearGradient id="ruvoraGold" x1="0" y1="0" x2="1" y2="0">',
    '      <stop offset="0%" stop-color="#edbd89" stop-opacity="0.72" />',
    '      <stop offset="100%" stop-color="#c9935b" stop-opacity="0.32" />',
    "    </linearGradient>",
    "  </defs>",
    '  <rect width="640" height="760" rx="36" fill="url(#ruvoraBg)" />',
    '  <rect x="16" y="16" width="608" height="728" rx="28" fill="none" stroke="url(#ruvoraGold)" stroke-width="2" />',
    '  <rect x="210" y="54" width="220" height="32" rx="16" fill="#1d1814" stroke="#edbd89" stroke-opacity="0.45" />',
    '  <text x="320" y="75" text-anchor="middle" fill="#edbd89" font-family="system-ui, -apple-system, sans-serif" font-size="13" font-weight="700" letter-spacing="2">' +
      safeBadge +
      "</text>",
    '  <text x="320" y="132" text-anchor="middle" fill="#f4f0e8" font-family="Georgia, serif" font-size="30" font-weight="600">' +
      safeTitle +
      "</text>",
    '  <rect x="110" y="168" width="420" height="420" rx="26" fill="#f4f0e8" />',
    '  <g transform="translate(130, 188) scale(' + scale + ')" shape-rendering="crispEdges">',
    '    <rect width="' + vbSize + '" height="' + vbSize + '" fill="#f4f0e8" />',
    '    <path d="' + escapeXml(input.qrSvgPath) + '" fill="#0b0a09" />',
    "  </g>",
    '  <text x="320" y="644" text-anchor="middle" fill="#edbd89" font-family="ui-monospace, monospace" font-size="17" font-weight="600">' +
      cleanUrl +
      "</text>",
    '  <text x="320" y="694" text-anchor="middle" fill="#a99f94" font-family="system-ui, -apple-system, sans-serif" font-size="13" letter-spacing="1.4">RUVORA · LUXURY WARM FUTURISM</text>',
    "</svg>",
  ].join("\n");
}

// ============================================================================
// 4. Role-Adaptive Mobile PWA Navigation (Always 4 Primary + 1 More = 5 Tabs)
// ============================================================================

export type MobileNavItemId =
  | "home"
  | "promote"
  | "offers"
  | "wallet"
  | "advertiser"
  | "eventStudio"
  | "creator"
  | "settings"
  | "security"
  | "activity"
  | "referrals"
  | "events"
  | "admin";

export interface MobileNavRouteDef {
  id: MobileNavItemId;
  href: string;
}

export function buildRoleAdaptiveMobileNav(roles: readonly Role[]): {
  primary: MobileNavRouteDef[];
  sheet: MobileNavRouteDef[];
} {
  const isCreator = roles.includes("CREATOR");
  const isAdvertiser = roles.includes("ADVERTISER");
  const isAdmin = roles.includes("ADMIN");

  let primary: MobileNavRouteDef[];
  if (isAdvertiser && !isCreator) {
    primary = [
      { id: "home", href: "/app" },
      { id: "advertiser", href: "/app/advertiser" },
      { id: "eventStudio", href: "/app/event-studio" },
      { id: "wallet", href: "/app/wallet" },
    ];
  } else {
    primary = [
      { id: "home", href: "/app" },
      { id: "promote", href: "/app/promote" },
      { id: "offers", href: "/app/opportunities" },
      { id: "wallet", href: "/app/wallet" },
    ];
  }

  const primaryHrefs = new Set(primary.map((item) => item.href));
  const candidates: (MobileNavRouteDef & { visible: boolean })[] = [
    { id: "settings", href: "/app/settings", visible: true },
    { id: "creator", href: "/app/creator", visible: isCreator },
    { id: "advertiser", href: "/app/advertiser", visible: isAdvertiser },
    { id: "eventStudio", href: "/app/event-studio", visible: isCreator || isAdvertiser },
    { id: "promote", href: "/app/promote", visible: true },
    { id: "offers", href: "/app/opportunities", visible: true },
    { id: "events", href: "/app/events", visible: true },
    { id: "activity", href: "/app/activity", visible: true },
    { id: "referrals", href: "/app/referrals", visible: true },
    { id: "security", href: "/app/security", visible: true },
    { id: "admin", href: "/admin", visible: isAdmin },
  ];

  const sheet = candidates
    .filter((c) => c.visible && !primaryHrefs.has(c.href))
    .map(({ id, href }) => ({ id, href }));

  return { primary, sheet };
}

// ============================================================================
// 5. Contextual Tab Breadcrumb Resolver
// ============================================================================

const WORKSPACE_TAB_LABELS: Record<string, Record<string, string>> = {
  "/app": {
    today: "p16OverviewTabToday",
    growth: "p16OverviewTabGrowth",
    activity: "p16OverviewTabActivity",
  },
  "/app/wallet": {
    overview: "p16WalletTabOverview",
    ledger: "p16WalletTabLedger",
    payouts: "p16WalletTabPayouts",
  },
  "/app/promote": {
    studio: "p10TabStudio",
    packs: "p10TabPacks",
    audience: "p10TabAudience",
    stats: "p10TabStats",
  },
  "/app/creator": {
    inquiries: "p14CreatorTabInquiries",
    audience: "p14CreatorTabAudience",
    monetization: "p14CreatorTabMonetization",
    analytics: "p14CreatorTabAnalytics",
  },
  "/app/opportunities": {
    offers: "p14OppTabOffers",
    invitations: "p14OppTabInvitations",
    ugc: "p14OppTabUgc",
  },
  "/app/advertiser": {
    campaigns: "p12AdvTabCampaigns",
    creators: "p12AdvTabCreators",
    analytics: "p12AdvTabAnalytics",
    ops: "p12AdvTabOps",
  },
  "/app/event-studio": {
    events: "p15EventTabManage",
    create: "p15EventTabCreate",
    simulator: "p15EventTabSimulator",
  },
  "/app/security": {
    all: "p20SecTabAll",
    auth: "p20SecTabAuth",
    sessions: "p20SecTabSessions",
    passkeys: "p20SecTabPasskeys",
    audit: "p20SecTabAudit",
  },
};

export function resolveWorkspaceTabLabelKey(
  pathname: string,
  tab: string | null | undefined,
): string | null {
  if (!tab) return null;
  const cleanTab = tab.trim().toLowerCase();
  if (!cleanTab) return null;
  return WORKSPACE_TAB_LABELS[pathname]?.[cleanTab] ?? null;
}

// ============================================================================
// 6. UGC Deliverable Pre-Flight Interactive Checklist (0 EUR / 0 RU)
// ============================================================================

export type UgcPreflightCheckId = "httpsUrl" | "disclosure" | "trackedLink" | "contextNote";

export interface UgcPreflightResult {
  checks: { id: UgcPreflightCheckId; passed: boolean }[];
  passedCount: number;
  totalCount: number;
  allPassed: boolean;
}

export function isHttpsDeliverableUrl(raw: string | null | undefined): boolean {
  if (!raw) return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === "https:" && parsed.hostname.includes(".");
  } catch {
    return false;
  }
}

export function evaluateUgcPreflightChecklist(input: {
  draftUrl: string;
  publishedUrl?: string | null;
  noteOrPitch: string;
  hasTrackedLink: boolean;
}): UgcPreflightResult {
  const httpsUrl =
    isHttpsDeliverableUrl(input.draftUrl) || isHttpsDeliverableUrl(input.publishedUrl);
  const disclosure = hasLegalDisclosure(input.noteOrPitch);
  const contextNote = input.noteOrPitch.trim().length >= 15;
  const trackedLink = Boolean(input.hasTrackedLink);

  const checks: { id: UgcPreflightCheckId; passed: boolean }[] = [
    { id: "httpsUrl", passed: httpsUrl },
    { id: "disclosure", passed: disclosure },
    { id: "trackedLink", passed: trackedLink },
    { id: "contextNote", passed: contextNote },
  ];
  const passedCount = checks.filter((c) => c.passed).length;
  return {
    checks,
    passedCount,
    totalCount: checks.length,
    allPassed: passedCount === checks.length,
  };
}

// ============================================================================
// 7. Custom Link Lifecycle Manager (Active / Pinned / Scheduled / Expired / HTTP)
// ============================================================================

export type CustomLinkLifecycleState =
  "EMPTY" | "INSECURE_HTTP" | "EXPIRED" | "SCHEDULED" | "PINNED_ACTIVE" | "ACTIVE";

export interface CustomLinkLifecycleInput {
  title: string;
  url: string;
  pinned?: boolean;
  startsAt?: string | null;
  endsAt?: string | null;
}

export function classifyCustomLinkLifecycle(
  link: CustomLinkLifecycleInput,
  nowMs: number = Date.now(),
): CustomLinkLifecycleState {
  const url = link.url.trim();
  const title = link.title.trim();
  if (!url && !title) return "EMPTY";
  if (!url.toLowerCase().startsWith("https://")) return "INSECURE_HTTP";

  if (link.endsAt) {
    const endMs = new Date(link.endsAt).getTime();
    if (Number.isFinite(endMs) && endMs < nowMs) return "EXPIRED";
  }
  if (link.startsAt) {
    const startMs = new Date(link.startsAt).getTime();
    if (Number.isFinite(startMs) && startMs > nowMs) return "SCHEDULED";
  }
  return link.pinned ? "PINNED_ACTIVE" : "ACTIVE";
}

export function summarizeCustomLinksLifecycle(
  links: readonly CustomLinkLifecycleInput[],
  nowMs: number = Date.now(),
): {
  active: number;
  scheduled: number;
  expired: number;
  insecure: number;
} {
  let active = 0;
  let scheduled = 0;
  let expired = 0;
  let insecure = 0;
  for (const link of links) {
    const st = classifyCustomLinkLifecycle(link, nowMs);
    if (st === "ACTIVE" || st === "PINNED_ACTIVE") active += 1;
    else if (st === "SCHEDULED") scheduled += 1;
    else if (st === "EXPIRED") expired += 1;
    else if (st === "INSECURE_HTTP") insecure += 1;
  }
  return { active, scheduled, expired, insecure };
}

// ============================================================================
// 8. Zero-OAuth Bio Challenge Token Formatting & Detection
// ============================================================================

export function formatBioChallengeTokenFromHex(hexDigest: string): string {
  const cleanHex = hexDigest.replace(/[^a-fA-F0-9]/g, "").toUpperCase();
  const token8 = cleanHex.slice(0, 8).padEnd(8, "0");
  return `ruvora-verify-${token8}`;
}

export function buildReadyToPasteBioLine(handle: string | null | undefined, code: string): string {
  const cleanHandle = (handle ?? "").trim().replace(/^@/, "");
  return cleanHandle ? `Ruvora @${cleanHandle} · ${code.trim()}` : `Ruvora · ${code.trim()}`;
}

export function detectBioChallengeInText(
  text: string | null | undefined,
  expectedCode: string | null | undefined,
): boolean {
  if (!text || !expectedCode) return false;
  const needle = expectedCode.trim().toUpperCase();
  if (!needle) return false;
  return text.toUpperCase().includes(needle);
}

// ============================================================================
// 9. Editorial Calendar V2 — 14-Day Upcoming Agenda Grouping
// ============================================================================

export function groupEditorialAgendaDays(
  items: readonly EditorialCalendarItem[],
  fromMs: number = Date.now(),
  windowDays = 14,
): { dateKey: string; items: EditorialCalendarItem[] }[] {
  const startFloor = fromMs - 12 * 3_600_000;
  const endCeiling = fromMs + Math.max(1, windowDays) * 86_400_000;
  const buckets = new Map<string, EditorialCalendarItem[]>();

  for (const item of items) {
    const ms = new Date(item.dateIso).getTime();
    if (!Number.isFinite(ms) || ms < startFloor || ms > endCeiling) continue;
    const d = new Date(ms);
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
    const arr = buckets.get(key) ?? [];
    arr.push(item);
    buckets.set(key, arr);
  }

  return [...buckets.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dateKey, dayItems]) => ({
      dateKey,
      items: dayItems.sort((a, b) => a.dateIso.localeCompare(b.dateIso)),
    }));
}

// ============================================================================
// 10. CRM Partnerships V4 — Overdue Follow-ups, Search & +3d/+7d Snooze
// ============================================================================

export function isInquiryFollowUpOverdue(
  inquiry: { status: string; followUpAt?: string | null },
  nowMs: number = Date.now(),
): boolean {
  if (!inquiry.followUpAt) return false;
  if (inquiry.status === "COMPLETED" || inquiry.status === "ARCHIVED") return false;
  const dueMs = new Date(inquiry.followUpAt).getTime();
  return Number.isFinite(dueMs) && dueMs <= nowMs;
}

export function computeSnoozedFollowUpDateInput(
  currentFollowUpAt: string | null | undefined,
  addDays: number,
  nowMs: number = Date.now(),
): string {
  const curMs = currentFollowUpAt ? new Date(currentFollowUpAt).getTime() : Number.NaN;
  const baseMs = Number.isFinite(curMs) && curMs > nowMs ? curMs : nowMs;
  const target = new Date(baseMs + Math.max(1, Math.round(addDays)) * 86_400_000);
  const y = target.getUTCFullYear();
  const m = String(target.getUTCMonth() + 1).padStart(2, "0");
  const d = String(target.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function filterAndSortBrandInquiries<
  T extends {
    brandName: string;
    network: string;
    message: string;
    status: string;
    creatorNote?: string | null;
    followUpAt?: string | null;
    createdAt: string;
  },
>(
  items: readonly T[],
  opts: {
    status: string;
    overdueOnly?: boolean;
    query?: string;
    sort?: "recent" | "followup";
  },
  nowMs: number = Date.now(),
): T[] {
  const q = (opts.query ?? "").trim().toLowerCase();
  const filtered = items.filter((it) => {
    if (opts.status !== "ALL" && it.status !== opts.status) return false;
    if (opts.overdueOnly && !isInquiryFollowUpOverdue(it, nowMs)) return false;
    if (!q) return true;
    return (
      it.brandName.toLowerCase().includes(q) ||
      it.network.toLowerCase().includes(q) ||
      it.message.toLowerCase().includes(q) ||
      (it.creatorNote ?? "").toLowerCase().includes(q)
    );
  });

  return [...filtered].sort((a, b) => {
    if (opts.sort === "followup") {
      const aDue = a.followUpAt ? new Date(a.followUpAt).getTime() : Number.POSITIVE_INFINITY;
      const bDue = b.followUpAt ? new Date(b.followUpAt).getTime() : Number.POSITIVE_INFINITY;
      if (aDue !== bDue) return aDue - bDue;
    }
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
}

// ============================================================================
// 11. Public Directories SSR-Safe URL Filter Serializer
// ============================================================================

export function serializeDirectoryQuery(
  params: Record<string, string | boolean | undefined | null>,
  defaults: Record<string, string> = {},
): string {
  const sp = new URLSearchParams();
  for (const key of Object.keys(params).sort()) {
    const val = params[key];
    if (val === undefined || val === null || val === false) continue;
    if (val === true) {
      sp.set(key, "1");
      continue;
    }
    const trimmed = val.trim();
    if (!trimmed) continue;
    if (defaults[key] !== undefined && defaults[key] === trimmed) continue;
    sp.set(key, trimmed);
  }
  return sp.toString();
}

// ============================================================================
// 12. Security Center V3 Session Remaining & Monthly Accounting ZIP Manifest
// ============================================================================

export function computeSessionRemaining(
  expiresAtIso: string,
  nowMs: number = Date.now(),
): { expired: boolean; daysLeft: number; hoursLeft: number } {
  const expMs = new Date(expiresAtIso).getTime();
  if (!Number.isFinite(expMs) || expMs <= nowMs) {
    return { expired: true, daysLeft: 0, hoursLeft: 0 };
  }
  const diffMs = expMs - nowMs;
  const hoursLeft = Math.max(1, Math.floor(diffMs / 3_600_000));
  const daysLeft = Math.floor(diffMs / 86_400_000);
  return { expired: false, daysLeft, hoursLeft };
}

export function buildMonthlyAccountingManifest(input: {
  period: string;
  scope: "creator" | "advertiser";
  actorLabel: string;
  isDemo: boolean;
  generatedAtIso: string;
  files: readonly { name: string; sha256: string; bytes: number }[];
}): string {
  const lines = [
    "RUVORA MONTHLY ACCOUNTING & AUDIT ARCHIVE MANIFEST",
    "==================================================",
    `Period (UTC): ${input.period}`,
    `Scope: ${input.scope.toUpperCase()}`,
    `Account: ${input.actorLabel}`,
    `Generated At (UTC): ${input.generatedAtIso}`,
    `Environment: ${input.isDemo ? "DEVELOPMENT / SIMULATED ECONOMIC DATA" : "PRODUCTION"}`,
    "Accounting Rule: Double-entry zero-sum EUR minor-cent ledger (Money, RU, XP, Event Points strictly separated).",
    "",
    "FILES & SHA-256 INTEGRITY DIGESTS",
    "---------------------------------",
    ...input.files.map((f) => `${f.sha256}  ${f.name}  (${f.bytes} bytes)`),
    "",
  ];
  return lines.join("\n");
}
