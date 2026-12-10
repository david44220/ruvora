import "dotenv/config";
import { expect, test } from "@playwright/test";
import { en } from "../../src/i18n/messages";

const DEMO_PASSWORD = process.env.DEMO_PASSWORD || "RuvoraDemo!2026";

test("Pass 17: Privacy Eye, 4-System Coding & XP Level Ring, Interactive Landing & OG Preview, Branded QR SVG/PNG, Role-Adaptive Mobile Nav, Monthly .ZIP Archive, Link Lifecycle & Unsaved Bar, Editorial Calendar V2, CRM V4, SSR URL-Synced Directories, Security V3 & Bio Token Audit", async ({
  page,
}) => {
  test.setTimeout(210_000);

  const consoleErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });

  // 1. Landing `/` Interactive ProfilePreview (Themes & Tabs)
  await page.goto("/");
  await expect(page.locator('[data-testid="landing-interactive-preview"]')).toBeVisible({
    timeout: 15_000,
  });
  await page.locator('[data-testid="landing-theme-champagne"]').click();
  await expect(page.locator('[data-testid="landing-interactive-preview"]')).toHaveClass(
    /theme-champagne/,
  );
  await page.locator('[data-testid="landing-preview-tab-packs"]').click();
  await page.locator('[data-testid="landing-preview-tab-events"]').click();
  await page.locator('[data-testid="landing-preview-tab-links"]').click();

  // 2. Public Directories SSR-Safe URL Filters & Shareable Search Links
  await page.goto("/deals?q=MIRA");
  await expect(page.locator('[data-testid="deals-search-input"]')).toHaveValue("MIRA", {
    timeout: 15_000,
  });
  await expect(page.locator('[data-testid="deals-copy-search-btn"]')).toBeVisible();

  await page.goto("/explore?objective=CONVERSION");
  await expect(page.locator('[data-testid="explore-copy-search-btn"]')).toBeVisible({
    timeout: 15_000,
  });

  await page.goto("/packs?verified=1");
  await expect(page.locator('[data-testid="packs-filter-verified"]')).toHaveClass(/is-active/, {
    timeout: 15_000,
  });
  await expect(page.locator('[data-testid="packs-copy-search-btn"]')).toBeVisible();

  await page.goto("/creators?verified=1");
  await expect(page.locator('[data-testid="creators-filter-verified"]')).toHaveClass(/is-active/, {
    timeout: 15_000,
  });
  await expect(page.locator('[data-testid="creators-copy-search-btn"]')).toBeVisible();

  // 3. Public Profile `/@mira` & `/media-kit/mira`: XP Level Ring & Branded QR .SVG / .PNG HD Modal
  await page.goto("/@mira");
  await expect(page.locator('[data-testid="xp-level-avatar-ring"]').first()).toBeVisible({
    timeout: 15_000,
  });
  await page.locator('[data-testid="open-share-qr-modal"]').first().click();
  await expect(page.locator('[data-testid="qr-download-svg-btn"]')).toBeVisible();
  await expect(page.locator('[data-testid="qr-download-png-btn"]')).toBeVisible();
  await page.keyboard.press("Escape");

  await page.goto("/media-kit/mira");
  await expect(page.locator('[data-testid="xp-level-avatar-ring"]')).toBeVisible({
    timeout: 15_000,
  });

  // 4. Creator Mira Journey: Privacy Eye, `[` Sidebar Shortcut, Active-Tab Breadcrumb, Monthly .ZIP,
  //    Settings OG Preview + Link Lifecycle + Sticky Unsaved Bar, Calendar V2, CRM V4, Security V3
  await page.goto("/login");
  await page.locator('input[name="email"]').fill("mira@ruvora.test");
  await page.locator('input[name="password"]').fill(DEMO_PASSWORD);
  await page.locator("form button.button").first().click();
  await page.waitForURL("**/app", { timeout: 20_000 });

  // 4-system KPI coding + Privacy Eye toggle
  await expect(page.locator(".stat-card.system-money").first()).toBeVisible({ timeout: 15_000 });
  await page.locator('[data-testid="privacy-eye-toggle"]').click();
  await expect(page.locator(".stat-card.system-money").first()).toContainText("•••");
  await page.locator('[data-testid="privacy-eye-toggle"]').click();
  await expect(page.locator(".stat-card.system-money").first()).not.toContainText("•••");

  // `[` Keyboard shortcut toggles desktop sidebar rail
  await page.locator("main").click();
  await page.keyboard.press("[");
  await expect(page.locator(".app-layout")).toHaveClass(/is-sidebar-collapsed/);
  await page.keyboard.press("[");
  await expect(page.locator(".app-layout")).not.toHaveClass(/is-sidebar-collapsed/);

  // Wallet Payouts tab: Contextual `?tab=` breadcrumb + 1-Click Monthly Accounting .ZIP Archive
  await page.goto("/app/wallet?tab=payouts");
  await expect(page.locator('[data-testid="breadcrumb-active-tab"]')).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.locator('[data-testid="monthly-accounting-zip-card"]')).toBeVisible();
  const period = new Date().toISOString().slice(0, 7);
  const creatorZipRes = await page.request.get(
    `/api/accounting/monthly-zip?period=${period}&scope=creator`,
  );
  expect(creatorZipRes.status()).toBe(200);
  expect(creatorZipRes.headers()["content-type"]).toContain("application/zip");
  expect(creatorZipRes.headers()["x-manifest-sha256"]).toMatch(/^[a-f0-9]{64}$/);
  const zipBuf = await creatorZipRes.body();
  expect(zipBuf[0]).toBe(0x50); // 'P'
  expect(zipBuf[1]).toBe(0x4b); // 'K'

  // Settings `/app/settings`: Social OG Card frame, Link Lifecycle Manager & Sticky Unsaved Changes Bar
  await page.goto("/app/settings");
  await expect(page.locator('[data-testid="preview-mode-og"]')).toBeVisible({ timeout: 15_000 });
  await page.locator('[data-testid="preview-mode-og"]').click();
  await expect(page.locator('[data-testid="preview-og-card-frame"]')).toBeVisible();

  await page.locator('[data-testid="settings-sec-links"]').click();
  await expect(page.locator('[data-testid="link-lifecycle-manager"]')).toBeVisible();

  await page.locator('[data-testid="settings-sec-identity"]').click();
  const bioArea = page.locator("textarea").first();
  const origBio = await bioArea.inputValue();
  await bioArea.fill(`${origBio} · Pass17`);
  await expect(page.locator('[data-testid="unsaved-profile-changes-bar"]')).toBeVisible();
  await page.locator('[data-testid="unsaved-discard-btn"]').click();
  await expect(page.locator('[data-testid="unsaved-profile-changes-bar"]')).toBeHidden();

  // Promote Audience tab: Editorial Calendar V2 (14-Day Agenda + Quick Schedule on Day Click)
  await page.goto("/app/promote?tab=audience");
  await expect(page.locator('[data-testid="unified-editorial-calendar"]')).toBeVisible({
    timeout: 15_000,
  });
  await page.locator('[data-testid="calendar-view-agenda"]').click();
  await expect(page.locator('[data-testid="calendar-agenda-view"]')).toBeVisible();
  await page.locator('[data-testid="calendar-view-grid"]').click();
  await page.locator('[data-testid^="calendar-quick-add-"]').first().click();
  await expect(page.locator('[data-testid="calendar-quick-form"]')).toBeVisible();
  await page
    .locator('[data-testid="calendar-quick-title-input"]')
    .fill("Pass 17 Quick Editorial Reel");
  await page.locator('[data-testid="calendar-quick-save-btn"]').click();
  await expect(page.locator('[data-testid="calendar-quick-form"]')).toBeHidden({ timeout: 10_000 });

  // Promote Stats tab: Sub-ID mode focus pills
  await page.goto("/app/promote?tab=stats");
  await expect(page.locator('[data-testid="subid-mode-bar"]')).toBeVisible({ timeout: 15_000 });
  await page.locator('[data-testid="subid-mode-batch"]').click();
  await expect(page.locator('[data-testid="batch-subid-form"]')).toBeVisible();
  await page.locator('[data-testid="subid-mode-all"]').click();

  // Creator CRM V4: Overdue filter pill, instant search & sort
  await page.goto("/app/creator?tab=inquiries");
  await expect(page.locator('[data-testid="brand-inquiries-inbox"]')).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.locator('[data-testid="inquiry-filter-overdue"]')).toBeVisible();
  await expect(page.locator('[data-testid="crm-search-input"]')).toBeVisible();
  await expect(page.locator('[data-testid="crm-sort-select"]')).toBeVisible();

  // Security Center V3: This device · Active badge & Personal Security Activity CSV/JSON exports
  await page.goto("/app/security");
  await expect(page.locator('[data-testid="security-this-device-badge"]')).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.locator('[data-testid="security-export-csv-btn"]')).toBeVisible();
  await expect(page.locator('[data-testid="security-export-json-btn"]')).toBeVisible();
  const secCsv = await page.request.get("/api/security/activity/export?format=csv");
  expect(secCsv.status()).toBe(200);
  expect(secCsv.headers()["x-content-sha256"]).toMatch(/^[a-f0-9]{64}$/);
  expect(await secCsv.text()).toContain("event_id,action,timestamp_utc");

  const secJson = await page.request.get("/api/security/activity/export?format=json");
  expect(secJson.status()).toBe(200);
  expect(secJson.headers()["content-type"]).toContain("application/json");

  // 5. Advertiser Journey (`studio@ruvora.test`): Ops Focus Sub-Views, Monthly .ZIP & Role-Adaptive Mobile Nav
  await page.getByRole("button", { name: en.logout }).click();
  await page.waitForURL("**/login", { timeout: 15_000 });
  await page.locator('input[name="email"]').fill("studio@ruvora.test");
  await page.locator('input[name="password"]').fill(DEMO_PASSWORD);
  await page.locator("form button.button").first().click();
  await page.waitForURL("**/app", { timeout: 20_000 });

  await page.goto("/app/advertiser?tab=ops");
  await expect(page.locator('[data-testid="advertiser-ops-focus-bar"]')).toBeVisible({
    timeout: 15_000,
  });
  await page.locator('[data-testid="adv-ops-focus-reports"]').click();
  await expect(page.locator('[data-testid="monthly-accounting-zip-card"]')).toBeVisible();
  const advZipRes = await page.request.get(
    `/api/accounting/monthly-zip?period=${period}&scope=advertiser`,
  );
  expect(advZipRes.status()).toBe(200);
  expect(advZipRes.headers()["content-type"]).toContain("application/zip");

  // Role-adaptive mobile bottom nav for Advertiser + More bottom sheet at 390x844
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/app");
  await expect(page.locator(".mobile-bottom-nav .mobile-tab")).toHaveCount(5);
  await expect(
    page.locator('.mobile-bottom-nav a.mobile-tab[href="/app/advertiser"]'),
  ).toBeVisible();
  await page.locator('[data-testid="mobile-nav-more-btn"]').click();
  await expect(page.locator('[data-testid="mobile-more-sheet"]')).toBeVisible();
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1440, height: 900 });

  // 6. Admin Journey (`admin@ruvora.test`): Audience Verification Snapshots (Bio Token Audit)
  await page.getByRole("button", { name: en.logout }).click();
  await page.waitForURL("**/login", { timeout: 15_000 });
  await page.locator('input[name="email"]').fill("admin@ruvora.test");
  await page.locator('input[name="password"]').fill(DEMO_PASSWORD);
  await page.locator("form button.button").first().click();
  await page.waitForURL("**/app", { timeout: 20_000 });

  await page.goto("/admin?tab=moderation");
  await expect(page.locator('[data-testid="admin-bio-verification-audit"]')).toBeVisible({
    timeout: 15_000,
  });

  // 7. Strict 0px horizontal overflow check at 390x844 mobile viewport
  await page.setViewportSize({ width: 390, height: 844 });
  for (const mobilePath of ["/", "/deals?q=MIRA", "/app/wallet?tab=payouts", "/app/security"]) {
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
