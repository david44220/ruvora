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

test.describe("Pass 25 — Travel Lock, Member IP Allowlist, Structuring/Lookalike Shields, Blocked Domains, Closure Pre-Flight, Cold Recovery Kit, Dossier 360, Backup Attestation, Batch/Rollback Verifier & Clarity UX", () => {
  test("Public /verify-receipt Offline Batch Verifier + Checkpoint Anti-Rollback Comparator (A -> B) & /explore Filter Reset Chip", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    const [bundleRes, checkpointRes] = await Promise.all([
      page.request.get("/api/public/transparency-bundle.json"),
      page.request.get("/api/public/economy/merkle-checkpoint"),
    ]);
    expect(bundleRes.status()).toBe(200);
    expect(checkpointRes.status()).toBe(200);
    const bundleText = await bundleRes.text();
    const checkpointText = await checkpointRes.text();
    const cpA = JSON.parse(checkpointText) as {
      schema: string;
      payload: {
        sequence: number;
        entryCount: number;
        rootHash: string;
        previousRootHash: string | null;
        createdAt: string;
      };
    };

    // Synthesize monotonic Checkpoint B chained on Checkpoint A
    const cpB = {
      ...cpA,
      payload: {
        ...cpA.payload,
        sequence: cpA.payload.sequence + 1,
        entryCount: cpA.payload.entryCount + 3,
        previousRootHash: cpA.payload.rootHash,
        rootHash: "b".repeat(64),
        createdAt: new Date(new Date(cpA.payload.createdAt).getTime() + 60_000).toISOString(),
      },
    };
    const cpBText = JSON.stringify(cpB);

    await page.goto("/verify-receipt");
    await expect(page.getByTestId("verify-batch-card")).toBeVisible();
    await expect(page.getByTestId("verify-rollback-card")).toBeVisible();

    // 1. Offline Batch Multi-Artifact Verifier (2 files simultaneously, 0 POSTs)
    await page.getByTestId("verify-batch-file-input").setInputFiles([
      {
        name: "transparency-bundle.json",
        mimeType: "application/json",
        buffer: Buffer.from(bundleText, "utf8"),
      },
      {
        name: "merkle-checkpoint.json",
        mimeType: "application/json",
        buffer: Buffer.from(checkpointText, "utf8"),
      },
    ]);
    await expect(page.getByTestId("verify-batch-summary-badge")).toContainText("2/2");
    await expect(page.getByTestId("verify-batch-results").locator("li")).toHaveCount(2);

    // 2. Offline Checkpoint Anti-Rollback Comparator (A -> B valid, B -> A rollback rejected!)
    await page.getByTestId("verify-rollback-input-a").fill(checkpointText);
    await page.getByTestId("verify-rollback-input-b").fill(cpBText);
    await page.getByTestId("verify-rollback-compare-btn").click();
    await expect(page.getByTestId("verify-rollback-verdict")).toHaveAttribute("data-valid", "true");

    await page.getByTestId("verify-rollback-input-a").fill(cpBText);
    await page.getByTestId("verify-rollback-input-b").fill(checkpointText);
    await page.getByTestId("verify-rollback-compare-btn").click();
    await expect(page.getByTestId("verify-rollback-verdict")).toHaveAttribute(
      "data-valid",
      "false",
    );

    await assertZeroOverflow(page);
    await page.setViewportSize({ width: 1280, height: 800 });

    // 3. /explore contextual Reset Filters (N) chip
    await page.goto("/explore");
    await expect(page.getByTestId("explore-filter-reset-chip")).toHaveCount(0);
    await page.locator(".explore-filter-bar input").first().fill("Nova");
    await expect(page.getByTestId("explore-filter-reset-chip")).toBeVisible();
    await expect(page.getByTestId("explore-filter-reset-chip")).toContainText("(1)");
    await page.getByTestId("explore-filter-reset-chip").click();
    await expect(page.getByTestId("explore-filter-reset-chip")).toHaveCount(0);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("Authenticated Creator: Travel Lock & Member IP UI, Closure Pre-Flight, Cold Recovery Kit PDF, High-Risk Filter, Wallet Period Delta & Guard V2 Simulator, Opportunities/Settings Clarity UX & Cmd+K V10", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error" && !msg.text().includes("status of 422")) {
        consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.goto("/login");
    await page.locator('input[name="email"]').fill("mira@ruvora.test");
    await page.locator('input[name="password"]').fill(DEMO_PASSWORD);
    await page.getByRole("button", { name: /^(Log in|Se connecter)$/i }).click();
    await page.waitForURL("**/app");

    // 1. /app/security?tab=sessions — Travel Lock + Member IP Allowlist (anti-self-lockout 422) + Selective Revocation button
    await page.goto("/app/security?tab=sessions");
    await expect(page.getByTestId("travel-vault-lock-panel")).toBeVisible();
    await expect(page.getByTestId("member-ip-allowlist-panel")).toBeVisible();
    await expect(page.getByTestId("revoke-selected-sessions-btn")).toBeVisible();

    // Anti-self-lockout test: foreign CIDR must be rejected cleanly without changing state
    await page.getByTestId("member-ip-entries-textarea").fill("203.0.113.99/32");
    await page.getByTestId("member-ip-password-input").fill(DEMO_PASSWORD);
    await page.getByTestId("member-ip-save-btn").click();
    await expect(page.getByTestId("member-ip-allowlist-panel")).toContainText(
      /current IP|IP actuelle/i,
    );
    await page.getByTestId("member-ip-entries-textarea").fill("");

    await assertZeroOverflow(page);
    await page.setViewportSize({ width: 1280, height: 800 });

    // 2. /app/security?tab=passkeys — Read-Only Closure Pre-Flight & Cold Recovery Kit (.pdf, zero-secret)
    await page.goto("/app/security?tab=passkeys");
    await expect(page.getByTestId("closure-preflight-card")).toBeVisible();
    await page.getByTestId("closure-preflight-run-btn").click();
    await expect(page.getByTestId("closure-preflight-badge")).toBeVisible();
    await expect(page.getByTestId("closure-preflight-list").locator("li")).toHaveCount(6);
    await expect(page.getByTestId("cold-recovery-kit-btn")).toBeVisible();

    const kitRes = await page.request.get("/api/security/recovery-kit.pdf");
    expect(kitRes.status()).toBe(200);
    expect(kitRes.headers()["content-type"]).toContain("application/pdf");
    expect(kitRes.headers()["x-ruvora-watermark"]).toMatch(/^FWM-[A-F0-9]{12}$/);
    const kitBytes = await kitRes.body();
    expect(kitBytes.subarray(0, 8).toString("ascii")).toBe("%PDF-1.4");
    const kitText = kitBytes.toString("latin1");
    expect(kitText).not.toContain("mfaSecret");
    expect(kitText).not.toContain("passwordHash");
    expect(kitText).not.toContain(DEMO_PASSWORD);

    // 3. /app/security?tab=audit — High-Risk activity filter pill
    await page.goto("/app/security?tab=audit");
    await expect(page.getByTestId("security-activity-filter-high")).toBeVisible();
    await page.getByTestId("security-activity-filter-high").click();
    await page.getByTestId("security-activity-filter-all").click();

    // 4. /app/wallet — Period Delta Strip (N vs N-1), Compact Columns Toggle & Filter Reset Chip
    await page.goto("/app/wallet");
    await expect(page.getByTestId("wallet-period-delta-strip")).toBeVisible();
    const compactToggle = page.getByTestId("wallet-table-compact-toggle");
    await expect(compactToggle).toBeVisible();
    await compactToggle.click();
    await expect(compactToggle).toHaveAttribute("aria-pressed", "true");
    await compactToggle.click();
    await expect(compactToggle).toHaveAttribute("aria-pressed", "false");

    await page.getByTestId("wallet-ledger-filter").fill("zz-filter-test");
    await expect(page.getByTestId("wallet-filter-reset-chip")).toBeVisible();
    await page.getByTestId("wallet-filter-reset-chip").click();
    await expect(page.getByTestId("wallet-filter-reset-chip")).toHaveCount(0);

    await assertZeroOverflow(page);
    await page.setViewportSize({ width: 1280, height: 800 });

    // 5. /app/wallet?tab=payouts — Guard V2 (maxSingleMinor + Unsaved Pill) + Read-Only Simulator
    await page.goto("/app/wallet?tab=payouts");
    await expect(page.getByTestId("guard-max-single-input")).toBeVisible();
    await page.getByTestId("guard-max-single-input").fill("150");
    await expect(page.getByTestId("guard-unsaved-pill")).toBeVisible();

    await expect(page.getByTestId("withdrawal-guard-simulator-card")).toBeVisible();
    await page.getByTestId("guard-sim-amount-input").fill("10.00");
    await page.getByTestId("guard-sim-dest-input").fill("FR7630006000011234567890189");
    await page.getByTestId("guard-sim-run-btn").click();
    await expect(page.getByTestId("guard-sim-verdict-badge")).toBeVisible();
    await expect(page.getByTestId("guard-sim-checks").locator("li")).toHaveCount(8);

    // 6. /app/opportunities — Contextual Filter Reset Chip
    await page.goto("/app/opportunities");
    await page.getByTestId("opp-search-input").fill("Nova");
    await expect(page.getByTestId("opp-filter-reset-chip")).toBeVisible();
    await page.getByTestId("opp-filter-reset-chip").click();
    await expect(page.getByTestId("opp-filter-reset-chip")).toHaveCount(0);

    // 7. /app/settings — Discreet Unsaved Changes Guard Pill + Discard
    await page.goto("/app/settings");
    await page.locator('textarea[name="bio"]').fill("Pass 25 unsaved guard check");
    await expect(page.getByTestId("profile-unsaved-pill")).toBeVisible();
    await page.getByTestId("unsaved-discard-btn").click();
    await expect(page.getByTestId("profile-unsaved-pill")).toHaveCount(0);

    // 8. Cmd+K V10 — Clickable @sec/@wallet/@admin/@verify prefix chips & Recent Pages history
    await page.keyboard.press("Control+k");
    await expect(page.getByTestId("command-palette-dialog")).toBeVisible();
    await expect(page.getByTestId("cmdk-prefix-chips")).toBeVisible();
    await expect(page.getByTestId("cmd-section-recent-pages")).toBeVisible();
    await page.getByTestId("cmdk-prefix-sec").click();
    await expect(page.getByTestId("command-palette-input")).toHaveValue("@sec ");
    await expect(page.getByTestId("command-palette-dialog")).toContainText(
      /Travel Vault Lock|Verrou Voyage/i,
    );
    await page.getByTestId("cmdk-prefix-verify").click();
    await expect(page.getByTestId("command-palette-dialog")).toContainText(/Anti-Rollback/i);
    await page.keyboard.press("Escape");

    // 9. Travel Lock activation & 12h lift schedule/cancel on a fresh disposable account (keeps demo Mira clean!)
    const freshEmail = `p25-e2e-${Date.now()}@ruvora.test`;
    const origin = new URL(page.url()).origin;
    const reg = await page.request.post("/api/auth/register", {
      headers: { origin },
      data: {
        email: freshEmail,
        password: DEMO_PASSWORD,
        displayName: "Pass 25 Travel Tester",
      },
    });
    expect(reg.status()).toBe(201);
    const lockRes = await page.request.post("/api/security/travel-lock", {
      headers: { origin },
      data: { hours: 48, reason: "E2E travel test", currentPassword: DEMO_PASSWORD },
    });
    expect(lockRes.status()).toBe(200);
    const lockJson = (await lockRes.json()) as { active: boolean };
    expect(lockJson.active).toBe(true);
    const schedRes = await page.request.post("/api/security/travel-lock/lift", {
      headers: { origin },
      data: { mode: "SCHEDULE_12H", currentPassword: DEMO_PASSWORD },
    });
    expect(schedRes.status()).toBe(200);
    const cancelRes = await page.request.post("/api/security/travel-lock/lift", {
      headers: { origin },
      data: { mode: "CANCEL_LIFT", currentPassword: DEMO_PASSWORD },
    });
    expect(cancelRes.status()).toBe(200);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("Advertiser 7d/30d/90d Runway & Admin SLA Badges, J/K Queue Nav, Blocked Domains + IDN Homoglyph, Signed Backup Attestation & Staff User 360 Dossier (Zero-Secret -> Offline Batch Verified)", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    // 1. Advertiser Multi-Horizon 7d/30d/90d + Burn-Rate/Escrow/Runway
    await page.goto("/login");
    await page.locator('input[name="email"]').fill("studio@ruvora.test");
    await page.locator('input[name="password"]').fill(DEMO_PASSWORD);
    await page.getByRole("button", { name: /^(Log in|Se connecter)$/i }).click();
    await page.waitForURL("**/app");

    await page.goto("/app/advertiser?tab=analytics");
    await expect(page.getByTestId("adv-horizon-runway-bar")).toBeVisible();
    await expect(page.getByTestId("adv-burn-rate-value")).toBeVisible();
    await expect(page.getByTestId("adv-escrow-value")).toBeVisible();
    await expect(page.getByTestId("adv-runway-days-value")).toBeVisible();
    await page.getByTestId("adv-horizon-7d").click();
    await expect(page.getByTestId("adv-horizon-7d")).toHaveAttribute("aria-pressed", "true");
    await page.getByTestId("adv-horizon-90d").click();
    await expect(page.getByTestId("adv-horizon-90d")).toHaveAttribute("aria-pressed", "true");
    await assertZeroOverflow(page);
    await page.setViewportSize({ width: 1280, height: 800 });

    // Logout advertiser -> Login Admin + MFA Step-Up
    const origin = new URL(page.url()).origin;
    await page.request.post("/api/auth/logout", { headers: { origin }, data: {} });

    await page.goto("/login");
    await page.locator('input[name="email"]').fill("admin@ruvora.test");
    await page.locator('input[name="password"]').fill(DEMO_PASSWORD);
    await page.getByRole("button", { name: /^(Log in|Se connecter)$/i }).click();
    await page.waitForURL("**/app");

    const meRes = await page.request.get("/api/dashboard");
    const meData = (await meRes.json()) as { user: { id: string } };
    await stepUpSeededAdmin(page, origin, meData.user.id, DEMO_PASSWORD);

    // 2. Admin Moderation: SLA Aging Badges + Safe J/K Queue Navigation
    await page.goto("/admin?tab=moderation");
    await expect(page.getByTestId("admin-queue-jk-hint")).toBeVisible();
    await page.keyboard.press("j");
    await page.keyboard.press("k");

    // 3. Admin Risk & Audit: Threat Radar + Global Blocked Domains CRUD + IDN Homoglyph + Backup Attestation + User 360 Dossier
    await page.goto("/admin?tab=audit");
    await expect(page.getByTestId("admin-blocked-domains-panel")).toBeVisible();
    await expect(page.getByTestId("admin-backup-attestation-card")).toBeVisible();
    await expect(page.getByTestId("admin-user-dossier-card")).toBeVisible();

    const testDomain = `e2e-block-${Date.now()}.example`;
    await page.getByTestId("admin-blocked-domain-input").fill(testDomain);
    await page.getByTestId("admin-blocked-domain-reason").fill("E2E Pass 25 phishing block check");
    await page.getByTestId("admin-blocked-domain-add-btn").click();
    await expect(page.getByTestId("admin-blocked-domains-list")).toContainText(testDomain);

    // Verify URL pre-flight blocks the blocked domain AND blocks mixed-script IDN homoglyph!
    const preflightBlocked = await page.request.post("/api/tools/url-preflight", {
      headers: { origin },
      data: { url: `https://promo.${testDomain}/landing` },
    });
    expect(preflightBlocked.status()).toBe(200);
    const pbJson = (await preflightBlocked.json()) as {
      valid: boolean;
      rejectionReason: string | null;
    };
    expect(pbJson.valid).toBe(false);
    expect(pbJson.rejectionReason).toBe("DOMAIN_BLOCKED_BY_POLICY");

    const preflightHomoglyph = await page.request.post("/api/tools/url-preflight", {
      headers: { origin },
      data: { url: "https://p\u0430ypal.example/login" },
    });
    expect(preflightHomoglyph.status()).toBe(200);
    const phJson = (await preflightHomoglyph.json()) as {
      valid: boolean;
      rejectionReason: string | null;
    };
    expect(phJson.valid).toBe(false);
    expect(phJson.rejectionReason).toBe("SUSPICIOUS_IDN_HOMOGLYPH");

    // Delete blocked domain cleanly
    await page.getByTestId(`admin-blocked-domain-del-${testDomain}`).click();
    await expect(page.getByTestId("admin-blocked-domains-panel")).not.toContainText(testDomain);

    // 4. Signed Backup & Schema Attestation (.json) + Staff User 360 Dossier (.json & .pdf)
    const [attRes, dossierJsonRes, dossierPdfRes] = await Promise.all([
      page.request.get("/api/admin/backup-attestation.json"),
      page.request.get("/api/admin/users/@mira/dossier.json"),
      page.request.get("/api/admin/users/@mira/dossier.pdf"),
    ]);
    expect(attRes.status()).toBe(200);
    expect(dossierJsonRes.status()).toBe(200);
    expect(dossierPdfRes.status()).toBe(200);

    const attText = await attRes.text();
    const attObj = JSON.parse(attText) as {
      schema: string;
      payload: {
        zeroPiiGuarantee: boolean;
        ledgerBalanced: boolean;
        prismaMigrationsCount: number;
      };
    };
    expect(attObj.schema).toBe("ruvora.backup_attestation.v1");
    expect(attObj.payload.zeroPiiGuarantee).toBe(true);
    expect(attObj.payload.ledgerBalanced).toBe(true);
    expect(attObj.payload.prismaMigrationsCount).toBeGreaterThanOrEqual(24);
    expect(attText).not.toContain("@ruvora.test");

    const dossierText = await dossierJsonRes.text();
    const dossierObj = JSON.parse(dossierText) as {
      schema: string;
      payload: { zeroSecretGuarantee: boolean; account: { handle: string | null } };
    };
    expect(dossierObj.schema).toBe("ruvora.user_dossier_360.v1");
    expect(dossierObj.payload.zeroSecretGuarantee).toBe(true);
    expect(dossierObj.payload.account.handle).toBe("mira");
    expect(dossierText).not.toContain("passwordHash");
    expect(dossierText).not.toContain("mfaSecret");
    expect(dossierText).not.toContain("recoveryCodes");
    expect(dossierText).not.toContain("antiPhishingCiphertext");

    const dossierPdfBytes = await dossierPdfRes.body();
    expect(dossierPdfBytes.subarray(0, 8).toString("ascii")).toBe("%PDF-1.4");
    expect(dossierPdfRes.headers()["x-ruvora-watermark"]).toMatch(/^FWM-[A-F0-9]{12}$/);

    // Audit Filter Reset Chip & Compact Toggle
    await page.getByTestId("admin-audit-search").fill("TRAVEL");
    await expect(page.getByTestId("admin-audit-filter-reset-chip")).toBeVisible();
    await page.getByTestId("admin-audit-filter-reset-chip").click();
    await expect(page.getByTestId("admin-audit-filter-reset-chip")).toHaveCount(0);

    await assertZeroOverflow(page);
    await page.setViewportSize({ width: 1280, height: 800 });

    // 5. Verify BOTH Admin Signed Artifacts (#15 Backup Attestation & #16 User 360 Dossier) 100% Offline in /verify-receipt Batch Verifier!
    await page.goto("/verify-receipt");
    await page.getByTestId("verify-batch-file-input").setInputFiles([
      {
        name: "ruvora-backup-attestation.json",
        mimeType: "application/json",
        buffer: Buffer.from(attText, "utf8"),
      },
      {
        name: "ruvora-user-dossier-360.json",
        mimeType: "application/json",
        buffer: Buffer.from(dossierText, "utf8"),
      },
    ]);
    await expect(page.getByTestId("verify-batch-summary-badge")).toContainText("2/2");

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
