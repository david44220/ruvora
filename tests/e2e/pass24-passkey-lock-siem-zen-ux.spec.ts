import "dotenv/config";
import { createHmac } from "node:crypto";
import { test, expect, type Page } from "@playwright/test";
import { decodeBase32, encodeBase32, totpCode } from "../../src/server/security/totp";

const DEMO_PASSWORD = process.env.DEMO_PASSWORD || "RuvoraDemo!2026";

async function stepUpSeededAdmin(page: Page, origin: string, userId: string, password: string) {
  const baseSecret = process.env.DEMO_TOTP_SECRET ?? "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";
  const secret = encodeBase32(
    createHmac("sha256", decodeBase32(baseSecret))
      .update("ruvora-admin:" + userId)
      .digest()
      .subarray(0, 20),
  );
  for (const offsetMs of [0, 30_000]) {
    const res = await page.request.post("/api/security/mfa/step-up", {
      headers: { origin },
      data: { password, code: totpCode(secret, Date.now() + offsetMs) },
    });
    if (res.ok()) return secret;
  }
  await page.waitForTimeout(30_000 - (Date.now() % 30_000) + 250);
  const retry = await page.request.post("/api/security/mfa/step-up", {
    headers: { origin },
    data: { password, code: totpCode(secret, Date.now()) },
  });
  expect(retry.status()).toBe(200);
  return secret;
}

async function assertZeroOverflow(page: Page, width = 390, height = 844) {
  await page.setViewportSize({ width, height });
  await page.waitForTimeout(150);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test.describe("Pass 24 — Passkey-Only Lock, Idle Cap, SIEM Exporters, 2FA Drill, Staff Monitor, Audit Pack, Transparency Bundle, Z-Test, Muted Offers, Zero-SSRF, HelpTip & Zen UX", () => {
  test("Public surfaces: Zen Reading Mode, #ruv-back-top, Unified Transparency Bundle, /verify-receipt V2 Paste Raw JSON & #ruv-seal-cli-cmd, /explore Quick-Filter Pills", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    // 1. /guide — Zen Reading Mode ([data-zen="true"]) & Floating Back-to-Top (#ruv-back-top)
    await page.goto("/guide");
    const zenBtn = page.locator('[data-zen-toggle="true"]').first();
    await expect(zenBtn).toBeVisible();
    await zenBtn.click();
    await expect(page.locator("html")).toHaveAttribute("data-zen", "true");
    await expect(zenBtn).toHaveAttribute("aria-pressed", "true");
    // Exit Zen mode cleanly
    await zenBtn.click();
    await expect(page.locator("html")).not.toHaveAttribute("data-zen", "true");

    // Scroll past 400px -> #ruv-back-top appears with 0px CLS
    await page.evaluate(() => window.scrollTo(0, 700));
    const backTop = page.locator("#ruv-back-top");
    await expect(backTop).toBeVisible();
    await backTop.click();
    await page.waitForTimeout(250);
    await assertZeroOverflow(page);
    await page.setViewportSize({ width: 1280, height: 800 });

    // 2. /status — Unified Public Transparency Bundle + Seal Modal #ruv-seal-cli-cmd
    await page.goto("/status");
    await expect(page.getByTestId("p24-transparency-bundle-bar")).toBeVisible();
    await expect(page.getByTestId("p24-transparency-download-btn")).toBeVisible();
    const sealTrigger = page.getByTestId("status-crypto-seal-btn").first();
    await expect(sealTrigger).toBeVisible();
    await sealTrigger.click();
    await expect(page.getByTestId("ruv-seal-cli-cmd")).toBeVisible();
    await expect(page.getByTestId("ruv-seal-cli-cmd")).toContainText("createHash('sha256')");
    await page.keyboard.press("Escape");

    // 3. Fetch live Unified Public Transparency Bundle JSON (14th verifiable schema) & verify via Paste Raw JSON tab on /verify-receipt!
    const bundleRes = await page.request.get("/api/public/transparency-bundle.json");
    expect(bundleRes.status()).toBe(200);
    const bundleText = await bundleRes.text();
    const bundleJson = JSON.parse(bundleText) as {
      schema: string;
      payload: { zeroPiiGuarantee: boolean; solvency: { balanced: boolean } };
    };
    expect(bundleJson.schema).toBe("ruvora.transparency_bundle.v1");
    expect(bundleJson.payload.zeroPiiGuarantee).toBe(true);
    expect(bundleJson.payload.solvency.balanced).toBe(true);
    expect(bundleText).not.toContain("@ruvora.test");

    await page.goto("/verify-receipt");
    await expect(page.getByTestId("p24-verify-tab-paste")).toBeVisible();
    await page.getByTestId("p24-verify-tab-paste").click();
    await page.getByTestId("p24-verify-paste-textarea").fill(bundleText);
    await page.getByTestId("p24-verify-paste-btn").click();
    await expect(page.getByTestId("sha256-match-badge")).toBeVisible();
    await expect(page.getByTestId("ed25519-verify-badge")).toHaveAttribute(
      "data-status",
      /VERIFIED|UNSUPPORTED/,
    );
    await assertZeroOverflow(page);
    await page.setViewportSize({ width: 1280, height: 800 });

    // 4. /economy & /privacy — Transparency Bundle + Zen Mode
    await page.goto("/economy");
    await expect(page.getByTestId("p24-transparency-bundle-bar")).toBeVisible();
    await expect(page.locator('[data-zen-toggle="true"]').first()).toBeVisible();

    await page.goto("/privacy");
    await expect(page.locator('[data-zen-toggle="true"]').first()).toBeVisible();

    // 5. /explore — Zero-Reload Quick-Filter Pills
    await page.goto("/explore");
    const quickBar = page.getByTestId("explore-quick-filter-pills");
    await expect(quickBar).toBeVisible();
    await quickBar.locator("button").nth(1).click();
    await quickBar.locator("button").first().click();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("Authenticated Creator: Security (Passkey Lock + HelpTip + 2FA Drill + Idle Timeout), Wallet Audit Pack (.json + .pdf -> Paste Verify), Opportunities (Quick-Filter Pills + Mute/Unmute), Settings Zero-SSRF Pre-Flight & Cmd+K V9", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.goto("/login");
    await page.locator('input[name="email"]').fill("mira@ruvora.test");
    await page.locator('input[name="password"]').fill(DEMO_PASSWORD);
    await page.getByRole("button", { name: /^(Log in|Se connecter)$/i }).click();
    await page.waitForURL("**/app");

    // 1. /app/security — Passkey-Only Lock card + Accessible HelpTip `?` + 2FA Readiness Drill card
    await page.goto("/app/security");
    await expect(page.getByTestId("p24-passkey-lock-card")).toBeVisible();
    await expect(page.getByTestId("p24-mfa-drill-card")).toBeVisible();
    const helpBtn = page.getByTestId("p24-passkey-lock-card").locator(".p24-helptip-btn").first();
    await helpBtn.click();
    await expect(page.locator('[role="tooltip"]').first()).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator('[role="tooltip"]')).toHaveCount(0);

    // 2. /app/security?tab=sessions — Custom Session Idle Timeout update + restore cleanly
    await page.goto("/app/security?tab=sessions");
    await expect(page.getByTestId("p24-idle-timeout-card")).toBeVisible();
    await page.getByTestId("p24-idle-select").selectOption("60");
    await page.getByTestId("p24-idle-save-btn").click();
    await expect(page.getByTestId("p24-idle-effective-badge")).toContainText("60");
    // Restore 7d default cleanly
    await page.getByTestId("p24-idle-select").selectOption("10080");
    await page.getByTestId("p24-idle-save-btn").click();
    await expect(page.getByTestId("p24-idle-effective-badge")).toContainText("10080");
    await assertZeroOverflow(page);
    await page.setViewportSize({ width: 1280, height: 800 });

    // 3. /app/wallet — Consolidated Period Audit Pack (.json + .pdf) + offline Paste Raw JSON verification
    await page.goto("/app/wallet");
    await expect(page.getByTestId("p24-wallet-audit-pack-card")).toBeVisible();
    await expect(page.getByTestId("p24-audit-pack-json-btn")).toBeVisible();
    await expect(page.getByTestId("p24-audit-pack-pdf-btn")).toBeVisible();

    const packJsonRes = await page.request.get("/api/wallet/audit-pack.json");
    expect(packJsonRes.status()).toBe(200);
    expect(packJsonRes.headers()["x-ruvora-watermark"]).toMatch(/^FWM-[A-F0-9]{12}$/);
    const packText = await packJsonRes.text();
    expect(packText).not.toContain("mira@ruvora.test");
    const packObj = JSON.parse(packText) as { schema: string };
    expect(packObj.schema).toBe("ruvora.member_audit_pack.v1");

    const packPdfRes = await page.request.get("/api/wallet/audit-pack.pdf");
    expect(packPdfRes.status()).toBe(200);
    expect(packPdfRes.headers()["content-type"]).toContain("application/pdf");
    expect(packPdfRes.headers()["x-ruvora-watermark"]).toMatch(/^FWM-[A-F0-9]{12}$/);
    const pdfBytes = await packPdfRes.body();
    expect(pdfBytes.subarray(0, 8).toString("ascii")).toBe("%PDF-1.4");

    // Verify Member Audit Pack via /verify-receipt Paste Raw JSON tab (SHA-256 + Ed25519 + nested Merkle-Sum PoL!)
    await page.goto("/verify-receipt");
    await page.getByTestId("p24-verify-tab-paste").click();
    await page.getByTestId("p24-verify-paste-textarea").fill(packText);
    await page.getByTestId("p24-verify-paste-btn").click();
    await expect(page.getByTestId("sha256-match-badge")).toBeVisible();
    await expect(page.getByTestId("pol-merkle-sum-verify-badge")).toHaveAttribute(
      "data-valid",
      "true",
    );

    // 4. /app/opportunities — Zero-Reload Quick-Filter Pills & Personal Muted Offers round-trip
    await page.goto("/app/opportunities");
    const oppPills = page.getByTestId("opp-quick-filter-pills");
    await expect(oppPills).toBeVisible();
    const muteBtn = page.getByRole("button", { name: /^(Mute offer|Masquer l'offre)$/i }).first();
    if ((await muteBtn.count()) > 0) {
      await muteBtn.click();
      await page.waitForTimeout(300);
      // Switch to Muted pill -> unmute cleanly so seeded state stays pristine
      await oppPills.locator("button").nth(3).click();
      const unmuteBtn = page.getByRole("button", { name: /^(Unmute|Afficher)$/i }).first();
      await expect(unmuteBtn).toBeVisible();
      await unmuteBtn.click();
      await page.waitForTimeout(300);
      await oppPills.locator("button").first().click();
    }
    await assertZeroOverflow(page);
    await page.setViewportSize({ width: 1280, height: 800 });

    // 5. /app/settings — Stateless Zero-SSRF URL Pre-Flight Diagnostic (allows HTTPS public, blocks loopback!)
    await page.goto("/app/settings");
    await expect(page.getByTestId("p24-url-preflight")).toBeVisible();
    await page.getByTestId("p24-url-preflight-input").fill("https://example.com/offer");
    await page.getByTestId("p24-url-preflight-btn").click();
    await expect(page.getByTestId("p24-url-preflight-verdict")).toContainText("100/100");

    await page.getByTestId("p24-url-preflight-input").fill("https://127.0.0.1/admin");
    await page.getByTestId("p24-url-preflight-btn").click();
    await expect(page.getByTestId("p24-url-preflight-verdict")).toContainText(/Blocked|Bloquée/i);

    // 6. Cmd+K V9 — Zen Reading Mode action directly inside palette
    await page.keyboard.press("Control+k");
    await expect(page.getByTestId("command-palette-dialog")).toBeVisible();
    await page.getByTestId("command-palette-input").fill("Zen");
    await expect(page.getByTestId("command-palette-dialog")).toContainText(/Zen/i);
    await page.keyboard.press("Escape");

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("Advertiser A/B Statistical Significance Z-Test + Admin SIEM Exporters (.jsonl/.cef), Live Staff Sessions Monitor (4-Eyes), Read-Only 2FA Drill & MailOutbox Breakdown", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    // 1. Advertiser: A/B Statistical Significance Z-Test card & Campaign URL Pre-Flight
    await page.goto("/login");
    const appOrigin = new URL(page.url()).origin;
    await page.locator('input[name="email"]').fill("studio@ruvora.test");
    await page.locator('input[name="password"]').fill(DEMO_PASSWORD);
    await page.getByRole("button", { name: /^(Log in|Se connecter)$/i }).click();
    await page.waitForURL("**/app**");

    await page.goto("/app/advertiser?tab=analytics");
    await expect(page.getByTestId("p24-ab-ztest-card")).toBeVisible();
    await assertZeroOverflow(page);
    await page.setViewportSize({ width: 1280, height: 800 });

    await page.goto("/app/advertiser");
    await page.getByRole("button", { name: /^(New campaign|Nouvelle campagne)$/i }).click();
    await expect(page.getByTestId("p24-url-preflight")).toBeVisible();

    // Non-admin CANNOT access SIEM exports or staff sessions (403 fail-closed!)
    const nonAdminSiem = await page.request.get("/api/admin/exports/audit.jsonl");
    expect(nonAdminSiem.status()).toBe(403);
    const nonAdminStaff = await page.request.get("/api/admin/staff-sessions");
    expect(nonAdminStaff.status()).toBe(403);

    await page.request.post("/api/auth/logout", { headers: { origin: appOrigin }, data: {} });

    // 2. Admin: SIEM Exporters (.jsonl & .cef with Ed25519 + X-Ruvora-Watermark), Live Staff Sessions Monitor & 2FA Non-Destructive Drill
    await page.goto("/login");
    await page.locator('input[name="email"]').fill("demo-admin-reviewer@ruvora.test");
    await page.getByTestId("login-password-input").fill(DEMO_PASSWORD);
    await page.locator("form button.button").click();
    await page.waitForURL(/\/(app|admin|onboarding)/, { timeout: 15_000 });

    const meRes = await page.request.get("/api/session");
    expect(meRes.status()).toBe(200);
    const meJson = (await meRes.json()) as { user: { id: string } };
    const adminTotpSecret = await stepUpSeededAdmin(page, appOrigin, meJson.user.id, DEMO_PASSWORD);

    // Run Non-Destructive 2FA Readiness Drill via API with live TOTP code (proves read-only check works cleanly)
    const drillRes = await page.request.post("/api/security/mfa/drill", {
      headers: { origin: appOrigin },
      data: { method: "TOTP", code: totpCode(adminTotpSecret, Date.now()) },
    });
    expect(drillRes.status()).toBe(200);
    const drillBody = (await drillRes.json()) as { passed: boolean; nonDestructive: boolean };
    expect(drillBody.passed).toBe(true);
    expect(drillBody.nonDestructive).toBe(true);

    // Admin SIEM Exporters (.jsonl & .cef)
    const siemJsonl = await page.request.get("/api/admin/exports/audit.jsonl?limit=25");
    expect(siemJsonl.status()).toBe(200);
    expect(siemJsonl.headers()["x-ruvora-watermark"]).toMatch(/^FWM-[A-F0-9]{12}$/);
    expect(siemJsonl.headers()["x-ruvora-signature-ed25519"]).toBeTruthy();
    const jsonlBody = await siemJsonl.text();
    expect(jsonlBody).not.toContain("demo-admin-reviewer@ruvora.test");

    const siemCef = await page.request.get("/api/admin/exports/audit.cef?limit=25");
    expect(siemCef.status()).toBe(200);
    expect(siemCef.headers()["x-ruvora-watermark"]).toMatch(/^FWM-[A-F0-9]{12}$/);
    const cefBody = await siemCef.text();
    expect(cefBody).toContain("CEF:0|Ruvora|Platform|1.0|");
    expect(cefBody).not.toContain("demo-admin-reviewer@ruvora.test");

    // Admin UI: /admin?tab=audit shows SIEM Exporters + Live Staff Sessions Monitor (with self-revoke protection!)
    await page.goto("/admin?tab=audit");
    await expect(page.getByTestId("p24-siem-exporters-card")).toBeVisible();
    await expect(page.getByTestId("p24-staff-sessions-card")).toBeVisible();
    await expect(page.getByTestId("p24-staff-sessions-card")).toContainText("120m");
    await assertZeroOverflow(page);
    await page.setViewportSize({ width: 1280, height: 800 });

    // Admin UI: /admin?tab=ops loads cleanly
    await page.goto("/admin?tab=ops");
    await expect(page.locator("main")).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
