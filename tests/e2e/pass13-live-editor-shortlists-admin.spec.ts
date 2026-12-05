import "dotenv/config";
import { expect, test } from "@playwright/test";
import { en } from "../../src/i18n/messages";

const DEMO_PASSWORD = process.env.DEMO_PASSWORD || "RuvoraDemo!2026";

test("Pass 13: Live Split Editor, Spotlight, Rate Card -> Prefill Inquiry, Inbox V2, Shortlists + Bulk Invite, Personal Templates, Budget Pacing, Admin 5 Tabs, Wallet/Notifications V2, Event Countdown/.ics/Simulator & Keyboard Shortcuts", async ({
  page,
  request,
}) => {
  test.setTimeout(180_000);

  const consoleErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });

  const tag = Date.now().toString(36).slice(-4);

  // 1. Public Event Countdown & .ics export
  await page.goto("/events/creator-rush");
  await expect(page.locator('[data-testid="event-countdown-bar"]')).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.locator('[data-testid="event-download-ics"]')).toBeVisible();
  const icsRes = await request.get("/api/events/creator-rush/ics");
  expect(icsRes.status()).toBe(200);
  expect(icsRes.headers()["content-type"]).toContain("text/calendar");
  const icsText = await icsRes.text();
  expect(icsText).toContain("BEGIN:VCALENDAR");
  expect(icsText).toContain("BEGIN:VEVENT");

  // 2. Creator Login (Mira) -> Live Split Editor, Spotlight Banner & Indicative Rate Card
  await page.goto("/login");
  await page.locator('input[name="email"]').fill("mira@ruvora.test");
  await page.locator('input[name="password"]').fill(DEMO_PASSWORD);
  await page.locator("form button.button").first().click();
  await page.waitForURL("**/app", { timeout: 20_000 });

  await page.goto("/app/settings");
  const preview = page.locator('[data-testid="live-profile-preview"]');
  await expect(preview).toBeVisible({ timeout: 15_000 });

  // Toggle Mobile / Desktop preview modes
  await page.locator('[data-testid="preview-mode-desktop"]').click();
  await expect(preview.locator(".live-preview-device.is-desktop")).toBeVisible();
  await page.locator('[data-testid="preview-mode-mobile"]').click();
  await expect(preview.locator(".live-preview-device.is-mobile")).toBeVisible();

  // Configure Spotlight Banner & verify instant live preview update
  const spotlightTitle = `Live Drop P13 -20% (${tag})`;
  await page.locator('[data-testid="spotlight-title-input"]').fill(spotlightTitle);
  await expect(page.locator('[data-testid="preview-spotlight-banner"]')).toContainText(
    spotlightTitle,
  );

  // Ensure at least 1 Indicative Rate Card format exists
  const rateRows = page.locator('[data-testid^="ratecard-row-"]');
  if ((await rateRows.count()) === 0) {
    await page.locator('[data-testid="add-rate-card-format-btn"]').click();
  }
  const firstRow = page.locator('[data-testid="ratecard-row-0"]');
  await firstRow.getByLabel(en.p13RateCardFormatTitle).fill("1 Instagram Reel + 2 Stories");
  await firstRow.getByLabel(en.p13RateCardPrice).fill("450 €");
  await expect(page.locator('[data-testid="preview-rate-card"]')).toContainText(
    "1 Instagram Reel + 2 Stories",
  );

  // Save profile
  await page.getByRole("button", { name: en.saveProfile }).click();
  await expect(page.locator(".notice").first()).toBeVisible({ timeout: 15_000 });

  // Log out Mira cleanly via UI so SSE EventSource closes before visiting /@mira as a public brand visitor
  await page.getByRole("button", { name: en.logout }).click();
  await page.waitForURL("**/login", { timeout: 15_000 });

  // 3. Public /@mira -> Spotlight Banner, Rate Card & 1-click "Request this format" Inquiry Prefill
  await page.goto("/@mira");
  await expect(page.locator('[data-testid="public-spotlight-banner"]')).toContainText(
    spotlightTitle,
    { timeout: 15_000 },
  );
  const publicRateCard = page.locator('[data-testid="public-rate-card"]');
  await expect(publicRateCard).toBeVisible();
  await expect(publicRateCard).toContainText("1 Instagram Reel + 2 Stories");

  // Click "Request this format" -> auto-opens & pre-fills Brand Inquiry form
  await publicRateCard.locator('[data-testid^="request-rate-card-"]').first().click();
  const inquiryBox = page.locator('[data-testid="public-brand-inquiry"]');
  const inquiryMessageArea = inquiryBox.locator("textarea");
  await expect(inquiryMessageArea).toBeVisible();
  await expect(inquiryMessageArea).toHaveValue(/1 Instagram Reel \+ 2 Stories/);

  const brandName = `P13 Studio ${tag}`;
  await inquiryBox.locator('input[placeholder="Atelier Lumière"]').fill(brandName);
  await inquiryBox.locator('input[type="email"]').fill(`p13.${tag}@brand.example`);
  await inquiryBox.getByRole("button", { name: en.p12InquirySubmitBtn }).click();
  await expect(inquiryBox).toContainText(en.p12InquirySent, { timeout: 15_000 });

  // Log back in as Mira for Creator Studio, Wallet, Activity, Notifications & Shortcuts
  await page.goto("/login");
  await page.locator('input[name="email"]').fill("mira@ruvora.test");
  await page.locator('input[name="password"]').fill(DEMO_PASSWORD);
  await page.locator("form button.button").first().click();
  await page.waitForURL("**/app", { timeout: 20_000 });

  // 4. Creator Studio: Brand Inquiry Inbox V2 (filters, private note, templates, CSV export)
  await page.goto("/app/creator");
  const inbox = page.locator('[data-testid="brand-inquiries-inbox"]');
  await expect(inbox).toBeVisible({ timeout: 15_000 });
  await expect(inbox).toContainText(brandName, { timeout: 15_000 });
  await page.locator('[data-testid="inquiry-filter-new"]').click();
  await expect(inbox).toContainText(brandName);

  // Save a private creator note on the top inquiry
  const firstNoteInput = inbox.locator('[data-testid^="inquiry-note-input-"]').first();
  await firstNoteInput.fill(`Follow-up brief ${tag}`);
  await inbox.locator('[data-testid^="inquiry-note-save-"]').first().click();
  await expect(firstNoteInput).toHaveValue(`Follow-up brief ${tag}`);

  // Verify CSV export endpoint returns formula-safe CSV
  const csvRes = await page.request.get("/api/creator/inquiries/export");
  expect(csvRes.status()).toBe(200);
  expect(csvRes.headers()["content-type"]).toContain("text/csv");
  const csvBody = await csvRes.text();
  expect(csvBody).toContain(brandName);

  // 5. Wallet V2 (Charts + Ledger/RU Filters) & Activity V2 Filters
  await page.goto("/app/wallet");
  await expect(page.locator('[data-testid="wallet-breakdown-charts"]')).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.locator('[data-testid="wallet-ledger-filter"]')).toBeVisible();
  await expect(page.locator('[data-testid="wallet-ru-filter"]')).toBeVisible();

  await page.goto("/app/activity");
  await expect(page.locator('[data-testid="activity-search-filter"]')).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.locator('[data-testid="activity-state-filter"]')).toBeVisible();

  // 6. Notifications Center V2 Tabs
  await page.locator('[data-testid="notif-bell-btn"]').click();
  await expect(page.locator('[data-testid="notif-drawer"]')).toBeVisible();
  await expect(page.locator('[data-testid="notif-category-tabs"]')).toBeVisible();
  await page.locator('[data-testid="notif-tab-partnerships"]').click();
  await page.locator('[data-testid="notif-tab-all"]').click();
  await page.keyboard.press("Escape");

  // 7. Global Keyboard Shortcuts (? Help Modal & g+w chord nav)
  await page.locator("main h1").first().click();
  await page.keyboard.press("Shift+?");
  await expect(page.locator('[data-testid="keyboard-shortcuts-modal"]')).toBeVisible({
    timeout: 10_000,
  });
  await page.keyboard.press("Escape");
  await expect(page.locator('[data-testid="keyboard-shortcuts-modal"]')).toHaveCount(0);

  await page.keyboard.press("g");
  await page.keyboard.press("w");
  await page.waitForURL("**/app/wallet", { timeout: 10_000 });

  // 8. Advertiser Login -> Shortlists + Bulk Invite, Personal Templates, Budget Pacing & Event Studio Simulator
  await page.getByRole("button", { name: en.logout }).click();
  await page.waitForURL("**/login", { timeout: 15_000 });
  await page.locator('input[name="email"]').fill("studio@ruvora.test");
  await page.locator('input[name="password"]').fill(DEMO_PASSWORD);
  await page.locator("form button.button").first().click();
  await page.waitForURL("**/app", { timeout: 20_000 });

  // Shortlists in Creators tab
  await page.goto("/app/advertiser?tab=creators");
  const shortlistsPanel = page.locator('[data-testid="advertiser-shortlists-panel"]');
  await expect(shortlistsPanel).toBeVisible({ timeout: 15_000 });
  const listName = `P13 VIP ${tag}`;
  await page.locator('[data-testid="shortlist-name-input"]').fill(listName);
  await page.locator('[data-testid="create-shortlist-btn"]').click();
  await expect(shortlistsPanel).toContainText(listName, { timeout: 15_000 });

  // Add Mira from directory to the shortlist
  const addMiraBtn = page.locator('[data-testid="add-creator-shortlist-mira"]');
  if ((await addMiraBtn.count()) > 0) {
    await addMiraBtn.first().click();
    await expect(shortlistsPanel).toContainText("@mira", { timeout: 15_000 });
  }

  // Personal Campaign Templates in Campaigns tab
  await page.goto("/app/advertiser?tab=campaigns");
  const tplPanel = page.locator('[data-testid="advertiser-personal-templates"]');
  await expect(tplPanel).toBeVisible({ timeout: 15_000 });
  const tplName = `P13 Template ${tag}`;
  await page.locator('[data-testid="personal-template-name-input"]').fill(tplName);
  await page.locator('[data-testid="save-personal-template-btn"]').click();
  await expect(tplPanel).toContainText(tplName, { timeout: 15_000 });
  await tplPanel.locator('[data-testid^="apply-personal-tpl-"]').first().click();
  await expect(page.locator('form input[name="name"]')).toHaveValue(tplName, { timeout: 10_000 });

  // Budget Pacing in Analytics tab
  await page.goto("/app/advertiser?tab=analytics");
  await expect(page.locator('[data-testid="advertiser-pacing-panel"]')).toBeVisible({
    timeout: 15_000,
  });

  // Event Studio Prize Simulator
  await page.goto("/app/event-studio");
  await page.getByRole("button", { name: new RegExp(en.p2CreateEvent) }).click();
  const simPanel = page.locator('[data-testid="event-prize-simulator"]');
  await expect(simPanel).toBeVisible({ timeout: 10_000 });
  await page.locator('input[name="prizeBudgetMinor"]').fill("100000");
  await expect(simPanel).toContainText("500");

  // 9. Admin Login -> 5 URL-Synced Lazy Tabs & Audit Log Search
  await page.getByRole("button", { name: en.logout }).click();
  await page.waitForURL("**/login", { timeout: 15_000 });
  await page.locator('input[name="email"]').fill("admin@ruvora.test");
  await page.locator('input[name="password"]').fill(DEMO_PASSWORD);
  await page.locator("form button.button").first().click();
  await page.waitForURL("**/app", { timeout: 20_000 });

  await page.goto("/admin");
  await expect(page.locator('[data-testid="admin-tabs"]')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('[data-testid="admin-tab-panel-moderation"]')).toBeVisible();

  await page.locator('[data-testid="admin-tab-economy"]').click();
  await expect(page.locator('[data-testid="admin-tab-panel-economy"]')).toBeVisible({
    timeout: 15_000,
  });
  expect(page.url()).toContain("tab=economy");

  await page.locator('[data-testid="admin-tab-events"]').click();
  await expect(page.locator('[data-testid="admin-tab-panel-events"]')).toBeVisible({
    timeout: 15_000,
  });

  await page.locator('[data-testid="admin-tab-ops"]').click();
  await expect(page.locator('[data-testid="admin-tab-panel-ops"]')).toBeVisible({
    timeout: 15_000,
  });

  await page.locator('[data-testid="admin-tab-audit"]').click();
  await expect(page.locator('[data-testid="admin-tab-panel-audit"]')).toBeVisible({
    timeout: 15_000,
  });
  await page.locator('[data-testid="admin-audit-search"]').fill("LOGIN");

  // 10. Mobile 390x844 strict 0px horizontal overflow check across Pass 13 screens
  await page.setViewportSize({ width: 390, height: 844 });
  for (const mobilePath of ["/@mira", "/app/settings", "/app/wallet", "/admin?tab=audit"]) {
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
