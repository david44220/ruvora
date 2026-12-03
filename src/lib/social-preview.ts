export type SocialPreviewNetwork = "X" | "WHATSAPP" | "LINKEDIN" | "INSTAGRAM";

export interface SocialOgPreviewInput {
  url: string;
  title: string;
  description: string;
  imageUrl: string;
  network: SocialPreviewNetwork;
  siteName?: string;
}

export interface SocialOgPreviewModel {
  network: SocialPreviewNetwork;
  domain: string;
  title: string;
  description: string;
  imageUrl: string;
  aspect: "16:9" | "9:16" | "square";
  urlDisplay: string;
}

function clampText(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, Math.max(1, max - 1)).trimEnd()}…`;
}

/**
 * Pure deterministic Open Graph card preview builder for X, WhatsApp, LinkedIn & Instagram.
 */
export function buildSocialOgPreview(input: SocialOgPreviewInput): SocialOgPreviewModel {
  let domain = "ruvora.app";
  let urlDisplay = input.url;
  try {
    const parsed = new URL(input.url);
    domain = parsed.host;
    urlDisplay = `${parsed.host}${parsed.pathname}`;
  } catch {
    // Keep safe fallback for relative preview URLs
    urlDisplay = input.url;
  }

  switch (input.network) {
    case "X":
      return {
        network: "X",
        domain,
        title: clampText(input.title, 70),
        description: clampText(input.description, 125),
        imageUrl: input.imageUrl,
        aspect: "16:9",
        urlDisplay,
      };
    case "WHATSAPP":
      return {
        network: "WHATSAPP",
        domain,
        title: clampText(input.title, 65),
        description: clampText(input.description, 110),
        imageUrl: input.imageUrl,
        aspect: "square",
        urlDisplay,
      };
    case "LINKEDIN":
      return {
        network: "LINKEDIN",
        domain: input.siteName ? `${domain} · ${input.siteName}` : domain,
        title: clampText(input.title, 85),
        description: clampText(input.description, 140),
        imageUrl: input.imageUrl,
        aspect: "16:9",
        urlDisplay,
      };
    case "INSTAGRAM":
      return {
        network: "INSTAGRAM",
        domain,
        title: clampText(input.title, 55),
        description: clampText(input.description, 95),
        imageUrl: input.imageUrl,
        aspect: "9:16",
        urlDisplay,
      };
  }
}
