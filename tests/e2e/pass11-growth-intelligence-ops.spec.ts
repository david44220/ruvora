import "dotenv/config";
import { expect, test } from "@playwright/test";
import { en } from "../../src/i18n/messages";

const DEMO_PASSWORD = process.env.DEMO_PASSWORD || "RuvoraDemo!2026";

test("Pass 11: SEO (robots/sitemap/JSON-LD), Embed Widgets, Media Kit ZIP, Event Kit, Audience Drop Preview, Post-Tag subId, Smart Match, Grouped Sidebar & Admin Ops Health", async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);

  // 1. Public SEO endpoints (/robots.txt, /sitemap.xml) & JSON-LD on /@mira
  const robotsRes = await request.get("/robots.txt");
  expect(robotsRes.status()).toBe(200);
  const robotsText = await robotsRes.text();
  expect(robotsText).toContain("Disallow: /admin");
  expect(robotsText).toContain("Sitemap:");

  const sitemapRes = await request.get("/sitemap.xml");
  expect(sitemapRes.status()).toBe(200);
  const sitemapXml = await sitemapRes.text();
  expect(sitemapXml).toContain("/@mira");
  expect(sitemapXml).toContain("/explore");

  const consoleErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  await page.goto("/@mira");
  const jsonLdScript = page.locator('script[type="application/ld+json"]');
  await expect(jsonLdScript).toHaveCount(1);
  const jsonLd = JSON.parse((await jsonLdScript.textContent()) || "{}") as { "@type"?: string };
  expect(jsonLd["@type"]).toBe("ProfilePage");

  // 2. Log in as demo creator Mira -> verify 4 grouped sidebar sections + Smart Match + Studio Pass 11 features
  await page.goto("/login");
  await page.locator('input[name="email"]').fill("mira@ruvora.test");
  await page.locator('input[name="password"]').fill(DEMO_PASSWORD);
  await page.locator("form button.button").first().click();
  await page.waitForURL("**/app", { timeout: 20_000 });

  // Verify grouped sidebar labels exist
  await expect(page.locator(".sidebar-group-label")).toHaveCount(4);
  await expect(page.locator(".sidebar")).toContainText(en.p11NavGroupCore);
  await expect(page.locator(".sidebar")).toContainText(en.p11NavGroupPromote);
  await expect(page.locator(".sidebar")).toContainText(en.p11NavGroupAccount);

  // Visit /app/opportunities and verify Smart Match badge
  await page.goto("/app/opportunities");
  await expect(page.locator(".smart-match-strip").first()).toBeVisible({ timeout: 15_000 });
  await expect(page.locator(".smart-match-strip").first()).toContainText(en.p11SmartMatchLabel);

  // Visit /app/promote (Studio code-split tab)
  await page.goto("/app/promote");
  await expect(page.locator("#promote-panel-studio")).toBeVisible({ timeout: 20_000 });

  // Select first active campaign target to verify Smart Match strip, Offer Embed & 1-Click Media Kit ZIP
  const targetSelect = page.locator(`select[aria-label="${en.p6TargetLabel}"]`);
  const campaignOptionValue = await targetSelect
    .locator('option[value^="CAMPAIGN:"]')
    .first()
    .getAttribute("value");
  expect(campaignOptionValue).toBeTruthy();
  const campaignId = campaignOptionValue!.replace("CAMPAIGN:", "");
  await targetSelect.selectOption(campaignOptionValue!);

  await expect(page.locator("#promote-panel-studio .smart-match-strip")).toBeVisible();
  const zipHref = await page
    .locator('a[href*="/api/promote/media-kit-zip"]')
    .first()
    .getAttribute("href");
  expect(zipHref).toBeTruthy();

  // Verify 1-click Media Kit ZIP returns HTTP 200 application/zip with PK\x03\x04 signature
  const zipRes = await page.request.get(zipHref!);
  expect(zipRes.status()).toBe(200);
  expect(zipRes.headers()["content-type"]).toContain("application/zip");
  const zipBuf = await zipRes.body();
  expect(zipBuf.subarray(0, 4).toString("latin1")).toBe("PK\x03\x04");
  expect(zipBuf.length).toBeGreaterThan(2000);

  // Verify Embed Offer widget route renders cleanly without X-Frame-Options: DENY
  const embedOfferRes = await request.get(`/embed/offer/mira/${encodeURIComponent(campaignId)}`);
  expect(embedOfferRes.status()).toBe(200);
  expect(embedOfferRes.headers()["x-frame-options"]).toBeUndefined();
  expect(embedOfferRes.headers()["content-security-policy"]).toContain("frame-ancestors *");

  // Verify Sponsored Event Social Promotion Kit panel is mounted in Studio
  await expect(page.locator(".promote-event-kit")).toBeVisible();

  // Switch to Audience tab -> dry-run preview an Audience Drop
  await page.getByRole("tab", { name: new RegExp(en.p10TabAudience) }).click();
  await expect(page.locator(".audience-broadcast-panel")).toBeVisible({ timeout: 15_000 });
  await page.locator(".audience-broadcast-panel input").first().fill("Pass 11 Drop Preview");
  await page
    .locator(".audience-broadcast-panel textarea")
    .first()
    .fill("Testing our Pass 11 double opt-in audience drop dry run preview.");
  await page.getByRole("button", { name: en.p11BroadcastPreviewBtn }).click();
  await expect(page.locator(".broadcast-preview-box")).toBeVisible({ timeout: 10_000 });
  await expect(page.locator(".broadcast-preview-box")).toContainText("Pass 11 Drop Preview");

  // Switch to Stats tab -> create a Post-Tag (subId) link and verify it in the subId performance table
  await page.getByRole("tab", { name: new RegExp(en.p10TabStats) }).click();
  await expect(page.locator(".subid-builder-panel")).toBeVisible({ timeout: 15_000 });
  const tagName = `tiktok-p11-${Date.now().toString(36).slice(-4)}`;
  await page.locator(".subid-builder-panel input[pattern]").fill(tagName);
  await page.getByRole("button", { name: en.p11SubIdCreateBtn }).click();
  await expect(page.locator(".subid-builder-panel")).toContainText(tagName, { timeout: 15_000 });

  // Verify 0px mobile horizontal overflow on /app/promote?tab=stats at 390x844
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(
      () =>
        page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
      { message: "Horizontal overflow on /app/promote?tab=stats at 390px", timeout: 5_000 },
    )
    .toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 1280, height: 840 });

  // 3. Log in as demo admin -> verify Admin Ops Health Center + Live Balanced Ledger Check
  await page.request.post("/api/auth/logout", { data: {} });
  await page.goto("/login");
  await page.locator('input[name="email"]').fill("admin@ruvora.test");
  await page.locator('input[name="password"]').fill(DEMO_PASSWORD);
  await page.locator("form button.button").first().click();
  await page.waitForURL("**/app", { timeout: 20_000 });

  await page.goto("/admin?tab=ops");
  await expect(page.locator(".admin-ops-health-panel")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator(".admin-ops-health-panel")).toContainText(en.p11OpsLedgerBalanced, {
    timeout: 15_000,
  });

  expect(consoleErrors, `Unexpected browser console errors: ${consoleErrors.join(" | ")}`).toEqual(
    [],
  );
});
