import "dotenv/config";
import { test, expect, type Page } from "@playwright/test";

const DEMO_PASSWORD = process.env.DEMO_PASSWORD || "RuvoraDemo!2026";

async function assertZeroOverflow(page: Page, width = 390, height = 844) {
  await page.setViewportSize({ width, height });
  await page.waitForTimeout(150);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test.describe("Pass 22 — Zero-Trust Guards, RFC-6962 Merkle Proofs, Watch-Only View Keys, /guide, /verify-receipt, /audit-view & A11y UX", () => {
  test("Public /guide, /economy Merkle checkpoint + indicative currency, /verify-receipt Drag&Drop + permalink + WebCrypto, and /explore indicative currency", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    // 1. Public /guide with Reading Progress Bar + native monochrome SVGs
    await page.goto("/guide");
    await expect(page.getByTestId("public-guide-page")).toBeVisible();
    await expect(page.getByTestId("reading-progress-bar")).toBeVisible();
    expect(await page.locator(".p22-guide-diagram").count()).toBeGreaterThanOrEqual(2);
    await assertZeroOverflow(page);
    await page.setViewportSize({ width: 1280, height: 800 });

    // 2. Public /economy — Reading Progress Bar + RFC-6962 Chained Merkle Checkpoint + Indicative Multi-Currency
    await page.goto("/economy");
    await expect(page.getByTestId("reading-progress-bar")).toBeVisible();
    await expect(page.getByTestId("economy-merkle-checkpoint-card")).toBeVisible();
    await expect(page.getByTestId("merkle-checkpoint-root")).toBeVisible();

    await page.getByTestId("currency-pill-USD").click();
    await expect(page.getByTestId("economy-sim-distributable-out")).toContainText("$");
    await page.getByTestId("currency-pill-EUR").click();

    // Download live signed Merkle Checkpoint JSON & verify on dedicated /verify-receipt with permalink fragment
    const cpRes = await page.request.get("/api/public/economy/merkle-checkpoint");
    expect(cpRes.status()).toBe(200);
    const cpText = await cpRes.text();
    const cpJson = JSON.parse(cpText) as {
      schema: string;
      canonicalPayloadSha256: string;
      signature: { keyId: string };
    };
    expect(cpJson.schema).toBe("ruvora.ledger_merkle_checkpoint.v1");

    await page.goto(
      `/verify-receipt#sha256=${cpJson.canonicalPayloadSha256}&keyId=${encodeURIComponent(cpJson.signature.keyId)}&label=MerkleCheckpoint`,
    );
    await expect(page.getByTestId("verify-receipt-page")).toBeVisible();
    await expect(page.getByTestId("verifier-permalink-banner")).toBeVisible();
    await expect(page.getByTestId("sha256-verifier-dropzone")).toBeVisible();

    await page.getByTestId("sha256-verifier-file-input").setInputFiles({
      name: "merkle-checkpoint.json",
      mimeType: "application/json",
      buffer: Buffer.from(cpText, "utf8"),
    });
    await expect(page.getByTestId("sha256-merkle-checkpoint-ok")).toBeVisible();
    await expect(page.getByTestId("sha256-match-badge")).toBeVisible();
    await expect(page.getByTestId("verifier-permalink-match-badge")).toBeVisible();
    await expect(page.getByTestId("ed25519-verify-badge")).toHaveAttribute(
      "data-status",
      /VERIFIED|UNSUPPORTED/,
    );
    await assertZeroOverflow(page);
    await page.setViewportSize({ width: 1280, height: 800 });

    // 3. Public /explore indicative currency toggle
    await page.goto("/explore");
    await expect(page.getByTestId("explore-currency-selector")).toBeVisible();
    await page.getByTestId("currency-pill-GBP").click();
    await expect(page.getByTestId("explore-sim-indicative-budget")).toContainText("£");

    // 4. Reject query-string view key attack fail-closed (HTTP 400)
    const qsAttack = await page.request.get(
      "/api/v1/view-key/portfolio?key=ruv_vk_fake_query_param",
    );
    expect(qsAttack.status()).toBe(400);

    // 5. Archival print cartouche exists on /privacy & /status
    await page.goto("/privacy");
    await expect(page.getByTestId("reading-progress-bar")).toBeVisible();
    await expect(page.getByTestId("archival-print-cartouche")).toHaveCount(1);

    await page.goto("/status");
    await expect(page.getByTestId("reading-progress-bar")).toBeVisible();
    await expect(page.getByTestId("archival-print-cartouche")).toHaveCount(1);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("Authenticated Creator journey: 4-cell Health Strip, AAA Contrast & +12% Font, Anti-Phishing, Session Policy, Watch-Only View Key -> /audit-view, Withdrawal Guard 24h Ratchet, Saved Dest, Merkle Proof -> /verify-receipt, SVG Export, 3-in-1 Visualizer & Cmd+K V7", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    // Single login for the entire creator journey
    await page.goto("/login");
    await page.locator('input[name="email"]').fill("mira@ruvora.test");
    await page.locator('input[name="password"]').fill(DEMO_PASSWORD);
    await page.getByRole("button", { name: /^(Log in|Se connecter)$/i }).click();
    await page.waitForURL("**/app");

    // 1. 4-Cell Account Health Strip on /app Cockpit
    await expect(page.getByTestId("cockpit-account-health-strip")).toBeVisible();
    await expect(page.getByTestId("health-cell-security")).toBeVisible();
    await expect(page.getByTestId("health-cell-link")).toBeVisible();
    await expect(page.getByTestId("health-cell-guard")).toBeVisible();
    await expect(page.getByTestId("health-cell-ledger")).toBeVisible();

    // 2. Persistent WCAG AAA High-Contrast & +12% Large Font Scale toggles (and reset cleanly)
    await page.getByTestId("a11y-contrast-toggle").click();
    await expect(page.locator("html")).toHaveAttribute("data-contrast", "high");
    await page.getByTestId("a11y-font-scale-toggle").click();
    await expect(page.locator("html")).toHaveAttribute("data-font-scale", "large");
    await assertZeroOverflow(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    // Restore standard theme/scale so downstream screenshots are canonical
    await page.getByTestId("a11y-contrast-toggle").click();
    await page.getByTestId("a11y-font-scale-toggle").click();
    await expect(page.locator("html")).not.toHaveAttribute("data-contrast", "high");

    // 3. Cmd+K V7 shows /guide, /audit-view, /verify-receipt & A11y actions
    await page.keyboard.press("Control+k");
    await expect(page.getByTestId("command-palette-dialog")).toBeVisible();
    await page.getByTestId("command-palette-input").fill("audit");
    await expect(page.getByTestId("command-palette-dialog")).toContainText("/audit-view");
    await page.keyboard.press("Escape");

    // 4. /app/security: Anti-Phishing Phrase (auth tab) + Session Policy (sessions tab) + Watch-Only View Key (audit tab)
    await page.goto("/app/security");
    await expect(page.getByTestId("anti-phishing-panel")).toBeVisible();
    await page.getByTestId("anti-phishing-phrase-input").fill("Etoile Doree 2026");
    await page.getByTestId("anti-phishing-password-input").fill(DEMO_PASSWORD);
    await page.getByTestId("anti-phishing-save-btn").click();
    await expect(page.getByTestId("anti-phishing-preview")).toBeVisible();

    await page.goto("/app/security?tab=sessions");
    await expect(page.getByTestId("session-policy-panel")).toBeVisible();
    await page.getByTestId("session-policy-max-select").selectOption("5");
    await page.getByTestId("session-policy-save-btn").click();

    await page.goto("/app/security?tab=audit");
    await expect(page.getByTestId("watch-only-view-keys-panel")).toBeVisible();
    await page.getByTestId("view-key-label-input").fill("E2E CPA Audit");
    await page.getByTestId("view-key-create-btn").click();
    await expect(page.getByTestId("view-key-fresh-token")).toBeVisible();
    const freshViewKey =
      (await page.getByTestId("view-key-fresh-token").textContent())?.trim() ?? "";
    expect(freshViewKey.startsWith("ruv_vk_")).toBe(true);

    // 5. /app/wallet: SVG Chart Export + Merkle Proof download + Withdrawal Guard & 24h Ratchet
    await page.goto("/app/wallet");
    await expect(page.getByTestId("wallet-export-svg-btn")).toBeVisible();

    // Fetch first ledger entry's Merkle Proof and verify it offline via WebCrypto on /verify-receipt
    const firstMerkleLink = page.locator('[data-testid^="ledger-merkle-proof-btn-"]').first();
    if ((await firstMerkleLink.count()) > 0) {
      const href = await firstMerkleLink.getAttribute("href");
      expect(href).toContain("/merkle-proof");
      const proofRes = await page.request.get(href!);
      expect(proofRes.status()).toBe(200);
      const proofText = await proofRes.text();
      await page.goto("/verify-receipt");
      await page.getByTestId("sha256-verifier-file-input").setInputFiles({
        name: "ledger-merkle-proof.json",
        mimeType: "application/json",
        buffer: Buffer.from(proofText, "utf8"),
      });
      await expect(page.getByTestId("merkle-proof-verify-badge")).toHaveAttribute(
        "data-valid",
        "true",
      );
    }

    // Withdrawal Guard + 24h Ratchet & Saved Payout Destination on /app/wallet?tab=payouts
    await page.goto("/app/wallet?tab=payouts");
    await expect(page.getByTestId("withdrawal-guard-panel")).toBeVisible();
    await expect(page.getByTestId("saved-destinations-panel")).toBeVisible();

    // Tighten daily cap to 500 EUR (applies immediately), then clear to trigger 24h Ratchet banner -> cancel!
    await page.getByTestId("guard-daily-limit-input").fill("500");
    await page.getByTestId("guard-save-btn").click();
    await expect(page.getByTestId("guard-daily-limit-input")).toHaveValue("500.00");
    await expect(page.getByTestId("withdrawal-guard-status-pill")).toBeVisible();

    await page.getByTestId("guard-daily-limit-input").fill("");
    await page.getByTestId("guard-save-btn").click();
    await expect(page.getByTestId("withdrawal-guard-ratchet-banner")).toBeVisible();
    await page.getByTestId("withdrawal-guard-cancel-relaxation-btn").click();
    await expect(page.getByTestId("withdrawal-guard-ratchet-banner")).toBeHidden();
    await assertZeroOverflow(page);
    await page.setViewportSize({ width: 1280, height: 800 });

    // 6. /app/promote: Live 3-in-1 Creative Visualizer (Story 9:16 + Post 1:1 + Social OG 16:9)
    await page.goto("/app/promote");
    await expect(page.getByTestId("promote-3in1-visualizer")).toBeVisible();
    await expect(page.getByTestId("viz-card-story")).toBeVisible();
    await expect(page.getByTestId("viz-card-square")).toBeVisible();
    await expect(page.getByTestId("viz-card-banner")).toBeVisible();
    await assertZeroOverflow(page);
    await page.setViewportSize({ width: 1280, height: 800 });

    // 7. Public /audit-view portal with the freshly generated Watch-Only View Key + WebCrypto verification
    await page.goto("/audit-view");
    await expect(page.getByTestId("audit-view-page")).toBeVisible();
    await page.getByTestId("audit-view-key-input").fill(freshViewKey);
    await page.getByTestId("audit-view-submit-btn").click();
    await expect(page.getByTestId("audit-view-result")).toBeVisible();
    await expect(page.getByTestId("audit-view-balance")).toBeVisible();
    await page.getByTestId("audit-view-verify-crypto-btn").click();
    await expect(page.getByTestId("audit-view-crypto-status")).toBeVisible();
    await assertZeroOverflow(page);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
