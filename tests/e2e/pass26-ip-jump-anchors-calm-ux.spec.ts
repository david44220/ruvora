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

test.describe("Pass 26 — IP-Jump, Export Burst, Key Pinning/RFC 9530 Digest/ETag, Signed Audit Chain Proof, Policy Dry-Run, Zero-Upload Document Anchors, Saved Notes/CSV, Agency Executive Digest, Event Pre-Flight & Calm UX", () => {
  test("Public RFC 9530 Content-Digest + 304 ETag + /verify-receipt Ed25519 Key Pinning & Zero-Upload Anchor Local File Match", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    // 1. Verify RFC 9530 Content-Digest, strong 64-hex ETag & 304 Not Modified on signing-key & public status
    const keyRes1 = await page.request.get("/.well-known/ruvora-signing-key.json");
    expect(keyRes1.status()).toBe(200);
    const keyEtag = keyRes1.headers()["etag"];
    const keyDigest = keyRes1.headers()["content-digest"];
    expect(keyEtag).toMatch(/^"[a-f0-9]{64}"$/);
    expect(keyDigest).toMatch(/^sha-256=:[A-Za-z0-9+/=]+:$/);
    const keyJson = (await keyRes1.json()) as { publicKeyFingerprintSha256: string };
    expect(keyJson.publicKeyFingerprintSha256).toMatch(/^[a-f0-9]{64}$/);

    const keyRes304 = await page.request.get("/.well-known/ruvora-signing-key.json", {
      headers: { "if-none-match": keyEtag! },
    });
    expect(keyRes304.status()).toBe(304);

    const statusRes1 = await page.request.get("/api/public/status");
    expect(statusRes1.status()).toBe(200);
    expect(statusRes1.headers()["content-digest"]).toMatch(/^sha-256=:[A-Za-z0-9+/=]+:$/);
    const statusEtag = statusRes1.headers()["etag"];
    expect(statusEtag).toMatch(/^"[a-f0-9]{64}"$/);
    const statusRes304 = await page.request.get("/api/public/status", {
      headers: { "if-none-match": statusEtag! },
    });
    expect(statusRes304.status()).toBe(304);

    // 2. Open /verify-receipt -> Key Pinning bar (#pubkey-fp-copy) + offline pin verification
    await page.goto("/verify-receipt");
    await expect(page.getByTestId("pubkey-fingerprint-bar")).toBeVisible();
    await expect(page.getByTestId("pubkey-fingerprint-value")).toContainText(
      keyJson.publicKeyFingerprintSha256,
    );
    await expect(page.locator("#pubkey-fp-copy")).toBeVisible();

    const bundleRes = await page.request.get("/api/public/transparency-bundle.json");
    expect(bundleRes.status()).toBe(200);
    const bundleText = await bundleRes.text();

    await page.getByTestId("verify-key-pin-input").fill(keyJson.publicKeyFingerprintSha256);
    await page.getByTestId("p24-verify-tab-paste").click();
    await page.getByTestId("p24-verify-paste-textarea").fill(bundleText);
    await page.getByTestId("p24-verify-paste-btn").click();

    await expect(page.getByTestId("ed25519-verify-badge")).toHaveAttribute(
      "data-status",
      "VERIFIED",
    );
    await expect(page.getByTestId("verify-key-pin-badge")).toHaveAttribute("data-matched", "true");

    // Wrong pin immediately flags mismatch offline
    await page.getByTestId("verify-key-pin-input").fill("0".repeat(64));
    await expect(page.getByTestId("verify-key-pin-badge")).toHaveAttribute("data-matched", "false");

    await assertZeroOverflow(page);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("Creator flow: Security Compact Accordions, Exports Menu, Zero-Upload Document Anchor -> Offline Local File Verify, Saved Offer Note & Wallet Calm Menu", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.goto("/login");
    await page.fill('input[name="email"]', "mira@ruvora.test");
    await page.fill('input[name="password"]', DEMO_PASSWORD);
    await page.getByRole("button", { name: /^(Log in|Se connecter)$/i }).click();
    await page.waitForURL("**/app");

    // 1. /app/security — Compact Accordions + Calm Exports & Tools menu
    await page.goto("/app/security");
    await expect(page.getByTestId("security-compact-toggle")).toBeVisible();
    await expect(page.getByTestId("sec-accordion-travel-lock")).toHaveAttribute("open", "");
    await page.getByTestId("security-compact-toggle").click();
    await expect(page.getByTestId("sec-accordion-travel-lock")).not.toHaveAttribute("open", "");
    await page.getByTestId("security-compact-toggle").click();
    await expect(page.getByTestId("sec-accordion-travel-lock")).toHaveAttribute("open", "");

    // Open & Escape-close calm Exports & Tools menu
    await page.getByTestId("security-exports-menu-trigger").click();
    await expect(page.getByTestId("security-exports-menu-popover")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("security-exports-menu-popover")).toHaveCount(0);

    // 2. Zero-Upload Document Anchor (100% browser WebCrypto SHA-256 -> Certificate -> Offline Verify)
    await page.getByTestId("security-tab-passkeys").click();
    await expect(page.getByTestId("document-anchor-card")).toBeVisible();
    const localFileBytes = Buffer.from(`Ruvora-ZeroUpload-Contract-E2E-${Date.now()}`, "utf8");
    await page.getByTestId("anchor-local-file-input").setInputFiles({
      name: "brand-contract-v2.txt",
      mimeType: "text/plain",
      buffer: localFileBytes,
    });
    await expect(page.getByTestId("anchor-computed-sha256")).toBeVisible();
    await page.getByTestId("anchor-label-input").fill("Brand Contract E2E");
    await page.getByTestId("anchor-submit-btn").click();

    await expect(page.getByTestId("document-anchors-list")).toContainText("Brand Contract E2E");
    const certHref = await page
      .locator('[data-testid^="anchor-cert-"]')
      .first()
      .getAttribute("href");
    expect(certHref).toBeTruthy();
    const certRes = await page.request.get(certHref!);
    expect(certRes.status()).toBe(200);
    expect(certRes.headers()["x-ruvora-watermark"]).toMatch(/^FWM-/);
    const certText = await certRes.text();

    // Clean up anchor right after fetching certificate
    await page.locator('[data-testid^="anchor-del-"]').first().click();

    // Verify certificate + original local file offline in /verify-receipt!
    await page.goto("/verify-receipt");
    await page.getByTestId("p24-verify-tab-paste").click();
    await page.getByTestId("p24-verify-paste-textarea").fill(certText);
    await page.getByTestId("p24-verify-paste-btn").click();
    await expect(page.getByTestId("sha256-document-anchor-v1-ok")).toBeVisible();
    await expect(page.getByTestId("ed25519-verify-badge")).toHaveAttribute(
      "data-status",
      "VERIFIED",
    );

    await page.getByTestId("verify-anchor-local-file").setInputFiles({
      name: "brand-contract-v2.txt",
      mimeType: "text/plain",
      buffer: localFileBytes,
    });
    await expect(page.getByTestId("verify-anchor-file-match-badge")).toHaveAttribute(
      "data-matched",
      "true",
    );

    // 3. /app/opportunities — Save Offer -> Private Note -> Export Saved (.csv)
    await page.goto("/app/opportunities");
    await expect(page.getByTestId("opp-export-saved-csv")).toBeVisible();
    const firstCard = page.locator('[data-testid^="opp-card-"]').first();
    const saveBtn = firstCard.locator('[data-testid^="opp-save-btn-"]');
    await expect(saveBtn).toBeVisible();
    if ((await saveBtn.getAttribute("aria-pressed")) !== "true") {
      await saveBtn.click();
      await expect(saveBtn).toHaveAttribute("aria-pressed", "true");
    }
    const noteInput = firstCard.locator('[data-testid^="saved-note-input-"]');
    await expect(noteInput).toBeVisible();
    await noteInput.fill("Priorite Reels Q1");
    await firstCard.locator('[data-testid^="saved-note-save-"]').click();
    await expect(firstCard.locator('[data-testid^="saved-note-editor-"]')).toContainText(
      /saved|enregistr/i,
    );
    const csvRes = await page.request.get("/api/saved-campaigns/export.csv");
    expect(csvRes.status()).toBe(200);
    expect(await csvRes.text()).toContain("Priorite Reels Q1");

    // 4. /app/wallet — Calm Exports & Tools menu + CmdK V11
    await page.goto("/app/wallet");
    await page.getByTestId("wallet-exports-menu-trigger").click();
    await expect(page.getByTestId("wallet-exports-menu-popover")).toBeVisible();
    await page.keyboard.press("Escape");

    // CmdK V11 search for Pass 26 Zero-Upload Document Anchors
    await page.keyboard.press("Control+k");
    await expect(page.getByTestId("command-palette-dialog")).toBeVisible();
    await page.getByTestId("command-palette-input").fill("anchor");
    await expect(page.getByTestId("command-palette-dialog")).toContainText(/Anchor|Ancrage/i);
    await page.keyboard.press("Escape");

    await assertZeroOverflow(page);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("Advertiser & Admin flows: Agency Executive Digest, Event Pre-Flight (0–100), 12-Tile Threat Radar, Signed Audit Chain Proof & Policy Dry-Run", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    // 1. Advertiser: Executive Digest & Sponsored Event Pre-Flight
    await page.goto("/login");
    await page.fill('input[name="email"]', "studio@ruvora.test");
    await page.fill('input[name="password"]', DEMO_PASSWORD);
    await page.getByRole("button", { name: /^(Log in|Se connecter)$/i }).click();
    await page.waitForURL("**/app");

    await page.goto("/app/advertiser?tab=ops");
    await expect(page.getByTestId("workspace-executive-digest-card")).toBeVisible();
    const digestPdfHref = await page
      .getByTestId("workspace-executive-digest-pdf-btn")
      .getAttribute("href");
    const digestPdfRes = await page.request.get(digestPdfHref!);
    expect(digestPdfRes.status()).toBe(200);
    expect(digestPdfRes.headers()["content-type"]).toContain("application/pdf");
    expect(digestPdfRes.headers()["x-ruvora-watermark"]).toMatch(/^FWM-/);

    await page.goto("/app/event-studio?tab=create");
    await expect(page.getByTestId("event-preflight-readiness-card")).toBeVisible();
    await page.getByTestId("event-preflight-run-btn").click();
    await expect(page.getByTestId("event-preflight-score")).toBeVisible();
    await expect(page.getByTestId("event-preflight-checks")).toBeVisible();

    // 2. Admin: 12-tile Threat Radar, Signed Audit Chain Proof & Read-Only Policy Dry-Run
    await page.context().clearCookies();
    await page.goto("/login");
    await page.fill('input[name="email"]', "admin@ruvora.test");
    await page.fill('input[name="password"]', DEMO_PASSWORD);
    await page.getByRole("button", { name: /^(Log in|Se connecter)$/i }).click();
    await page.waitForURL("**/app");

    const origin = new URL(page.url()).origin;
    const meRes = await page.request.get("/api/dashboard");
    const me = (await meRes.json()) as { user: { id: string } };
    await stepUpSeededAdmin(page, origin, me.user.id, DEMO_PASSWORD);

    await page.goto("/admin?tab=audit");
    await expect(page.getByTestId("threat-radar-tile-ipJumps")).toBeVisible();
    await expect(page.getByTestId("threat-radar-tile-exportBursts")).toBeVisible();
    await expect(page.getByTestId("admin-audit-chain-proof-card")).toBeVisible();
    await expect(page.getByTestId("admin-policy-dry-run-card")).toBeVisible();

    // Download & verify Signed Audit Chain Proof (17th schema)
    const chainRes = await page.request.get("/api/admin/audit/chain-proof.json");
    expect(chainRes.status()).toBe(200);
    expect(chainRes.headers()["x-ruvora-watermark"]).toMatch(/^FWM-/);
    const chainText = await chainRes.text();

    // Execute Read-Only Policy Dry-Run in UI
    await page.getByTestId("admin-dry-run-submit-btn").click();
    await expect(page.getByTestId("admin-dry-run-impact-badge")).toBeVisible();
    await expect(page.getByTestId("admin-dry-run-findings")).toBeVisible();

    // Verify Signed Audit Chain Proof offline in /verify-receipt
    await page.goto("/verify-receipt");
    await page.getByTestId("p24-verify-tab-paste").click();
    await page.getByTestId("p24-verify-paste-textarea").fill(chainText);
    await page.getByTestId("p24-verify-paste-btn").click();
    await expect(page.getByTestId("sha256-audit-chain-proof-v1-ok")).toBeVisible();
    await expect(page.getByTestId("audit-chain-verify-badge")).toHaveAttribute(
      "data-valid",
      "true",
    );
    await expect(page.getByTestId("ed25519-verify-badge")).toHaveAttribute(
      "data-status",
      "VERIFIED",
    );

    await assertZeroOverflow(page);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
