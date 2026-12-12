import "dotenv/config";
import { expect, test } from "@playwright/test";
import { en } from "../../src/i18n/messages";

const DEMO_PASSWORD = process.env.DEMO_PASSWORD || "RuvoraDemo!2026";

test("Pass 18: Decluttered Multi-Panel Tabs, Partnership Availability, Profile Embed Configurator & 3-Format Strip, XP Progress & Badges, Verifiable Zero-Sum Ledger Receipts & WebCrypto SHA-256 Verifier, 1-Click Campaign Kit .ZIP, Pack Duplication & Reorder, Admin Rules Diff & Distribution V2, ⌘K V4 Actions & 0px Mobile", async ({
  page,
}) => {
  test.setTimeout(240_000);

  const consoleErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });

  // 1. Public Economy Trust Center `/economy`: 4-System Separation Explorer & Offline WebCrypto SHA-256 Verifier
  await page.goto("/economy");
  await expect(page.locator('[data-testid="economy-four-systems-simulator"]')).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.locator('[data-testid="offline-sha256-verifier"]')).toBeVisible();
  await page.locator('[data-testid="four-sys-event-checkbox"]').uncheck();
  await expect(page.locator('[data-testid="economy-four-systems-simulator"]')).toContainText("+0");

  // 2. Public Creators Directory `/creators` Availability Filter & `/embed/mira` Theme/Offers Config
  await page.goto("/creators?availability=OPEN");
  await expect(page.locator('[data-testid="creators-filter-availability"]')).toHaveValue("OPEN", {
    timeout: 15_000,
  });

  await page.goto("/embed/mira?theme=light&limit=2&packs=1");
  await expect(page.locator('main.embed-shell[data-theme="light"]')).toBeVisible({
    timeout: 15_000,
  });

  // 3. Creator Mira Journey (`mira@ruvora.test`)
  await page.goto("/login");
  await page.locator('input[name="email"]').fill("mira@ruvora.test");
  await page.locator('input[name="password"]').fill(DEMO_PASSWORD);
  await page.locator("form button.button").first().click();
  await page.waitForURL("**/app", { timeout: 20_000 });
  // Command Palette ⌘K V4 Direct Keyboard Action: Toggle Privacy Eye directly from palette
  await page.locator(".cmd-trigger-btn").click();
  const cmdInput = page.locator(".cmd-search-row input");
  await expect(cmdInput).toBeVisible({ timeout: 10_000 });
  await cmdInput.fill("Alt+P");
  await page.keyboard.press("Enter");
  await expect(page.locator(".stat-card.system-money").first()).toContainText("•••");
  // Restore Privacy Eye
  await page.locator('[data-testid="privacy-eye-toggle"]').click();
  await expect(page.locator(".stat-card.system-money").first()).not.toContainText("•••");

  // Overview `?tab=growth`: Visual XP Level Progress Banner, Quest Filters & Badges Gallery
  await page.goto("/app?tab=growth");
  await expect(page.locator('[data-testid="xp-level-progress-banner"]')).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.locator('[data-testid="quest-filter-bar"]')).toBeVisible();
  await page.locator('[data-testid="quest-filter-todo"]').click();
  await page.locator('[data-testid="quest-filter-all"]').click();

  // Wallet `?tab=ledger`: Direction Filter, SUM=0 Badge, Verifiable Receipt .JSON + Offline WebCrypto Verification!
  await page.goto("/app/wallet?tab=ledger");
  await expect(page.locator('[data-testid="wallet-ledger-direction-filter"]')).toBeVisible({
    timeout: 15_000,
  });
  const firstReceiptLink = page.locator('[data-testid^="ledger-receipt-btn-"]').first();
  if ((await firstReceiptLink.count()) > 0) {
    await expect(page.locator('[data-testid="ledger-zerosum-badge"]').first()).toBeVisible();
    const receiptHref = await firstReceiptLink.getAttribute("href");
    expect(receiptHref).toBeTruthy();
    const receiptRes = await page.request.get(receiptHref!);
    expect(receiptRes.status()).toBe(200);
    const canonicalSha = receiptRes.headers()["x-canonical-payload-sha256"];
    expect(canonicalSha).toMatch(/^[a-f0-9]{64}$/);
    const receiptJsonBytes = await receiptRes.body();

    // Verify that exact downloaded Ledger Receipt offline on /economy using browser WebCrypto!
    await page.goto("/economy");
    await page.locator('[data-testid="sha256-verifier-file-input"]').setInputFiles({
      name: "ruvora-ledger-receipt.json",
      mimeType: "application/json",
      buffer: receiptJsonBytes,
    });
    await expect(page.locator('[data-testid="sha256-match-badge"]')).toContainText(
      /Authentic SHA-256|Empreinte SHA-256 authentique/,
      { timeout: 10_000 },
    );
    await expect(page.locator('[data-testid="sha256-zerosum-ok"]')).toBeVisible();
  }

  // Settings `/app/settings`: Partnership Availability Editor
  await page.goto("/app/settings");
  await page.locator('[data-testid="settings-sec-offers"]').click();
  await expect(page.locator('[data-testid="profile-availability-editor"]')).toBeVisible({
    timeout: 15_000,
  });
  await page.locator('[data-testid="availability-status-select"]').selectOption("LIMITED");
  await expect(page.locator('[data-testid="unsaved-profile-changes-bar"]')).toBeVisible();
  await page.locator('[data-testid="unsaved-discard-btn"]').click();

  // Promote Studio & Packs Tabs: 3-Format Strip, Profile Embed Configurator, Pack Focus Sub-bar & Duplication
  await page.goto("/app/promote?tab=studio");
  await page.locator('[data-testid="studio-focus-visuals"]').click();
  await expect(page.locator('[data-testid="profile-embed-configurator"]')).toBeVisible({
    timeout: 15_000,
  });
  await page.locator('[data-testid="embed-cfg-theme-light"]').click();
  await expect(page.locator('[data-testid="embed-cfg-snippet"]')).toContainText("theme=light");

  await page.goto("/app/promote?tab=packs");
  await expect(page.locator('[data-testid="promote-packs-focus-bar"]')).toBeVisible({
    timeout: 15_000,
  });
  await page.locator('[data-testid="promote-packs-focus-vanity"]').click();
  await page.locator('[data-testid="promote-packs-focus-all"]').click();
  const dupBtn = page.locator('[data-testid^="duplicate-pack-"]').first();
  if ((await dupBtn.count()) > 0) {
    await dupBtn.click();
  }

  // Opportunities & Public Offer Sheet: 1-Click Ready-to-Post Campaign Kit (.ZIP) & Print Button
  await page.goto("/app/opportunities");
  const kitLink = page.locator('[data-testid^="opp-campaign-kit-zip-"]').first();
  await expect(kitLink).toBeVisible({ timeout: 15_000 });
  const kitHref = await kitLink.getAttribute("href");
  expect(kitHref).toBeTruthy();
  const kitRes = await page.request.get(kitHref!);
  expect(kitRes.status()).toBe(200);
  expect(kitRes.headers()["content-type"]).toContain("application/zip");
  expect(kitRes.headers()["x-manifest-sha256"]).toMatch(/^[a-f0-9]{64}$/);
  const kitBytes = await kitRes.body();
  expect(kitBytes[0]).toBe(0x50);
  expect(kitBytes[1]).toBe(0x4b);

  const campIdMatch = kitHref!.match(/\/api\/campaigns\/([^/]+)\/campaign-kit-zip/);
  if (campIdMatch?.[1]) {
    await page.goto(`/offers/${campIdMatch[1]}`);
    await expect(page.locator('[data-testid="public-offer-campaign-kit-zip"]')).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.locator('[data-testid="public-offer-print-btn"]')).toBeVisible();
  }

  // 4. Advertiser Journey (`studio@ruvora.test`): Campaigns Focus & Status Filter, Creators Focus, Directory V2 & UGC Inbox V2
  await page.goto("/app");
  await page.getByRole("button", { name: en.logout }).click();
  await page.waitForURL("**/login", { timeout: 15_000 });
  await page.locator('input[name="email"]').fill("studio@ruvora.test");
  await page.locator('input[name="password"]').fill(DEMO_PASSWORD);
  await page.locator("form button.button").first().click();
  await page.waitForURL("**/app", { timeout: 20_000 });

  await page.goto("/app/advertiser?tab=campaigns");
  await expect(page.locator('[data-testid="adv-campaigns-focus-bar"]')).toBeVisible({
    timeout: 15_000,
  });
  await page.locator('[data-testid="adv-campaigns-focus-list"]').click();
  await page.locator('[data-testid="adv-campaigns-focus-all"]').click();

  await page.goto("/app/advertiser?tab=creators");
  await expect(page.locator('[data-testid="adv-creators-focus-bar"]')).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.locator('[data-testid="advertiser-directory-v2"]')).toBeVisible();
  await expect(page.locator('[data-testid="advertiser-ugc-inbox-v2"]')).toBeVisible();
  await page.locator('[data-testid="adv-creators-focus-ugc"]').click();
  await page.locator('[data-testid="adv-creators-focus-all"]').click();

  // 5. Admin Journey (`admin@ruvora.test`): Distribution UTC Period Presets & Economic Rules Visual Diff & Safety Check
  await page.getByRole("button", { name: en.logout }).click();
  await page.waitForURL("**/login", { timeout: 15_000 });
  await page.locator('input[name="email"]').fill("admin@ruvora.test");
  await page.locator('input[name="password"]').fill(DEMO_PASSWORD);
  await page.locator("form button.button").first().click();
  await page.waitForURL("**/app", { timeout: 20_000 });

  await page.goto("/admin?tab=economy");
  await expect(page.locator('[data-testid="admin-dist-utc-presets"]')).toBeVisible({
    timeout: 15_000,
  });
  await page.locator('[data-testid="dist-preset-prev-month"]').click();
  await expect(page.locator('[data-testid="admin-rules-diff-inspector"]')).toBeVisible();
  await expect(page.locator('[data-testid="rules-safety-badge"]')).toContainText(/10,000|10 000/);

  // Modify draft JSON to verify live visual diff table & reset button
  const rulesArea = page.locator('[data-testid="admin-rules-json-textarea"]');
  const origRules = await rulesArea.inputValue();
  const modifiedRules = origRules.replace(
    /"creatorFollowerThreshold":\s*\d+/,
    '"creatorFollowerThreshold": 25',
  );
  if (modifiedRules !== origRules) {
    await rulesArea.fill(modifiedRules);
    await expect(page.locator('[data-testid="rules-diff-table"]')).toContainText(
      "creatorFollowerThreshold",
    );
    await page.locator('[data-testid="rules-reset-draft-btn"]').click();
  }

  // 6. Strict 0px horizontal overflow check at 390x844 mobile viewport across Pass 18 screens
  await page.setViewportSize({ width: 390, height: 844 });
  for (const mobilePath of [
    "/economy",
    "/creators?availability=OPEN",
    "/app?tab=growth",
    "/app/wallet?tab=ledger",
    "/admin?tab=economy",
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
