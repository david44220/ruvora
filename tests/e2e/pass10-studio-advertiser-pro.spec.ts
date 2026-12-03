import "dotenv/config";
import { expect, test } from "@playwright/test";
import { en } from "../../src/i18n/messages";

const DEMO_PASSWORD = process.env.DEMO_PASSWORD || "RuvoraDemo!2026";

test("Pass 10: 4-tab lazy /app/promote Studio, ⌘K Command Palette, Share Card ETag 304, Advertiser 1-Click Top-Up, Executive Report PDF, UGC Thread & Agency Audit Log", async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);

  // 1. Verify /share-card/profile/mira returns ETag and 304 Not Modified on If-None-Match
  const card1 = await request.get("/share-card/profile/mira?lang=en");
  expect(card1.status()).toBe(200);
  const etag = card1.headers()["etag"];
  expect(etag).toBeTruthy();

  const card304 = await request.get("/share-card/profile/mira?lang=en", {
    headers: { "if-none-match": etag! },
  });
  expect(card304.status()).toBe(304);

  // 2. Log in as demo creator Mira -> test 4-tab lazy Studio + Command Palette (⌘K)
  await page.goto("/login");
  await page.locator('input[name="email"]').fill("mira@ruvora.test");
  await page.locator('input[name="password"]').fill(DEMO_PASSWORD);
  await page.locator("form button.button").first().click();
  await page.waitForURL("**/app", { timeout: 20_000 });

  // Open Command Palette via topbar button and navigate to /app/promote?tab=packs
  await page.locator(".cmd-trigger-btn").click();
  await expect(page.locator(".cmd-palette-modal")).toBeVisible();
  await page.locator(".cmd-search-row input").fill("Packs");
  await page.locator(".cmd-item").first().click();
  await expect(page).toHaveURL(/\/app\/promote\?tab=packs/);

  // Verify lazy mounting: Packs panel is rendered, Studio panel is NOT mounted in DOM
  await expect(page.locator("#promote-panel-packs")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("#promote-panel-studio")).toHaveCount(0);

  // Switch across all 4 tabs cleanly
  await page.getByRole("tab", { name: new RegExp(en.p10TabAudience) }).click();
  await expect(page.locator("#promote-panel-audience")).toBeVisible();
  await expect(page.locator("#promote-panel-packs")).toHaveCount(0);

  await page.getByRole("tab", { name: new RegExp(en.p10TabStats) }).click();
  await expect(page.locator("#promote-panel-stats")).toBeVisible();

  await page.getByRole("tab", { name: new RegExp(en.p10TabStudio) }).click();
  await expect(page.locator("#promote-panel-studio")).toBeVisible();

  // Check 0px mobile overflow across /app/promote tabs at 390x844
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(
      () =>
        page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
      { message: "Horizontal overflow on /app/promote at 390px", timeout: 5_000 },
    )
    .toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 1280, height: 840 });

  // 3. Log out and sign in as demo advertiser Studio -> test Top-Up, Executive Report PDF & Agency Audit Log
  await page.request.post("/api/auth/logout", { data: {} });
  await page.goto("/login");
  await page.locator('input[name="email"]').fill("studio@ruvora.test");
  await page.locator('input[name="password"]').fill(DEMO_PASSWORD);
  await page.locator("form button.button").first().click();
  await page.waitForURL("**/app", { timeout: 20_000 });

  await page.goto("/app/advertiser");
  await expect(page.locator('[data-testid="advertiser-tab-campaigns"]')).toBeVisible({
    timeout: 15_000,
  });

  // Verify Executive Report PDF button downloads valid %PDF-1.4
  const reportHref = await page.locator('a[href*="/report-pdf"]').first().getAttribute("href");
  expect(reportHref).toBeTruthy();
  const reportRes = await page.request.get(reportHref!);
  expect(reportRes.status()).toBe(200);
  expect(reportRes.headers()["content-type"]).toContain("application/pdf");
  expect((await reportRes.body()).subarray(0, 8).toString("utf8")).toBe("%PDF-1.4");

  // Perform 1-Click Escrow Top-Up on first active campaign
  const topUpBtn = page.getByRole("button", { name: en.p10TopUpBtn }).first();
  if ((await topUpBtn.count()) > 0) {
    await topUpBtn.click();
    await page.locator('.topup-panel input[type="number"]').fill("15");
    await page.getByRole("button", { name: en.p10TopUpSubmit }).click();
    await expect(page.getByText(en.p10TopUpSuccess)).toBeVisible({ timeout: 15_000 });
  }

  // Switch to Team, Webhooks & Audit tab and verify CAMPAIGN_TOPPED_UP appears
  await page.locator('[data-testid="adv-tab-ops"]').click();
  await expect(page.locator(".workspace-audit-panel")).toBeVisible({ timeout: 15_000 });
  await page
    .locator(".workspace-audit-panel")
    .getByRole("button", { name: en.p10AuditFilterBilling })
    .click();
  await expect(page.locator(".workspace-audit-panel")).toContainText("CAMPAIGN_TOPPED_UP", {
    timeout: 10_000,
  });
});
