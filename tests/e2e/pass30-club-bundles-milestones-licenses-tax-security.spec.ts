import "dotenv/config";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test, expect, type Page } from "@playwright/test";

const DEMO_PASSWORD = process.env.DEMO_PASSWORD || "RuvoraDemo!2026";
const CAPTURE_DIR = process.env.PASS30_CAPTURE_DIR || "";

if (CAPTURE_DIR) {
  mkdirSync(CAPTURE_DIR, { recursive: true });
}

async function capture(page: Page, filename: string, fullPage = false) {
  if (!CAPTURE_DIR) return;
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(280);
  await page.screenshot({ path: join(CAPTURE_DIR, filename), fullPage, caret: "initial" });
}

async function scrollToElementCleanly(page: Page, testId: string) {
  await page.evaluate((id) => {
    const el = document.querySelector(`[data-testid="${id}"]`);
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY - 92;
    window.scrollTo({ top: Math.max(0, top), behavior: "instant" as ScrollBehavior });
  }, testId);
  await page.waitForTimeout(180);
}

async function setLocaleFr(page: Page, baseUrl: string) {
  await page.context().addCookies([
    {
      name: "ruvora_locale",
      value: "fr",
      url: baseUrl,
    },
  ]);
}

async function loginAs(page: Page, email: string) {
  await page.goto("/login");
  const origin = new URL(page.url()).origin;
  const res = await page.request.post("/api/auth/login", {
    headers: { origin },
    data: { email, password: DEMO_PASSWORD },
  });
  expect(res.status()).toBe(200);
}

async function assertZeroOverflow(page: Page, width = 390, height = 844) {
  await page.setViewportSize({ width, height });
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(320);
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  const diag = await page.evaluate(() => {
    const docW = document.documentElement.clientWidth;
    const scrollW = document.documentElement.scrollWidth;
    const culprits: string[] = [];
    if (scrollW > docW) {
      for (const el of document.querySelectorAll("*")) {
        const r = el.getBoundingClientRect();
        if (r.right > docW + 1) {
          culprits.push(
            `${el.tagName}.${typeof el.className === "string" ? el.className.slice(0, 40) : ""}[right=${Math.round(r.right)}]`,
          );
          if (culprits.length >= 6) break;
        }
      }
    }
    return { overflow: scrollW - docW, culprits };
  });
  expect(
    diag.overflow,
    `Mobile 390px overflow culprits: ${diag.culprits.join(", ")}`,
  ).toBeLessThanOrEqual(0);
}

test.describe("Pass 30 — Private Club, Storefront Bundles, Multi-Milestone Escrow, UGC Paid-Media Licenses, Booking Calendar, 4-Eyes Escrow Disputes, Annual Tax Center, PIN Media Kit, Deal Templates, Anti-Hijack Email, Bearer API Keys, Terms Ledger, Verifier V5 & Ambient Depth UX", () => {
  test("1. Creator Slide-Over Drawers (Private Club, Bundles, Booking Slots, PIN Media Kit) + Public /@mira, /media-kit PIN Gate & Floating Contextual Dock (+ 390px Mobile)", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    const stamp = Date.now().toString(36).slice(-4).toUpperCase();
    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAs(page, "mira@ruvora.test");
    const origin = new URL(page.url()).origin;
    await setLocaleFr(page, origin);

    // Ensure Mira has at least 2 active storefront products for assembling a Bundle
    const storeListRes = await page.request.get("/api/creator/store/products");
    expect(storeListRes.status()).toBe(200);
    const storeListJson = (await storeListRes.json()) as {
      products: { id: string; active: boolean }[];
    };
    const activeProds = (storeListJson.products ?? []).filter((p) => p.active);
    for (let i = activeProds.length; i < 2; i++) {
      const pRes = await page.request.post("/api/creator/store/products", {
        headers: { origin },
        data: {
          title: `Pack Studio P30 #${i + 1} ${stamp}`,
          description: "Template créateur haute précision.",
          kind: "DIGITAL_LINK",
          priceMinor: 2000 + i * 500,
          deliveryUrl: `https://example.com/mira-p30-${i + 1}`,
        },
      });
      expect(pRes.status()).toBe(201);
    }

    const clubPreRes = await page.request.get("/api/creator/club");
    const clubPreData = clubPreRes.ok()
      ? ((await clubPreRes.json()) as { tiers?: { isActive?: boolean }[] })
      : { tiers: [] };
    const activeClubCount = (clubPreData.tiers ?? []).filter((t) => t.isActive !== false).length;

    const bundlePreRes = await page.request.get("/api/creator/store/bundles");
    const bundlePreData = bundlePreRes.ok()
      ? ((await bundlePreRes.json()) as { bundles?: { isActive?: boolean }[] })
      : { bundles: [] };
    const activeBundlesCount = (bundlePreData.bundles ?? []).filter(
      (b) => b.isActive !== false,
    ).length;

    const slotPreRes = await page.request.get("/api/creator/booking-slots");
    const slotPreData = slotPreRes.ok()
      ? ((await slotPreRes.json()) as { slots?: { status?: string }[] })
      : { slots: [] };
    const openSlotsCount = (slotPreData.slots ?? []).filter((s) => s.status === "OPEN").length;

    // 1A. Navigate to Creator Studio Monetization tab
    await page.goto("/app/creator?tab=monetization");
    await expect(page.getByTestId("creator-club-manager-panel")).toBeVisible();
    await expect(page.getByTestId("creator-bundles-manager-panel")).toBeVisible();
    await expect(page.getByTestId("creator-booking-manager-panel")).toBeVisible();
    await expect(page.getByTestId("creator-mediakit-links-panel")).toBeVisible();

    // Open Slide-Over Glass Drawer to create a Private Club tier (only if under 3 active tiers)
    if (activeClubCount < 3) {
      await page.getByTestId("club-open-drawer-btn").click();
      await expect(page.getByTestId("club-create-drawer")).toBeVisible();
      await page.getByTestId("club-tier-name-input").fill(`Cercle Coulisses ${stamp}`);
      await page.getByTestId("club-tier-price-input").fill("12");
      await page
        .getByTestId("club-tier-perks-input")
        .fill("Pack Notion mensuel\nRessources coulisses\nAccès anticipé");
      await page.getByTestId("club-tier-url-input").fill("https://example.com/mira-club-vault");
      await page.getByTestId("club-tier-submit-btn").click();
      await expect(page.getByTestId("club-create-drawer")).toBeHidden();
    } else {
      await expect(page.locator('[data-testid^="club-tier-card-"]').first()).toBeVisible();
    }
    await scrollToElementCleanly(page, "creator-club-manager-panel");
    await capture(page, "01-creator-club-bundles-drawers-fr.png");

    // Create a Storefront Bundle via Slide-Over Drawer (if under 5 active bundles)
    if (activeBundlesCount < 5) {
      await page.getByTestId("bundle-open-drawer-btn").click();
      await expect(page.getByTestId("bundle-create-drawer")).toBeVisible();
      await page.getByTestId("bundle-title-input").fill(`Pack Complet P30 ${stamp}`);
      const checks = page.locator('[data-testid^="bundle-product-check-"]');
      await checks.nth(0).check();
      await checks.nth(1).check();
      await page.getByTestId("bundle-submit-btn").click();
      await expect(page.getByTestId("bundle-create-drawer")).toBeHidden();
    } else {
      await expect(page.locator('[data-testid^="bundle-card-"]').first()).toBeVisible();
    }

    // Create a Sponsorship Booking Slot via Slide-Over Drawer (if under 18 open slots)
    if (openSlotsCount < 18) {
      await page.getByTestId("booking-open-drawer-btn").click();
      await expect(page.getByTestId("booking-create-drawer")).toBeVisible();
      await page.getByTestId("booking-month-input").fill("2027-06");
      await page.getByTestId("booking-label-input").fill(`Semaine 2 · ${stamp}`);
      await page.getByTestId("booking-format-input").fill("Intégration YouTube 60 s + Story");
      await page.getByTestId("booking-submit-btn").click();
      await expect(page.getByTestId("booking-create-drawer")).toBeHidden();
    } else {
      await expect(page.locator('[data-testid^="booking-slot-row-"]').first()).toBeVisible();
    }

    // Create a Confidential 7-Day Media Kit Link with 6-digit PIN 482910
    await page.getByTestId("mediakit-link-open-drawer-btn").click();
    await expect(page.getByTestId("mediakit-link-create-drawer")).toBeVisible();
    await page.getByTestId("mediakit-link-label-input").fill(`Maison Solenne ${stamp}`);
    await page.getByTestId("mediakit-link-pin-input").fill("482910");
    await page.getByTestId("mediakit-link-submit-btn").click();
    await expect(page.getByTestId("mediakit-link-reveal")).toBeVisible();
    const revealedMediaKitUrl =
      (await page.getByTestId("mediakit-link-reveal").locator("code").textContent())?.trim() || "";
    expect(revealedMediaKitUrl).toContain("/media-kit/mira?access=");

    await scrollToElementCleanly(page, "creator-booking-manager-panel");
    await capture(page, "02-creator-booking-mediakit-links-fr.png");

    // 1B. Switch to fan user (Alex) and inspect Public /@mira (Club + Bundles + Booking + Floating Dock)
    await loginAs(page, "alex@ruvora.test");
    await page.goto("/@mira");
    await expect(page.getByTestId("profile-floating-dock")).toBeVisible();
    await expect(page.getByTestId("public-creator-club-section")).toBeVisible();
    await expect(page.getByTestId("public-store-bundles-section")).toBeVisible();
    await expect(page.getByTestId("public-booking-calendar-section")).toBeVisible();
    await scrollToElementCleanly(page, "public-creator-club-section");
    await capture(page, "03-public-profile-club-bundles-dock-fr.png");

    // 1C. Visit Confidential Media Kit Link with PIN Gate -> unlock with 482910
    const mkUrlObj = new URL(revealedMediaKitUrl);
    await page.goto(mkUrlObj.pathname + mkUrlObj.search);
    await expect(page.getByTestId("mediakit-confidential-pin-gate")).toBeVisible();
    await page.getByTestId("mediakit-pin-input").fill("482910");
    await page.getByTestId("mediakit-pin-unlock-btn").click();
    await expect(page.getByTestId("mediakit-confidential-unlocked")).toBeVisible();
    await capture(page, "04-mediakit-confidential-pin-unlocked-fr.png");

    // 1D. Check /pricing Floating Contextual Dock
    await page.goto("/pricing");
    await expect(page.getByTestId("pricing-floating-dock")).toBeVisible();

    // 1E. Mobile 390px zero-overflow across /@mira and /pricing
    await page.goto("/@mira");
    await assertZeroOverflow(page);
    await scrollToElementCleanly(page, "public-creator-club-section");
    await capture(page, "13-mobile-profile-club-dock-390px-fr.png");

    await page.goto("/pricing");
    await assertZeroOverflow(page);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("2. Ambient Depth Control + Alt+G Background Peek + CmdK V15 (@tax) + Wallet Tax & Annual Summary Tab + Verifier V5 Audit Mode (25 Schemas)", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAs(page, "mira@ruvora.test");
    const origin = new URL(page.url()).origin;
    await setLocaleFr(page, origin);

    // 2A. Open Display & Ambience popover -> verify Ambient Depth (Subtle / Cinema / Gallery)
    await page.goto("/app");
    await page.getByTestId("p27-display-menu-trigger").click();
    await expect(page.getByTestId("p30-ambient-depth-selector")).toBeVisible();
    await page.getByTestId("p30-depth-gallery").click();
    await expect(page.locator("html")).toHaveAttribute("data-ambient-depth", "gallery");
    await capture(page, "05-ambient-depth-popover-fr.png");

    // 2B. Trigger Alt+G Background Artwork Peek -> verify exit pill -> Escape exits
    await page.keyboard.press("Alt+g");
    await expect(page.locator("html")).toHaveAttribute("data-bg-peek", "true");
    await expect(page.getByTestId("p30-bg-peek-exit-btn")).toBeVisible();
    await capture(page, "06-ambient-bg-peek-altg-fr.png");
    await page.keyboard.press("Escape");
    await expect(page.locator("html")).toHaveAttribute("data-bg-peek", "false");

    // 2C. Open Command Palette Cmd+K V15 -> search @tax -> verify Pass 30 Tax command (not profile jump)
    await page.keyboard.press("Control+k");
    await expect(page.getByTestId("command-palette-dialog")).toBeVisible();
    await page.getByTestId("command-palette-input").fill("@tax");
    await expect(page.getByTestId("command-palette-dialog")).toContainText("/app/wallet?tab=tax");
    await capture(page, "07-cmdk-v15-tax-club-fr.png");
    await page.keyboard.press("Enter");
    await page.waitForURL("**/app/wallet?tab=tax");

    // 2D. Verify Wallet Tax & Annual Summary Tab + JSON/PDF/ZIP endpoints
    await expect(page.getByTestId("wallet-tab-tax")).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("wallet-tax-summary-panel")).toBeVisible();
    await expect(page.getByTestId("tax-download-json")).toBeVisible();
    await expect(page.getByTestId("tax-download-pdf")).toBeVisible();
    await expect(page.getByTestId("tax-download-zip")).toBeVisible();
    await capture(page, "08-wallet-tax-summary-center-fr.png");

    const currentYear = new Date().getUTCFullYear();
    const taxJsonRes = await page.request.get(`/api/wallet/tax-summary.json?year=${currentYear}`);
    expect(taxJsonRes.status()).toBe(200);
    const taxJsonText = await taxJsonRes.text();

    const taxPdfRes = await page.request.get(`/api/wallet/tax-summary.pdf?year=${currentYear}`);
    expect(taxPdfRes.status()).toBe(200);
    expect((await taxPdfRes.body()).subarray(0, 8).toString("latin1")).toBe("%PDF-1.4");

    // 2E. Verify signed Annual Tax Summary JSON offline in /verify-receipt V5 Audit Mode (25 schemas)
    await page.goto("/verify-receipt");
    await expect(page.getByTestId("verifier-v5-schemas-badge")).toBeVisible();
    await page.getByTestId("p24-verify-tab-paste").click();
    await page.getByTestId("p24-verify-paste-textarea").fill(taxJsonText);
    await page.getByTestId("p24-verify-paste-btn").click();
    await expect(page.getByTestId("sha256-annual-tax-v1-ok")).toBeVisible();
    await expect(page.getByTestId("ed25519-verify-badge")).toHaveAttribute(
      "data-status",
      "VERIFIED",
    );
    await expect(page.getByTestId("verifier-export-audit-json-btn")).toBeVisible();
    await capture(page, "09-verify-receipt-v5-tax-audit-fr.png");

    // 2F. Mobile 390px zero-overflow on /app/wallet?tab=tax & /verify-receipt
    await page.goto("/app/wallet?tab=tax");
    await assertZeroOverflow(page);
    await capture(page, "14-mobile-wallet-tax-390px-fr.png");

    await page.goto("/verify-receipt");
    await assertZeroOverflow(page);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("3. Advertiser UGC Licenses & Bearer API Keys + Security Anti-Hijack Email & Terms Ledger + Admin 4-Eyes Escrow Disputes, 14-Tile Threat Radar & 12-Origin P&L", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    const stamp = Date.now().toString(36).slice(-4).toUpperCase();
    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAs(page, "studio@ruvora.test");
    const origin = new URL(page.url()).origin;
    await setLocaleFr(page, origin);

    // Ensure studio workspace has ample dev balance for UGC usage license settlement
    await page.request.post("/api/advertiser/topup", {
      headers: { origin },
      data: { amountMinor: 100000, reference: `P30-TOPUP-${stamp}` },
    });

    // 3A. Advertiser Ops: Purchase UGC Paid-Media Usage Rights License via Slide-Over Drawer
    await page.goto("/app/advertiser?tab=ops");
    await expect(page.getByTestId("ugc-licenses-panel-brand")).toBeVisible();
    await page.getByTestId("ugc-license-open-drawer-btn").click();
    await expect(page.getByTestId("ugc-license-create-drawer")).toBeVisible();
    await page.getByTestId("ugc-license-handle-input").fill("mira");
    await page.getByTestId("ugc-license-title-input").fill(`UGC Hook Campagne ${stamp}`);
    await page
      .getByTestId("ugc-license-url-input")
      .fill("https://example.com/ugc/mira-master-9x16");
    await page.getByTestId("ugc-license-price-input").fill("150");
    await page.getByTestId("ugc-license-submit-btn").click();
    await expect(page.getByTestId("ugc-license-create-drawer")).toBeHidden();
    await expect(page.locator('[data-testid^="ugc-license-card-"]').first()).toBeVisible();

    // 3B. Generate Scoped Workspace Read-Only REST API Key via Slide-Over Drawer & verify Bearer-only enforcement
    await page.getByTestId("apikey-open-drawer-btn").click();
    await expect(page.getByTestId("apikey-create-drawer")).toBeVisible();
    await page.getByTestId("apikey-label-input").fill(`BI Pipeline ${stamp}`);
    await page.getByTestId("apikey-submit-btn").click();
    await expect(page.getByTestId("apikey-secret-reveal")).toBeVisible();
    const secretKey =
      (await page.getByTestId("apikey-secret-reveal").locator("code").textContent())?.trim() || "";
    expect(secretKey.startsWith("ruv_ak_")).toBe(true);

    // Bearer header succeeds (200) while query-string ?key= is strictly rejected (400)
    const okApiRes = await page.request.get("/api/v1/workspace/data", {
      headers: { Authorization: `Bearer ${secretKey}` },
    });
    expect(okApiRes.status()).toBe(200);
    const badQueryRes = await page.request.get(
      `/api/v1/workspace/data?key=${encodeURIComponent(secretKey)}`,
    );
    expect(badQueryRes.status()).toBe(400);

    await scrollToElementCleanly(page, "ugc-licenses-panel-brand");
    await capture(page, "10-advertiser-ugc-licenses-apikeys-fr.png");

    // 3C. Security Center: Anti-Hijack Email Change & Commercial Terms Consent Ledger
    await loginAs(page, "mira@ruvora.test");
    await page.goto("/app/security");
    await expect(page.getByTestId("security-email-change-panel")).toBeVisible();
    await expect(page.getByTestId("security-terms-ledger-panel")).toBeVisible();
    await scrollToElementCleanly(page, "security-email-change-panel");
    await capture(page, "11-security-email-change-terms-ledger-fr.png");

    // Mobile 390px zero-overflow on /app/security
    await assertZeroOverflow(page);
    await capture(page, "15-mobile-security-v30-390px-fr.png");

    // 3D. Admin Console: 4-Eyes Deal Escrow Disputes Queue, 14th Threat Radar Tile (apiKeyAnomalies) & 12-Origin P&L
    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAs(page, "admin@ruvora.test");
    await page.goto("/admin?tab=moderation");
    await expect(page.getByTestId("admin-escrow-disputes-panel")).toBeVisible();

    await page.goto("/admin?tab=audit");
    await expect(page.getByTestId("threat-radar-tile-apiKeyAnomalies")).toBeVisible();
    await scrollToElementCleanly(page, "admin-threat-radar-panel");
    await capture(page, "12-admin-disputes-threat-radar-14-fr.png");

    await page.goto("/admin?tab=economy");
    await expect(page.getByTestId("p28-admin-revenue-pnl")).toBeVisible();
    await expect(page.getByTestId("p28-admin-revenue-pnl")).toContainText("UGC_USAGE_LICENSE_FEE");

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
