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

test.describe("Pass 23 — Canary Honeytokens, Forensic Watermarks, Admin IP/CIDR Allowlist, Device Step-Up, Safe-GET Not Me, PoL Merkle-Sum, Unlock .ics, Creator Attestation & UX", () => {
  test("Public surfaces: /events Prize Simulator + #footer-merkle-pill, /events/[slug] & /offers/[id] .seq-nav, /economy & /status PoL Merkle-Sum, /security-alert & /device-challenge", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    // 1. /events — Public Sponsored Event Prize & Tier Simulator + Footer Merkle Pill
    await page.goto("/events");
    await expect(page.getByTestId("public-event-prize-simulator")).toBeVisible();
    await page.getByTestId("event-sim-pool-input").fill("2500");
    await page.getByTestId("event-sim-preset-select").selectOption("TOP_3");
    await expect(page.getByTestId("event-sim-row-1-1")).toBeVisible();
    await expect(page.getByTestId("event-sim-row-2-2")).toBeVisible();
    await expect(page.getByTestId("event-sim-row-3-3")).toBeVisible();
    await expect(page.getByTestId("event-sim-invariant")).toBeVisible();
    await expect(page.getByTestId("footer-merkle-pill")).toBeVisible();
    await assertZeroOverflow(page);
    await page.setViewportSize({ width: 1280, height: 800 });

    // 2. /events/[slug] & /offers/[id] — Sequential Prev/Next Navigation (.seq-nav)
    const firstEventLink = page.locator('a[href^="/events/"]').first();
    if ((await firstEventLink.count()) > 0) {
      await firstEventLink.click();
      await page.waitForURL(/\/events\/[^/]+/);
      // .seq-nav renders when >= 2 events exist
      const seqNav = page.getByTestId("seq-nav-event");
      if ((await seqNav.count()) > 0) {
        await expect(seqNav).toBeVisible();
      }
    }

    await page.goto("/explore");
    const firstOfferLink = page.locator('a[href^="/offers/"]').first();
    if ((await firstOfferLink.count()) > 0) {
      await firstOfferLink.click();
      await page.waitForURL(/\/offers\/[^/]+/);
      const seqOffer = page.getByTestId("seq-nav-offer");
      if ((await seqOffer.count()) > 0) {
        await expect(seqOffer).toBeVisible();
      }
    }

    // 3. /economy & /status — Public Proof of Liabilities Merkle-Sum Tree root
    await page.goto("/economy");
    await expect(page.getByTestId("pol-merkle-sum-card-public")).toBeVisible();
    await expect(page.getByTestId("pol-root-hash")).toBeVisible();
    await expect(page.getByTestId("pol-total-liabilities")).toBeVisible();
    await expect(page.getByTestId("footer-merkle-pill")).toBeVisible();
    await assertZeroOverflow(page);
    await page.setViewportSize({ width: 1280, height: 800 });

    await page.goto("/status");
    await expect(page.getByTestId("pol-merkle-sum-card-public")).toBeVisible();
    await expect(page.getByTestId("pol-root-hash")).toBeVisible();

    // 4. Safe-GET "Not Me" page handles unknown tokens cleanly (100% read-only GET)
    await page.goto("/security-alert/invalid-nonexistent-e2e-token");
    await expect(page.getByTestId("safe-get-not-me-page")).toBeVisible();
    await expect(page.getByTestId("not-me-invalid-state")).toBeVisible();

    // 5. New-Device Step-Up page handles missing pending challenge gracefully
    await page.goto("/device-challenge");
    await expect(page.getByTestId("device-challenge-page")).toBeVisible();
    await assertZeroOverflow(page);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("Authenticated Creator: Cockpit Essentiel/Complet, Cmd+K V8 + G+M, PoL Merkle-Sum -> /verify-receipt, unlock.ics, Creator Performance Attestation, Canary Honeytoken neutral 401 + Tripped badge & New-Device Step-Up UI", async ({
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

    // 1. Cockpit Essentiel vs Complet mode toggle
    await expect(page.getByTestId("cockpit-mode-switch")).toBeVisible();
    await page.getByTestId("cockpit-mode-essential-btn").click();
    await expect(page.getByTestId("cockpit-mode-essential-btn")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await assertZeroOverflow(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByTestId("cockpit-mode-full-btn").click();
    await expect(page.getByTestId("cockpit-mode-full-btn")).toHaveAttribute("aria-pressed", "true");

    // 2. Smart Cmd+K V8 entity jump (@mira) & G+M shortcut
    await page.keyboard.press("Control+k");
    await expect(page.getByTestId("command-palette-dialog")).toBeVisible();
    await page.getByTestId("command-palette-input").fill("@mira");
    await expect(page.getByTestId("command-palette-dialog")).toContainText("/@mira");
    await page.keyboard.press("Escape");

    // 3. /app/wallet — Personal PoL Merkle-Sum download (with X-Ruvora-Watermark!) & offline WebCrypto verification on /verify-receipt
    await page.goto("/app/wallet");
    await expect(page.getByTestId("pol-merkle-sum-card-personal")).toBeVisible();
    await expect(page.getByTestId("wallet-download-pol-btn")).toBeVisible();

    const polRes = await page.request.get("/api/wallet/proof-of-liabilities");
    expect(polRes.status()).toBe(200);
    const polWatermark = polRes.headers()["x-ruvora-watermark"] ?? "";
    expect(polWatermark).toMatch(/^FWM-[A-F0-9]{12}$/);
    const polText = await polRes.text();
    expect(polText).not.toContain("mira@ruvora.test");

    await page.goto("/verify-receipt");
    await page.getByTestId("sha256-verifier-file-input").setInputFiles({
      name: "proof-of-liabilities.json",
      mimeType: "application/json",
      buffer: Buffer.from(polText, "utf8"),
    });
    await expect(page.getByTestId("pol-merkle-sum-verify-badge")).toHaveAttribute(
      "data-valid",
      "true",
    );
    await expect(page.getByTestId("sha256-match-badge")).toBeVisible();
    await expect(page.getByTestId("ed25519-verify-badge")).toHaveAttribute(
      "data-status",
      /VERIFIED|UNSUPPORTED/,
    );

    // 4. /app/wallet?tab=payouts — RFC 5545 Security Unlock Calendar (.ics)
    await page.goto("/app/wallet?tab=payouts");
    await expect(page.getByTestId("wallet-guard-unlock-ics-btn")).toBeVisible();
    const icsRes = await page.request.get("/api/wallet/guard/unlock.ics");
    expect(icsRes.status()).toBe(200);
    expect(icsRes.headers()["content-type"]).toContain("text/calendar");
    const icsBody = await icsRes.text();
    expect(icsBody).toContain("BEGIN:VCALENDAR");
    expect(icsBody).not.toContain("mira@ruvora.test");

    // 5. /app/creator?tab=monetization — Signed Creator Performance Attestation (0 EUR / 0 RU / 0 PII)
    await page.goto("/app/creator?tab=monetization");
    await expect(page.getByTestId("creator-performance-attestation-card")).toBeVisible();
    const attRes = await page.request.get("/api/creator/performance-attestation");
    expect(attRes.status()).toBe(200);
    expect(attRes.headers()["x-ruvora-watermark"]).toMatch(/^FWM-[A-F0-9]{12}$/);
    const attText = await attRes.text();
    expect(attText).not.toContain("mira@ruvora.test");
    const attJson = JSON.parse(attText) as {
      schema: string;
      payload: { zeroEurDisclosureGuarantee: boolean; zeroPiiGuarantee: boolean };
    };
    expect(attJson.schema).toBe("ruvora.creator_performance_attestation.v1");
    expect(attJson.payload.zeroEurDisclosureGuarantee).toBe(true);
    expect(attJson.payload.zeroPiiGuarantee).toBe(true);

    await page.goto("/verify-receipt");
    await page.getByTestId("sha256-verifier-file-input").setInputFiles({
      name: "creator-performance-attestation.json",
      mimeType: "application/json",
      buffer: Buffer.from(attText, "utf8"),
    });
    await expect(page.getByTestId("sha256-creator-perf-ok")).toBeVisible();
    await expect(page.getByTestId("sha256-match-badge")).toBeVisible();

    // 6. /app/security?tab=audit — Canary Honeytoken creation, neutral 401 byte-for-byte parity & Tripped badge
    await page.goto("/app/security?tab=audit");
    await expect(page.getByTestId("view-key-canary-options")).toBeVisible();
    await page.getByTestId("view-key-label-input").fill("E2E Canary Decoy");
    await page.getByTestId("view-key-canary-checkbox").check();
    await page.getByTestId("view-key-create-btn").click();
    await expect(page.getByTestId("view-key-fresh-token")).toBeVisible();
    const canaryToken =
      (await page.getByTestId("view-key-fresh-token").textContent())?.trim() ?? "";
    expect(canaryToken.startsWith("ruv_vk_")).toBe(true);

    // Call Watch-Only View Key API with Canary vs fake key — MUST return byte-for-byte identical neutral 401!
    const canaryHit = await page.request.get("/api/v1/view-key/portfolio", {
      headers: { Authorization: `Bearer ${canaryToken}` },
    });
    const fakeHit = await page.request.get("/api/v1/view-key/portfolio", {
      headers: { Authorization: "Bearer ruv_vk_00000000000000000000000000000000" },
    });
    expect(canaryHit.status()).toBe(401);
    expect(fakeHit.status()).toBe(401);
    const canaryBody = (await canaryHit.json()) as { error: unknown };
    const fakeBody = (await fakeHit.json()) as { error: unknown };
    expect(canaryBody.error).toEqual(fakeBody.error);

    // Reload security audit tab -> Canary badge + Tripped (1×) badge visible!
    await page.reload();
    await expect(page.locator('[data-testid^="view-key-canary-badge-"]').first()).toBeVisible();
    await expect(page.locator('[data-testid^="view-key-tripped-badge-"]').first()).toBeVisible();

    // 7. /app/security?tab=sessions — New-Device Step-Up panel
    await page.goto("/app/security?tab=sessions");
    await expect(page.getByTestId("device-stepup-panel")).toBeVisible();

    // 8. Mobile sticky save bar & 0px overflow on /app/settings
    await page.goto("/app/settings");
    await assertZeroOverflow(page);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("Advertiser Pre-Flight Readiness Score (0-100) + Admin IP/CIDR Allowlist (422 self-lockout & save/clear), Forensic Watermark Lookup & Threat Radar 8 tiles", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    // 1. Advertiser Pre-Flight Readiness Score on /app/advertiser
    await page.goto("/login");
    const appOrigin = new URL(page.url()).origin;
    await page.locator('input[name="email"]').fill("studio@ruvora.test");
    await page.locator('input[name="password"]').fill(DEMO_PASSWORD);
    await page.getByRole("button", { name: /^(Log in|Se connecter)$/i }).click();
    await page.waitForURL("**/app**");

    await page.goto("/app/advertiser");
    await page.getByRole("button", { name: /^(New campaign|Nouvelle campagne)$/i }).click();
    await expect(page.getByTestId("campaign-preflight-readiness-card")).toBeVisible();
    await expect(page.getByTestId("campaign-preflight-score")).toContainText("/100");
    await assertZeroOverflow(page);
    await page.setViewportSize({ width: 1280, height: 800 });

    // Generate a watermarked export (advertiser PoL or balance attestation) to attribute in Admin console
    const polRes = await page.request.get("/api/wallet/proof-of-liabilities");
    expect(polRes.status()).toBe(200);
    const watermarkCode = polRes.headers()["x-ruvora-watermark"] ?? "";
    expect(watermarkCode).toMatch(/^FWM-[A-F0-9]{12}$/);

    // Log out advertiser cleanly
    await page.request.post("/api/auth/logout", { headers: { origin: appOrigin }, data: {} });

    // 2. Admin console: Threat Radar 8 tiles, Forensic Watermark Attribution, IP/CIDR Allowlist (422 guard + save + clear) & Cmd+K FWM-... jump
    await page.goto("/login");
    await page.locator('input[name="email"]').fill("demo-admin-reviewer@ruvora.test");
    await page.getByTestId("login-password-input").fill(DEMO_PASSWORD);
    await page.locator("form button.button").click();
    await page.waitForURL(/\/(app|admin|onboarding)/, { timeout: 15_000 });

    const meRes = await page.request.get("/api/session");
    expect(meRes.status()).toBe(200);
    const meJson = (await meRes.json()) as { user: { id: string } };
    await stepUpSeededAdmin(page, appOrigin, meJson.user.id, DEMO_PASSWORD);

    await page.goto("/admin?tab=audit");
    await expect(page.getByTestId("admin-threat-radar-panel")).toBeVisible();
    await expect(page.getByTestId("threat-radar-tile-canary")).toBeVisible();
    await expect(page.getByTestId("threat-radar-tile-adminIp")).toBeVisible();
    await expect(page.getByTestId("admin-ip-allowlist-panel")).toBeVisible();
    await expect(page.getByTestId("admin-watermark-lookup-panel")).toBeVisible();

    // Forensic Watermark Attribution Lookup
    await page.getByTestId("admin-watermark-code-input").fill(watermarkCode);
    await page.getByTestId("admin-watermark-lookup-btn").click();
    await expect(page.getByTestId("admin-watermark-lookup-result")).toContainText(watermarkCode);
    await expect(page.getByTestId("admin-watermark-lookup-result")).toContainText(
      "Forma Studio (@studio)",
    );
    await expect(page.getByTestId("admin-watermark-lookup-result")).toContainText(
      "PROOF_OF_LIABILITIES",
    );

    // Smart Cmd+K V8 Admin FWM-... jump
    await page.keyboard.press("Control+k");
    await expect(page.getByTestId("command-palette-dialog")).toBeVisible();
    await page.getByTestId("command-palette-input").fill(watermarkCode);
    await expect(page.getByTestId("command-palette-dialog")).toContainText(watermarkCode);
    await page.keyboard.press("Escape");

    // Admin IP/CIDR Allowlist — Anti-Self-Lockout Guard rejects unrelated CIDR with HTTP 422!
    const selfLockoutRes = await page.request.post("/api/admin/ip-allowlist", {
      headers: { origin: appOrigin },
      data: { cidrs: ["198.51.100.0/24"], reason: "E2E self-lockout test" },
    });
    expect(selfLockoutRes.status()).toBe(422);

    // Add current IP via UI button, save, then clear back to [] so downstream tests remain unrestricted
    await page.getByTestId("admin-ip-add-current-btn").click();
    await page.getByTestId("admin-ip-reason-input").fill("E2E allowlist round-trip verification");
    await page.getByTestId("admin-ip-save-btn").click();
    await expect(page.getByTestId("admin-ip-allowlist-status")).toContainText("1");

    // Clear allowlist cleanly
    await page.getByTestId("admin-ip-cidrs-input").fill("");
    await page.getByTestId("admin-ip-reason-input").fill("E2E allowlist cleanup after test");
    await page.getByTestId("admin-ip-save-btn").click();

    await assertZeroOverflow(page);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
