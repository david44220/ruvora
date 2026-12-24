import "dotenv/config";
import { createHmac, randomUUID } from "node:crypto";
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
    if (res.ok()) return;
  }
  await page.waitForTimeout(30_000 - (Date.now() % 30_000) + 250);
  const retry = await page.request.post("/api/security/mfa/step-up", {
    headers: { origin },
    data: { password, code: totpCode(secret, Date.now()) },
  });
  expect(retry.status()).toBe(200);
}

async function assertZeroOverflow(page: Page, width = 390, height = 844) {
  await page.setViewportSize({ width, height });
  await page.waitForTimeout(150);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test.describe("Pass 21 — Zero-Trust Security, Ed25519 Offline Verification, Legal Center, Panic Lock & Threat Radar", () => {
  test("Public /.well-known endpoints, CSP report ingestion, /status Seal Modal, /economy Governance Changelog + Ed25519 WebCrypto verifier & enriched /privacy /terms", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    // 1. /.well-known/ruvora-signing-key.json (Ed25519 public key, zero secrets)
    const keyRes = await page.request.get("/.well-known/ruvora-signing-key.json");
    expect(keyRes.status()).toBe(200);
    const keyDoc = (await keyRes.json()) as {
      schema: string;
      algorithm: string;
      keyId: string;
      publicKeySpkiBase64: string;
      publicKeyPem: string;
    };
    expect(keyDoc.schema).toBe("ruvora.signing_key.v1");
    expect(keyDoc.algorithm).toBe("Ed25519");
    expect(keyDoc.keyId).toMatch(/^ruv-ed25519-/);
    expect(keyDoc.publicKeyPem).toContain("BEGIN PUBLIC KEY");
    expect(JSON.stringify(keyDoc)).not.toContain("PRIVATE KEY");

    // 2. /.well-known/security.txt (RFC 9116)
    const secTxtRes = await page.request.get("/.well-known/security.txt");
    expect(secTxtRes.status()).toBe(200);
    const secTxt = await secTxtRes.text();
    expect(secTxt).toContain("Contact:");
    expect(secTxt).toContain("Preferred-Languages: fr, en");
    expect(secTxt).toContain("/.well-known/ruvora-signing-key.json");

    // 3. POST /api/security/csp-report (valid 204 + oversized >8KB rejected 413)
    const cspOk = await page.request.post("/api/security/csp-report", {
      headers: { "content-type": "application/csp-report" },
      data: JSON.stringify({
        "csp-report": {
          "document-uri": "http://localhost:3000/status?secret=stripme",
          "blocked-uri": "https://evil.invalid/x.js?token=123",
          "violated-directive": "script-src",
          "effective-directive": "script-src",
        },
      }),
    });
    expect(cspOk.status()).toBe(204);

    const cspTooLarge = await page.request.post("/api/security/csp-report", {
      headers: { "content-type": "application/csp-report" },
      data: "x".repeat(9000),
    });
    expect(cspTooLarge.status()).toBe(413);

    // 4. /status with Reporting-Endpoints header, Circuit Breaker card & clickable Ed25519 Seal modal
    const statusRes = await page.goto("/status");
    expect(statusRes?.status()).toBe(200);
    expect(statusRes?.headers()["reporting-endpoints"]).toContain("/api/security/csp-report");
    await expect(page.getByTestId("status-circuit-breaker-card")).toBeVisible();
    await page.getByTestId("status-crypto-seal-btn").click();
    await expect(page.getByTestId("crypto-seal-modal")).toBeVisible();
    await expect(page.getByTestId("crypto-seal-modal")).toContainText(keyDoc.keyId);
    await page.getByTestId("crypto-seal-modal-close").click();
    await assertZeroOverflow(page);

    // 5. /economy Governance Changelog + Browser WebCrypto SHA-256 + Ed25519 Verification
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/economy");
    await expect(page.getByTestId("economy-governance-changelog")).toBeVisible();

    const solvencyRes = await page.request.get("/api/public/economy/solvency-proof");
    expect(solvencyRes.status()).toBe(200);
    expect(solvencyRes.headers()["x-ruvora-signature-ed25519"]).toBeTruthy();
    const solvencyText = await solvencyRes.text();

    await page.getByTestId("sha256-verifier-file-input").setInputFiles({
      name: "ruvora-solvency-proof.json",
      mimeType: "application/json",
      buffer: Buffer.from(solvencyText, "utf8"),
    });
    await expect(page.getByTestId("sha256-match-badge")).toBeVisible();
    await expect(page.getByTestId("ed25519-verify-badge")).toBeVisible();
    await expect(page.getByTestId("ed25519-verify-badge")).toHaveAttribute(
      "data-status",
      "VERIFIED",
    );

    // 6. Enriched /privacy & /terms pages (desktop + 390px mobile 0px overflow)
    await page.goto("/privacy");
    await expect(page.getByTestId("legal-page-privacy")).toBeVisible();
    await expect(page.getByTestId("privacy-retention-matrix")).toBeVisible();
    await expect(page.getByTestId("legal-print-btn")).toBeVisible();
    await assertZeroOverflow(page);

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/terms");
    await expect(page.getByTestId("legal-page-terms")).toBeVisible();
    await assertZeroOverflow(page);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("Denylist UI + server guard, Wallet Ed25519 proofs, Panic Lock + Admin Threat Radar, Unlock & 1-Click Sudo MFA Lock", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    const tag = randomUUID().slice(0, 8);
    const freshEmail = `p21-e2e-${tag}@ruvora.test`;
    const strongPass = `P21-E2E-Vault!${tag}#99`;

    // 1. Register page: denylist warning shows immediately on leaked password, then register with strong password
    await page.goto("/register");
    const appOrigin = new URL(page.url()).origin;
    await page.getByTestId("register-password-input").fill("password123456");
    await expect(page.getByTestId("register-password-input-denylist")).toBeVisible();

    // Server also rejects compromised password fail-closed with 400
    const weakRegRes = await page.request.post("/api/auth/register", {
      headers: { origin: appOrigin },
      data: {
        email: freshEmail,
        password: "password123456",
        displayName: "Weak Tester",
        role: "CREATOR",
        locale: "fr",
      },
    });
    expect(weakRegRes.status()).toBe(400);

    // Register via UI with strong password
    await page.locator('input[name="displayName"]').fill(`Pass21 User ${tag}`);
    await page.locator('input[name="email"]').fill(freshEmail);
    await page.getByTestId("register-password-input").fill(strongPass);
    await expect(page.getByTestId("register-password-input-denylist")).toBeHidden();
    await page.locator("form button.button").click();
    await page.waitForURL("**/onboarding", { timeout: 20_000 });

    // Complete onboarding so authenticated /app/* screens are unlocked
    await page.locator('input[name="handle"]').fill(`p21usr${tag.slice(0, 6)}`);
    await page.locator('input[name="country"]').fill("FR");
    await page.locator('input[name="adult"]').check();
    await page.locator('input[name="terms"]').check();
    await page.getByTestId("profile-save-btn").click();
    await page.waitForURL("**/app**", { timeout: 20_000 });

    // 2. Wallet Ed25519 Balance Attestation & Receipts Bundle + Seal Modal
    await page.goto("/app/wallet");
    await expect(page.getByTestId("wallet-crypto-proofs-panel")).toBeVisible();
    await page.getByTestId("wallet-inspect-seal-btn").click();
    await expect(page.getByTestId("crypto-seal-modal")).toBeVisible();
    await page.getByTestId("crypto-seal-modal-close").click();

    const attRes = await page.request.get("/api/wallet/balance-attestation");
    expect(attRes.status()).toBe(200);
    expect(attRes.headers()["x-ruvora-signature-ed25519"]).toBeTruthy();
    const attText = await attRes.text();
    expect(attText).not.toContain(freshEmail);

    const bundleRes = await page.request.get("/api/wallet/receipts-bundle");
    expect(bundleRes.status()).toBe(200);
    expect(bundleRes.headers()["x-ruvora-signature-ed25519"]).toBeTruthy();

    // 3. Security Center: Smart Table Toolbar on Sessions + Emergency Panic Lock
    await page.goto("/app/security");
    await expect(page.getByTestId("security-sessions-toolbar")).toBeVisible();
    await expect(page.getByTestId("security-panic-lock-panel")).toBeVisible();

    await page.getByTestId("panic-lock-password-input").fill(strongPass);
    await page.getByTestId("panic-lock-confirm-input").fill("LOCK");
    await page.getByTestId("panic-lock-submit-btn").click();
    await page.waitForURL(/\/login/, { timeout: 15_000 });

    // Verify locked user cannot log back in
    const blockedLogin = await page.request.post("/api/auth/login", {
      headers: { origin: appOrigin },
      data: { email: freshEmail, password: strongPass },
    });
    expect(blockedLogin.status()).toBe(401);

    // 4. Sign in as seeded Admin reviewer, step-up MFA, inspect Threat Radar, clear Panic Lock & test 1-click Sudo MFA Lock
    await page.goto("/login");
    const adminEmail = "demo-admin-reviewer@ruvora.test";
    await page.locator('input[name="email"]').fill(adminEmail);
    await page.getByTestId("login-password-input").fill(DEMO_PASSWORD);
    await page.locator("form button.button").click();
    await page.waitForURL(/\/(app|admin|onboarding)/, { timeout: 15_000 });

    // Step-up Admin MFA via API so privileged Threat Radar actions succeed
    const meRes = await page.request.get("/api/session");
    expect(meRes.status()).toBe(200);
    const meJson = (await meRes.json()) as { user: { id: string } };
    await stepUpSeededAdmin(page, appOrigin, meJson.user.id, DEMO_PASSWORD);

    await page.goto("/admin?tab=audit");
    await expect(page.getByTestId("admin-threat-radar-panel")).toBeVisible();
    await expect(page.getByTestId("admin-circuit-breaker-panel")).toBeVisible();
    await expect(page.getByTestId("admin-panic-locked-queue")).toBeVisible();
    await expect(page.getByTestId("admin-mfa-sudo-lock-btn")).toBeVisible();

    // Switch Threat Radar window 7d -> 24h & click panic tile to filter audit search
    await page.getByTestId("threat-radar-window-7d").click();
    await page.getByTestId("threat-radar-window-24h").click();
    await page.getByTestId("threat-radar-tile-panic").click();
    await expect(page.getByTestId("admin-audit-search")).toHaveValue("ACCOUNT_PANIC_LOCKED");

    // Clear the fresh user's Panic Lock from the Admin queue
    const panicRow = page
      .getByTestId("admin-panic-locked-queue")
      .locator(".p21-panic-user-row", { hasText: `Pass21 User ${tag}` });
    await expect(panicRow).toBeVisible();
    await panicRow.locator("input").fill("Identity confirmed in E2E security audit");
    await panicRow.locator("button").click();
    await expect(panicRow).toBeHidden({ timeout: 10_000 });

    // Voluntary 1-Click Admin Sudo MFA Lock immediately closes the 15-min privileged window
    await page.getByTestId("admin-mfa-sudo-lock-btn").click();
    await expect(page.getByTestId("admin-mfa-sudo-lock-btn")).toBeHidden({ timeout: 10_000 });
    await expect(page.getByTestId("admin-mfa-countdown-pill")).toHaveClass(/is-expired/);

    // Verify 0px horizontal overflow on Admin Audit at 390px mobile
    await assertZeroOverflow(page);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
