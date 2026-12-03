import "dotenv/config";
import { expect, test } from "@playwright/test";
import { en } from "../../src/i18n/messages";

const DEMO_PASSWORD = process.env.DEMO_PASSWORD || "RuvoraDemo!2026";

test("Pass 12: Live Landing Showcase, /deals SEO Directory, Public Profile Tabs/QR/Brand Inquiry, Cockpit & Goals, Studio V2 (3 Angles, OG Preview, Batch subId, Drops V2, Live Embed), Advertiser 4-Tab Split & Command Palette v2", async ({
  page,
  request,
}) => {
  test.setTimeout(150_000);

  const consoleErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });

  // 1. SEO: /robots.txt & /sitemap.xml include /deals
  const robotsText = await (await request.get("/robots.txt")).text();
  expect(robotsText).toContain("Allow: /deals");
  const sitemapXml = await (await request.get("/sitemap.xml")).text();
  expect(sitemapXml).toContain("/deals");

  // 2. Landing Live SSR Showcase on /
  await page.goto("/");
  await expect(page.locator('[data-testid="landing-live-showcase"]')).toBeVisible({
    timeout: 15_000,
  });

  // 3. Public Deals & Promo Codes Directory (/deals) with JSON-LD ItemList
  await page.goto("/deals");
  const dealsJsonLd = page.locator('script[type="application/ld+json"]');
  await expect(dealsJsonLd).toHaveCount(1);
  const parsedDealsLd = JSON.parse((await dealsJsonLd.textContent()) || "{}") as {
    "@type"?: string;
  };
  expect(parsedDealsLd["@type"]).toBe("ItemList");

  // 4. Public Profile /@mira: filter tabs, Share & QR modal, Brand Collaboration Inquiry
  await page.goto("/@mira");
  await expect(page.locator('[data-testid="public-profile-tabs"]')).toBeVisible({
    timeout: 15_000,
  });
  await page
    .locator('[data-testid="public-profile-tabs"]')
    .getByRole("tab", { name: en.p12ProfileTabOffers })
    .click();
  await page
    .locator('[data-testid="public-profile-tabs"]')
    .getByRole("tab", { name: en.p12ProfileTabAll })
    .click();

  // Open Share & QR Modal -> verify SVG QR -> close with ESC
  await page.locator('[data-testid="open-share-qr-modal"]').click();
  await expect(page.locator(".share-qr-frame svg")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".share-qr-modal")).toHaveCount(0);

  // Submit Brand Partnership Inquiry on /@mira
  const inquiryBrand = `E2E Brand ${Date.now().toString(36).slice(-4)}`;
  await page.locator('[data-testid="toggle-brand-inquiry-form"]').click();
  const inquirySection = page.locator('[data-testid="public-brand-inquiry"]');
  await inquirySection.locator('input[placeholder="Atelier Lumière"]').fill(inquiryBrand);
  await inquirySection.locator('input[type="email"]').fill("partnerships@e2ebrand.example");
  await inquirySection
    .locator("textarea")
    .fill("We want to co-create 2 vertical Reels showcasing our sustainable gadget.");
  await inquirySection.getByRole("button", { name: en.p12InquirySubmitBtn }).click();
  await expect(inquirySection).toContainText(en.p12InquirySent, { timeout: 15_000 });

  // 5. Log in as demo creator Mira -> Overview Cockpit, Goals, Creator Inbox, Settings Avatar/OG, Promote V2, Cmd+K v2
  await page.goto("/login");
  await page.locator('input[name="email"]').fill("mira@ruvora.test");
  await page.locator('input[name="password"]').fill(DEMO_PASSWORD);
  await page.locator("form button.button").first().click();
  await page.waitForURL("**/app", { timeout: 20_000 });

  // Overview Cockpit: checklist, 14-day sparklines, monthly goals card
  await expect(page.locator('[data-testid="overview-cockpit"]')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('[data-testid="creator-goals-card"]')).toBeVisible();
  await expect(page.locator(".sparkline-svg")).toHaveCount(3);

  // Creator Studio: Brand Inquiries Inbox shows submitted inquiry
  await page.goto("/app/creator");
  const inbox = page.locator('[data-testid="brand-inquiries-inbox"]');
  await expect(inbox).toBeVisible({ timeout: 15_000 });
  await expect(inbox).toContainText(inquiryBrand, { timeout: 15_000 });

  // Settings: Avatar uploader + Live Social OG Preview card
  await page.goto("/app/settings");
  await expect(page.locator('[data-testid="profile-avatar-uploader"]')).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.locator('[data-testid="social-og-preview"]')).toBeVisible();

  // Promote Studio V2: 3 editorial angles + live Offer Embed preview + OG preview
  await page.goto("/app/promote?tab=studio");
  await expect(page.locator('[data-testid="script-angle-pills"]')).toBeVisible({ timeout: 20_000 });
  const captionArea = page.locator("#promote-caption-text");
  const storytellingText = await captionArea.inputValue();
  await page.locator('[data-testid="angle-proof"]').click();
  const proofText = await captionArea.inputValue();
  await page.locator('[data-testid="angle-quick_deal"]').click();
  const dealText = await captionArea.inputValue();
  expect(new Set([storytellingText, proofText, dealText]).size).toBe(3);

  // Select first campaign to test Live Offer Embed iframe preview
  const targetSelect = page.locator(`select[aria-label="${en.p6TargetLabel}"]`);
  const campOption = await targetSelect
    .locator('option[value^="CAMPAIGN:"]')
    .first()
    .getAttribute("value");
  if (campOption) {
    await targetSelect.selectOption(campOption);
    await page.locator('[data-testid="toggle-offer-embed-preview"]').click();
    await expect(page.locator('[data-testid="offer-embed-live-preview"] iframe')).toBeVisible();
  }

  // Promote Audience tab: Goals card + Self-Test Drop button
  await page.getByRole("tab", { name: new RegExp(en.p10TabAudience) }).click();
  await expect(page.locator('[data-testid="audience-drops-v2"]')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('[data-testid="broadcast-test-self-btn"]')).toBeVisible();

  // Promote Stats tab: Batch subId generator + CSV export endpoint
  await page.getByRole("tab", { name: new RegExp(en.p10TabStats) }).click();
  await expect(page.locator('[data-testid="batch-subid-form"]')).toBeVisible({ timeout: 15_000 });
  const batchSuffix = Date.now().toString(36).slice(-4);
  await page
    .locator('[data-testid="batch-subid-form"] input')
    .fill(`p12-a-${batchSuffix}, p12-b-${batchSuffix}`);
  await page
    .locator('[data-testid="batch-subid-form"]')
    .getByRole("button", { name: en.p12SubIdBatchBtn })
    .click();
  await expect(page.locator('[data-testid="subid-v2-panel"]')).toContainText(
    `p12-a-${batchSuffix}`,
    {
      timeout: 15_000,
    },
  );
  const csvRes = await page.request.get("/api/promote/subid-export");
  expect(csvRes.status()).toBe(200);
  expect(csvRes.headers()["content-type"]).toContain("text/csv");
  expect(await csvRes.text()).toContain(`p12-a-${batchSuffix}`);

  // Command Palette v2: search /deals quick link
  await page.locator(".cmd-trigger-btn").click();
  await expect(page.locator(".cmd-palette-modal")).toBeVisible();
  await page.locator(".cmd-search-row input").fill("Deals");
  await expect(page.locator(".cmd-results")).toContainText(en.p12CmdActionOpenDeals);
  await page.keyboard.press("Escape");

  // 6. Log in as demo advertiser Studio -> verify 4 URL-synced lazy tabs on /app/advertiser
  await page.request.post("/api/auth/logout", { data: {} });
  await page.goto("/login");
  await page.locator('input[name="email"]').fill("studio@ruvora.test");
  await page.locator('input[name="password"]').fill(DEMO_PASSWORD);
  await page.locator("form button.button").first().click();
  await page.waitForURL("**/app", { timeout: 20_000 });

  await page.goto("/app/advertiser");
  await expect(page.locator('[data-testid="advertiser-tabs"]')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('[data-testid="advertiser-tab-campaigns"]')).toBeVisible();

  await page.locator('[data-testid="adv-tab-creators"]').click();
  await expect(page).toHaveURL(/tab=creators/);
  await expect(page.locator('[data-testid="advertiser-tab-creators"]')).toBeVisible({
    timeout: 15_000,
  });

  await page.locator('[data-testid="adv-tab-analytics"]').click();
  await expect(page).toHaveURL(/tab=analytics/);
  await expect(page.locator('[data-testid="advertiser-tab-analytics"]')).toBeVisible({
    timeout: 15_000,
  });

  await page.locator('[data-testid="adv-tab-ops"]').click();
  await expect(page).toHaveURL(/tab=ops/);
  await expect(page.locator('[data-testid="advertiser-tab-ops"]')).toBeVisible({ timeout: 15_000 });

  // 7. Strict 0px mobile overflow audit at 390x844 across Pass 12 screens
  await page.setViewportSize({ width: 390, height: 844 });
  for (const mobilePath of ["/deals", "/@mira", "/app", "/app/advertiser"]) {
    await page.goto(mobilePath);
    await expect
      .poll(
        () =>
          page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ),
        { message: `Horizontal overflow on ${mobilePath} at 390px`, timeout: 8_000 },
      )
      .toBeLessThanOrEqual(0);
  }

  expect(consoleErrors).toEqual([]);
});
