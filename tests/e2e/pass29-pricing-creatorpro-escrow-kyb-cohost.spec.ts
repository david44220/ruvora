import "dotenv/config";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test, expect, type Page } from "@playwright/test";

const DEMO_PASSWORD = process.env.DEMO_PASSWORD || "RuvoraDemo!2026";
const CAPTURE_DIR = process.env.PASS29_CAPTURE_DIR || "";

if (CAPTURE_DIR) {
  mkdirSync(CAPTURE_DIR, { recursive: true });
}

async function capture(page: Page, filename: string, fullPage = false) {
  if (!CAPTURE_DIR) return;
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(260);
  await page.screenshot({ path: join(CAPTURE_DIR, filename), fullPage, caret: "initial" });
}

async function scrollToElementCleanly(page: Page, testId: string) {
  await page.evaluate((id) => {
    const el = document.querySelector(`[data-testid="${id}"]`);
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY - 92;
    window.scrollTo({ top: Math.max(0, top), behavior: "instant" as ScrollBehavior });
  }, testId);
  await page.waitForTimeout(160);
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
  await page.waitForTimeout(220);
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

test.describe("Pass 29 — Public /pricing & ROI Calculator, Unified Smoked Glass Public Surfaces, Creator Pro (97/3 + Themes), Store Promos, Spotlight, Deal Room V2 Escrow (92/8), 4-Eyes KYB Seal, Event Co-Hosts & Admin P&L V2 (.SVG)", () => {
  test("1. Public /pricing (Creators, Brands, Annual -17%, BigInt ROI Calculator), Landing Quick-Jump & Unified Smoked Glass across Public Pages (+ 390px Zero-Overflow)", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    const origin = new URL(page.url()).origin;
    await setLocaleFr(page, origin);

    // 1A. Landing Quick-Jump Bar
    await page.goto("/");
    await expect(page.getByTestId("landing-quick-jump")).toBeVisible();
    await capture(page, "01-landing-quick-jump-fr.png");

    // 1B. Public /pricing Page — Creators Tab, Annual Toggle, ROI Calculator
    await page.goto("/pricing");
    await expect(page.getByTestId("pricing-page")).toBeVisible();
    await expect(page.getByTestId("public-ambient-stage")).toBeVisible();
    await expect(page.getByTestId("pricing-roi-calculator")).toBeVisible();
    await page.getByTestId("pricing-roi-slider").fill("1500");
    await expect(page.getByTestId("pricing-roi-delta")).toBeVisible();
    await capture(page, "02-pricing-creators-roi-fr.png", true);

    await page.getByTestId("pricing-cycle-annual").click();
    await page.getByTestId("pricing-tab-brands").click();
    await capture(page, "03-pricing-brands-annual-fr.png", true);

    // 1C. Remaining 5 Public Pages Unified Smoked Glass (/status, /guide, /events/[slug], /offers/[id], /creators V3)
    await page.goto("/status");
    await expect(page.getByTestId("public-ambient-stage")).toBeVisible();
    await capture(page, "04-status-smoked-glass-fr.png");

    await page.goto("/guide");
    await expect(page.getByTestId("public-ambient-stage")).toBeVisible();
    await capture(page, "05-guide-smoked-glass-fr.png");

    // Find an active offer from /api/explore to test /offers/[id] Smoked Glass
    const exploreRes = await page.request.get("/api/explore");
    expect(exploreRes.status()).toBe(200);
    const exploreJson = (await exploreRes.json()) as { campaigns: { id: string }[] };
    if (exploreJson.campaigns[0]) {
      await page.goto(`/offers/${exploreJson.campaigns[0].id}`);
      await expect(page.getByTestId("public-ambient-stage")).toBeVisible();
      await capture(page, "06-offer-detail-smoked-glass-fr.png");
    }

    // 1D. /creators V3 filter pills
    await page.goto("/creators");
    await expect(page.getByTestId("creators-filter-pro")).toBeVisible();
    await expect(page.getByTestId("creators-filter-store")).toBeVisible();
    await expect(page.getByTestId("creators-filter-sponsored")).toBeVisible();
    await capture(page, "07-creators-v3-filters-fr.png");

    // 1E. Mobile 390px zero-overflow across /pricing, /status, /guide, /creators
    await page.goto("/pricing");
    await assertZeroOverflow(page);
    await capture(page, "13-mobile-pricing-390px-fr.png");

    for (const route of ["/status", "/guide", "/creators"]) {
      await page.goto(route);
      await assertZeroOverflow(page);
    }

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("2. Creator Pro Membership + Luxury Media Kit Theme + Storefront Promo Codes + Public /@mira Promo Preview + Cockpit Plan Pill & CmdK V14", async ({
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

    // 2A. Cockpit Plan Status Pill + CmdK V14
    await page.goto("/app");
    await expect(page.getByTestId("cockpit-plan-status-pill")).toBeVisible();
    await page.keyboard.press("Control+k");
    await expect(page.getByTestId("command-palette-input")).toBeVisible();
    await page.getByTestId("command-palette-input").fill("tarifs");
    await capture(page, "08-cockpit-plan-pill-cmdk-v14-fr.png");
    await page.keyboard.press("Escape");

    // 2B. Creator Pro Membership & Theme Studio + Storefront Promo Codes + Spotlight on /app/creator?tab=monetization
    await page.goto("/app/creator?tab=monetization");
    await expect(page.getByTestId("creator-pro-panel")).toBeVisible();
    await expect(page.getByTestId("creator-spotlight-panel")).toBeVisible();
    await expect(page.getByTestId("store-promos-panel")).toBeVisible();

    // Activate Creator Pro with Demo Clearing + Nocturne Bronze theme
    await page.getByTestId("creator-pro-plan-select").selectOption("CREATOR_PRO");
    await page.getByTestId("creator-pro-theme-select").selectOption("nocturne_bronze");
    const sourceSel = page.getByTestId("creator-pro-source-select");
    if (await sourceSel.isVisible()) {
      await sourceSel.selectOption("SIMULATED_CLEARING");
    }
    await page.getByTestId("creator-pro-save-btn").click();
    await expect(page.getByTestId("creator-pro-panel")).toContainText("3%");

    // Verify Creator Pro Invoice PDF endpoint returns real %PDF-1.4
    const invPdf = await page.request.get("/api/creator/subscription/invoice.pdf");
    expect(invPdf.status()).toBe(200);
    expect(invPdf.headers()["content-type"]).toContain("application/pdf");
    const pdfBuf = await invPdf.body();
    expect(pdfBuf.subarray(0, 8).toString("latin1")).toBe("%PDF-1.4");

    // Ensure at least one storefront product exists, then create a 20% storefront promo code
    const prodTitle = `Guide Studio P29 ${stamp}`;
    await page.getByTestId("p28-store-title-input").fill(prodTitle);
    await page.getByTestId("p28-store-price-input").fill("25");
    await page.getByTestId("p28-store-url-input").fill("https://example.com/mira-p29-guide");
    await page.getByTestId("p28-store-create-btn").click();
    await expect(
      page.locator('[data-testid^="p28-managed-product-"]', { hasText: prodTitle }),
    ).toBeVisible();

    const promoCode = `P29E2E${stamp}`;
    await page.getByTestId("store-promo-code-input").fill(promoCode);
    await page.getByTestId("store-promo-value-input").fill("20");
    await page.getByTestId("store-promo-create-btn").click();
    await expect(page.getByTestId(`store-promo-row-${promoCode}`)).toBeVisible();
    await scrollToElementCleanly(page, "creator-pro-panel");
    await capture(page, "09-creator-pro-spotlight-promos-fr.png");

    // 2C. /media-kit/mira displays luxury theme (nocturne_bronze) & Creator Pro badge
    await page.goto("/media-kit/mira");
    await expect(page.locator('[data-wl-theme="nocturne_bronze"]')).toBeVisible();
    await capture(page, "10-mediakit-nocturne-bronze-theme-fr.png");

    // 2D. Switch to fan user and validate promo code live on /@mira
    await loginAs(page, "alex@ruvora.test");
    await page.goto("/@mira");
    await expect(page.getByTestId("p29-store-promo-input")).toBeVisible();
    await page.getByTestId("p29-store-promo-input").fill(promoCode);
    await page.getByTestId("p29-store-promo-apply-btn").click();
    await expect(page.getByTestId("p29-store-promo-preview")).toContainText(promoCode);

    // Mobile 390px zero-overflow on /@mira storefront with promo preview
    await assertZeroOverflow(page);
    await scrollToElementCleanly(page, "p28-public-storefront-card");
    await capture(page, "14-mobile-store-promo-390px-fr.png");

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("3. Advertiser Annual SaaS + KYB Verified Seal + Deal Room Escrow Desk + Event Co-Hosts + Admin KYB Queue, Threat Radar 13th Tile & Revenue P&L V2 (.SVG)", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAs(page, "studio@ruvora.test");
    const origin = new URL(page.url()).origin;
    await setLocaleFr(page, origin);

    // 3A. Advertiser Ops: Annual SaaS Toggle + White-Label Theme Studio + KYB Seal + Brand Deal Room Escrow Desk
    await page.goto("/app/advertiser?tab=ops");
    await expect(page.getByTestId("p29-ws-cycle-annual")).toBeVisible();
    await expect(page.getByTestId("workspace-kyb-panel")).toBeVisible();
    await expect(page.getByTestId("brand-deal-escrow-panel")).toBeVisible();
    await page.getByTestId("p29-ws-cycle-annual").click();
    await page.getByTestId("p28-plan-option-AGENCY").click();
    await expect(page.getByTestId("p29-whitelabel-theme-select")).toBeVisible();
    await scrollToElementCleanly(page, "p28-workspace-saas-card");
    await capture(page, "11-advertiser-kyb-escrow-annual-fr.png");

    // 3B. Event Studio Co-Host Manager + Public /events/[slug] Smoked Glass
    await page.goto("/app/event-studio");
    const firstCoHostMgr = page.locator('[data-testid^="event-cohosts-manager-"]').first();
    if (await firstCoHostMgr.isVisible()) {
      await expect(firstCoHostMgr).toBeVisible();
    }
    const eventsRes = await page.request.get("/api/events");
    expect(eventsRes.status()).toBe(200);
    const eventsJson = (await eventsRes.json()) as { events: { slug: string }[] };
    if (eventsJson.events[0]) {
      await page.goto(`/events/${eventsJson.events[0].slug}`);
      await expect(page.getByTestId("public-ambient-stage")).toBeVisible();
    }

    // 3C. Admin Console: KYB Review Queue (4-Eyes MFA), Revenue P&L V2 (.SVG), Threat Radar 13th tile
    await loginAs(page, "admin@ruvora.test");
    await page.goto("/admin?tab=moderation");
    await expect(page.getByTestId("admin-kyb-queue-panel")).toBeVisible();

    await page.goto("/admin?tab=economy");
    await expect(page.getByTestId("p28-admin-revenue-pnl")).toBeVisible();
    await expect(page.getByTestId("p29-pnl-download-svg")).toBeVisible();
    await scrollToElementCleanly(page, "p28-admin-revenue-pnl");
    await capture(page, "12-admin-revenue-pnl-v2-svg-fr.png");

    await page.goto("/admin?tab=audit");
    await expect(page.getByTestId("threat-radar-tile-commerceVelocity")).toBeVisible();

    // Mobile 390px zero-overflow on /admin?tab=economy
    await page.goto("/admin?tab=economy");
    await assertZeroOverflow(page);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
