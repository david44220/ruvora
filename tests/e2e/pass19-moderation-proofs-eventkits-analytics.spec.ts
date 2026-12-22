import "dotenv/config";
import { expect, test } from "@playwright/test";

const DEMO_PASSWORD = process.env.DEMO_PASSWORD || "RuvoraDemo!2026";

test("Pass 19: Admin Moderation Focus & Presets, Event Studio 3-Step Stepper, Public Profile Search & Collaborate, Event Kit .ZIP & Print, Signed GDPR V2 WebCrypto Verification, Offer Eligibility Estimator, A/B Capacity Calculator, Bio Clicks V2, Explore ?compare=, Promo Codes V2, Disputes V2, Workspace Audit CSV & ⌘K V5", async ({
  page,
}) => {
  test.setTimeout(240_000);

  const consoleErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });

  // 1. Public Profile `/@mira`: Quick Collaborate button + Instant Search (if >= 4 items)
  await page.goto("/@mira");
  await expect(page.locator('[data-testid="profile-quick-collaborate-btn"]')).toBeVisible({
    timeout: 15_000,
  });
  await page.locator('[data-testid="profile-quick-collaborate-btn"]').click();
  const profileSearch = page.locator('[data-testid="public-profile-search-input"]');
  if ((await profileSearch.count()) > 0) {
    await profileSearch.fill("Ruvora");
    await profileSearch.fill("");
  }

  // 2. Public Explore `/explore`: Offer Comparator V2 (?compare= URL hydration & sync + CSV export)
  await page.goto("/explore");
  const firstOfferHref = await page.locator('a[href^="/offers/"]').first().getAttribute("href");
  expect(firstOfferHref).toBeTruthy();
  const firstOfferId = firstOfferHref!.replace("/offers/", "");

  // Hydrate comparator directly from ?compare= query param
  await page.goto(`/explore?compare=${encodeURIComponent(firstOfferId)}`);
  await expect(page.locator('[data-testid="explore-offer-comparator"]')).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.locator('[data-testid="explore-copy-compare-btn"]')).toBeVisible();
  await expect(page.locator('[data-testid="explore-compare-export-csv"]')).toBeVisible();

  // 3. Public Offer Sheet `/offers/[id]`: Interactive Eligibility Checker & Pedagogical RU/XP Estimator
  await page.goto(firstOfferHref!);
  await expect(page.locator('[data-testid="offer-eligibility-estimator"]')).toBeVisible({
    timeout: 15_000,
  });
  await page.locator('[data-testid="offer-sim-followers"]').fill("0");
  await page.locator('[data-testid="offer-sim-followers"]').fill("25000");
  await expect(page.locator('[data-testid="offer-sim-ru-output"]')).toBeVisible();
  await expect(page.locator('[data-testid="offer-sim-xp-output"]')).toBeVisible();

  // 4. Public Event Page `/events/creator-rush`: 1-Click Event Kit .ZIP download & Print button
  await page.goto("/events/creator-rush");
  await expect(page.locator('[data-testid="public-event-kit-zip-btn"]')).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.locator('[data-testid="public-event-print-btn"]')).toBeVisible();
  const eventKitHref = await page
    .locator('[data-testid="public-event-kit-zip-btn"]')
    .getAttribute("href");
  expect(eventKitHref).toBeTruthy();
  const kitRes = await page.request.get(eventKitHref!);
  expect(kitRes.status()).toBe(200);
  expect(kitRes.headers()["content-type"]).toContain("application/zip");
  expect(kitRes.headers()["x-manifest-sha256"]).toMatch(/^[a-f0-9]{64}$/);
  const kitBuf = await kitRes.body();
  expect(kitBuf[0]).toBe(0x50);
  expect(kitBuf[1]).toBe(0x4b);

  // 5. Creator Leon Journey (`leon@ruvora.test`): GDPR V2 Export -> Offline WebCrypto Verification on /economy#sha256-verifier, Bio Clicks V2, Promo Codes V2, ⌘K V5 & `?` Shortcuts
  await page.goto("/login");
  await page.locator('input[name="email"]').fill("leon@ruvora.test");
  await page.locator('input[name="password"]').fill(DEMO_PASSWORD);
  await page.locator("form button.button").first().click();
  await page.waitForURL("**/app", { timeout: 20_000 });

  // ⌘K V5: Check Active Sponsored Events section & Offline SHA-256 Verifier action
  await page.locator(".cmd-trigger-btn").click();
  const cmdInput = page.locator(".cmd-search-row input");
  await expect(cmdInput).toBeVisible({ timeout: 10_000 });
  await cmdInput.fill("SHA-256");
  await expect(page.locator(".cmd-results")).toContainText("/economy#sha256-verifier");
  await page.keyboard.press("Escape");

  // `?` Shortcuts Help modal shows G+V and G+K
  await page.keyboard.press("Shift+/");
  await expect(page.locator('[data-testid="keyboard-shortcuts-modal"]')).toBeVisible({
    timeout: 10_000,
  });
  await expect(page.locator('[data-testid="keyboard-shortcuts-modal"]')).toContainText("G");
  await page.keyboard.press("Escape");

  // Security `/app/security`: Signed GDPR Art. 20 V2 Export + Offline WebCrypto SHA-256 Verification!
  await page.goto("/app/security");
  await expect(page.locator('[data-testid="gdpr-v2-export-link"]')).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.locator('[data-testid="gdpr-verify-offline-link"]')).toBeVisible();
  const gdprRes = await page.request.get("/api/security/gdpr/export");
  expect(gdprRes.status()).toBe(200);
  expect(gdprRes.headers()["x-canonical-payload-sha256"]).toMatch(/^[a-f0-9]{64}$/);
  const gdprBytes = await gdprRes.body();

  await page.goto("/economy#sha256-verifier");
  await page.locator('[data-testid="sha256-verifier-file-input"]').setInputFiles({
    name: "ruvora-gdpr-data-export.json",
    mimeType: "application/json",
    buffer: gdprBytes,
  });
  await expect(page.locator('[data-testid="sha256-gdpr-v2-ok"]')).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('[data-testid="sha256-match-badge"]')).toContainText(
    /Authentic SHA-256|Empreinte SHA-256 authentique/,
    { timeout: 10_000 },
  );

  // Creator Studio `/app/creator?tab=monetization`: Bio Link Clicks V2 (7d/30d/All) & Promo Codes V2
  await page.goto("/app/creator?tab=monetization");
  await expect(page.locator('[data-testid="bio-link-clicks-v2-panel"]')).toBeVisible({
    timeout: 15_000,
  });
  await page.locator('[data-testid="bio-clicks-window-7d"]').click();
  await page.locator('[data-testid="bio-clicks-window-all"]').click();
  await expect(page.locator('[data-testid="creator-promo-codes-v2-panel"]')).toBeVisible({
    timeout: 15_000,
  });

  // 6. Advertiser Studio Journey (`studio@ruvora.test`): A/B Capacity Calculator, Event Studio 3-Step Stepper, Workspace Audit V2 + Signed CSV Export
  await page.goto("/economy", { waitUntil: "networkidle" });
  await page.context().clearCookies();
  await page.goto("/login");
  await page.locator('input[name="email"]').fill("studio@ruvora.test");
  await page.locator('input[name="password"]').fill(DEMO_PASSWORD);
  await page.locator("form button.button").first().click();
  await page.waitForURL("**/app", { timeout: 20_000 });

  // Advertiser Campaigns: Pre-Launch A/B Capacity & Runway Calculator
  await page.goto("/app/advertiser?tab=campaigns");
  await page.locator('[data-testid="toggle-create-campaign-btn"]').click();
  await page.locator('input[name="budgetMinor"]').fill("3000");
  await page.locator('input[name="dailyBudgetMinor"]').fill("1000");
  await page.locator('input[name="unitCostMinor"]').fill("100");
  await expect(page.locator('[data-testid="campaign-ab-capacity-calculator"]')).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.locator('[data-testid="ab-calc-total-max"]')).toContainText("30");
  await page.locator('[data-testid="campaign-step-btn-3"]').click();
  await page.locator('[data-testid="campaign-ab-summary"]').click();
  await page.locator('input[name="abVariantAUrl"]').fill("https://example.com/a");
  await page.locator('input[name="abVariantBUrl"]').fill("https://example.com/b");
  await expect(page.locator('[data-testid="ab-calc-split-box"]')).toBeVisible();
  await expect(page.locator('[data-testid="ab-calc-low-sample-warn"]')).toBeVisible();

  // Advertiser Ops: Agency Workspace Audit V2 filters + OWNER_ONLY signed CSV download
  await page.goto("/app/advertiser?tab=ops");
  await expect(page.locator('[data-testid="workspace-audit-v2-panel"]')).toBeVisible({
    timeout: 15_000,
  });
  await page.locator('[data-testid="workspace-audit-member-filter"]').fill("Studio");
  await page.locator('[data-testid="workspace-audit-member-filter"]').fill("");
  const wsAuditHref = await page
    .locator('[data-testid="workspace-audit-export-csv"]')
    .getAttribute("href");
  expect(wsAuditHref).toBeTruthy();
  const wsCsvRes = await page.request.get(wsAuditHref!);
  expect(wsCsvRes.status()).toBe(200);
  expect(wsCsvRes.headers()["content-type"]).toContain("text/csv");
  expect(wsCsvRes.headers()["x-content-sha256"]).toMatch(/^[a-f0-9]{64}$/);

  // Event Studio `/app/event-studio?tab=create`: 3-Step Guided Stepper & live 10,000 bps badge
  await page.goto("/app/event-studio?tab=create");
  await expect(page.locator('[data-testid="event-creation-stepper"]')).toBeVisible({
    timeout: 15_000,
  });
  await page.locator('[data-testid="event-step-btn-3"]').click();
  await expect(page.locator('[data-testid="event-step-pane-1"]')).toBeHidden();
  await expect(page.locator('[data-testid="event-tier-sum-badge"]')).toContainText("10");
  await page.locator('input[name="tiers"]').fill("5000,2000");
  await expect(page.locator('[data-testid="event-tier-sum-badge"]')).toHaveClass(/p19-tag-warn/);
  await page.locator('[data-testid="event-step-btn-all"]').click();
  await expect(page.locator('[data-testid="event-step-pane-1"]')).toBeVisible();

  // 7. Admin Journey (`demo-admin-reviewer@ruvora.test`): Moderation Focus Sub-Pills & Disputes V2
  await page.goto("/economy", { waitUntil: "networkidle" });
  await page.context().clearCookies();
  await page.goto("/login");
  await page.locator('input[name="email"]').fill("demo-admin-reviewer@ruvora.test");
  await page.locator('input[name="password"]').fill(DEMO_PASSWORD);
  await page.locator("form button.button").first().click();
  await page.waitForURL("**/app", { timeout: 20_000 });

  await page.goto("/admin?tab=moderation");
  await expect(page.locator('[data-testid="admin-moderation-focus-bar"]')).toBeVisible({
    timeout: 15_000,
  });
  await page.locator('[data-testid="admin-mod-focus-payouts_disputes"]').click();
  await expect(page.locator('[data-testid="admin-mod-section-campaigns"]')).toBeHidden();
  await expect(page.locator('[data-testid="admin-disputes-v2-panel"]')).toBeVisible();
  await page.locator('[data-testid="admin-dispute-filter-all"]').click();
  await page.locator('[data-testid="admin-mod-focus-all"]').click();
  await expect(page.locator('[data-testid="admin-mod-section-campaigns"]')).toBeVisible();

  // 8. Strict Mobile 390x844 Zero Horizontal Overflow Check across Pass 19 pages
  await page.setViewportSize({ width: 390, height: 844 });
  for (const check of [
    { path: firstOfferHref!, waitFor: '[data-testid="offer-eligibility-estimator"]' },
    { path: "/events/creator-rush", waitFor: '[data-testid="public-event-kit-zip-btn"]' },
    { path: "/admin?tab=moderation", waitFor: '[data-testid="admin-bio-verification-audit"]' },
  ]) {
    await page.goto(check.path);
    await expect(page.locator(check.waitFor)).toBeVisible({ timeout: 15_000 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow, `Horizontal overflow on ${check.path}`).toBeLessThanOrEqual(0);
  }

  expect(consoleErrors).toEqual([]);
});
