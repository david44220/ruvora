import { describe, expect, it } from "vitest";
import { pass12En, pass12Fr } from "../../src/i18n/pass12";
import { errorMessage } from "../../src/i18n/errors";
import { buildSocialPostTemplate, type ScriptAngle } from "../../src/lib/social-channels";
import { buildSocialOgPreview, type SocialPreviewNetwork } from "../../src/lib/social-preview";
import { buildDealsItemListJsonLd, serializeJsonLd } from "../../src/lib/seo";
import { filterPaletteCommands, type PaletteCommand } from "../../src/lib/command-palette";
import { currentGoalMonth } from "../../src/server/goals";
import { userAvatarUrl } from "../../src/server/avatars";

describe("Pass 12 i18n parity & localized error codes", () => {
  it("maintains strict EN/FR key parity for pass12 dictionary", () => {
    const enKeys = Object.keys(pass12En).sort();
    const frKeys = Object.keys(pass12Fr).sort();
    expect(frKeys).toEqual(enKeys);
    for (const key of enKeys as (keyof typeof pass12En)[]) {
      expect(pass12En[key].trim().length).toBeGreaterThan(0);
      expect(pass12Fr[key].trim().length).toBeGreaterThan(0);
    }
  });

  it("localizes all Pass 12 error codes in EN and FR", () => {
    const codes = [
      "AVATAR_TOO_LARGE",
      "INVALID_AVATAR_FORMAT",
      "BRAND_INQUIRIES_DISABLED",
      "INQUIRY_NOT_FOUND",
      "BROADCAST_NOT_FOUND",
      "BROADCAST_NOT_CANCELLABLE",
      "INVALID_SCHEDULE_TIME",
      "SHARE_LINK_NOT_FOUND",
      "GOAL_NOT_READY",
    ];
    for (const code of codes) {
      const en = errorMessage(code, "en");
      const fr = errorMessage(code, "fr");
      expect(en).not.toContain("could not complete this request");
      expect(fr).not.toContain("Impossible de terminer cette demande");
    }
  });
});

describe("Pass 12 editorial script angles (STORYTELLING | PROOF | QUICK_DEAL)", () => {
  it("generates distinct captions per angle while always keeping disclosure and tracked URL", () => {
    const angles: ScriptAngle[] = ["STORYTELLING", "PROOF", "QUICK_DEAL"];
    const captions = angles.map((angle) =>
      buildSocialPostTemplate({
        kind: "CAMPAIGN",
        locale: "fr",
        channel: "TIKTOK",
        angle,
        url: "https://ruvora.app/go/mira-deal",
        creatorHandle: "mira",
        campaignName: "Atelier Lumière",
        campaignDescription: "Lampes design rechargeables",
        promoCode: "MIRA15",
        discountLabel: "-15%",
      }),
    );

    expect(new Set(captions.map((c) => c.caption)).size).toBe(3);
    for (const out of captions) {
      expect(out.caption).toContain("https://ruvora.app/go/mira-deal");
      expect(out.caption).toContain("MIRA15");
      expect(out.disclosure.length).toBeGreaterThan(5);
      expect(out.caption).toContain(out.disclosure);
    }
  });
});

describe("Pass 12 live Open Graph social link preview builder", () => {
  it("builds clamped deterministic preview models across all 4 social networks", () => {
    const networks: SocialPreviewNetwork[] = ["X", "WHATSAPP", "LINKEDIN", "INSTAGRAM"];
    const longTitle = "A".repeat(120);
    const longDesc = "B".repeat(220);

    for (const network of networks) {
      const preview = buildSocialOgPreview({
        url: "https://ruvora.app/@mira",
        title: longTitle,
        description: longDesc,
        imageUrl: "/share-card/profile/mira?format=banner",
        network,
        siteName: "Ruvora",
      });
      expect(preview.domain).toContain("ruvora.app");
      expect(preview.title.length).toBeLessThanOrEqual(86);
      expect(preview.description.length).toBeLessThanOrEqual(141);
      if (network === "INSTAGRAM") expect(preview.aspect).toBe("9:16");
      if (network === "WHATSAPP") expect(preview.aspect).toBe("square");
    }
  });
});

describe("Pass 12 SEO Deals ItemList JSON-LD, Command Palette v2 & safety helpers", () => {
  it("builds valid Schema.org ItemList JSON-LD for /deals with XSS escaping", () => {
    const jsonLd = buildDealsItemListJsonLd({
      origin: "https://ruvora.app",
      items: [
        {
          code: "MIRA20",
          campaignName: "Atelier <script>alert(1)</script>",
          creatorHandle: "mira",
          campaignId: "camp_1",
        },
      ],
    });
    expect(jsonLd["@type"]).toBe("ItemList");
    expect(jsonLd.numberOfItems).toBe(1);
    const serialized = serializeJsonLd(jsonLd);
    expect(serialized).not.toContain("<script>");
    expect(serialized).not.toContain("budgetMinor");
  });

  it("filters Command Palette v2 items across pack, promo, subid and action sections", () => {
    const items: PaletteCommand[] = [
      {
        id: "pack-1",
        section: "pack",
        label: "Summer Kit",
        href: "/c/mira/summer-kit",
        keywords: ["pack", "collection"],
      },
      {
        id: "promo-1",
        section: "promo",
        label: "MIRA20",
        href: "/app/creator",
        copyValue: "MIRA20",
        keywords: ["promo", "code"],
      },
      {
        id: "subid-1",
        section: "subid",
        label: "#tiktok-hook1",
        href: "/app/promote?tab=stats",
        copyValue: "/go/abc",
        keywords: ["subid", "tiktok"],
      },
      {
        id: "action-1",
        section: "action",
        label: "Switch language",
        href: "#",
        actionId: "TOGGLE_LOCALE",
        keywords: ["langue", "fr", "en"],
      },
    ];
    expect(filterPaletteCommands(items, "MIRA20").map((c) => c.id)).toEqual(["promo-1"]);
    expect(filterPaletteCommands(items, "tiktok").map((c) => c.id)).toEqual(["subid-1"]);
    expect(filterPaletteCommands(items, "langue").map((c) => c.id)).toEqual(["action-1"]);
  });

  it("validates currentGoalMonth format and safe avatar URLs", () => {
    expect(currentGoalMonth(new Date("2026-12-03T12:00:00Z"))).toBe("2026-12");
    expect(userAvatarUrl("mira", "123e4567-e89b-12d3-a456-426614174000.webp")).toBe(
      "/api/avatars/mira?v=123e4567",
    );
    expect(userAvatarUrl("mira", "../etc/passwd")).toBeNull();
    expect(userAvatarUrl("mira", "evil.svg")).toBeNull();
    expect(userAvatarUrl(null, "123e4567.webp")).toBeNull();
  });
});
