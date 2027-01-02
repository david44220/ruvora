import { parsePalettePrefixQuery, type PalettePrefix } from "./pass25";

export interface PaletteCommand {
  id: string;
  section:
    | "recent"
    | "contextual"
    | "nav"
    | "campaign"
    | "event"
    | "studio"
    | "pack"
    | "promo"
    | "subid"
    | "action";
  label: string;
  subtitle?: string;
  href: string;
  keywords?: string[];
  prefixes?: PalettePrefix[];
  actionId?:
    | "TOGGLE_LOCALE"
    | "COPY_PROMO"
    | "TOGGLE_PRIVACY_EYE"
    | "TOGGLE_DENSITY"
    | "TOGGLE_SIDEBAR"
    | "DOWNLOAD_MONTHLY_ZIP"
    | "LOCK_ADMIN_SUDO"
    | "TOGGLE_HIGH_CONTRAST"
    | "TOGGLE_FONT_SCALE"
    | "TOGGLE_COCKPIT_MODE"
    | "TOGGLE_ZEN_MODE"
    | "TOGGLE_TABLE_COMPACT"
    | "SET_AMBIENCE_GALLERY"
    | "SET_AMBIENCE_BALANCED"
    | "SET_AMBIENCE_MINIMAL"
    | "TOGGLE_GALLERY_FOCUS"
    | "SET_FROST_LIGHT"
    | "SET_FROST_SIGNATURE"
    | "SET_FROST_DENSE"
    | "SET_LENS_ALL"
    | "SET_LENS_CREATOR"
    | "SET_LENS_ADVERTISER"
    | "SET_LENS_ADMIN"
    | "TOGGLE_BG_PEEK";
  copyValue?: string;
  external?: boolean;
}

function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function matchesPrefix(item: PaletteCommand, prefix: PalettePrefix): boolean {
  if (item.prefixes?.includes(prefix)) return true;
  const href = item.href.toLowerCase();
  const kws = normalize((item.keywords ?? []).join(" "));
  if (prefix === "@sec") {
    return (
      href.includes("/security") ||
      href.includes("security") ||
      kws.includes("secur") ||
      kws.includes("passkey") ||
      kws.includes("mfa") ||
      kws.includes("travel") ||
      kws.includes("cidr") ||
      kws.includes("anchor") ||
      kws.includes("ancrage")
    );
  }
  if (prefix === "@wallet") {
    return (
      href.includes("/wallet") ||
      kws.includes("wallet") ||
      kws.includes("payout") ||
      kws.includes("ledger") ||
      kws.includes("audit pack") ||
      kws.includes("merkle") ||
      kws.includes("digest")
    );
  }
  if (prefix === "@admin") {
    return (
      href.startsWith("/admin") ||
      kws.includes("admin") ||
      kws.includes("siem") ||
      kws.includes("sudo") ||
      kws.includes("dossier") ||
      kws.includes("chain") ||
      kws.includes("dry-run")
    );
  }
  if (prefix === "@verify") {
    return (
      href.includes("/verify-receipt") ||
      href.includes("/audit-view") ||
      href.includes("/economy") ||
      href.includes("/status") ||
      kws.includes("verify") ||
      kws.includes("ed25519") ||
      kws.includes("merkle") ||
      kws.includes("rollback") ||
      kws.includes("pin") ||
      kws.includes("anchor") ||
      kws.includes("chain")
    );
  }
  return false;
}

/**
 * Deterministic accent-insensitive command palette search and relevance ranker
 * with Pass 25 prefix filters (@sec, @wallet, @admin, @verify).
 */
export function filterPaletteCommands(
  items: readonly PaletteCommand[],
  rawQuery: string,
): PaletteCommand[] {
  const { prefix, rest } = parsePalettePrefixQuery(rawQuery);
  const candidates = prefix ? items.filter((item) => matchesPrefix(item, prefix)) : items;
  const query = normalize(rest);
  if (!query) return [...candidates];

  const terms = query.split(/\s+/).filter(Boolean);
  const scored: { item: PaletteCommand; score: number }[] = [];

  for (const item of candidates) {
    const labelNorm = normalize(item.label);
    const subNorm = normalize(item.subtitle ?? "");
    const kwNorm = normalize((item.keywords ?? []).join(" "));
    const haystack = `${labelNorm} ${subNorm} ${kwNorm} ${normalize(item.href)}`;

    if (!terms.every((term) => haystack.includes(term))) continue;

    let score = 0;
    if (labelNorm === query) score += 100;
    else if (labelNorm.startsWith(query)) score += 70;
    else if (labelNorm.includes(query)) score += 45;
    else if (subNorm.includes(query)) score += 25;
    else score += 15;

    if (item.section === "nav") score += 5;
    scored.push({ item, score });
  }

  scored.sort((a, b) => b.score - a.score || a.item.label.localeCompare(b.item.label));
  return scored.map((entry) => entry.item);
}
