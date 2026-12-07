import "dotenv/config";
import { expect, test } from "@playwright/test";
import { en } from "../../src/i18n/messages";

const DEMO_PASSWORD = process.env.DEMO_PASSWORD || "RuvoraDemo!2026";

test("Pass 15: /economy Trust Center, /packs Directory, Multi-Creator Comparator, CRM Proposal PDF, Event Studio 3-Tab, Referrals/Activity V3, Onboarding Checklist & Handle Check, Saved Filters, Advertiser Cohorts, Admin Audit CSV & 0px Mobile", async ({
  page,
  request,
}) => {
  test.setTimeout(180_000);

  const consoleErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });

  const tag = Date.now().toString(36).slice(-4);

  // 1. SEO: /robots.txt & /sitemap.xml expose /economy and /packs
  const robotsText = await (await request.get("/robots.txt")).text();
  expect(robotsText).toContain("Allow: /economy");
  expect(robotsText).toContain("Allow: /packs");

  const sitemapXml = await (await request.get("/sitemap.xml")).text();
  expect(sitemapXml).toContain("/economy");
  expect(sitemapXml).toContain("/packs");

  // 2. Public Economy Trust Center (/economy) with FAQPage JSON-LD, live ledger badge & interactive simulator
  await page.goto("/economy");
  await expect(page.locator('[data-testid="economy-trust-page"]')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('[data-testid="economy-ledger-badge"]')).toContainText(
    en.p15EconomyLedgerBalanced,
  );
  const econLd = JSON.parse(
    (await page.locator('script[type="application/ld+json"]').textContent()) || "{}",
  ) as { "@type"?: string };
  expect(econLd["@type"]).toBe("FAQPage");
  await page.locator('[data-testid="economy-sim-pool-input"]').fill("2000");
  await expect(page.locator('[data-testid="economy-pedagogical-simulator"]')).toContainText("800");

  // 3. Public Packs Directory (/packs) with CollectionPage JSON-LD
  await page.goto("/packs");
  await expect(page.locator('[data-testid="packs-directory"]')).toBeVisible({ timeout: 15_000 });
  const packsLd = JSON.parse(
    (await page.locator('script[type="application/ld+json"]').textContent()) || "{}",
  ) as { "@type"?: string };
  expect(packsLd["@type"]).toBe("CollectionPage");

  // 4. Multi-Creator Side-by-Side Comparator on /creators
  await page.goto("/creators");
  await expect(page.locator('[data-testid="creators-directory"]')).toBeVisible({ timeout: 15_000 });
  const compareBtns = page.locator('[data-testid^="compare-creator-"]');
  const btnCount = await compareBtns.count();
  expect(btnCount).toBeGreaterThanOrEqual(2);
  await compareBtns.nth(0).click();
  await compareBtns.nth(1).click();
  await expect(page.locator('[data-testid="creator-compare-tray"]')).toBeVisible();
  await page.locator('[data-testid="open-creator-compare-modal"]').click();
  await expect(page.locator('[data-testid="creator-compare-modal"]')).toBeVisible();
  await page.keyboard.press("Escape").catch(() => {});

  // 5. Public Profile /@mira V3 — Native Share button visible
  await page.goto("/@mira");
  await expect(page.locator('[data-testid="public-native-share-btn"]')).toBeVisible({
    timeout: 15_000,
  });

  // 6. Log in as Mira -> Checklist, SSE dot, Saved Opportunity Filters, CRM Proposal PDF, Referrals/Activity V3, Wallet Print, Live Handle Check
  await page.goto("/login");
  await page.locator('input[name="email"]').fill("mira@ruvora.test");
  await page.locator('input[name="password"]').fill(DEMO_PASSWORD);
  await page.locator("form button.button").first().click();
  await page.waitForURL("**/app", { timeout: 20_000 });

  await expect(page.locator('[data-testid="onboarding-checklist-card"]')).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.locator('[data-testid="sse-status-dot"]')).toBeVisible();

  // Saved Opportunity Filter CRUD on /app/opportunities
  await page.goto("/app/opportunities");
  await expect(page.locator('[data-testid="saved-opportunity-filters"]')).toBeVisible({
    timeout: 15_000,
  });
  const filterName = `P15 Filter ${tag}`;
  await page.locator('[data-testid="saved-filter-name-input"]').fill(filterName);
  await page.locator('[data-testid="save-opportunity-filter-btn"]').click();
  await expect(page.locator('[data-testid="saved-opportunity-filters"]')).toContainText(
    filterName,
    { timeout: 15_000 },
  );
  // Delete the newly created filter to keep demo workspace tidy
  await page
    .locator('[data-testid="saved-opportunity-filters"] [data-testid^="delete-saved-filter-"]')
    .first()
    .click();

  // Creator Studio CRM V3 -> verify Proposal PDF binary %PDF-1.4 if an inquiry exists
  await page.goto("/app/creator");
  const pdfLink = page.locator('[data-testid^="inquiry-proposal-pdf-"]').first();
  if (await pdfLink.isVisible().catch(() => false)) {
    const href = await pdfLink.getAttribute("href");
    expect(href).toContain("/proposal-pdf");
    const pdfRes = await page.request.get(href!);
    expect(pdfRes.status()).toBe(200);
    expect(pdfRes.headers()["content-type"]).toContain("application/pdf");
    const body = await pdfRes.body();
    expect(body.subarray(0, 8).toString("utf8")).toBe("%PDF-1.4");
  }

  // Referrals V3 visual funnel + CSV export
  await page.goto("/app/referrals");
  await expect(page.locator('[data-testid="referrals-visual-funnel"]')).toBeVisible({
    timeout: 15_000,
  });
  const refCsvRes = await page.request.get("/api/referrals/export?range=30d");
  expect(refCsvRes.status()).toBe(200);
  expect(await refCsvRes.text()).toContain("referral_id,invitee_handle");

  // Activity V2 controls + CSV export
  await page.goto("/app/activity");
  await expect(page.locator('[data-testid="activity-overview-controls"]')).toBeVisible({
    timeout: 15_000,
  });
  const actCsvRes = await page.request.get("/api/activity/export?range=all");
  expect(actCsvRes.status()).toBe(200);
  expect(await actCsvRes.text()).toContain("activity_id,campaign");

  // Wallet Print button
  await page.goto("/app/wallet");
  await expect(page.locator('[data-testid="wallet-print-btn"]')).toBeVisible({ timeout: 15_000 });

  // Settings live handle availability indicator
  await page.goto("/app/settings");
  await expect(page.locator('[data-testid="handle-live-status"]')).toBeVisible({ timeout: 15_000 });
  await page.waitForLoadState("networkidle");

  // 7. Log in as Advertiser Studio -> Event Studio 3-tab refactor & Standalone Simulator + Advertiser Analytics V3 Cohorts
  await page.getByRole("button", { name: en.logout }).click();
  await page.waitForURL("**/login", { timeout: 15_000 });
  await page.locator('input[name="email"]').fill("studio@ruvora.test");
  await page.locator('input[name="password"]').fill(DEMO_PASSWORD);
  await page.locator("form button.button").first().click();
  await page.waitForURL("**/app", { timeout: 20_000 });

  await page.goto("/app/event-studio");
  await expect(page.locator('[data-testid="event-studio-tabs"]')).toBeVisible({ timeout: 15_000 });
  await page.locator('[data-testid="event-tab-simulator"]').click();
  await expect(page).toHaveURL(/tab=simulator/);
  await expect(page.locator('[data-testid="event-standalone-simulator"]')).toBeVisible();

  await page.goto("/app/advertiser?tab=analytics");
  await expect(page.locator('[data-testid="advertiser-cohorts-panel"]')).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.locator('[data-testid="advertiser-analytics-print-btn"]')).toBeVisible();
  await page.waitForLoadState("networkidle");

  // 8. Log in as Admin -> Audit CSV export + Ops Queue Observability
  await page.getByRole("button", { name: en.logout }).click();
  await page.waitForURL("**/login", { timeout: 15_000 });
  await page.locator('input[name="email"]').fill("admin@ruvora.test");
  await page.locator('input[name="password"]').fill(DEMO_PASSWORD);
  await page.locator("form button.button").first().click();
  await page.waitForURL("**/app", { timeout: 20_000 });

  await page.goto("/admin?tab=ops");
  await expect(page.locator('[data-testid="admin-ops-queue-observability"]')).toBeVisible({
    timeout: 15_000,
  });

  await page.goto("/admin?tab=audit");
  await expect(page.locator('[data-testid="admin-audit-export-csv"]')).toBeVisible({
    timeout: 15_000,
  });
  const auditCsvRes = await page.request.get("/api/admin/audit/export");
  expect(auditCsvRes.status()).toBe(200);
  expect(await auditCsvRes.text()).toContain("audit_id,created_at,action");

  // 9. Strict 0px mobile horizontal overflow check at 390x844
  await page.setViewportSize({ width: 390, height: 844 });
  for (const mobilePath of [
    "/economy",
    "/packs",
    "/creators",
    "/app/event-studio",
    "/app/referrals",
    "/app/activity",
  ]) {
    await page.goto(mobilePath);
    await page.waitForLoadState("networkidle");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow, `Mobile horizontal overflow on ${mobilePath}`).toBeLessThanOrEqual(0);
  }

  expect(consoleErrors, `Unexpected browser console errors: ${consoleErrors.join(" | ")}`).toEqual(
    [],
  );
});
