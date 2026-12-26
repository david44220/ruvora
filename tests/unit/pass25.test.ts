import { describe, expect, it } from "vitest";
import {
  classifySlaAging,
  compareMerkleCheckpointsAntiRollback,
  computeAdvertiserHorizonRunway,
  computeExactPeriodDelta,
  decodePunycodeLabel,
  detectMixedScriptIdnHomoglyph,
  detectPayoutLookalike,
  evaluateTravelLockState,
  extractAccountLast4,
  hostMatchesBlockedDomain,
  levenshteinDistance,
  normalizeAccountForLookalike,
  normalizeDomainEntry,
  parsePalettePrefixQuery,
  TRAVEL_LOCK_EARLY_LIFT_MS,
  travelLockActivateSchema,
} from "../../src/lib/pass25";
import {
  evaluateWithdrawalGuardForPayout,
  isGuardRelaxation,
  withdrawalGuardInputSchema,
} from "../../src/lib/pass22";
import { validateUrlPreflightPure } from "../../src/lib/pass24";
import { inspectVerifiableJsonArtifact } from "../../src/lib/pass18";
import { filterPaletteCommands, type PaletteCommand } from "../../src/lib/command-palette";
import { summarizeThreatRadar } from "../../src/lib/pass21";

describe("Pass 25 pure security, crypto & clarity primitives", () => {
  it("evaluates Travel Vault Lock states (active, scheduled 12h lift, auto-expired)", () => {
    const now = Date.parse("2026-12-26T12:00:00.000Z");
    const until = new Date(now + 48 * 3_600_000);

    const active = evaluateTravelLockState(
      { travelLockUntil: until, travelLockReason: "Holiday", travelLockLiftAt: null },
      now,
    );
    expect(active.active).toBe(true);
    expect(active.effectiveState).toBe("ACTIVE");
    expect(active.remainingHours).toBe(48);

    const liftScheduled = evaluateTravelLockState(
      {
        travelLockUntil: until,
        travelLockReason: "Holiday",
        travelLockLiftAt: new Date(now + TRAVEL_LOCK_EARLY_LIFT_MS),
      },
      now,
    );
    expect(liftScheduled.active).toBe(true);
    expect(liftScheduled.effectiveState).toBe("LIFT_SCHEDULED");
    expect(liftScheduled.remainingHours).toBe(12);

    const lifted = evaluateTravelLockState(
      {
        travelLockUntil: until,
        travelLockReason: "Holiday",
        travelLockLiftAt: new Date(now - 1000),
      },
      now,
    );
    expect(lifted.active).toBe(false);
    expect(lifted.effectiveState).toBe("INACTIVE");

    expect(
      travelLockActivateSchema.safeParse({
        hours: 12,
        currentPassword: "StrongPassword123!",
      }).success,
    ).toBe(false);
    expect(
      travelLockActivateSchema.safeParse({
        hours: 72,
        reason: "Business trip",
        currentPassword: "StrongPassword123!",
      }).success,
    ).toBe(true);
  });

  it("detects lookalike payout destinations via NFKC, homoglyphs & Levenshtein <= 2", () => {
    const saved = [
      {
        id: "dst-1",
        label: "Main BNP",
        accountMask: "FR76••••1234",
        plaintextAccount: "FR76 3000 4000 0312 3456 7891 234",
      },
    ];
    expect(normalizeAccountForLookalike("FR76-3000 4000")).toBe("fr7630004000");
    expect(extractAccountLast4("FR76 3000 4000 0312 3456 7891 239")).toBe("1239");
    expect(levenshteinDistance("abcdef", "abcdeg", 2)).toBe(1);

    // Exact match is NOT a lookalike
    const exact = detectPayoutLookalike("FR7630004000031234567891234", saved);
    expect(exact.isLookalike).toBe(false);
    expect(exact.exactMatchId).toBe("dst-1");

    // 1-char substitution IS a lookalike
    const near1 = detectPayoutLookalike("FR76 3000 4000 0312 3456 7891 239", saved);
    expect(near1.isLookalike).toBe(true);
    expect(near1.distance).toBe(1);
    expect(near1.requiredLast4).toBe("1239");

    // 2-char swap IS a lookalike
    const near2 = detectPayoutLookalike("FR76 3000 4000 0312 3456 7891 994", saved);
    expect(near2.isLookalike).toBe(true);
    expect(near2.distance).toBe(2);

    // Completely different IBAN is NOT a lookalike
    const distinct = detectPayoutLookalike("DE89 3704 0044 0532 0130 00", saved);
    expect(distinct.isLookalike).toBe(false);
  });

  it("enforces maxSingleMinor in WithdrawalGuard ratchet & payout evaluator", () => {
    const parsed = withdrawalGuardInputSchema.safeParse({
      paused: false,
      dailyLimitMinor: "50000",
      maxSingleMinor: "10000",
      allowlistOnly: false,
    });
    expect(parsed.success).toBe(true);

    const cur = {
      paused: false,
      dailyLimitMinor: 50_000n,
      maxSingleMinor: 10_000n,
      blockedStartHourUtc: null,
      blockedEndHourUtc: null,
      allowlistOnly: false,
    };
    // Lowering maxSingleMinor is tightening (immediate)
    expect(isGuardRelaxation(cur, { ...cur, maxSingleMinor: 5_000n })).toBe(false);
    // Raising or clearing maxSingleMinor is relaxing (24h ratchet!)
    expect(isGuardRelaxation(cur, { ...cur, maxSingleMinor: 20_000n })).toBe(true);
    expect(isGuardRelaxation(cur, { ...cur, maxSingleMinor: null })).toBe(true);

    const evalRes = evaluateWithdrawalGuardForPayout(cur, {
      amountMinor: 15_000n,
      todayRequestedMinor: 0n,
      now: new Date("2026-12-26T12:00:00Z"),
      matchedDestination: null,
    });
    expect(evalRes.allowed).toBe(false);
    if (!evalRes.allowed) {
      expect(evalRes.reason).toBe("SINGLE_LIMIT_EXCEEDED");
    }
  });

  it("detects mixed-script IDN homoglyphs (raw Unicode AND punycode xn--) & normalizes blocked domains", () => {
    // Cyrillic 'а' (U+0430) inside Latin 'paypal'
    const cyrillicSpoof = "https://p\u0430ypal.com/offer";
    const idn = detectMixedScriptIdnHomoglyph(cyrillicSpoof);
    expect(idn.suspicious).toBe(true);
    expect(idn.reason).toBe("MIXED_SCRIPTS");
    expect(idn.scripts).toEqual(["Cyrillic", "Latin"]);

    // Punycode encoded version produced by WHATWG URL
    const punyHost = new URL(cyrillicSpoof).hostname;
    expect(punyHost.startsWith("xn--")).toBe(true);
    expect(decodePunycodeLabel(punyHost.split(".")[0]!)).toBe("p\u0430ypal");
    expect(detectMixedScriptIdnHomoglyph(punyHost).suspicious).toBe(true);

    // Preflight rejects it with SUSPICIOUS_IDN_HOMOGLYPH
    const preflight = validateUrlPreflightPure(cyrillicSpoof);
    expect(preflight.valid).toBe(false);
    expect(preflight.rejectionReason).toBe("SUSPICIOUS_IDN_HOMOGLYPH");

    // Clean Latin & French accented single-script domains remain allowed
    expect(detectMixedScriptIdnHomoglyph("https://ruvora.example/offers").suspicious).toBe(false);
    expect(detectMixedScriptIdnHomoglyph("https://café.example/shop").suspicious).toBe(false);

    expect(normalizeDomainEntry("https://www.Evil-Phish.Example/login")).toBe("evil-phish.example");
    expect(hostMatchesBlockedDomain("sub.evil-phish.example", "evil-phish.example")).toBe(true);
    expect(hostMatchesBlockedDomain("not-evil-phish.example", "evil-phish.example")).toBe(false);
  });

  it("compares Merkle Checkpoints A -> B for anti-rollback progression and detects tampering", () => {
    const cpA = JSON.stringify({
      schema: "ruvora.ledger_merkle_checkpoint.v1",
      payload: {
        sequence: 3,
        entryCount: 12,
        rootHash: "a".repeat(64),
        previousRootHash: "0".repeat(64),
        ledgerZeroSumVerified: true,
        createdAt: "2026-12-25T10:00:00.000Z",
      },
    });
    const cpBValid = JSON.stringify({
      schema: "ruvora.ledger_merkle_checkpoint.v1",
      payload: {
        sequence: 4,
        entryCount: 18,
        rootHash: "b".repeat(64),
        previousRootHash: "a".repeat(64),
        ledgerZeroSumVerified: true,
        createdAt: "2026-12-26T10:00:00.000Z",
      },
    });
    const cpBBrokenChain = JSON.stringify({
      schema: "ruvora.ledger_merkle_checkpoint.v1",
      payload: {
        sequence: 4,
        entryCount: 18,
        rootHash: "b".repeat(64),
        previousRootHash: "f".repeat(64),
        ledgerZeroSumVerified: true,
        createdAt: "2026-12-26T10:00:00.000Z",
      },
    });
    const cpBRollback = JSON.stringify({
      schema: "ruvora.ledger_merkle_checkpoint.v1",
      payload: {
        sequence: 2,
        entryCount: 8,
        rootHash: "c".repeat(64),
        previousRootHash: "0".repeat(64),
        ledgerZeroSumVerified: true,
        createdAt: "2026-12-24T10:00:00.000Z",
      },
    });

    const ok = compareMerkleCheckpointsAntiRollback(cpA, cpBValid);
    expect(ok.valid).toBe(true);
    expect(ok.chainLinkStatus).toBe("EXACT_CONSECUTIVE");
    expect(ok.deltaEntries).toBe(6);

    const broken = compareMerkleCheckpointsAntiRollback(cpA, cpBBrokenChain);
    expect(broken.valid).toBe(false);
    expect(broken.chainLinkStatus).toBe("BROKEN_CHAIN");

    const rollback = compareMerkleCheckpointsAntiRollback(cpA, cpBRollback);
    expect(rollback.valid).toBe(false);
    expect(rollback.chainLinkStatus).toBe("ROLLBACK_DETECTED");
  });

  it("computes exact BigInt period deltas, advertiser runway, SLA aging, Threat Radar & Cmd+K V10 prefixes", () => {
    const up = computeExactPeriodDelta(15_000n, 10_000n);
    expect(up.delta).toBe("5000");
    expect(up.direction).toBe("UP");
    expect(up.pctChange).toBe(50);

    const zeroPrev = computeExactPeriodDelta(2_500n, 0n);
    expect(zeroPrev.direction).toBe("UP");
    expect(zeroPrev.pctChange).toBeNull();

    const runway = computeAdvertiserHorizonRunway({
      horizonDays: 30,
      spendMinorInHorizon: 30_000n,
      remainingEscrowMinor: 45_000n,
    });
    expect(runway.burnRateDailyMinor).toBe("1000");
    expect(runway.estimatedRunwayDays).toBe(45);

    const now = Date.parse("2026-12-26T12:00:00Z");
    expect(classifySlaAging("2026-12-26T10:00:00Z", now).bucket).toBe("FRESH");
    expect(classifySlaAging("2026-12-25T20:00:00Z", now).bucket).toBe("AGING");
    expect(classifySlaAging("2026-12-24T10:00:00Z", now).bucket).toBe("OVERDUE");

    const radar = summarizeThreatRadar(
      "24h",
      {
        loginBurstCount: 0,
        payoutCooldownBlockedCount: 0,
        ssrfBlockedCount: 0,
        cspViolationCount: 0,
        panicLockCount: 0,
        circuitBreakerBlockedCount: 0,
        withdrawalStructuringBlocks: 1,
        memberIpBlocks: 2,
      },
      false,
    );
    expect(radar.withdrawalStructuringBlocks).toBe(1);
    expect(radar.memberIpBlocks).toBe(2);
    expect(radar.severity).toBe("CRITICAL");

    expect(parsePalettePrefixQuery("@sec travel")).toEqual({ prefix: "@sec", rest: "travel" });
    const cmds: PaletteCommand[] = [
      { id: "1", section: "nav", label: "Travel Lock", href: "/app/security", prefixes: ["@sec"] },
      { id: "2", section: "nav", label: "Wallet", href: "/app/wallet", prefixes: ["@wallet"] },
    ];
    expect(filterPaletteCommands(cmds, "@sec").map((c) => c.id)).toEqual(["1"]);
    expect(filterPaletteCommands(cmds, "@wallet").map((c) => c.id)).toEqual(["2"]);

    // Verify schemas #15 and #16 inspection
    const backup = inspectVerifiableJsonArtifact(
      JSON.stringify({
        schema: "ruvora.backup_attestation.v1",
        canonicalPayloadSha256: "a".repeat(64),
        payload: {
          schema: "ruvora.backup_attestation.v1",
          environment: "DEVELOPMENT_SIMULATED",
          zeroPiiGuarantee: true,
          prismaMigrationsCount: 24,
          ledgerBalanced: true,
          ledgerNetSumMinor: "0",
          ledgerUnbalancedTransactions: 0,
        },
      }),
    );
    expect(backup.kind).toBe("BACKUP_ATTESTATION_V1");
    expect(backup.zeroSumVerified).toBe(true);

    const dossier = inspectVerifiableJsonArtifact(
      JSON.stringify({
        schema: "ruvora.user_dossier_360.v1",
        canonicalPayloadSha256: "b".repeat(64),
        payload: {
          schema: "ruvora.user_dossier_360.v1",
          environment: "DEVELOPMENT_SIMULATED",
          zeroSecretGuarantee: true,
          account: { id: "u1", handle: "mira" },
        },
      }),
    );
    expect(dossier.kind).toBe("USER_DOSSIER_360_V1");
  });
});
