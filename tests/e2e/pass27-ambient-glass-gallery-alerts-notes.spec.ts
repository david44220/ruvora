import "dotenv/config";
import { test, expect, type Page } from "@playwright/test";

const DEMO_PASSWORD = process.env.DEMO_PASSWORD || "RuvoraDemo!2026";

async function loginAs(page: Page, email: string) {
  await page.goto("/login");
  const origin = new URL(page.url()).origin;
  const res = await page.request.post("/api/auth/login", {
    headers: { origin },
    data: { email, password: DEMO_PASSWORD },
  });
  expect(res.status()).toBe(200);
}

async function assertZeroOverflow(page: Page, width = 390, height = 844) {
  await page.setViewportSize({ width, height });
  await page.waitForTimeout(150);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test.describe("Pass 27 — Ambient Canonical Stage, Obsidian Smoked Glass, Gallery Focus, Decluttered Dashboards, Alert Rules, Campaign Team Notes, Signed Weekly Brief & Budget Split Simulator", () => {
  test("1. Public /economy Campaign Budget & Multi-Creator Split Simulator + Mobile 390px Zero-Overflow", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.goto("/economy#budget-split-simulator");
    const sim = page.getByTestId("p27-budget-split-simulator");
    await expect(sim).toBeVisible();
    await expect(page.getByTestId("p27-sim-conservation-badge")).toBeVisible();

    await page.getByTestId("p27-sim-budget-input").fill("2000");
    await page.getByTestId("p27-sim-unit-input").fill("5");
    await page.getByTestId("p27-sim-validations-input").fill("200");
    await page.getByTestId("p27-sim-creators-input").fill("4");

    await expect(page.getByTestId("p27-sim-out-escrow")).toContainText(/2[\s\u00a0\u202f,]?000/);
    await expect(page.getByTestId("p27-sim-out-spent")).toContainText(/1[\s\u00a0\u202f,]?000/);
    await expect(page.getByTestId("p27-sim-out-refund")).toContainText(/1[\s\u00a0\u202f,]?000/);
    await expect(page.getByTestId("p27-sim-out-creator-pool")).toContainText("800");
    await expect(page.getByTestId("p27-sim-out-per-creator")).toContainText("200");

    await assertZeroOverflow(page);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("2. Creator Cockpit: Ambient Stage, Display/Ambience Popover, Alt+B Gallery Focus, AAA Opaque Fallback, Weekly Brief + Offline /verify-receipt, Wallet Drawer, Security Ring & Alert Rules", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAs(page, "mira@ruvora.test");
    await page.goto("/app");

    // 1. Canonical ambient stage + decluttered single-row topbar (profile link never wraps)
    const stage = page.getByTestId("workspace-ambient-stage");
    await expect(stage).toBeVisible();
    await expect(stage).toHaveAttribute("data-ambience", "gallery");
    await expect(stage).toHaveAttribute("data-artwork", "orb");

    const profileLinkBox = await page.locator(".topbar-profile-link").boundingBox();
    expect(profileLinkBox).not.toBeNull();
    expect(profileLinkBox!.height).toBeLessThanOrEqual(38);

    // 2. Display & Ambience Popover -> switch balanced -> minimal -> gallery
    await page.getByTestId("p27-display-menu-trigger").click();
    await expect(page.getByTestId("p27-display-menu-popover")).toBeVisible();
    await page.getByTestId("p27-ambience-balanced").click();
    await expect(page.locator("html")).toHaveAttribute("data-ambience", "balanced");
    await page.getByTestId("p27-ambience-minimal").click();
    await expect(page.locator("html")).toHaveAttribute("data-ambience", "minimal");
    await page.getByTestId("p27-ambience-gallery").click();
    await expect(page.locator("html")).toHaveAttribute("data-ambience", "gallery");
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("p27-display-menu-popover")).toBeHidden();

    // 3. Alt+B Gallery Focus toggle
    await page.keyboard.press("Alt+b");
    await expect(page.locator("html")).toHaveAttribute("data-gallery-focus", "true");
    await page.keyboard.press("Alt+b");
    await expect(page.locator("html")).toHaveAttribute("data-gallery-focus", "false");

    // 4. WCAG AAA opaque fallback on html[data-contrast="high"]
    await page.getByTestId("a11y-contrast-toggle").click();
    await expect(page.locator("html")).toHaveAttribute("data-contrast", "high");
    const backdropInAaa = await page
      .locator(".app-topbar")
      .evaluate((el) => getComputedStyle(el).backdropFilter);
    expect(backdropInAaa).toBe("none");
    await page.getByTestId("a11y-contrast-toggle").click();
    await expect(page.locator("html")).not.toHaveAttribute("data-contrast", "high");

    // 5. 2-Column Overview Gallery + Weekly Executive Brief (.json & .pdf + offline /verify-receipt)
    await expect(page.getByTestId("overview-gallery-grid")).toBeVisible();
    await expect(page.getByTestId("p27-weekly-brief-card")).toBeVisible();
    await expect(page.getByTestId("cockpit-account-health-strip")).toBeVisible();
    await expect(page.getByTestId("onboarding-checklist-card")).toBeVisible();

    const briefJsonRes = await page.request.get("/api/dashboard/weekly-brief.json");
    expect(briefJsonRes.status()).toBe(200);
    expect(briefJsonRes.headers()["x-ruvora-watermark"]).toMatch(/^FWM-/);
    const briefJsonText = await briefJsonRes.text();
    expect(briefJsonText).toContain("ruvora.weekly_brief.v1");
    expect(briefJsonText).not.toContain("mira@ruvora.test");

    const briefPdfRes = await page.request.get("/api/dashboard/weekly-brief.pdf");
    expect(briefPdfRes.status()).toBe(200);
    expect(briefPdfRes.headers()["x-ruvora-watermark"]).toMatch(/^FWM-/);
    const pdfBuf = await briefPdfRes.body();
    expect(pdfBuf.subarray(0, 8).toString("latin1")).toBe("%PDF-1.4");

    // Verify signed Weekly Brief offline on /verify-receipt
    await page.goto("/verify-receipt");
    await page.getByTestId("p24-verify-tab-paste").click();
    await page.getByTestId("p24-verify-paste-textarea").fill(briefJsonText);
    await page.getByTestId("p24-verify-paste-btn").click();
    await expect(page.getByTestId("sha256-weekly-brief-v1-ok")).toBeVisible();
    await expect(page.getByTestId("ed25519-verify-badge")).toHaveAttribute(
      "data-status",
      "VERIFIED",
    );

    // 6. Wallet collapsible smoked-glass crypto drawer & Weekly Brief menu links
    await page.goto("/app/wallet");
    const walletDrawer = page.getByTestId("wallet-crypto-drawer");
    await expect(walletDrawer).toBeVisible();
    await expect(walletDrawer).toHaveAttribute("open", "");
    await walletDrawer.locator("summary").click();
    await expect(walletDrawer).not.toHaveAttribute("open", "");
    await walletDrawer.locator("summary").click();
    await expect(walletDrawer).toHaveAttribute("open", "");

    await page.getByTestId("wallet-exports-menu-trigger").click();
    await expect(page.getByTestId("wallet-exports-menu-item-weekly-brief-pdf")).toBeVisible();
    await expect(page.getByTestId("wallet-exports-menu-item-weekly-brief-json")).toBeVisible();
    await page.keyboard.press("Escape");

    // 7. Security compact 1-row score ring + Safe Screen Share V2 masking IP
    await page.goto("/app/security");
    await expect(page.getByTestId("security-posture-card")).toBeVisible();
    await page.getByTestId("privacy-eye-toggle").click();
    await expect(page.getByTestId("member-ip-current-value")).toContainText("•••");
    await page.getByTestId("privacy-eye-toggle").click();

    // 8. Settings Custom Threshold Alert Rules UI CRUD
    await page.goto("/app/settings");
    await expect(page.getByTestId("user-alert-rules-panel")).toBeVisible();
    const ruleName = `E2E Alert ${Date.now()}`;
    await page.getByTestId("alert-rule-name-input").fill(ruleName);
    await page.getByTestId("alert-rule-threshold-input").fill("15");
    await page.getByTestId("alert-rule-submit-btn").click();
    const createdRow = page.locator(".p27-alert-rule-row", { hasText: ruleName });
    await expect(createdRow).toBeVisible();
    await createdRow.locator('button[data-testid^="alert-rule-toggle-"]').click();
    await createdRow.locator('button[data-testid^="alert-rule-delete-"]').click();
    await expect(createdRow).toHaveCount(0);

    // 9. Cmd+K V12 Pass 27 ambience command
    await page.keyboard.press("Control+k");
    const cmdInput = page.getByTestId("command-palette-input");
    await expect(cmdInput).toBeVisible();
    await cmdInput.fill("balanced");
    await page.keyboard.press("Enter");
    await expect(page.locator("html")).toHaveAttribute("data-ambience", "balanced");
    // Restore gallery default
    await page.keyboard.press("Control+k");
    await cmdInput.fill("gallery");
    await page.keyboard.press("Enter");
    await expect(page.locator("html")).toHaveAttribute("data-ambience", "gallery");

    // 10. Mobile 390px zero-overflow across core authenticated views
    for (const route of ["/app", "/app/wallet", "/app/security", "/app/settings"]) {
      await page.goto(route);
      await assertZeroOverflow(page);
    }

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("3. Advertiser Decluttered Campaigns-First Layout, Tools Glass Drawer & Agency Campaign Team Notes", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAs(page, "studio@ruvora.test");
    await page.goto("/app/advertiser");

    // Flagship canonical artwork on advertiser route
    await expect(page.getByTestId("workspace-ambient-stage")).toHaveAttribute(
      "data-artwork",
      "flagship",
    );

    // Campaigns list appears ABOVE collapsible tools drawer
    const listBox = await page.getByTestId("adv-campaigns-primary-list").boundingBox();
    const drawerBox = await page.getByTestId("adv-tools-drawer").boundingBox();
    expect(listBox).not.toBeNull();
    expect(drawerBox).not.toBeNull();
    expect(listBox!.y).toBeLessThan(drawerBox!.y);

    // Collapse & expand tools drawer
    const advDrawer = page.getByTestId("adv-tools-drawer");
    await expect(advDrawer).toHaveAttribute("open", "");
    await advDrawer.locator("summary").click();
    await expect(advDrawer).not.toHaveAttribute("open", "");
    await advDrawer.locator("summary").click();

    // Open Agency Team Notes on first campaign, post pinned note, mask with Privacy Eye V2, then delete
    const firstToggle = page.locator('[data-testid^="campaign-team-notes-toggle-"]').first();
    await expect(firstToggle).toBeVisible();
    await firstToggle.click();

    const noteText = `Pass 27 E2E pinned directive ${Date.now()}`;
    const noteInput = page.locator('[data-testid^="campaign-team-note-input-"]').first();
    await expect(noteInput).toBeVisible();
    await noteInput.fill(noteText);
    await page.locator('[data-testid^="campaign-team-note-pin-chk-"]').first().check();
    await page.locator('[data-testid^="campaign-team-note-submit-"]').first().click();

    const noteItem = page.locator(".p27-team-note-item", { hasText: noteText });
    await expect(noteItem).toBeVisible();
    await expect(noteItem).toHaveClass(/is-pinned/);

    // Privacy Eye V2 masks internal team note text
    await page.getByTestId("privacy-eye-toggle").click();
    await expect(
      page.locator(".p27-team-note-body", { hasText: "••••••••" }).first(),
    ).toBeVisible();
    await page.getByTestId("privacy-eye-toggle").click();
    await expect(noteItem).toBeVisible();

    // Delete test note cleanly
    await noteItem.locator('[data-testid^="campaign-team-note-del-btn-"]').click();
    await expect(noteItem).toHaveCount(0);

    await assertZeroOverflow(page);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
