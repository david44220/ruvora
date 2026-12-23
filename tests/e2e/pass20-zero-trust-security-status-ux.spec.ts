import "dotenv/config";
import { expect, test } from "@playwright/test";

const DEMO_PASSWORD = process.env.DEMO_PASSWORD || "RuvoraDemo!2026";

test("Pass 20: Zero-Trust Headers, /status Page, Public Solvency Proof WebCrypto Verification, /events ?compare= Comparator, Passkey Login & Password Strength, Security Focus Tabs, Portable Profile Backup Diff, Offline WebCrypto HMAC Sandbox, Admin MFA Countdown, Ops/Audit Filters, 4-System Activity Filters & 390px Mobile Zero-Overflow", async ({
  page,
}) => {
  test.setTimeout(240_000);

  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => {
    pageErrors.push(err.message);
  });

  // 1. Public Operational Status Page (/status) & Zero-PII API + Zero-Trust Headers
  const statusApi = await page.request.get("/api/public/status");
  expect(statusApi.status()).toBe(200);
  expect(statusApi.headers()["cache-control"]).toContain("no-store");
  expect(statusApi.headers()["x-content-type-options"]).toBe("nosniff");
  expect(statusApi.headers()["cross-origin-resource-policy"]).toBe("same-origin");
  expect(statusApi.headers()["x-canonical-payload-sha256"]).toMatch(/^[a-f0-9]{64}$/);
  const statusJson = await statusApi.json();
  expect(statusJson.schema).toBe("ruvora.system_status.v1");
  expect(statusJson.database.connected).toBe(true);
  expect(statusJson.database.migrationsApplied).toBeGreaterThanOrEqual(20);
  expect(statusJson.ledger.balanced).toBe(true);
  expect(JSON.stringify(statusJson)).not.toMatch(/@/); // strictly zero email PII

  await page.goto("/status");
  await expect(page.locator('[data-testid="public-status-page"]')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('[data-testid="status-overall-badge"]')).toBeVisible();
  await expect(page.locator('[data-testid="status-migrations-count"]')).toBeVisible();
  await expect(page.locator('[data-testid="status-sha256"]')).toHaveText(/^[a-f0-9]{64}$/);

  // 2. Public Verifiable Ledger Solvency Proof -> Offline WebCrypto Verification on /economy#sha256-verifier
  const solvencyRes = await page.request.get("/api/public/economy/solvency-proof");
  expect(solvencyRes.status()).toBe(200);
  const solvencySha = solvencyRes.headers()["x-canonical-payload-sha256"];
  expect(solvencySha).toMatch(/^[a-f0-9]{64}$/);
  const solvencyBody = await solvencyRes.text();
  const solvencyParsed = JSON.parse(solvencyBody);
  expect(solvencyParsed.payload.schema).toBe("ruvora.ledger_solvency_proof.v1");
  expect(solvencyParsed.payload.balanced).toBe(true);
  expect(solvencyParsed.payload.netSumMinor).toBe("0");
  expect(solvencyParsed.payload.unbalancedTransactions).toBe(0);
  expect(solvencyBody).not.toMatch(/@/);

  await page.goto("/economy");
  await expect(page.locator('[data-testid="economy-solvency-proof-btn"]')).toBeVisible({
    timeout: 15_000,
  });
  await page.locator('[data-testid="sha256-verifier-file-input"]').setInputFiles({
    name: "ruvora-ledger-solvency-proof.json",
    mimeType: "application/json",
    buffer: Buffer.from(solvencyBody, "utf8"),
  });
  await expect(page.locator('[data-testid="sha256-solvency-v1-ok"]')).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.locator('[data-testid="sha256-match-badge"]')).toBeVisible();
  await expect(page.locator('[data-testid="sha256-computed-value"]')).toHaveText(solvencySha!);

  // 3. Public /events Sponsored Events Comparator (?compare= SSR hydration + URL sync + CSV export)
  await page.goto("/events");
  const firstCompareBtn = page.locator('[data-testid^="event-compare-toggle-"]').first();
  await expect(firstCompareBtn).toBeVisible({ timeout: 15_000 });
  const firstTestId = await firstCompareBtn.getAttribute("data-testid");
  const firstSlug = firstTestId!.replace("event-compare-toggle-", "");
  await firstCompareBtn.click();
  await expect(page.locator('[data-testid="events-comparator-panel"]')).toBeVisible();
  expect(page.url()).toContain(`compare=${firstSlug}`);

  // Verify SSR hydration when opening ?compare= directly
  await page.goto(`/events?compare=${encodeURIComponent(firstSlug)}`);
  await expect(page.locator(`[data-testid="events-compare-row-${firstSlug}"]`)).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.locator('[data-testid="events-compare-export-csv"]')).toBeVisible();

  // 4. Native Passkey Login button & SecurePasswordInput (Eye toggle + 4-tier strength meter)
  const appOrigin = new URL(page.url()).origin;
  // Missing Origin on POST must fail closed (CSRF guard)
  const csrfBlocked = await page.request.post("/api/auth/passkey/begin", { data: {} });
  expect(csrfBlocked.status()).toBe(403);
  const beginPasskey = await page.request.post("/api/auth/passkey/begin", {
    headers: { origin: appOrigin },
    data: {},
  });
  expect(beginPasskey.status()).toBe(200);
  const beginData = await beginPasskey.json();
  expect(typeof beginData.challenge).toBe("string");
  expect(typeof beginData.rpId).toBe("string");

  await page.goto("/login");
  await expect(page.locator('[data-testid="passkey-login-btn"]')).toBeVisible({ timeout: 15_000 });
  const loginPwdInput = page.locator('[data-testid="login-password-input"]');
  const loginPwdEye = page.locator('[data-testid="login-password-input-eye"]');
  await expect(loginPwdInput).toHaveAttribute("type", "password");
  await loginPwdEye.click();
  await expect(loginPwdInput).toHaveAttribute("type", "text");
  await expect(loginPwdEye).toHaveAttribute("aria-pressed", "true");
  await loginPwdEye.click();
  await expect(loginPwdInput).toHaveAttribute("type", "password");

  // Register a fresh Advertiser account (preserves studio@ruvora.test login rate limit in CI!)
  const freshAdvEmail = `p20-adv-${Date.now()}@ruvora.test`;
  await page.goto("/register");
  await page.locator('input[name="displayName"]').fill("Pass20 Brand Studio");
  await page.locator('input[name="email"]').fill(freshAdvEmail);
  await page.locator('[data-testid="register-password-input"]').fill("Ruvora#Pass20!Strong");
  await expect(page.locator('[data-testid="register-password-input-strength"]')).toHaveAttribute(
    "data-tier",
    "STRONG",
  );
  await page.locator('input[type="radio"][value="ADVERTISER"]').check();
  await page.locator("form button.button").first().click();
  await page.waitForURL("**/onboarding", { timeout: 20_000 });

  const advHandle = `p20adv${Date.now().toString(36).slice(-6)}`;
  await page.locator('input[name="handle"]').fill(advHandle);
  await page.locator('input[name="country"]').fill("FR");
  await page.locator('input[name="adult"]').check();
  await page.locator('input[name="terms"]').check();
  await page.locator('[data-testid="profile-save-btn"]').click();
  await page.waitForURL("**/app**", { timeout: 20_000 });

  // 5. Advertiser Ops: Offline Browser WebCrypto HMAC-SHA256 Webhook Sandbox
  await page.goto("/app/advertiser?tab=ops");
  await expect(page.locator('[data-testid="advertiser-ops-focus-bar"]')).toBeVisible({
    timeout: 15_000,
  });
  await page.locator('[data-testid="adv-ops-focus-webhooks"]').click();
  await expect(page.locator('[data-testid="offline-hmac-webhook-sandbox"]')).toBeVisible();
  await page.locator('[data-testid="hmac-sandbox-sign-btn"]').click();
  const signedHeader = await page.locator('[data-testid="hmac-sandbox-signature"]').inputValue();
  expect(signedHeader).toMatch(/^t=\d+,v1=[a-f0-9]{64}$/);
  await expect(page.locator('[data-testid="hmac-sandbox-valid-badge"]')).toBeVisible();

  // Tamper payload -> verify locally catches signature mismatch
  await page.locator('[data-testid="hmac-sandbox-payload"]').fill('{"tampered":true}');
  await page.locator('[data-testid="hmac-sandbox-verify-btn"]').click();
  await expect(page.locator('[data-testid="hmac-sandbox-valid-badge"]')).toHaveClass(
    /report-status-revoked/,
  );

  // Logout fresh advertiser cleanly
  await page.request.post("/api/auth/logout", { headers: { origin: appOrigin }, data: {} });

  // 6. Creator Nora (`nora@ruvora.test`): /app/security Focus Tabs, Portable Profile Backup Diff, 4-System Activity Filters & Print
  await page.goto("/login");
  await page.locator('input[name="email"]').fill("nora@ruvora.test");
  await page.locator('input[name="password"]').fill(DEMO_PASSWORD);
  await page.locator("form button.button").first().click();
  await page.waitForURL("**/app", { timeout: 20_000 });

  await page.goto("/app/security");
  await expect(page.locator('[data-testid="security-focus-tabs"]')).toBeVisible({
    timeout: 15_000,
  });
  await page.locator('[data-testid="security-tab-sessions"]').click();
  expect(page.url()).toContain("tab=sessions");
  await expect(page.locator('[data-testid="security-sessions-panel"]')).toBeVisible();
  await page.locator('[data-testid="security-tab-passkeys"]').click();
  expect(page.url()).toContain("tab=passkeys");
  await page.locator('[data-testid="security-tab-audit"]').click();
  expect(page.url()).toContain("tab=audit");
  await page.locator('[data-testid="security-tab-auth"]').click();
  expect(page.url()).toContain("tab=auth");
  await page.locator('[data-testid="security-tab-all"]').click();

  // Portable Ruvora Link Backup & Diff Restore on /app/settings
  await page.goto("/app/settings");
  await expect(page.locator('[data-testid="profile-backup-panel"]')).toBeVisible({
    timeout: 15_000,
  });
  const backupJson = JSON.stringify({
    schema: "ruvora.profile_backup.v1",
    exportedAt: "2026-12-23T21:00:00.000Z",
    profile: {
      bio: "Backup restored bio for Pass 20 verification",
      category: "Design",
      profileTheme: "champagne",
      socialLinks: [{ platform: "YouTube", url: "https://youtube.com/@nora", followers: 9500 }],
      customLinks: [
        { title: "Portfolio", url: "https://nora.example.com/portfolio", pinned: true },
      ],
      spotlightBanner: null,
      serviceOffers: [],
      partnershipAvailability: { status: "LIMITED", nextAvailableMonth: "2027-02", note: "Q1" },
    },
  });
  await page.locator('[data-testid="profile-backup-import-input"]').setInputFiles({
    name: "ruvora-profile-backup.json",
    mimeType: "application/json",
    buffer: Buffer.from(backupJson, "utf8"),
  });
  await expect(page.locator('[data-testid="profile-backup-diff-box"]')).toBeVisible();
  await page.locator('[data-testid="profile-backup-apply-btn"]').click();
  await expect(page.locator('[data-testid="unsaved-profile-changes-bar"]')).toBeVisible();
  // Discard so seeded profile stays clean
  await page.locator('[data-testid="unsaved-discard-btn"]').click();

  // 4-System Chromatic Activity Filters & Print buttons on /app/activity & /app/referrals
  await page.goto("/app/activity");
  await expect(page.locator('[data-testid="activity-system-pills"]')).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.locator('[data-testid="activity-print-btn"]')).toBeVisible();
  await page.locator('[data-testid="activity-sys-filter-money"]').click();
  await page.locator('[data-testid="activity-sys-filter-ru"]').click();
  await page.locator('[data-testid="activity-sys-filter-xp"]').click();
  await page.locator('[data-testid="activity-sys-filter-event"]').click();
  await page.locator('[data-testid="activity-sys-filter-all"]').click();

  await page.goto("/app/referrals");
  await expect(page.locator('[data-testid="referrals-print-btn"]')).toBeVisible({
    timeout: 15_000,
  });

  await page.request.post("/api/auth/logout", { headers: { origin: appOrigin }, data: {} });

  // 7. Admin Reviewer (`demo-admin-reviewer@ruvora.test`): Live MFA Countdown Pill + Ops & Audit Focus Sub-Pills
  await page.goto("/login");
  await page.locator('input[name="email"]').fill("demo-admin-reviewer@ruvora.test");
  await page.locator('input[name="password"]').fill(DEMO_PASSWORD);
  await page.locator("form button.button").first().click();
  await page.waitForURL("**/app", { timeout: 20_000 });

  await page.goto("/admin");
  await expect(page.locator('[data-testid="admin-mfa-countdown-banner"]')).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.locator('[data-testid="admin-mfa-countdown-pill"]')).toBeVisible();

  await page.goto("/admin?tab=ops");
  await expect(page.locator('[data-testid="admin-ops-focus-bar"]')).toBeVisible({
    timeout: 15_000,
  });
  await page.locator('[data-testid="admin-ops-focus-webhooks"]').click();
  await expect(page.locator('[data-testid="admin-ops-webhook-filter"]')).toBeVisible();
  await page.locator('[data-testid="admin-ops-wh-filter-dead_letter"]').click();
  await page.locator('[data-testid="admin-ops-focus-all"]').click();

  await page.goto("/admin?tab=audit");
  await expect(page.locator('[data-testid="admin-audit-focus-bar"]')).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.locator('[data-testid="admin-audit-category-pills"]')).toBeVisible();
  await page.locator('[data-testid="admin-audit-cat-security"]').click();
  await page.locator('[data-testid="admin-audit-focus-holds"]').click();
  await expect(page.locator('[data-testid="admin-audit-holds-panel"]')).toBeVisible();

  // 8. Mobile 390x844 Zero-Overflow Verification across Pass 20 routes
  await page.setViewportSize({ width: 390, height: 844 });
  for (const route of ["/status", "/events", "/app/security", "/admin?tab=ops", "/login"]) {
    await page.goto(route);
    await page.waitForTimeout(300);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow, `Mobile 390px horizontal overflow on ${route}`).toBeLessThanOrEqual(1);
  }

  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});
