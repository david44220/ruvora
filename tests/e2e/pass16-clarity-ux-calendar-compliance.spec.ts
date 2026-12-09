import "dotenv/config";
import { expect, test } from "@playwright/test";
import { en } from "../../src/i18n/messages";

const DEMO_PASSWORD = process.env.DEMO_PASSWORD || "RuvoraDemo!2026";

test("Pass 16: Clarity UI (Discover Dropdown, Collapsible Sidebar Rail, 3-Tab Overview/Wallet, 3-Step Campaign Stepper, Studio Focus Pills, Compact CRM), Unified Editorial Calendar, Legal Disclosure Assistant, Link Health Score, What-If Scenarios, Zero-PII vCard, Compare V2, Notifications V3, CmdK V3 & 0px Mobile", async ({
  page,
  request,
}) => {
  test.setTimeout(180_000);

  const consoleErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });

  // 1. PublicNav Discover Dropdown & Economy Trust Center V2 4-Step Lifecycle Flow
  await page.goto("/economy");
  await expect(page.locator('[data-testid="nav-discover-trigger"]')).toBeVisible({
    timeout: 15_000,
  });
  await page.locator('[data-testid="nav-discover-trigger"]').click();
  await expect(page.locator('[data-testid="nav-discover-menu"]')).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator('[data-testid="nav-discover-menu"]')).toBeHidden();

  await expect(page.locator('[data-testid="economy-lifecycle-flow"]')).toBeVisible();
  await page.locator('[data-testid="economy-lifecycle-step-3"]').click();
  await expect(page.locator('[data-testid="economy-lifecycle-step-3"]')).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.locator('[data-testid="economy-print-btn"]')).toBeVisible();

  // 2. Public /explore 3-Scenario What-If Budget Comparator
  await page.goto("/explore");
  await expect(page.locator('[data-testid="whatif-budget-comparator"]')).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.locator('[data-testid="whatif-card-conservative"]')).toBeVisible();
  await expect(page.locator('[data-testid="whatif-card-balanced"]')).toBeVisible();
  await expect(page.locator('[data-testid="whatif-card-accelerated"]')).toBeVisible();

  // 3. Multi-Creator Comparator V2 (?compare= URL sync, Copy Share Link, CSV Export)
  await page.goto("/creators?compare=mira,nora");
  await expect(page.locator('[data-testid="creator-compare-tray"]')).toBeVisible({
    timeout: 15_000,
  });
  await page.locator('[data-testid="open-creator-compare-modal"]').click();
  await expect(page.locator('[data-testid="creator-compare-modal"]')).toBeVisible();
  await expect(page.locator('[data-testid="compare-copy-link-btn"]')).toBeVisible();
  await expect(page.locator('[data-testid="compare-export-csv-btn"]')).toBeVisible();
  await page.keyboard.press("Escape");

  // 4. Public /@mira & /media-kit/mira Zero-PII vCard (.vcf) download
  await page.goto("/@mira");
  await expect(page.locator('[data-testid="profile-vcard-btn"]')).toBeVisible({ timeout: 15_000 });
  const vcfRes = await request.get("/api/public/profiles/mira/vcard");
  expect(vcfRes.status()).toBe(200);
  expect(vcfRes.headers()["content-type"]).toContain("text/vcard");
  const vcfText = await vcfRes.text();
  expect(vcfText).toContain("BEGIN:VCARD");
  expect(vcfText).toContain("NICKNAME:@mira");
  expect(vcfText).not.toContain("mira@ruvora.test");
  expect(vcfText).not.toContain("EMAIL:");

  await page.goto("/media-kit/mira");
  await expect(page.locator('[data-testid="mediakit-vcard-btn"]')).toBeVisible({
    timeout: 15_000,
  });

  // 5. Log in as Creator Mira -> Collapsible Sidebar Rail, 3-Tab Overview, 3-Tab Wallet + Ledger V3,
  //    Activity V3 Sort, Link Health Score, Studio Focus + Legal Disclosure, Unified Editorial Calendar,
  //    Compact CRM V3, Notifications V3 & Command Palette V3
  await page.goto("/login");
  await page.locator('input[name="email"]').fill("mira@ruvora.test");
  await page.locator('input[name="password"]').fill(DEMO_PASSWORD);
  await page.locator("form button.button").first().click();
  await page.waitForURL("**/app", { timeout: 20_000 });

  // Overview 3-tab focus + no duplicate checklist
  await expect(page.locator('[data-testid="overview-tabs"]')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('[data-testid="onboarding-checklist-card"]')).toBeVisible();
  await expect(page.locator(".cockpit-checklist")).toHaveCount(0);
  await page.locator('[data-testid="overview-tab-growth"]').click();
  await expect(page).toHaveURL(/tab=growth/);
  await page.locator('[data-testid="overview-tab-activity"]').click();
  await expect(page).toHaveURL(/tab=activity/);
  await page.locator('[data-testid="overview-tab-today"]').click();

  // Collapsible desktop sidebar rail persists across reload
  await page.locator('[data-testid="sidebar-collapse-toggle"]').click();
  await expect(page.locator(".app-layout")).toHaveClass(/is-sidebar-collapsed/);
  await page.reload();
  await expect(page.locator(".app-layout")).toHaveClass(/is-sidebar-collapsed/, {
    timeout: 15_000,
  });
  await page.locator('[data-testid="sidebar-collapse-toggle"]').click();
  await expect(page.locator(".app-layout")).not.toHaveClass(/is-sidebar-collapsed/);

  // Command Palette V3: contextual section + recent persistence
  await page.locator(".cmd-trigger-btn").click();
  await expect(page.locator('[data-testid="cmd-section-contextual"]')).toBeVisible({
    timeout: 10_000,
  });
  await page.locator('[data-testid="cmd-section-contextual"] button').first().click();
  await page.locator(".cmd-trigger-btn").click();
  await expect(page.locator('[data-testid="cmd-section-recent"]')).toBeVisible({
    timeout: 10_000,
  });
  await page.keyboard.press("Escape");

  // Notifications V3 drawer
  await page.locator('[data-testid="notif-bell-btn"]').click();
  await expect(page.locator('[data-testid="notif-drawer"]')).toBeVisible({ timeout: 10_000 });
  await page.keyboard.press("Escape");

  // Wallet 3-tab focus + Ledger V3 kind filter & sort
  await page.goto("/app/wallet");
  await expect(page.locator('[data-testid="wallet-tabs"]')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('[data-testid="wallet-ledger-kind-filter"]')).toBeVisible();
  await expect(page.locator('[data-testid="wallet-ledger-sort"]')).toBeVisible();
  await page.locator('[data-testid="wallet-ledger-sort"]').selectOption("amount_desc");
  await page.locator('[data-testid="wallet-tab-payouts"]').click();
  await expect(page).toHaveURL(/tab=payouts/);

  // Activity V3 sort
  await page.goto("/app/activity");
  await expect(page.locator('[data-testid="activity-sort-select"]')).toBeVisible({
    timeout: 15_000,
  });
  await page.locator('[data-testid="activity-sort-select"]').selectOption("asc");

  // Settings: Ruvora Link Health Score (0-100)
  await page.goto("/app/settings");
  await expect(page.locator('[data-testid="profile-health-card"]')).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.locator('[data-testid="profile-health-score"]')).toContainText("/100");

  // Promote Studio: Focus Sub-Pills + Legal Disclosure Assistant live check & 1-click insert
  await page.goto("/app/promote?tab=studio");
  await expect(page.locator('[data-testid="studio-focus-bar"]')).toBeVisible({ timeout: 15_000 });
  await page.locator('[data-testid="studio-focus-visuals"]').click();
  await expect(page.locator(".promote-studio")).toBeHidden();
  await page.locator('[data-testid="studio-focus-all"]').click();
  await expect(page.locator(".promote-studio")).toBeVisible();

  await expect(page.locator('[data-testid="legal-disclosure-assistant"]')).toBeVisible();
  await page.locator("#promote-caption-text").fill("Check out my favorite creative studio setup!");
  await expect(page.locator('[data-testid="disclosure-insert-btn"]')).toBeVisible();
  await page.locator('[data-testid="disclosure-insert-btn"]').click();
  await expect(page.locator('[data-testid="disclosure-status-badge"]')).toContainText(
    en.p16DisclosureStatusOk,
  );

  // Promote Audience: Unified Editorial Calendar + live .ics endpoint
  await page.goto("/app/promote?tab=audience");
  await expect(page.locator('[data-testid="unified-editorial-calendar"]')).toBeVisible({
    timeout: 15_000,
  });
  await page.locator('[data-testid="calendar-next-month"]').click();
  await page.locator('[data-testid="calendar-today-btn"]').click();
  const calIcsRes = await page.request.get("/api/creator/calendar/ics");
  expect(calIcsRes.status()).toBe(200);
  expect(calIcsRes.headers()["content-type"]).toContain("text/calendar");
  expect(await calIcsRes.text()).toContain("BEGIN:VCALENDAR");

  // Creator CRM V3 compact collapsible cards
  await page.goto("/app/creator?tab=inquiries");
  await expect(page.locator('[data-testid="brand-inquiries-inbox"]')).toBeVisible({
    timeout: 15_000,
  });
  const firstExpandBtn = page.locator('[data-testid^="inquiry-expand-toggle-"]').first();
  if (await firstExpandBtn.isVisible().catch(() => false)) {
    await expect(firstExpandBtn).toHaveAttribute("aria-expanded", "true");
    await firstExpandBtn.click();
    await expect(firstExpandBtn).toHaveAttribute("aria-expanded", "false");
    await firstExpandBtn.click();
    await expect(firstExpandBtn).toHaveAttribute("aria-expanded", "true");
  }

  await page.waitForLoadState("networkidle");

  // 6. Log in as Advertiser Studio -> 3-Scenario What-If Apply + 3-Step Campaign Stepper
  await page.getByRole("button", { name: en.logout }).click();
  await page.waitForURL("**/login", { timeout: 15_000 });
  await page.locator('input[name="email"]').fill("studio@ruvora.test");
  await page.locator('input[name="password"]').fill(DEMO_PASSWORD);
  await page.locator("form button.button").first().click();
  await page.waitForURL("**/app", { timeout: 20_000 });

  await page.goto("/app/advertiser?tab=campaigns");
  await expect(page.locator('[data-testid="whatif-budget-comparator"]')).toBeVisible({
    timeout: 15_000,
  });
  await page.locator('[data-testid="whatif-apply-accelerated"]').click();
  await expect(page.locator('[data-testid="campaign-stepper-bar"]')).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.locator('input[name="budgetMinor"]')).toHaveValue("20000");
  await page.locator('[data-testid="campaign-step-btn-2"]').click();
  await expect(page.locator('[data-testid="campaign-step-pane-2"]')).toBeVisible();
  await expect(page.locator('[data-testid="campaign-step-pane-1"]')).toBeHidden();
  await page.locator('[data-testid="campaign-step-btn-3"]').click();
  await expect(page.locator('[data-testid="campaign-step-pane-3"]')).toBeVisible();
  await page.locator('[data-testid="campaign-step-btn-all"]').click();
  await expect(page.locator('[data-testid="campaign-step-pane-1"]')).toBeVisible();
  await expect(page.locator('[data-testid="campaign-step-pane-3"]')).toBeVisible();

  // 7. Mobile 390x844 strict 0px horizontal overflow check across Pass 16 screens
  await page.setViewportSize({ width: 390, height: 844 });
  for (const mobilePath of [
    "/economy",
    "/creators?compare=mira,nora",
    "/app",
    "/app/wallet",
    "/app/settings",
    "/app/promote?tab=audience",
  ]) {
    await page.goto(mobilePath);
    await page.waitForLoadState("networkidle");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow, `Mobile horizontal overflow on ${mobilePath}`).toBeLessThanOrEqual(0);
  }

  expect(consoleErrors, "Console errors during Pass 16 E2E").toEqual([]);
});
