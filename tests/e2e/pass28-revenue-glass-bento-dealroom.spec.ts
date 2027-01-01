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

test.describe("Pass 28 — Revenue Streams (SaaS, Featured Boost, Storefront 95/5, Support Tips 95/5, Priority Review), Public Smoked Glass, /@handle Bento Luxe V3, Pitch Mode, Deal Room Agreement, UGC Pre-Check & Admin Revenue P&L", () => {
  test("1. Public Smoked Glass & Ambient Stage across 6 Public Pages, Mobile 390px Zero-Overflow & Pitch Mode on /media-kit/mira", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    for (const route of ["/explore", "/deals", "/creators", "/packs", "/events", "/economy"]) {
      await page.goto(route);
      await expect(page.getByTestId("public-ambient-stage")).toBeVisible();
    }

    // Pitch Mode on /media-kit/mira + Escape exits cleanly
    await page.goto("/media-kit/mira");
    const pitchBtn = page.getByTestId("pitch-mode-toggle");
    await expect(pitchBtn).toBeVisible();
    await pitchBtn.click();
    await expect(page.locator("html")).toHaveAttribute("data-pitch-mode", "true");
    await page.keyboard.press("Escape");
    await expect(page.locator("html")).toHaveAttribute("data-pitch-mode", "false");

    // 390px mobile zero-overflow on public smoked-glass pages & media-kit
    for (const route of ["/explore", "/deals", "/creators", "/packs", "/media-kit/mira"]) {
      await page.goto(route);
      await assertZeroOverflow(page);
    }

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("2. Creator Storefront Studio, Public /@mira Bento Luxe V3 Purchase & Direct Support Tip (+ /verify-receipt), Deal Room Agreement Sign/Execute/PDF, Alert Dry-Run & Personal Digest", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    const stamp = Date.now().toString(36);
    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAs(page, "mira@ruvora.test");
    const origin = new URL(page.url()).origin;

    // 2A. Creator publishes a digital Storefront product on /app/creator?tab=monetization
    await page.goto("/app/creator?tab=monetization");
    await expect(page.getByTestId("p28-creator-store-manager")).toBeVisible();
    const prodTitle = `Pack LUTs E2E ${stamp}`;
    await page.getByTestId("p28-store-title-input").fill(prodTitle);
    await page.getByTestId("p28-store-price-input").fill("19");
    await page.getByTestId("p28-store-url-input").fill("https://example.com/mira-e2e-luts");
    await page.getByTestId("p28-store-desc-input").fill("Warm Obsidian grading kit for E2E.");
    await page.getByTestId("p28-store-create-btn").click();
    const createdCard = page.locator('[data-testid^="p28-managed-product-"]', {
      hasText: prodTitle,
    });
    await expect(createdCard).toBeVisible();

    // 2B. Submit a brand inquiry on /@mira and execute full Deal Room Agreement lifecycle in UI
    const inqRes = await page.request.post("/api/profiles/mira/inquiries", {
      headers: { origin },
      data: {
        brandName: `Maison E2E ${stamp}`,
        contactEmail: "deals@e2ebrand.test",
        network: "Instagram",
        budgetRange: "500_2000",
        message: "Looking for 2 Reels + 3 Stories with tracked links.",
      },
    });
    expect(inqRes.status()).toBe(201);
    const inqJson = (await inqRes.json()) as { id: string };
    expect(inqJson.id).toBeTruthy();

    await page.goto("/app/creator?tab=inquiries");
    await page.getByTestId(`p28-dealroom-toggle-${inqJson.id}`).click();
    await expect(page.getByTestId(`p28-dealroom-panel-${inqJson.id}`)).toBeVisible();
    await page.getByTestId("p28-dealroom-comp-input").fill("€1,200 fixed + campaign RU");
    await page.getByTestId("p28-dealroom-timeline-input").fill("10 days");
    await page
      .getByTestId("p28-dealroom-deliverables-input")
      .fill("2 vertical Reels + 3 Stories with tracked /go/ link & #publicité.");
    await page.getByTestId("p28-dealroom-save-btn").click();
    await expect(page.getByTestId(`p28-dealroom-status-${inqJson.id}`)).toBeVisible();

    await page.getByTestId("p28-dealroom-creator-sign-btn").click();
    await expect(page.getByTestId("p28-dealroom-token-box")).toBeVisible();
    await page.getByTestId("p28-dealroom-brand-name").fill("Camille Laurent");
    await page.getByTestId("p28-dealroom-brand-email").fill("camille@e2ebrand.test");
    await page.getByTestId("p28-dealroom-brand-sign-btn").click();
    await expect(page.getByTestId("p28-dealroom-token-box")).toBeHidden();

    const agPdfRes = await page.request.get(`/api/creator/inquiries/${inqJson.id}/agreement.pdf`);
    expect(agPdfRes.status()).toBe(200);
    expect((await agPdfRes.body()).subarray(0, 8).toString("latin1")).toBe("%PDF-1.4");
    const agJsonRes = await page.request.get(`/api/creator/inquiries/${inqJson.id}/agreement.json`);
    expect(agJsonRes.status()).toBe(200);
    expect(await agJsonRes.text()).toContain("ruvora.partnership_agreement.v1");

    // 2C. Alert Rules V2 Dry-Run Test + Personal Digest Schedule on /app/settings
    await page.goto("/app/settings");
    await expect(page.getByTestId("p28-personal-digest-card")).toBeVisible();
    const digestChk = page.getByTestId("p28-personal-digest-checkbox");
    await digestChk.check();
    await expect(digestChk).toBeChecked();
    await digestChk.uncheck();
    await expect(digestChk).not.toBeChecked();

    const ruleName = `P28 DryRun ${stamp}`;
    await page.getByTestId("alert-rule-name-input").fill(ruleName);
    await page.getByTestId("alert-rule-threshold-input").fill("5");
    await page.getByTestId("alert-rule-submit-btn").click();
    const row = page.locator(".p27-alert-rule-row", { hasText: ruleName });
    await expect(row).toBeVisible();
    await row.locator('button[data-testid^="alert-rule-dryrun-"]').click();
    await expect(row.locator('[data-testid^="alert-rule-dryrun-result-"]')).toContainText(
      "0 DB writes",
    );
    await row.locator('button[data-testid^="alert-rule-delete-"]').click();
    await expect(row).toHaveCount(0);

    // 2D. Switch to Alex to buy Mira's Storefront product + send Direct Support tip on /@mira
    await loginAs(page, "alex@ruvora.test");
    await page.goto("/@mira");
    await expect(page.getByTestId("p28-profile-bento-commerce")).toBeVisible();
    const storeArticle = page.locator('[data-testid^="p28-store-item-"]', { hasText: prodTitle });
    await expect(storeArticle).toBeVisible();
    await storeArticle.locator('button[data-testid^="p28-buy-demo-"]').click();
    await expect(storeArticle.getByTestId("p28-store-delivery-link")).toBeVisible();
    const receiptHref = await storeArticle
      .getByTestId("p28-store-receipt-link")
      .getAttribute("href");
    expect(receiptHref).toMatch(/^\/api\/store\/orders\/.+\/receipt\.json$/);
    const receiptRes = await page.request.get(receiptHref!);
    expect(receiptRes.status()).toBe(200);
    const receiptText = await receiptRes.text();
    expect(receiptText).toContain("ruvora.commerce_receipt.v1");

    // Send a €5 Direct Support tip via simulated clearing
    await page.getByTestId("p28-tip-preset-500").click();
    await page.getByTestId("p28-tip-message-input").fill(`Bravo Mira E2E ${stamp}!`);
    await page.getByTestId("p28-tip-send-demo").click();
    await expect(page.getByTestId("p28-tip-receipt-link")).toBeVisible();
    await expect(
      page.locator('[data-testid="p28-public-tip-item"]', { hasText: `Bravo Mira E2E ${stamp}!` }),
    ).toBeVisible();

    // Verify Storefront Commerce Receipt offline on /verify-receipt
    await page.goto("/verify-receipt");
    await page.getByTestId("p24-verify-tab-paste").click();
    await page.getByTestId("p24-verify-paste-textarea").fill(receiptText);
    await page.getByTestId("p24-verify-paste-btn").click();
    await expect(page.getByTestId("sha256-commerce-receipt-v1-ok")).toBeVisible();
    await expect(page.getByTestId("ed25519-verify-badge")).toHaveAttribute(
      "data-status",
      "VERIFIED",
    );

    // 390px mobile zero-overflow on /@mira Bento Luxe V3
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/@mira");
    await expect(page.getByTestId("p28-profile-bento-commerce")).toBeVisible();
    await assertZeroOverflow(page);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("3. Advertiser SaaS Plans (AGENCY + White-Label + Invoice PDF + Digest Toggle), UGC Pre-Check Widget, Frost Intensity & Cmd+K V13", async ({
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
    const origin = new URL(page.url()).origin;

    // Ensure studio@ruvora.test has ample simulated balance for SaaS AGENCY upgrade
    const depRes = await page.request.post("/api/payments/deposit", {
      headers: { origin },
      data: { amountMinor: "30000", idempotencyKey: `e2e-p28-saas-${Date.now()}` },
    });
    expect(depRes.status()).toBe(200);

    // 3A. SaaS Plan upgrade to AGENCY + white-label + watermarked invoice PDF + digest toggle
    await page.goto("/app/advertiser?tab=ops");
    await expect(page.getByTestId("p28-workspace-saas-card")).toBeVisible();
    await page.getByTestId("p28-plan-option-AGENCY").click();
    await page.getByTestId("p28-whitelabel-name-input").fill("Studio Lumiere Agency");
    await page.getByTestId("p28-saas-apply-btn").click();
    await expect(page.getByTestId("p28-saas-active-plan")).toContainText("AGENCY");

    const invRes = await page.request.get("/api/workspaces/self/subscription/invoice.pdf");
    expect(invRes.status()).toBe(200);
    expect(invRes.headers()["x-ruvora-watermark"]).toMatch(/^FWM-/);
    expect((await invRes.body()).subarray(0, 8).toString("latin1")).toBe("%PDF-1.4");

    const wsDigestChk = page.getByTestId("p28-workspace-digest-checkbox");
    await wsDigestChk.check();
    await expect(wsDigestChk).toBeChecked();
    await wsDigestChk.uncheck();
    await expect(wsDigestChk).not.toBeChecked();

    // 3B. Frost Intensity control in DisplayAmbiencePopover & Cmd+K V13
    await page.getByTestId("p27-display-menu-trigger").click();
    await expect(page.getByTestId("p28-frost-selector")).toBeVisible();
    await page.getByTestId("p28-frost-light").click();
    await expect(page.locator("html")).toHaveAttribute("data-frost", "light");
    await page.getByTestId("p28-frost-dense").click();
    await expect(page.locator("html")).toHaveAttribute("data-frost", "dense");
    await page.getByTestId("p28-frost-signature").click();
    await expect(page.locator("html")).toHaveAttribute("data-frost", "signature");
    await page.keyboard.press("Escape");

    await page.keyboard.press("Control+k");
    const cmdInput = page.getByTestId("command-palette-input");
    await expect(cmdInput).toBeVisible();
    await cmdInput.fill("dense");
    await page.keyboard.press("Enter");
    await expect(page.locator("html")).toHaveAttribute("data-frost", "dense");
    // Restore signature frost default
    await page.keyboard.press("Control+k");
    await cmdInput.fill("signature");
    await page.keyboard.press("Enter");
    await expect(page.locator("html")).toHaveAttribute("data-frost", "signature");

    // 3C. Automated UGC Deliverable Pre-Check Widget on /app/advertiser?tab=creators
    await page.goto("/app/advertiser?tab=creators");
    await expect(page.getByTestId("p28-ugc-precheck-widget")).toBeVisible();
    await page
      .getByTestId("p28-ugc-precheck-url")
      .fill("https://www.youtube.com/watch?v=ruvora-e2e-28");
    await page.getByTestId("p28-ugc-precheck-promo").fill("MIRA20");
    await page.getByTestId("p28-ugc-precheck-caption").fill("Partenariat #publicité code MIRA20");
    await page.getByTestId("p28-ugc-precheck-submit").click();
    await expect(page.getByTestId("p28-ugc-precheck-score")).toContainText("100/100");

    // Reject private SSRF URL cleanly
    await page.getByTestId("p28-ugc-precheck-url").fill("http://127.0.0.1/secret");
    await page.getByTestId("p28-ugc-precheck-submit").click();
    await expect(page.getByTestId("p28-ugc-precheck-results")).toContainText("SSRF_HOST_SAFE");

    // 390px mobile zero-overflow
    for (const route of ["/app/advertiser?tab=ops", "/app/advertiser?tab=creators"]) {
      await page.goto(route);
      await assertZeroOverflow(page);
    }

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("4. Admin Revenue & Margin P&L Console (/admin?tab=economy) & Mobile 390px Zero-Overflow", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAs(page, "admin@ruvora.test");
    await page.goto("/admin?tab=economy");

    const pnlCard = page.getByTestId("p28-admin-revenue-pnl");
    await expect(pnlCard).toBeVisible();
    await expect(page.getByTestId("p28-pnl-download-json")).toBeVisible();
    await expect(page.getByTestId("p28-pnl-download-csv")).toBeVisible();

    const pnlApiRes = await page.request.get("/api/admin/economy/revenue-pnl");
    expect(pnlApiRes.status()).toBe(200);
    const pnlJson = (await pnlApiRes.json()) as {
      summary: {
        totalPlatformRevenueMinor: string;
        origins: { kind: string; amountMinor: string }[];
      };
    };
    const sum = pnlJson.summary.origins.reduce((acc, o) => acc + BigInt(o.amountMinor), 0n);
    expect(sum.toString()).toBe(pnlJson.summary.totalPlatformRevenueMinor);

    await assertZeroOverflow(page);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
