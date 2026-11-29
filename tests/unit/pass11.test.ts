import { describe, expect, it } from "vitest";
import { pass11En, pass11Fr } from "../../src/i18n/pass11";
import { errorMessage } from "../../src/i18n/errors";
import {
  buildCollectionJsonLd,
  buildEventJsonLd,
  buildOfferJsonLd,
  buildProfileJsonLd,
  serializeJsonLd,
} from "../../src/lib/seo";
import { buildZipArchive, crc32 } from "../../src/lib/zip";
import { isShareSubId, normalizeShareSubId } from "../../src/lib/share-recovery";
import { buildEventSocialTemplate } from "../../src/lib/social-channels";
import { evaluateCampaignMatch } from "../../src/server/campaign-eligibility";

describe("Pass 11 i18n parity & error messages", () => {
  it("keeps strict EN/FR key parity for pass11 dictionary", () => {
    const enKeys = Object.keys(pass11En).sort();
    const frKeys = Object.keys(pass11Fr).sort();
    expect(frKeys).toEqual(enKeys);
    for (const key of enKeys as (keyof typeof pass11En)[]) {
      expect(pass11En[key].trim().length).toBeGreaterThan(0);
      expect(pass11Fr[key].trim().length).toBeGreaterThan(0);
    }
  });

  it("localizes Pass 11 error codes in both EN and FR", () => {
    const codes = [
      "AUDIENCE_BROADCAST_COOLDOWN",
      "NO_CONFIRMED_SUBSCRIBERS",
      "INVALID_SUB_ID",
      "MAIL_OUTBOX_NOT_FOUND",
      "MAIL_OUTBOX_NOT_RETRYABLE",
    ];
    for (const code of codes) {
      const en = errorMessage(code, "en");
      const fr = errorMessage(code, "fr");
      expect(en).not.toContain("could not complete this request");
      expect(fr).not.toContain("Impossible de terminer cette demande");
    }
  });
});

describe("Pass 11 SEO JSON-LD builders & XSS sanitization", () => {
  it("escapes HTML/script breakout characters safely", () => {
    const json = serializeJsonLd({
      name: '</script><script>alert("xss")</script>&test',
    });
    expect(json).not.toContain("<");
    expect(json).not.toContain(">");
    expect(json).not.toContain("&");
    expect(json).toContain("\\u003c/script\\u003e");
  });

  it("builds valid Schema.org JSON-LD payloads without private financial data", () => {
    const origin = "https://ruvora.app";
    const profile = buildProfileJsonLd({
      origin,
      handle: "mira",
      displayName: "Mira",
      bio: "Creator",
      category: "Lifestyle",
      sameAs: ["https://instagram.com/mira", "javascript:alert(1)"],
    });
    expect(profile["@type"]).toBe("ProfilePage");
    expect(profile.mainEntity.sameAs).toEqual(["https://instagram.com/mira"]);

    const offer = buildOfferJsonLd({
      origin,
      id: "camp_1",
      name: "Summer Gear",
      advertiserName: "Studio",
      objective: "CLICK",
    });
    expect(offer["@type"]).toBe("Offer");
    expect(JSON.stringify(offer)).not.toContain("budgetMinor");

    const collection = buildCollectionJsonLd({
      origin,
      handle: "mira",
      creatorName: "Mira",
      slug: "summer-picks",
      title: "Summer Picks",
      items: [{ name: "Offer 1", campaignId: "camp_1" }],
    });
    expect(collection["@type"]).toBe("CollectionPage");
    expect(collection.mainEntity.numberOfItems).toBe(1);

    const event = buildEventJsonLd({
      origin,
      slug: "creator-rush",
      title: "Creator Rush",
      startAt: "2026-11-01T00:00:00.000Z",
      endAt: "2026-12-01T00:00:00.000Z",
      state: "ACTIVE",
    });
    expect(event["@type"]).toBe("Event");
    expect(event.eventStatus).toBe("https://schema.org/EventScheduled");
  });
});

describe("Pass 11 zero-dependency PKZIP archive builder", () => {
  it("matches exact IEEE 802.3 CRC-32 standard test vector", () => {
    const bytes = new TextEncoder().encode("123456789");
    expect(crc32(bytes)).toBe(0xcbf43926);
  });

  it("produces a valid multi-entry PKZIP archive and sanitizes traversal names", () => {
    const zip = buildZipArchive([
      { name: "01-readme.txt", data: new TextEncoder().encode("Hello Ruvora") },
      { name: "../../evil/path.txt", data: new TextEncoder().encode("Safe") },
    ]);
    const dv = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    // Local file header magic PK\x03\x04
    expect(dv.getUint32(0, true)).toBe(0x04034b50);
    // End of central directory signature PK\x05\x06 at last 22 bytes
    expect(dv.getUint32(zip.length - 22, true)).toBe(0x06054b50);
    // Entry count = 2
    expect(dv.getUint16(zip.length - 12, true)).toBe(2);
    const asText = new TextDecoder("latin1").decode(zip);
    expect(asText).toContain("01-readme.txt");
    expect(asText).not.toContain("../");
    expect(asText).toContain("evil/path.txt");
  });
});

describe("Pass 11 Post-Tag (subId) validation, Event Social Template & Smart Match", () => {
  it("normalizes and validates post tags strictly", () => {
    expect(isShareSubId("tiktok-ep4")).toBe(true);
    expect(isShareSubId("story_lundi_01")).toBe(true);
    expect(isShareSubId("a")).toBe(false);
    expect(isShareSubId("BAD TAG!")).toBe(false);
    expect(normalizeShareSubId("  TikTok EP4! ")).toBe("tiktok-ep4");
    expect(normalizeShareSubId("!!!")).toBeNull();
  });

  it("builds honest EN/FR event social copy without promising income", () => {
    const fr = buildEventSocialTemplate({
      locale: "fr",
      title: "Creator Rush",
      description: "Challenge créateurs",
      url: "https://ruvora.app/go/abc123",
    });
    expect(fr.caption).toContain("Creator Rush");
    expect(fr.caption).toContain("aucun gain garanti");
    expect(fr.caption).toContain("#evenement");

    const en = buildEventSocialTemplate({
      locale: "en",
      title: "Creator Rush",
      url: "https://ruvora.app/go/abc123",
    });
    expect(en.caption).toContain("no guaranteed earnings");
  });

  it("evaluates transparent Smart Match score and reasons", () => {
    const res = evaluateCampaignMatch(
      {
        country: "FR",
        city: "Paris",
        category: "Lifestyle",
        followers: 1200,
        preferredLanguages: ["fr", "en"],
        socialLinks: [
          { platform: "Instagram", url: "https://instagram.com/mira", followers: 1200 },
        ],
        audienceStatus: "VERIFIED",
      },
      {
        allowedCountries: ["FR"],
        allowedCities: ["Paris"],
        allowedLanguages: ["fr"],
        allowedPlatforms: ["Instagram"],
        creatorCategories: ["Lifestyle"],
        minimumCreatorFollowers: 10,
        deliveryMode: "OPEN",
      },
      { budgetRemainingPct: 80, hasValidatedHistory: true },
    );
    expect(res.score).toBe(100);
    expect(res.reasons).toEqual([
      "MATCH_CATEGORY",
      "MATCH_COUNTRY",
      "MATCH_CITY",
      "MATCH_PLATFORM",
      "MATCH_LANGUAGE",
      "MATCH_VERIFIED_AUDIENCE",
      "MATCH_BUDGET_HEALTHY",
      "MATCH_CHANNEL_HISTORY",
    ]);
  });
});
