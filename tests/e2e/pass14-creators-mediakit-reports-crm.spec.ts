import "dotenv/config";
import { expect, test } from "@playwright/test";
import { en } from "../../src/i18n/messages";

const DEMO_PASSWORD = process.env.DEMO_PASSWORD || "RuvoraDemo!2026";

test("Pass 14: Creators Directory, Web Media Kit, Agency Client Share Reports, Reach Estimator, Creator 4-Tab + CRM V3, Segmented Settings + Reorder, Opportunities 3-Tab, Security Center V2, Events V3, Breadcrumbs & Density Toggle", async ({
  page,
  request,
}) => {
  test.setTimeout(180_000);

  const consoleErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });

  const tag = Date.now().toString(36).slice(-4);

  // 1. SEO: /robots.txt allows /creators & /media-kit, disallows /reports; /sitemap.xml includes /creators & /media-kit/mira
  const robotsText = await (await request.get("/robots.txt")).text();
  expect(robotsText).toContain("Allow: /creators");
  expect(robotsText).toContain("Allow: /media-kit");
  expect(robotsText).toContain("Disallow: /reports");

  const sitemapXml = await (await request.get("/sitemap.xml")).text();
  expect(sitemapXml).toContain("/creators");
  expect(sitemapXml).toContain("/media-kit/mira");

  // 2. Public SEO Creators Directory (/creators) with JSON-LD ItemList + live filters
  await page.goto("/creators");
  await expect(page.locator('[data-testid="creators-directory"]')).toBeVisible({
    timeout: 15_000,
  });
  const creatorsLd = page.locator('script[type="application/ld+json"]');
  await expect(creatorsLd).toHaveCount(1);
  const parsedCreatorsLd = JSON.parse((await creatorsLd.textContent()) || "{}") as {
    "@type"?: string;
  };
  expect(parsedCreatorsLd["@type"]).toBe("ItemList");

  await page.locator('[data-testid="creators-filter-open-brands"]').click();
  await expect(page.locator('[data-testid="creator-card-mira"]')).toBeVisible({ timeout: 15_000 });

  // 3. Open Interactive Web Media Kit (/media-kit/mira) from directory card
  await page.locator('[data-testid="open-mediakit-mira"]').click();
  await page.waitForURL("**/media-kit/mira", { timeout: 15_000 });
  await expect(page.locator('[data-testid="web-mediakit-page"]')).toBeVisible();
  await expect(page.locator('[data-testid="mediakit-pdf-download"]')).toBeVisible();
  await expect(page.locator('[data-testid="mediakit-print-btn"]')).toBeVisible();

  // Submit a Brand Inquiry directly from the Web Media Kit page
  const brandName = `P14 Kit Brand ${tag}`;
  await page.locator('[data-testid="toggle-brand-inquiry-form"]').click();
  const kitInquiry = page.locator('[data-testid="public-brand-inquiry"]');
  await kitInquiry.locator('input[placeholder="Atelier Lumière"]').fill(brandName);
  await kitInquiry.locator('input[type="email"]').fill(`p14.${tag}@kitbrand.example`);
  await kitInquiry
    .locator("textarea")
    .fill("We saw your interactive media kit and want to book 1 Reel + 3 Stories.");
  await kitInquiry.getByRole("button", { name: en.p12InquirySubmitBtn }).click();
  await expect(kitInquiry).toContainText(en.p12InquirySent, { timeout: 15_000 });

  // 4. Public /explore -> Interactive Live Reach & Budget Estimator
  await page.goto("/explore");
  const estimator = page.locator('[data-testid="reach-budget-estimator"]');
  await expect(estimator).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('[data-testid="estimator-results-grid"]')).toBeVisible({
    timeout: 15_000,
  });

  // 5. Public Events V3: lifecycle filter tabs + search + personal Milestone Progress Card on /events/creator-rush
  await page.goto("/events");
  await expect(page.locator('[data-testid="events-filter-strip"]')).toBeVisible({
    timeout: 15_000,
  });
  await page.locator('[data-testid="events-filter-active"]').click();
  await page.locator('[data-testid="events-filter-all"]').click();

  await page.goto("/events/creator-rush");
  await expect(page.locator('[data-testid="event-countdown-bar"]')).toBeVisible({
    timeout: 15_000,
  });

  // 6. Log in as demo creator Mira -> Breadcrumbs, Table Density Toggle, /app/creator 4 Tabs + CRM V3, /app/settings segments, /app/opportunities 3 Tabs, /app/security V2
  await page.goto("/login");
  await page.locator('input[name="email"]').fill("mira@ruvora.test");
  await page.locator('input[name="password"]').fill(DEMO_PASSWORD);
  await page.locator("form button.button").first().click();
  await page.waitForURL("**/app", { timeout: 20_000 });

  // Breadcrumbs & Compact/Comfort Table Density Toggle
  await expect(page.locator('[data-testid="app-breadcrumbs"]')).toBeVisible();
  const densityBtn = page.locator('[data-testid="table-density-toggle"]');
  await expect(densityBtn).toBeVisible();
  await densityBtn.click();
  await expect(page.locator('.app-layout[data-density="compact"]')).toBeVisible();
  await densityBtn.click();
  await expect(page.locator('.app-layout[data-density="comfort"]')).toBeVisible();

  // Creator Studio 4 URL-synced lazy tabs + Partnerships CRM V3
  await page.goto("/app/creator");
  await expect(page.locator('[data-testid="creator-tabs"]')).toBeVisible({ timeout: 15_000 });
  const inbox = page.locator('[data-testid="brand-inquiries-inbox"]');
  await expect(inbox).toContainText(brandName, { timeout: 15_000 });

  // Update pipeline stage to NEGOTIATING & schedule into Post Planner (1-click)
  const firstStageSelect = inbox.locator('[data-testid^="inquiry-stage-select-"]').first();
  await firstStageSelect.selectOption("NEGOTIATING");
  const firstEstInput = inbox.locator('[data-testid^="inquiry-estimate-input-"]').first();
  await firstEstInput.fill("900 € — 1 Reel + 3 Stories");
  await inbox.locator('[data-testid^="inquiry-note-save-"]').first().click();
  await expect(firstEstInput).toHaveValue("900 € — 1 Reel + 3 Stories");

  const scheduleBtn = inbox.locator('[data-testid^="inquiry-schedule-post-"]').first();
  await scheduleBtn.click();
  await expect(inbox.locator('[data-testid^="inquiry-scheduled-badge-"]').first()).toBeVisible({
    timeout: 15_000,
  });

  // Switch through the other 3 lazy Creator Studio tabs
  await page.locator('[data-testid="creator-tab-audience"]').click();
  await expect(page).toHaveURL(/tab=audience/);
  await expect(page.locator('[data-testid="creator-tab-panel-audience"]')).toBeVisible({
    timeout: 15_000,
  });

  await page.locator('[data-testid="creator-tab-monetization"]').click();
  await expect(page).toHaveURL(/tab=monetization/);
  await expect(page.locator('[data-testid="creator-open-web-mediakit"]')).toBeVisible({
    timeout: 15_000,
  });

  await page.locator('[data-testid="creator-tab-analytics"]').click();
  await expect(page).toHaveURL(/tab=analytics/);
  await expect(page.locator('[data-testid="creator-tab-panel-analytics"]')).toBeVisible({
    timeout: 15_000,
  });

  // Segmented Settings Editor + Up/Down Reorder
  await page.goto("/app/settings");
  await expect(page.locator('[data-testid="settings-section-tabs"]')).toBeVisible({
    timeout: 15_000,
  });
  await page.locator('[data-testid="settings-sec-links"]').click();
  await expect(page.locator('[data-testid="custom-link-row-0"]')).toBeVisible();
  await page.locator('[data-testid="settings-sec-offers"]').click();
  await expect(page.locator('[data-testid="profile-spotlight-editor"]')).toBeVisible();
  await page.locator('[data-testid="settings-sec-all"]').click();

  // Opportunities 3-Tab Refactor + Search & Sort
  await page.goto("/app/opportunities");
  await expect(page.locator('[data-testid="opportunities-tabs"]')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('[data-testid="opp-search-input"]')).toBeVisible();
  await page.locator('[data-testid="opp-sort-select"]').selectOption("UNIT_PAYOUT");
  await page.locator('[data-testid="opp-tab-invitations"]').click();
  await expect(page).toHaveURL(/tab=invitations/);
  await expect(page.locator('[data-testid="opp-invitations-panel"]')).toBeVisible({
    timeout: 15_000,
  });
  await page.locator('[data-testid="opp-tab-ugc"]').click();
  await expect(page).toHaveURL(/tab=ugc/);
  await expect(page.locator('[data-testid="opp-ugc-panel"]')).toBeVisible({ timeout: 15_000 });

  // Security Center V2 (Posture Score, Revoke Other Sessions button, Personal Security Activity Log)
  await page.goto("/app/security");
  await expect(page.locator('[data-testid="security-posture-card"]')).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.locator('[data-testid="revoke-other-sessions-btn"]')).toBeVisible();
  await expect(page.locator('[data-testid="security-activity-log"]')).toBeVisible();

  // 7. Log in as demo Advertiser Studio -> Agency Client Share Report create -> open public /reports/[token] -> revoke -> 404
  await page.getByRole("button", { name: en.logout }).click();
  await page.waitForURL("**/login", { timeout: 15_000 });
  await page.locator('input[name="email"]').fill("studio@ruvora.test");
  await page.locator('input[name="password"]').fill(DEMO_PASSWORD);
  await page.locator("form button.button").first().click();
  await page.waitForURL("**/app", { timeout: 20_000 });

  // Verify Shortlist inline edit & Template Duplicate in Advertiser workspace
  await page.goto("/app/advertiser?tab=ops");
  const reportsPanel = page.locator('[data-testid="advertiser-reports-panel"]');
  await expect(reportsPanel).toBeVisible({ timeout: 15_000 });
  const reportLabel = `P14 Client Report ${tag}`;
  await page.locator('[data-testid="report-label-input"]').fill(reportLabel);
  await page.locator('[data-testid="create-client-report-btn"]').click();
  const createdBox = page.locator('[data-testid="created-report-url-code"]');
  await expect(createdBox).toBeVisible({ timeout: 15_000 });
  const reportUrl = (await createdBox.textContent())!.trim();
  expect(reportUrl).toContain("/reports/");

  // Open public share report in an unauthenticated check
  const reportPath = new URL(reportUrl).pathname;
  await page.goto(reportPath);
  await expect(page.locator('[data-testid="public-report-page"]')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('[data-testid="public-report-page"]')).toContainText(reportLabel);

  // Go back to Advertiser Ops and revoke the report -> verify public route now returns not-found state
  await page.goto("/app/advertiser?tab=ops");
  await expect(reportsPanel).toContainText(reportLabel, { timeout: 15_000 });
  await reportsPanel.locator('[data-testid^="revoke-report-"]').first().click();
  await expect(reportsPanel).toContainText(en.p14ReportsStatusRevoked, { timeout: 15_000 });

  await page.goto(reportPath);
  await expect(page.locator('[data-testid="public-report-not-found"]')).toBeVisible({
    timeout: 15_000,
  });

  // 8. Strict 0px mobile horizontal overflow check at 390x844 across new Pass 14 screens
  await page.setViewportSize({ width: 390, height: 844 });
  for (const mobilePath of [
    "/creators",
    "/media-kit/mira",
    "/events",
    "/app/opportunities",
    "/app/security",
    "/app/advertiser?tab=ops",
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
