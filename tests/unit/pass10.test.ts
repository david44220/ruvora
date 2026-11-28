import { describe, expect, it } from "vitest";
import { pass10En, pass10Fr } from "../../src/i18n/pass10";
import { errorMessage } from "../../src/i18n/errors";
import {
  BUDGET_ALERT_THRESHOLDS,
  computeConsumedBudgetPct,
  computeNewlyCrossedThresholds,
  isPromoCodeRedeemable,
  recomputeNotifiedThresholdsAfterTopUp,
} from "../../src/lib/budget-alerts";
import { filterPaletteCommands, type PaletteCommand } from "../../src/lib/command-palette";

describe("Pass 10 i18n & error dictionary parity", () => {
  it("has strict EN/FR key parity with non-empty translations and matching placeholders", () => {
    const enKeys = Object.keys(pass10En).sort();
    const frKeys = Object.keys(pass10Fr).sort();
    expect(frKeys).toEqual(enKeys);
    for (const key of enKeys as (keyof typeof pass10En)[]) {
      expect(pass10En[key].trim().length, `empty EN key ${key}`).toBeGreaterThan(0);
      expect(pass10Fr[key].trim().length, `empty FR key ${key}`).toBeGreaterThan(0);
      const enVars = (pass10En[key].match(/\{[a-zA-Z0-9_]+\}/g) ?? []).sort();
      const frVars = (pass10Fr[key].match(/\{[a-zA-Z0-9_]+\}/g) ?? []).sort();
      expect(frVars, `placeholder mismatch on ${key}`).toEqual(enVars);
    }
  });

  it("localizes Pass 10 error codes in both EN and FR", () => {
    const codes = [
      "PROMO_CODE_EXPIRED",
      "PROMO_CODE_LIMIT_REACHED",
      "CAMPAIGN_TOP_UP_INVALID_STATE",
      "UGC_MESSAGE_FORBIDDEN",
    ];
    for (const code of codes) {
      const enMsg = errorMessage(code, "en");
      const frMsg = errorMessage(code, "fr");
      expect(enMsg).not.toBe(frMsg);
      expect(enMsg.length).toBeGreaterThan(15);
      expect(frMsg.length).toBeGreaterThan(15);
    }
  });
});

describe("Pass 10 exact bigint budget threshold alerts", () => {
  it("computes exact integer consumption percentage cleanly", () => {
    expect(BUDGET_ALERT_THRESHOLDS).toEqual([50, 80, 95]);
    expect(computeConsumedBudgetPct(10_000n, 10_000n)).toBe(0);
    expect(computeConsumedBudgetPct(10_000n, 5_000n)).toBe(50);
    expect(computeConsumedBudgetPct(10_000n, 2_000n)).toBe(80);
    expect(computeConsumedBudgetPct(10_000n, 500n)).toBe(95);
    expect(computeConsumedBudgetPct(10_000n, 0n)).toBe(100);
    expect(computeConsumedBudgetPct(0n, 0n)).toBe(100);
  });

  it("detects newly crossed thresholds without repeating already notified levels", () => {
    expect(computeNewlyCrossedThresholds(10_000n, 5_100n, [])).toEqual([]);
    expect(computeNewlyCrossedThresholds(10_000n, 5_000n, [])).toEqual([50]);
    expect(computeNewlyCrossedThresholds(10_000n, 1_500n, [50])).toEqual([80]);
    expect(computeNewlyCrossedThresholds(10_000n, 400n, [])).toEqual([50, 80, 95]);
    expect(computeNewlyCrossedThresholds(10_000n, 400n, [50, 80, 95])).toEqual([]);
  });

  it("re-arms thresholds after an additive escrow top-up lowers consumption ratio", () => {
    // Previously 90% consumed ([50, 80] notified): 1000n remaining out of 10000n.
    // Top up +10000n -> new budget 20000n, remaining 11000n -> 45% consumed -> both 50 and 80 cleared!
    expect(recomputeNotifiedThresholdsAfterTopUp(20_000n, 11_000n, [50, 80])).toEqual([]);
    // Smaller top up +2500n -> budget 12500n, remaining 3500n -> 72% consumed -> 50 kept, 80 re-armed!
    expect(recomputeNotifiedThresholdsAfterTopUp(12_500n, 3_500n, [50, 80])).toEqual([50]);
  });
});

describe("Pass 10 promo code redemption rules", () => {
  const now = new Date("2026-11-28T12:00:00.000Z");

  it("permits active unlimited codes with no expiry", () => {
    expect(
      isPromoCodeRedeemable({ active: true, usesCount: 4, maxUses: null, expiresAt: null }, now),
    ).toEqual({
      ok: true,
    });
  });

  it("rejects inactive codes", () => {
    expect(isPromoCodeRedeemable({ active: false, usesCount: 0, maxUses: 10 }, now)).toEqual({
      ok: false,
      code: "PROMO_CODE_INVALID",
    });
  });

  it("rejects expired promo codes at or past expiresAt", () => {
    expect(
      isPromoCodeRedeemable(
        { active: true, usesCount: 0, expiresAt: "2026-11-28T12:00:00.000Z" },
        now,
      ),
    ).toEqual({ ok: false, code: "PROMO_CODE_EXPIRED" });
    expect(
      isPromoCodeRedeemable(
        { active: true, usesCount: 0, expiresAt: "2026-11-28T12:00:01.000Z" },
        now,
      ),
    ).toEqual({ ok: true });
  });

  it("rejects promo codes that reached maxUses", () => {
    expect(isPromoCodeRedeemable({ active: true, usesCount: 5, maxUses: 5 }, now)).toEqual({
      ok: false,
      code: "PROMO_CODE_LIMIT_REACHED",
    });
    expect(isPromoCodeRedeemable({ active: true, usesCount: 4, maxUses: 5 }, now)).toEqual({
      ok: true,
    });
  });
});

describe("Pass 10 Command Palette search & ranking", () => {
  const sample: PaletteCommand[] = [
    {
      id: "sec",
      section: "nav",
      label: "Sécurité du compte",
      subtitle: "/app/security",
      href: "/app/security",
      keywords: ["mfa", "passkey", "rgpd"],
    },
    {
      id: "packs",
      section: "studio",
      label: "Promouvoir · Packs & Vitrine",
      subtitle: "/app/promote?tab=packs",
      href: "/app/promote?tab=packs",
      keywords: ["collection", "showcase"],
    },
    {
      id: "camp",
      section: "campaign",
      label: "Studio Lumière Drop",
      subtitle: "Promouvoir · CLICK",
      href: "/app/promote?campaign=c1",
      keywords: ["offre"],
    },
  ];

  it("matches accent-insensitively and ranks exact/prefix matches first", () => {
    expect(filterPaletteCommands(sample, "").length).toBe(3);
    expect(filterPaletteCommands(sample, "securite").map((c) => c.id)).toEqual(["sec"]);
    expect(filterPaletteCommands(sample, "lumiere").map((c) => c.id)).toEqual(["camp"]);
    expect(filterPaletteCommands(sample, "pack showcase").map((c) => c.id)).toEqual(["packs"]);
    expect(filterPaletteCommands(sample, "nonexistent-xyz")).toEqual([]);
  });
});
