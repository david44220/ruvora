import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  AUDIT_CHAIN_GENESIS_HASH,
  buildAuditChainLinkInput,
  computeSpkiFingerprintSha256WebCrypto,
  createDocumentAnchorSchema,
  detectIpJumpAnomaly,
  etagMatchesIfNoneMatch,
  evaluateEventPreflightReadiness,
  EXPORT_BURST_MAX_PER_WINDOW,
  formatRfc9530ContentDigestSha256,
  formatStrongHexEtag,
  IP_JUMP_WINDOW_MS,
  isExportBurstExceeded,
  normalizeKeyPinFingerprint,
  savedCampaignNoteSchema,
  signalGlyph,
  verifyAuditChainProofWebCrypto,
  type CanonicalAuditChainProofPayload,
  type CanonicalDocumentAnchorPayload,
} from "../../src/lib/pass26";
import { canonicalizeJson, inspectVerifiableJsonArtifact } from "../../src/lib/pass18";
import { summarizeThreatRadar } from "../../src/lib/pass21";
import { classifyAuditSeverity } from "../../src/lib/pass24";
import { pass26En, pass26Fr } from "../../src/i18n/pass26";

function sha256HexNode(input: string | Buffer): string {
  return createHash("sha256").update(input).digest("hex");
}

describe("Pass 26 pure security, crypto & calm UX primitives", () => {
  it("detects concurrent IP-jump anomalies strictly within < 15 minutes with zero plaintext IP", () => {
    const now = Date.parse("2026-12-29T10:00:00.000Z");
    const hashA = "a".repeat(64);
    const hashB = "b".repeat(64);

    // Same network hash -> no jump
    expect(detectIpJumpAnomaly(hashA, new Date(now - 60_000), hashA, now)).toEqual({
      jumped: false,
      elapsedSeconds: null,
    });

    // Missing prior IP -> no jump
    expect(detectIpJumpAnomaly(null, null, hashB, now)).toEqual({
      jumped: false,
      elapsedSeconds: null,
    });

    // Distinct network hash 3 minutes later -> JUMP detected!
    const jump = detectIpJumpAnomaly(hashA, new Date(now - 3 * 60_000), hashB, now);
    expect(jump.jumped).toBe(true);
    expect(jump.elapsedSeconds).toBe(180);

    // Exactly at 15m boundary -> NOT a rapid jump
    const boundary = detectIpJumpAnomaly(hashA, new Date(now - IP_JUMP_WINDOW_MS), hashB, now);
    expect(boundary.jumped).toBe(false);
    expect(boundary.elapsedSeconds).toBe(900);

    // Security activity severity mapping
    expect(classifyAuditSeverity("CONCURRENT_IP_JUMP")).toBeGreaterThanOrEqual(8);
    expect(classifyAuditSeverity("EXPORT_BURST_BLOCKED")).toBeGreaterThanOrEqual(7);
  });

  it("enforces Export Burst Anomaly Shield rolling cap (10 / 10m)", () => {
    expect(EXPORT_BURST_MAX_PER_WINDOW).toBe(10);
    expect(isExportBurstExceeded(0)).toBe(false);
    expect(isExportBurstExceeded(9)).toBe(false);
    expect(isExportBurstExceeded(10)).toBe(true);
    expect(isExportBurstExceeded(25)).toBe(true);
  });

  it("formats RFC 9530 Content-Digest, strong 64-hex ETag & evaluates If-None-Match", () => {
    const digest = sha256HexNode('{"ok":true}');
    const contentDigest = formatRfc9530ContentDigestSha256(digest);
    const expectedB64 = Buffer.from(digest, "hex").toString("base64");
    expect(contentDigest).toBe(`sha-256=:${expectedB64}:`);

    const etag = formatStrongHexEtag(digest);
    expect(etag).toBe(`"${digest}"`);
    expect(etagMatchesIfNoneMatch(etag, etag)).toBe(true);
    expect(etagMatchesIfNoneMatch(`W/${etag}`, etag)).toBe(true);
    expect(etagMatchesIfNoneMatch(`"0000", ${etag}`, etag)).toBe(true);
    expect(etagMatchesIfNoneMatch("*", etag)).toBe(true);
    expect(etagMatchesIfNoneMatch(`"${"f".repeat(64)}"`, etag)).toBe(false);
    expect(etagMatchesIfNoneMatch(null, etag)).toBe(false);

    expect(() => formatRfc9530ContentDigestSha256("not-a-hex")).toThrow(RangeError);
    expect(() => formatStrongHexEtag("1234")).toThrow(RangeError);
  });

  it("computes Ed25519 SPKI SHA-256 fingerprint via WebCrypto matching Node crypto byte-for-byte", async () => {
    const { publicKey } = generateKeyPairSync("ed25519");
    const spkiDer = publicKey.export({ format: "der", type: "spki" });
    const spkiBase64 = spkiDer.toString("base64");
    const nodeFp = sha256HexNode(spkiDer);
    const webCryptoFp = await computeSpkiFingerprintSha256WebCrypto(spkiBase64);

    expect(webCryptoFp).toBe(nodeFp);
    expect(webCryptoFp).toMatch(/^[a-f0-9]{64}$/);

    // Fingerprint normalizer handles sha256: prefix, uppercase & colons
    expect(normalizeKeyPinFingerprint(`SHA-256:${nodeFp.toUpperCase()}`)).toBe(nodeFp);
    const colonSeparated = nodeFp.match(/.{2}/g)!.join(":");
    expect(normalizeKeyPinFingerprint(colonSeparated)).toBe(nodeFp);
    expect(normalizeKeyPinFingerprint("bad-pin")).toBeNull();
  });

  it("verifies Signed Audit Chain Proof (17th schema) offline and rejects tampered links", async () => {
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    const spkiBase64 = publicKey.export({ format: "der", type: "spki" }).toString("base64");

    const e1Base = {
      sequence: 1,
      createdAt: "2026-12-29T09:00:00.000Z",
      action: "AUTH_LOGIN_SUCCESS",
      actorPseudonym: "usr_aabbccddeeff",
      targetRef: "tgt_112233445566",
      previousHash: AUDIT_CHAIN_GENESIS_HASH,
    };
    const e1Hash = sha256HexNode(buildAuditChainLinkInput(e1Base));

    const e2Base = {
      sequence: 2,
      createdAt: "2026-12-29T09:05:00.000Z",
      action: "CONCURRENT_IP_JUMP",
      actorPseudonym: "usr_aabbccddeeff",
      targetRef: "tgt_778899001122",
      previousHash: e1Hash,
    };
    const e2Hash = sha256HexNode(buildAuditChainLinkInput(e2Base));

    const payload: CanonicalAuditChainProofPayload = {
      schema: "ruvora.audit_chain_proof.v1",
      environment: "DEVELOPMENT_SIMULATED",
      generatedAt: "2026-12-29T09:10:00.000Z",
      zeroPiiGuarantee: true,
      genesisHash: AUDIT_CHAIN_GENESIS_HASH,
      entryCount: 2,
      chainHeadHash: e2Hash,
      entries: [
        { ...e1Base, entryHash: e1Hash },
        { ...e2Base, entryHash: e2Hash },
      ],
    };

    const validRes = await verifyAuditChainProofWebCrypto(payload);
    expect(validRes).toEqual({
      valid: true,
      checkedLinks: 2,
      brokenAtSequence: null,
      reason: null,
    });

    // Tamper entry #1 action -> MUST fail at sequence 1
    const tampered: CanonicalAuditChainProofPayload = {
      ...payload,
      entries: [{ ...payload.entries[0]!, action: "TAMPERED_ACTION" }, payload.entries[1]!],
    };
    const tamperedRes = await verifyAuditChainProofWebCrypto(tampered);
    expect(tamperedRes.valid).toBe(false);
    expect(tamperedRes.brokenAtSequence).toBe(1);
    expect(tamperedRes.reason).toBe("ENTRY_HASH_TAMPERED");

    // Inspect 17th schema via inspectVerifiableJsonArtifact
    const canonical = canonicalizeJson(payload);
    const sigBytes = sign(null, Buffer.from(canonical, "utf8"), privateKey);
    const envelope = {
      payload,
      canonicalPayloadSha256: sha256HexNode(canonical),
      signature: {
        algorithm: "Ed25519" as const,
        keyId: "test-key",
        publicKeySpkiBase64: spkiBase64,
        signatureBase64Url: sigBytes.toString("base64url"),
      },
      verificationTarget: "/verify-receipt",
    };
    const inspected = inspectVerifiableJsonArtifact(JSON.stringify(envelope));
    expect(inspected.kind).toBe("AUDIT_CHAIN_PROOF_V1");
    expect(inspected.embeddedSha256).toBe(envelope.canonicalPayloadSha256);
    expect(inspected.auditChainProof?.chainHeadHash).toBe(e2Hash);
  });

  it("validates Zero-Upload Document Anchor schema (18th schema) & sanitizes fileName/note", () => {
    const parsed = createDocumentAnchorSchema.parse({
      label: "Signed Creator Brief v2",
      category: "BRIEF",
      fileName: "../../secret\\brief\nfinal.pdf",
      fileSizeBytes: 148_200,
      sha256Hex: "A".repeat(64),
      note: "Zero upload timestamp",
    });
    expect(parsed.sha256Hex).toBe("a".repeat(64));
    expect(parsed.fileName).not.toContain("/");
    expect(parsed.fileName).not.toContain("\\");
    expect(parsed.fileName).not.toContain("\n");

    const docPayload: CanonicalDocumentAnchorPayload = {
      schema: "ruvora.document_anchor.v1",
      environment: "DEVELOPMENT_SIMULATED",
      zeroUploadGuarantee: true,
      zeroPiiGuarantee: true,
      anchorId: "anc_1234567890",
      holderHandle: "mira",
      holderPseudonymSha256: "b".repeat(64),
      label: parsed.label,
      category: "BRIEF",
      fileName: "brief.pdf",
      fileSizeBytes: "148200",
      documentSha256: "a".repeat(64),
      anchoredAt: "2026-12-29T10:00:00.000Z",
      issuedAt: "2026-12-29T10:01:00.000Z",
    };
    const canonical = canonicalizeJson(docPayload);
    const inspected = inspectVerifiableJsonArtifact(
      JSON.stringify({
        payload: docPayload,
        canonicalPayloadSha256: sha256HexNode(canonical),
      }),
    );
    expect(inspected.kind).toBe("DOCUMENT_ANCHOR_V1");
    expect(inspected.documentAnchor?.documentSha256).toBe("a".repeat(64));

    const noteClean = savedCampaignNoteSchema.parse({ privateNote: "Line 1\nLine 2" });
    expect(noteClean.privateNote).toBe("Line 1 Line 2");
  });

  it("scores Sponsored Event Pre-Flight Readiness (0–100) accurately", () => {
    const nowMs = Date.parse("2026-12-29T10:00:00.000Z");
    const ready = evaluateEventPreflightReadiness({
      title: "Winter Creator Rush 2027",
      summary: "Community sprint across verified partner briefs.",
      rulesText: "Official rules with zero cash promise on RU and verified conversions only.",
      startAtIso: "2026-12-30T10:00:00.000Z",
      endAtIso: "2027-01-10T10:00:00.000Z",
      reserveMinor: 50_000n,
      availableBalanceMinor: 100_000n,
      tiersBps: [5000, 3000, 2000],
      urlSafe: true,
      urlRejectionReason: null,
      mfaAdminCount: 2,
      nowMs,
    });
    expect(ready.score).toBe(100);
    expect(ready.grade).toBe("READY");
    expect(ready.checks.every((c) => c.passed)).toBe(true);

    const blocked = evaluateEventPreflightReadiness({
      title: "Hi",
      summary: "Short",
      rulesText: "Too short",
      startAtIso: "2027-01-10T10:00:00.000Z",
      endAtIso: "2026-12-30T10:00:00.000Z",
      reserveMinor: 50_000n,
      availableBalanceMinor: 10_000n,
      tiersBps: [5000, 4000],
      urlSafe: false,
      urlRejectionReason: "BLOCKED_DOMAIN",
      mfaAdminCount: 1,
      nowMs,
    });
    expect(blocked.score).toBe(0);
    expect(blocked.grade).toBe("BLOCKED");
    expect(blocked.checks.every((c) => !c.passed)).toBe(true);
  });

  it("aggregates 12-tile Threat Radar including IP-Jumps & Export Bursts + WCAG AAA glyphs & EN/FR parity", () => {
    const summary = summarizeThreatRadar(
      "24h",
      {
        loginBurstCount: 0,
        payoutCooldownBlockedCount: 0,
        ssrfBlockedCount: 0,
        cspViolationCount: 0,
        panicLockCount: 0,
        circuitBreakerBlockedCount: 0,
        canaryHoneypotTrips: 0,
        adminIpBlocks: 0,
        withdrawalStructuringBlocks: 0,
        memberIpBlocks: 0,
        concurrentIpJumps: 2,
        exportBurstBlocks: 1,
      },
      false,
    );
    expect(summary.concurrentIpJumps).toBe(2);
    expect(summary.exportBurstBlocks).toBe(1);
    expect(summary.totalAlerts).toBe(3);
    expect(summary.severity).toBe("CRITICAL");

    const burstOnly = summarizeThreatRadar(
      "24h",
      {
        loginBurstCount: 0,
        payoutCooldownBlockedCount: 0,
        ssrfBlockedCount: 0,
        cspViolationCount: 0,
        panicLockCount: 0,
        circuitBreakerBlockedCount: 0,
        canaryHoneypotTrips: 0,
        adminIpBlocks: 0,
        withdrawalStructuringBlocks: 0,
        memberIpBlocks: 0,
        concurrentIpJumps: 0,
        exportBurstBlocks: 1,
      },
      false,
    );
    expect(burstOnly.severity).toBe("ELEVATED");

    expect(signalGlyph("ok")).toBe("●");
    expect(signalGlyph("warn")).toBe("▲");
    expect(signalGlyph("blocked")).toBe("■");
    expect(signalGlyph("info")).toBe("◆");

    expect(Object.keys(pass26En).sort()).toEqual(Object.keys(pass26Fr).sort());
  });
});
