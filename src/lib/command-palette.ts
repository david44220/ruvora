export interface PaletteCommand {
  id: string;
  section:
    "contextual" | "nav" | "campaign" | "event" | "studio" | "pack" | "promo" | "subid" | "action";
  label: string;
  subtitle?: string;
  href: string;
  keywords?: string[];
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
    | "TOGGLE_ZEN_MODE";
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

/**
 * Deterministic accent-insensitive command palette search and relevance ranker.
 */
export function filterPaletteCommands(
  items: readonly PaletteCommand[],
  rawQuery: string,
): PaletteCommand[] {
  const query = normalize(rawQuery);
  if (!query) return [...items];

  const terms = query.split(/\s+/).filter(Boolean);
  const scored: { item: PaletteCommand; score: number }[] = [];

  for (const item of items) {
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
