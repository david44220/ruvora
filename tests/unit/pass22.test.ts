import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { canonicalizeJson, inspectVerifiableJsonArtifact } from "@/lib/pass18";
import {
  antiPhishingPhraseSchema,
  buildVectorBarChartSvg,
  buildVerifyReceiptPermalink,
  evaluateWithdrawalGuardForPayout,
  formatIndicativeCurrencyFromEurMinor,
  formatMerkleLeafCanonical,
  isGuardRelaxation,
  isHourInBlockedUtcWindow,
  parseVerifyReceiptFragment,
  savedDestinationCreateSchema,
  sessionPolicySchema,
  verifyMerkleInclusionProofWebCrypto,
  watchOnlyViewKeyCreateSchema,
  withdrawalGuardInputSchema,
  type NormalizedWithdrawalGuard,
} from "@/lib/pass22";
import { buildRfc6962InclusionProof, computeRfc6962Root } from "@/server/pass22";
import { signCanonicalPayload } from "@/server/security/ed25519";
import { pass22En, pass22Fr } from "@/i18n/pass22";

const DEV_TEST_ENC_KEY = Buffer.alloc(32, 0x42).toString("base64");

function rfcLeafHash(canonical: string): Buffer {
  return createHash("sha256")
    .update(Buffer.concat([Buffer.from([0x00]), Buffer.from(canonical, "utf8")]))
    .digest();
}

describe("Pass 22 — Zero-Trust Guards, RFC-6962 Merkle Proofs, View Keys & UX Unit Tests", () => {
  it("builds & verifies RFC-6962 Merkle trees & O(log N) inclusion proofs offline via WebCrypto (and rejects tampered leaves)", async () => {
    const records = Array.from({ length: 7 }, (_, idx) =>
      formatMerkleLeafCanonical({
        id: `ent_${idx}`,
        transactionId: `tx_${idx}`,
        accountId: `user:u${idx}`,
        amountMinor: String((idx + 1) * 500),
        createdAt: `2026-12-25T00:00:0${idx}.000Z`,
      }),
    );
    const leafHashes = records.map(rfcLeafHash);
    const rootHex = computeRfc6962Root(leafHashes).toString("hex");

    for (let i = 0; i < records.length; i++) {
      const steps = buildRfc6962InclusionProof(leafHashes, i);
      const verified = await verifyMerkleInclusionProofWebCrypto({
        leafCanonical: records[i]!,
        rootHash: rootHex,
        steps,
      });
      expect(verified.valid).toBe(true);
      expect(verified.computedRootHex).toBe(rootHex);
      expect(verified.leafHashHex).toBe(leafHashes[i]!.toString("hex"));

      // Tampering with leaf amount must ALWAYS fail verification
      const tampered = await verifyMerkleInclusionProofWebCrypto({
        leafCanonical: records[i]!.replace("|500|", "|999999|") + "|tampered",
        rootHash: rootHex,
        steps,
      });
      expect(tampered.valid).toBe(false);
    }

    // Empty tree edge case (domain-separated 0x00 empty leaf hash)
    const emptyRoot = computeRfc6962Root([]).toString("hex");
    expect(emptyRoot).toBe(
      createHash("sha256")
        .update(Buffer.from([0x00]))
        .digest("hex"),
    );
  });

  it("correctly inspects all 3 new Pass 22 signed JSON schemas in inspectVerifiableJsonArtifact", () => {
    const prevKey = process.env.SECURITY_ENCRYPTION_KEY;
    const prevEd = process.env.SECURITY_ED25519_PRIVATE_KEY;
    process.env.SECURITY_ENCRYPTION_KEY = DEV_TEST_ENC_KEY;
    delete process.env.SECURITY_ED25519_PRIVATE_KEY;

    try {
      // 1. Merkle checkpoint
      const cpPayload = {
        sequence: 3,
        entryCount: 42,
        lastEntryId: "ent_42",
        rootHash: "a".repeat(64),
        previousRootHash: "b".repeat(64),
        createdAt: "2026-12-25T00:00:00.000Z",
        ledgerZeroSumVerified: true,
        algorithm: "RFC6962-SHA256" as const,
      };
      const cpCanon = canonicalizeJson(cpPayload);
      const cpSha = createHash("sha256").update(cpCanon).digest("hex");
      const cpEnv = {
        schema: "ruvora.ledger_merkle_checkpoint.v1",
        canonicalPayloadSha256: cpSha,
        signature: signCanonicalPayload(cpCanon),
        payload: cpPayload,
      };
      const cpParsed = inspectVerifiableJsonArtifact(JSON.stringify(cpEnv));
      expect(cpParsed.kind).toBe("LEDGER_MERKLE_CHECKPOINT_V1");
      expect(cpParsed.zeroSumVerified).toBe(true);
      expect(cpParsed.embeddedSha256).toBe(cpSha);
      expect(cpParsed.ed25519Signature?.algorithm).toBe("Ed25519");

      // 2. Merkle inclusion proof
      const mpPayload = {
        checkpointSequence: 3,
        checkpointCreatedAt: "2026-12-25T00:00:00.000Z",
        entryCount: 4,
        leafIndex: 1,
        leafCanonical: "ent_1|tx_1|user:u1|500|2026-12-25T00:00:01.000Z",
        leafHash: "c".repeat(64),
        rootHash: "d".repeat(64),
        previousRootHash: null,
        steps: [{ position: "left" as const, hash: "e".repeat(64) }],
        algorithm: "RFC6962-SHA256" as const,
      };
      const mpCanon = canonicalizeJson(mpPayload);
      const mpSha = createHash("sha256").update(mpCanon).digest("hex");
      const mpEnv = {
        schema: "ruvora.ledger_merkle_proof.v1",
        canonicalPayloadSha256: mpSha,
        signature: signCanonicalPayload(mpCanon),
        payload: mpPayload,
      };
      const mpParsed = inspectVerifiableJsonArtifact(JSON.stringify(mpEnv));
      expect(mpParsed.kind).toBe("LEDGER_MERKLE_PROOF_V1");
      expect(mpParsed.merkleProof?.leafIndex).toBe(1);
      expect(mpParsed.merkleProof?.steps).toHaveLength(1);

      // 3. Watch-Only View Key Portfolio
      const vkPayload = {
        issuedAt: "2026-12-25T00:00:00.000Z",
        keyPrefix: "ruv_vk_abc1234",
        keyLabel: "Q4 Audit",
        accountPseudonym: "acct_deadbeef",
        handle: "mira",
        currency: "EUR" as const,
        ledgerDerivedBalanceMinor: "15000",
        totalLedgerEntries: 5,
        rewardUnitsMicros: "2000000",
        xpTotal: 500,
        eventPointsTotal: 120,
        recentEntries: [],
        merkleCheckpointRoot: "a".repeat(64),
        merkleCheckpointSequence: 3,
        zeroPiiGuarantee: true as const,
      };
      const vkCanon = canonicalizeJson(vkPayload);
      const vkSha = createHash("sha256").update(vkCanon).digest("hex");
      const vkEnv = {
        schema: "ruvora.view_key_portfolio.v1",
        canonicalPayloadSha256: vkSha,
        signature: signCanonicalPayload(vkCanon),
        payload: vkPayload,
      };
      const vkParsed = inspectVerifiableJsonArtifact(JSON.stringify(vkEnv));
      expect(vkParsed.kind).toBe("VIEW_KEY_PORTFOLIO_V1");
      expect(vkParsed.embeddedSha256).toBe(vkSha);
      expect(vkParsed.ed25519Signature?.algorithm).toBe("Ed25519");
    } finally {
      if (prevKey === undefined) delete process.env.SECURITY_ENCRYPTION_KEY;
      else process.env.SECURITY_ENCRYPTION_KEY = prevKey;
      if (prevEd === undefined) delete process.env.SECURITY_ED25519_PRIVATE_KEY;
      else process.env.SECURITY_ED25519_PRIVATE_KEY = prevEd;
    }
  });

  it("enforces Personal Withdrawal Guard tightening vs 24h ratchet relaxation and overnight UTC block windows", () => {
    // Overnight UTC window 22 -> 06
    expect(isHourInBlockedUtcWindow(22, 22, 6)).toBe(true);
    expect(isHourInBlockedUtcWindow(23, 22, 6)).toBe(true);
    expect(isHourInBlockedUtcWindow(0, 22, 6)).toBe(true);
    expect(isHourInBlockedUtcWindow(5, 22, 6)).toBe(true);
    expect(isHourInBlockedUtcWindow(6, 22, 6)).toBe(false);
    expect(isHourInBlockedUtcWindow(14, 22, 6)).toBe(false);

    // Same-day window 09 -> 17
    expect(isHourInBlockedUtcWindow(9, 9, 17)).toBe(true);
    expect(isHourInBlockedUtcWindow(16, 9, 17)).toBe(true);
    expect(isHourInBlockedUtcWindow(17, 9, 17)).toBe(false);

    const strict: NormalizedWithdrawalGuard = {
      paused: true,
      dailyLimitMinor: 10_000n,
      blockedStartHourUtc: 22,
      blockedEndHourUtc: 6,
      allowlistOnly: true,
    };
    const looserPause: NormalizedWithdrawalGuard = { ...strict, paused: false };
    const looserLimit: NormalizedWithdrawalGuard = { ...strict, dailyLimitMinor: 25_000n };
    const removedLimit: NormalizedWithdrawalGuard = { ...strict, dailyLimitMinor: null };
    const looserAllowlist: NormalizedWithdrawalGuard = { ...strict, allowlistOnly: false };
    const looserWindow: NormalizedWithdrawalGuard = {
      ...strict,
      blockedStartHourUtc: 23,
      blockedEndHourUtc: 5,
    };
    const stricterLimit: NormalizedWithdrawalGuard = { ...strict, dailyLimitMinor: 5_000n };

    expect(isGuardRelaxation(strict, looserPause)).toBe(true);
    expect(isGuardRelaxation(strict, looserLimit)).toBe(true);
    expect(isGuardRelaxation(strict, removedLimit)).toBe(true);
    expect(isGuardRelaxation(strict, looserAllowlist)).toBe(true);
    expect(isGuardRelaxation(strict, looserWindow)).toBe(true);
    expect(isGuardRelaxation(strict, stricterLimit)).toBe(false);

    const noonUtc = new Date("2026-12-25T12:00:00.000Z");
    const nightUtc = new Date("2026-12-25T02:00:00.000Z");
    const readyDest = { quarantineEndsAt: new Date("2026-12-20T00:00:00.000Z") };
    const quarantinedDest = { quarantineEndsAt: new Date("2026-12-26T12:00:00.000Z") };

    // Evaluation checks
    expect(
      evaluateWithdrawalGuardForPayout(strict, {
        amountMinor: 1000n,
        todayRequestedMinor: 0n,
        now: noonUtc,
        matchedDestination: readyDest,
      }).allowed,
    ).toBe(false);

    const dailyRes = evaluateWithdrawalGuardForPayout(
      { ...strict, paused: false, allowlistOnly: false },
      {
        amountMinor: 6000n,
        todayRequestedMinor: 5000n,
        now: noonUtc,
        matchedDestination: readyDest,
      },
    );
    expect(dailyRes.allowed).toBe(false);
    if (!dailyRes.allowed) expect(dailyRes.reason).toBe("DAILY_LIMIT_EXCEEDED");

    const utcRes = evaluateWithdrawalGuardForPayout(
      { ...strict, paused: false, allowlistOnly: false },
      {
        amountMinor: 1000n,
        todayRequestedMinor: 0n,
        now: nightUtc,
        matchedDestination: readyDest,
      },
    );
    expect(utcRes.allowed).toBe(false);
    if (!utcRes.allowed) expect(utcRes.reason).toBe("OVERNIGHT_WINDOW");

    const qRes = evaluateWithdrawalGuardForPayout(
      { ...strict, paused: false },
      {
        amountMinor: 1000n,
        todayRequestedMinor: 0n,
        now: noonUtc,
        matchedDestination: quarantinedDest,
      },
    );
    expect(qRes.allowed).toBe(false);
    if (!qRes.allowed) expect(qRes.reason).toBe("DESTINATION_QUARANTINED");
  });

  it("validates Pass 22 Zod schemas, fragment permalinks, BigInt multi-currency display, and XSS-safe SVG exports", () => {
    expect(
      antiPhishingPhraseSchema.safeParse({
        phrase: "Obsidian Comet 2026",
        currentPassword: "StrongPassword!1234",
      }).success,
    ).toBe(true);
    expect(
      antiPhishingPhraseSchema.safeParse({
        phrase: "bad\nline",
        currentPassword: "StrongPassword!1234",
      }).success,
    ).toBe(false);

    expect(
      sessionPolicySchema.safeParse({ maxConcurrentSessions: 3, strictUserAgentBinding: true })
        .success,
    ).toBe(true);
    expect(
      sessionPolicySchema.safeParse({ maxConcurrentSessions: 99, strictUserAgentBinding: false })
        .success,
    ).toBe(false);

    expect(watchOnlyViewKeyCreateSchema.safeParse({ label: "Audit Q4", ttlDays: 30 }).success).toBe(
      true,
    );
    expect(watchOnlyViewKeyCreateSchema.safeParse({ label: "Audit Q4", ttlDays: 15 }).success).toBe(
      false,
    );

    expect(
      withdrawalGuardInputSchema.safeParse({
        paused: false,
        dailyLimitMinor: "10000",
        blockedStartHourUtc: 22,
        blockedEndHourUtc: 6,
        allowlistOnly: true,
      }).success,
    ).toBe(true);
    expect(
      withdrawalGuardInputSchema.safeParse({
        paused: false,
        dailyLimitMinor: null,
        blockedStartHourUtc: 22,
        blockedEndHourUtc: null,
        allowlistOnly: false,
      }).success,
    ).toBe(false);

    expect(
      savedDestinationCreateSchema.safeParse({
        label: "Main SEPA",
        account: "FR7630006000011234567890189",
        currentPassword: "StrongPassword!1234",
      }).success,
    ).toBe(true);

    // Fragment permalink round-trip (zero server logs)
    const sha = "a1b2c3d4".repeat(8);
    const link = buildVerifyReceiptPermalink({
      sha256: sha,
      keyId: "ed25519-test",
      label: "Proof",
    });
    expect(link.startsWith("/verify-receipt#")).toBe(true);
    const parsed = parseVerifyReceiptFragment(link.split("#")[1]!);
    expect(parsed).toEqual({ sha256: sha, keyId: "ed25519-test", label: "Proof" });

    // Indicative display multi-currency (presentation only)
    expect(formatIndicativeCurrencyFromEurMinor(10_000n, "EUR", "en")).toContain("100.00");
    expect(formatIndicativeCurrencyFromEurMinor(10_000n, "USD", "en")).toContain("108.00");
    expect(formatIndicativeCurrencyFromEurMinor(10_000n, "GBP", "en")).toContain("85.00");
    expect(formatIndicativeCurrencyFromEurMinor(10_000n, "CHF", "en")).toContain("94.00");

    // XSS-safe Vector SVG export
    const svg = buildVectorBarChartSvg({
      title: '<script>alert("xss")</script> Wallet',
      subtitle: 'Zero PII & "safe"',
      bars: [
        { label: "<img src=x>", value: 50, displayValue: "50.00 €", accent: "javascript:bad" },
      ],
    });
    expect(svg).toContain("<svg");
    expect(svg).not.toContain("<script>");
    expect(svg).not.toContain("<img");
    expect(svg).toContain("&lt;script&gt;");
    expect(svg).toContain("#edbd89"); // Invalid accent falls back to Champagne Gold
  });

  it("maintains 100% EN/FR parity for Pass 22 dictionary keys", () => {
    expect(Object.keys(pass22En).sort()).toEqual(Object.keys(pass22Fr).sort());
    for (const key of Object.keys(pass22En) as Array<keyof typeof pass22En>) {
      expect(pass22En[key].trim().length).toBeGreaterThan(0);
      expect(pass22Fr[key].trim().length).toBeGreaterThan(0);
    }
  });
});
