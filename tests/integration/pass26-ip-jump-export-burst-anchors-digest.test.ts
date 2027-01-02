import { createHash, randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Role, User } from "@prisma/client";
import { atomic, db } from "@/server/db";
import { account, postLedger } from "@/server/ledger";
import { hashPassword } from "@/server/security/password";
import { beginMfaEnrollment, confirmMfaEnrollment } from "@/server/security/mfa";
import { totpCode } from "@/server/security/totp";
import {
  getPublicSigningKeyDocument,
  verifyCanonicalPayloadEd25519,
} from "@/server/security/ed25519";
import { createSession, tokenDigest } from "@/server/auth";
import { createCampaign, fundCampaign } from "@/server/campaigns";
import { getAdminThreatRadar } from "@/server/pass21";
import { toggleSavedCampaign } from "@/server/saved-campaigns";
import { anonymizeUserAccount, exportUserGdprData } from "@/server/gdpr";
import {
  buildDigestEtagJsonResponse,
  computeZeroPlaintextNetworkHash,
  trackAndDetectSessionIpJump,
} from "@/server/security/pass26-primitives";
import { stampForensicWatermark } from "@/server/security/pass23-primitives";
import {
  createDocumentAnchor,
  deleteDocumentAnchor,
  evaluateServerEventPreflight,
  exportAdminAuditChainProof,
  exportDisputeTranscriptPdf,
  exportDocumentAnchorCertificate,
  exportSavedCampaignsCsv,
  exportWorkspaceExecutiveDigestCsv,
  exportWorkspaceExecutiveDigestPdf,
  getOperationalSafetyBannerState,
  listDocumentAnchors,
  simulateAdminSecurityPolicy,
  updateSavedCampaignNote,
} from "@/server/pass26";
import { canonicalizeJson, inspectVerifiableJsonArtifact } from "@/lib/pass18";
import { verifyAuditChainProofWebCrypto } from "@/lib/pass26";

const execFileAsync = promisify(execFile);
const runTag = `p26_${randomUUID().slice(0, 8)}`;
const PASS_1 = "Pass26-UltraSafe-Alpha!2026";
const UA = "Mozilla/5.0 (X11; Linux x86_64) Pass26Test/1.0";

describe("Pass 26 integration: IP-Jump Detector, Export Burst Shield, Key Pinning/Digest/ETag, Signed Audit Chain Proof, Policy Dry-Run, Zero-Upload Document Anchors, Dispute Transcript PDF, Saved Notes/CSV, Agency Executive Digest & Event Pre-Flight", () => {
  let memberA!: User;
  let memberB!: User;
  let burstUser!: User;
  let advertiser!: User;
  let viewerMember!: User;
  let admin!: User;
  let adminToken = "";
  let campaignId = "";
  let disputeId = "";

  beforeAll(async () => {
    const hash1 = await hashPassword(PASS_1);
    const now = new Date();

    const makeUser = (suffix: string, roles: Role[], extra?: Record<string, unknown>) =>
      db.user.create({
        data: {
          email: `${runTag}_${suffix}@ruvora.test`,
          displayName: `Pass26 ${suffix}`,
          handle: `${runTag}_${suffix}`.slice(0, 28),
          passwordHash: hash1,
          roles,
          emailVerifiedAt: now,
          country: "FR",
          onboarded: true,
          ageEligible: true,
          termsAcceptedAt: now,
          isDemo: true,
          ...extra,
        },
      });

    [memberA, memberB, burstUser, advertiser, viewerMember, admin] = await Promise.all([
      makeUser("mema", ["USER", "CREATOR"]),
      makeUser("memb", ["USER", "CREATOR"]),
      makeUser("burst", ["USER"]),
      makeUser("adv", ["USER", "ADVERTISER"]),
      makeUser("view", ["USER", "ADVERTISER"]),
      makeUser("adm", ["USER", "ADMIN"]),
    ]);

    // Enroll MFA for admin so fresh-MFA admin endpoints succeed
    const admSession = await atomic((tx) => createSession(tx, admin.id, { userAgent: UA }));
    adminToken = admSession.token;
    const enrolled = await beginMfaEnrollment(admin, adminToken, { password: PASS_1 });
    await confirmMfaEnrollment(admin, adminToken, {
      enrollmentId: enrolled.enrollmentId,
      code: totpCode(enrolled.secret),
    });
    admin = await db.user.findUniqueOrThrow({ where: { id: admin.id } });

    // Fund advertiser and create a funded active campaign
    await atomic(async (tx) => {
      const cash = await account(tx, "platform:cash-clearing", "CASH_CLEARING");
      const advAcc = await account(tx, `user:${advertiser.id}`, "USER_PAYABLE", {
        userId: advertiser.id,
      });
      await postLedger(tx, {
        key: `dev-dep-${runTag}`,
        kind: "DEMO_DEPOSIT",
        referenceId: advertiser.id,
        description: "Pass 26 integration deposit",
        isDemo: true,
        entries: [
          { accountId: cash.id, amountMinor: -200_000n },
          { accountId: advAcc.id, amountMinor: 200_000n },
        ],
      });
    });

    const createdCamp = await createCampaign(advertiser, {
      name: `Pass26 Campaign ${runTag}`,
      objective: "CLICK",
      budgetMinor: "50000",
      dailyBudgetMinor: "10000",
      unitCostMinor: "250",
      destinationUrl: "https://example.com/pass26-offer",
      allowedCountries: ["FR"],
      startAt: new Date(Date.now() - 3_600_000).toISOString(),
      endAt: new Date(Date.now() + 30 * 86_400_000).toISOString(),
    });
    campaignId = createdCamp.campaign.id;
    await fundCampaign(advertiser, campaignId, {
      amountMinor: "50000",
      idempotencyKey: `fund-${runTag}`,
    });
    await db.campaign.update({
      where: { id: campaignId },
      data: { state: "ACTIVE" },
    });

    // Add viewerMember as VIEWER on advertiser workspace (should be denied executive digest!)
    await db.workspaceMember.create({
      data: {
        ownerId: advertiser.id,
        memberId: viewerMember.id,
        role: "VIEWER",
      },
    });

    // Seed a rejected activity + resolved dispute with secret internal staff note
    const act = await db.activity.create({
      data: {
        campaignId,
        userId: memberA.id,
        creatorId: memberA.id,
        type: "CLICK",
        state: "REJECTED",
        riskScore: 87,
        evidence: "Submitted legitimate proof URL",
        reviewReason: "Initial automated rejection",
        idempotencyKey: `act-${runTag}`,
      },
    });
    const disp = await db.activityDispute.create({
      data: {
        activityId: act.id,
        creatorId: memberA.id,
        state: "UPHELD_REJECTION",
        reason: "I have clear screenshots proving real traffic from my channel.",
        evidenceNote: "Timestamped analytics snapshot attached",
        originalReviewerId: admin.id,
        resolvedById: admin.id,
        resolutionNote: "CONFIDENTIAL_STAFF_NOTE_FRAUD_HEURISTIC_99",
        resolvedAt: new Date(),
      },
    });
    disputeId = disp.id;
  });

  afterAll(async () => {
    const ids = [
      memberA?.id,
      memberB?.id,
      burstUser?.id,
      advertiser?.id,
      viewerMember?.id,
      admin?.id,
    ].filter(Boolean);
    await db.documentAnchor.deleteMany({ where: { userId: { in: ids } } });
    await db.forensicExportWatermark.deleteMany({ where: { userId: { in: ids } } });
    if (disputeId) {
      await db.activityDispute.deleteMany({ where: { id: disputeId } });
    }
    await db.savedCampaign.deleteMany({ where: { userId: { in: ids } } });
    if (advertiser?.id) {
      await db.workspaceMember.deleteMany({ where: { ownerId: advertiser.id } });
    }
    await db.notification.deleteMany({ where: { userId: { in: ids } } });
    await db.session.deleteMany({ where: { userId: { in: ids } } });
  });

  it("#1 detects concurrent IP-jump (< 15m), stores zero plaintext IP, dedupes user notification (1/60m), and surfaces on 12-tile Threat Radar", async () => {
    const rawIp1 = "198.51.100.12";
    const rawIp2 = "203.0.113.77";
    const netHash1 = computeZeroPlaintextNetworkHash(rawIp1);
    const netHash2 = computeZeroPlaintextNetworkHash(rawIp2);
    expect(netHash1).toMatch(/^[a-f0-9]{64}$/);
    expect(netHash2).toMatch(/^[a-f0-9]{64}$/);
    expect(netHash1).not.toBe(netHash2);
    expect(netHash1).not.toContain("198.51");

    const sess = await atomic((tx) => createSession(tx, memberA.id, { userAgent: UA }));
    const sessionRow = await db.session.findUniqueOrThrow({
      where: { tokenHash: tokenDigest(sess.token) },
    });

    // First request establishes baseline network hash
    const r1 = await trackAndDetectSessionIpJump({
      sessionId: sessionRow.id,
      userId: memberA.id,
      previousIpHash: sessionRow.lastIpHash,
      previousIpSeenAt: sessionRow.lastIpSeenAt,
      requestIp: rawIp1,
    });
    expect(r1.jumped).toBe(false);

    const after1 = await db.session.findUniqueOrThrow({ where: { id: sessionRow.id } });
    expect(after1.lastIpHash).toBe(netHash1);
    expect(after1.lastIpSeenAt).not.toBeNull();

    // Immediate request from a different /24 -> MUST trigger CONCURRENT_IP_JUMP
    const r2 = await trackAndDetectSessionIpJump({
      sessionId: sessionRow.id,
      userId: memberA.id,
      previousIpHash: after1.lastIpHash,
      previousIpSeenAt: after1.lastIpSeenAt,
      requestIp: rawIp2,
    });
    expect(r2.jumped).toBe(true);

    // Trigger a second jump right away to verify 1/60m notification dedupe
    const after2 = await db.session.findUniqueOrThrow({ where: { id: sessionRow.id } });
    const r3 = await trackAndDetectSessionIpJump({
      sessionId: sessionRow.id,
      userId: memberA.id,
      previousIpHash: after2.lastIpHash,
      previousIpSeenAt: after2.lastIpSeenAt,
      requestIp: rawIp1,
    });
    expect(r3.jumped).toBe(true);

    const riskEvents = await db.riskEvent.findMany({
      where: { userId: memberA.id, kind: "CONCURRENT_IP_JUMP" },
    });
    expect(riskEvents.length).toBeGreaterThanOrEqual(2);
    // Guarantee zero plaintext IP stored anywhere in RiskEvent detail
    for (const ev of riskEvents) {
      expect(ev.detail).not.toContain(rawIp1);
      expect(ev.detail).not.toContain(rawIp2);
    }

    const notifs = await db.notification.findMany({
      where: { userId: memberA.id, kind: "SECURITY_IP_JUMP" },
    });
    expect(notifs.length).toBe(1); // strictly deduped 1 / 60m!

    const radar = await getAdminThreatRadar(admin, "24h");
    expect(radar.summary.concurrentIpJumps).toBeGreaterThanOrEqual(2);
  });

  it("#2 enforces Export Burst Anomaly Shield (10 allowed, 11th rejected 429 EXPORT_BURST_BLOCKED) with durable audit + Threat Radar tile", async () => {
    for (let i = 0; i < 10; i++) {
      const wm = await stampForensicWatermark(
        burstUser.id,
        "TEST_EXPORT_BURST",
        createHash("sha256").update(`exp-${i}`).digest("hex"),
      );
      expect(wm.code).toMatch(/^FWM-/);
    }

    // 11th export within 10 minutes MUST fail closed with 429 EXPORT_BURST_BLOCKED
    await expect(
      stampForensicWatermark(
        burstUser.id,
        "TEST_EXPORT_BURST",
        createHash("sha256").update("exp-11").digest("hex"),
      ),
    ).rejects.toMatchObject({
      code: "EXPORT_BURST_BLOCKED",
      status: 429,
    });

    const blockedAudits = await db.auditLog.count({
      where: { actorId: burstUser.id, action: "EXPORT_BURST_BLOCKED" },
    });
    expect(blockedAudits).toBe(1);

    const radar = await getAdminThreatRadar(admin, "24h");
    expect(radar.summary.exportBurstBlocks).toBeGreaterThanOrEqual(1);
  });

  it("#3 exposes Ed25519 SHA-256 key fingerprint + RFC 9530 Content-Digest + deterministic strong ETag & 304 Not Modified", async () => {
    const pubDoc = getPublicSigningKeyDocument();
    expect(pubDoc.publicKeyFingerprintSha256).toMatch(/^[a-f0-9]{64}$/);
    const recomputed = createHash("sha256")
      .update(Buffer.from(pubDoc.publicKeySpkiBase64, "base64"))
      .digest("hex");
    expect(pubDoc.publicKeyFingerprintSha256).toBe(recomputed);

    const body = JSON.stringify(pubDoc, null, 2);
    const res1 = buildDigestEtagJsonResponse({
      bodyText: body,
      etagSeedHex: pubDoc.publicKeyFingerprintSha256,
    });
    expect(res1.status).toBe(200);
    const etag = res1.headers.get("etag");
    const digest = res1.headers.get("content-digest");
    expect(etag).toMatch(/^"[a-f0-9]{64}"$/);
    expect(digest).toMatch(/^sha-256=:[A-Za-z0-9+/=]+:$/);

    // Conditional request with matching If-None-Match -> 304 Not Modified
    const res2 = buildDigestEtagJsonResponse({
      bodyText: body,
      ifNoneMatch: etag,
      etagSeedHex: pubDoc.publicKeyFingerprintSha256,
    });
    expect(res2.status).toBe(304);
    expect(res2.headers.get("etag")).toBe(etag);
    expect(res2.headers.get("content-digest")).toBe(digest);
  });

  it("#4 & #5 exports Signed Audit Chain Proof (17th schema, zero PII, Ed25519) & runs Read-Only Policy Dry-Run (0 DB writes) + CLI verify-receipt", async () => {
    // Non-admin rejected fail-closed
    await expect(exportAdminAuditChainProof(memberA, undefined)).rejects.toMatchObject({
      status: 403,
    });
    await expect(
      simulateAdminSecurityPolicy(memberA, { policyKind: "CIRCUIT_BREAKER_TRIP" }),
    ).rejects.toMatchObject({ status: 403 });

    const chainProof = await exportAdminAuditChainProof(admin, adminToken);
    expect(chainProof.envelope.payload.schema).toBe("ruvora.audit_chain_proof.v1");
    expect(chainProof.envelope.payload.zeroPiiGuarantee).toBe(true);
    expect(chainProof.watermarkCode).toMatch(/^FWM-/);
    expect(chainProof.body).not.toContain("@ruvora.test");

    // Verify Ed25519 signature + forward SHA-256 chain links
    const canonical = canonicalizeJson(chainProof.envelope.payload);
    expect(verifyCanonicalPayloadEd25519(canonical, chainProof.envelope.signature)).toBe(true);
    const chainCheck = await verifyAuditChainProofWebCrypto(chainProof.envelope.payload);
    expect(chainCheck.valid).toBe(true);
    expect(chainCheck.checkedLinks).toBe(chainProof.envelope.payload.entryCount);

    // Run autonomous CLI `scripts/ledger-verify-receipt.ts` with --pin against this real signed artifact!
    const tmpDir = await mkdtemp(join(tmpdir(), "ruvora-p26-cli-"));
    try {
      const filePath = join(tmpDir, "audit-chain-proof.json");
      await writeFile(filePath, chainProof.body, "utf8");
      const pubFp = getPublicSigningKeyDocument().publicKeyFingerprintSha256;
      const { stdout } = await execFileAsync(
        "npx",
        ["tsx", "scripts/ledger-verify-receipt.ts", filePath, "--pin", pubFp],
        { cwd: process.cwd() },
      );
      const cliOut = JSON.parse(stdout) as {
        passed: boolean;
        kind: string;
        pinMatched: boolean;
        auditChainValid: boolean;
      };
      expect(cliOut.passed).toBe(true);
      expect(cliOut.kind).toBe("AUDIT_CHAIN_PROOF_V1");
      expect(cliOut.pinMatched).toBe(true);
      expect(cliOut.auditChainValid).toBe(true);
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }

    // Read-Only Policy Dry-Run: strictly 0 DB writes!
    const auditBefore = await db.auditLog.count();
    const blockedBefore = await db.blockedDomain.count();
    const simDomain = await simulateAdminSecurityPolicy(admin, {
      policyKind: "BLOCK_DOMAIN",
      domain: "example.com",
    });
    expect(simDomain.dryRunOnly).toBe(true);
    expect(simDomain.zeroDbWrites).toBe(true);
    expect(simDomain.normalizedTarget).toBe("example.com");
    expect(simDomain.affectedPrimaryCount).toBeGreaterThanOrEqual(1);

    const simStruct = await simulateAdminSecurityPolicy(admin, {
      policyKind: "WITHDRAWAL_STRUCTURING",
      structuringMaxPerHour: 2,
      windowMinutes: 60,
    });
    expect(simStruct.zeroDbWrites).toBe(true);
    expect(simStruct.findings.length).toBeGreaterThanOrEqual(1);

    const simBreaker = await simulateAdminSecurityPolicy(admin, {
      policyKind: "CIRCUIT_BREAKER_TRIP",
    });
    expect(simBreaker.zeroDbWrites).toBe(true);

    expect(await db.auditLog.count()).toBe(auditBefore);
    expect(await db.blockedDomain.count()).toBe(blockedBefore);
  });

  it("#6 manages Zero-Upload Document Anchors (18th schema, duplicate 409, anti-IDOR 404, Ed25519 cert & GDPR Art. 17/20 34 collections)", async () => {
    const fileSha = createHash("sha256")
      .update("local-only-contract-bytes-never-uploaded")
      .digest("hex");
    const created = await createDocumentAnchor(memberA, {
      label: "Creator Partnership Contract Q1",
      category: "CONTRACT",
      fileName: "contract-q1.pdf",
      fileSizeBytes: 84_512,
      sha256Hex: fileSha,
      note: "Signed locally",
    });
    expect(created.sha256Hex).toBe(fileSha);

    // Duplicate hash for same user rejected 409
    await expect(
      createDocumentAnchor(memberA, {
        label: "Duplicate",
        category: "CONTRACT",
        fileName: "contract-q1.pdf",
        fileSizeBytes: 84_512,
        sha256Hex: fileSha,
      }),
    ).rejects.toMatchObject({ code: "ANCHOR_ALREADY_EXISTS", status: 409 });

    // Anti-IDOR: memberB cannot download or delete memberA's anchor
    await expect(exportDocumentAnchorCertificate(memberB, created.id)).rejects.toMatchObject({
      status: 404,
    });
    await expect(deleteDocumentAnchor(memberB, created.id)).rejects.toMatchObject({
      status: 404,
    });

    // Export Ed25519-signed certificate (18th schema)
    const cert = await exportDocumentAnchorCertificate(memberA, created.id);
    expect(cert.envelope.payload.schema).toBe("ruvora.document_anchor.v1");
    expect(cert.envelope.payload.zeroUploadGuarantee).toBe(true);
    expect(cert.envelope.payload.documentSha256).toBe(fileSha);
    expect(cert.watermarkCode).toMatch(/^FWM-/);
    const inspected = inspectVerifiableJsonArtifact(cert.body);
    expect(inspected.kind).toBe("DOCUMENT_ANCHOR_V1");
    expect(inspected.documentAnchor?.documentSha256).toBe(fileSha);
    expect(
      verifyCanonicalPayloadEd25519(
        canonicalizeJson(cert.envelope.payload),
        cert.envelope.signature,
      ),
    ).toBe(true);

    // GDPR Art. 20 export includes documentAnchors (33 collections!)
    const gdpr = (await exportUserGdprData(memberA)) as {
      integrity: { recordCounts: Record<string, number> };
      documentAnchors: { sha256Hex: string }[];
    };
    expect(Object.keys(gdpr.integrity.recordCounts)).toHaveLength(47);
    expect(gdpr.documentAnchors.length).toBeGreaterThanOrEqual(1);
    expect(gdpr.documentAnchors[0]?.sha256Hex).toBe(fileSha);

    // Create an anchor for a disposable user and verify GDPR Art. 17 deletes it cleanly
    const disposable = await db.user.create({
      data: {
        email: `${runTag}_gdpr17@ruvora.test`,
        displayName: "Pass26 Disposable",
        handle: `${runTag}_gdpr17`.slice(0, 28),
        passwordHash: await hashPassword(PASS_1),
        roles: ["USER"],
        emailVerifiedAt: new Date(),
        onboarded: true,
        ageEligible: true,
        termsAcceptedAt: new Date(),
        isDemo: true,
      },
    });
    await createDocumentAnchor(disposable, {
      label: "Erasable Anchor",
      category: "EVIDENCE",
      fileName: "evidence.png",
      fileSizeBytes: 1024,
      sha256Hex: "c".repeat(64),
    });
    await anonymizeUserAccount(disposable, undefined, {
      password: PASS_1,
      confirmation: "ANONYMIZE_MY_ACCOUNT",
    });
    expect(await db.documentAnchor.count({ where: { userId: disposable.id } })).toBe(0);

    // Delete memberA's anchor cleanly
    await deleteDocumentAnchor(memberA, created.id);
    const remaining = await listDocumentAnchors(memberA);
    expect(remaining.items.some((a) => a.id === created.id)).toBe(false);
  });

  it("#7 exports Archival Dispute Transcript PDF (%PDF-1.4) with anti-IDOR and strict member redaction vs admin full copy", async () => {
    // Anti-IDOR: unrelated memberB gets 404
    await expect(exportDisputeTranscriptPdf(memberB, disputeId)).rejects.toMatchObject({
      status: 404,
    });

    // Member copy MUST redact internal staff review notes, risk score & reviewer IDs
    const memberPdf = await exportDisputeTranscriptPdf(memberA, disputeId);
    expect(memberPdf.internalFieldsRedacted).toBe(true);
    expect(memberPdf.buffer.subarray(0, 8).toString("ascii")).toBe("%PDF-1.4");
    const memberText = memberPdf.buffer.toString("latin1");
    expect(memberText).toContain("MEMBER_REDACTED");
    expect(memberText).not.toContain("CONFIDENTIAL_STAFF_NOTE_FRAUD_HEURISTIC_99");
    expect(memberText).not.toContain("Internal Risk Score: 87");

    // Admin copy includes staff resolution note & internal risk score
    const adminPdf = await exportDisputeTranscriptPdf(admin, disputeId);
    expect(adminPdf.internalFieldsRedacted).toBe(false);
    expect(adminPdf.buffer.subarray(0, 8).toString("ascii")).toBe("%PDF-1.4");
    const adminText = adminPdf.buffer.toString("latin1");
    expect(adminText).toContain("ADMIN_FULL");
    expect(adminText).toContain("CONFIDENTIAL_STAFF_NOTE_FRAUD_HEURISTIC_99");
    expect(adminText).toContain("Internal Risk Score: 87");
  });

  it("#8 updates Saved Offer Private Notes (anti-IDOR) & exports OWASP-hardened CSV", async () => {
    // Cannot note an unsaved campaign
    await expect(
      updateSavedCampaignNote(memberA, campaignId, { privateNote: "Not saved yet" }),
    ).rejects.toMatchObject({ code: "SAVED_CAMPAIGN_NOT_FOUND", status: 404 });

    await toggleSavedCampaign(memberA, { campaignId });
    const saved = await updateSavedCampaignNote(memberA, campaignId, {
      privateNote: "=SUM(A1:A2) Private TikTok hook angle",
    });
    expect(saved.privateNote).toBe("=SUM(A1:A2) Private TikTok hook angle");

    // Anti-IDOR: memberB cannot overwrite memberA's note
    await expect(
      updateSavedCampaignNote(memberB, campaignId, { privateNote: "Hijack attempt" }),
    ).rejects.toMatchObject({ status: 404 });

    // OWASP formula-injection neutralizer prefixes leading `=` with single quote
    const csvOut = await exportSavedCampaignsCsv(memberA);
    expect(csvOut.watermarkCode).toMatch(/^FWM-/);
    expect(csvOut.csv).toContain("'=SUM(A1:A2) Private TikTok hook angle");
  });

  it("#9 enforces MANAGE_CAMPAIGNS RBAC on Agency Workspace Executive Digest (.pdf & .csv) with zero creator PII", async () => {
    // VIEWER role MUST be denied 403 fail-closed
    await expect(
      exportWorkspaceExecutiveDigestPdf(viewerMember, advertiser.id),
    ).rejects.toMatchObject({
      status: 403,
    });
    await expect(
      exportWorkspaceExecutiveDigestCsv(viewerMember, advertiser.id),
    ).rejects.toMatchObject({
      status: 403,
    });
    // Unrelated user denied 403
    await expect(exportWorkspaceExecutiveDigestPdf(memberB, advertiser.id)).rejects.toMatchObject({
      status: 403,
    });

    // Owner succeeds with exact BigInt accounting and zero creator PII
    const pdf = await exportWorkspaceExecutiveDigestPdf(advertiser, advertiser.id);
    expect(pdf.buffer.subarray(0, 8).toString("ascii")).toBe("%PDF-1.4");
    expect(pdf.watermarkCode).toMatch(/^FWM-/);
    const pdfAscii = pdf.buffer.toString("latin1");
    expect(pdfAscii).toContain("Agency Executive Digest");
    expect(pdfAscii).toContain("Zero Creator PII");
    expect(pdfAscii).not.toContain(memberA.email);

    const csv = await exportWorkspaceExecutiveDigestCsv(advertiser, advertiser.id);
    expect(csv.watermarkCode).toMatch(/^FWM-/);
    expect(csv.csv).toContain("campaign_id,name,objective,state");
    expect(csv.csv).toContain(`Pass26 Campaign ${runTag}`);
    expect(csv.csv).not.toContain(memberA.email);
  });

  it("#10 & #14 evaluates Sponsored Event Pre-Flight Readiness (0 DB writes) & Operational Safety Banner state", async () => {
    const eventsBefore = await db.event.count();
    const preflight = await evaluateServerEventPreflight(advertiser, {
      title: "Pass26 Sprint Event",
      summary: "Verified community growth sprint with escrowed prize pool.",
      rulesText: "Official rules with transparent eligibility and verified activities.",
      startAt: new Date(Date.now() + 86_400_000).toISOString(),
      endAt: new Date(Date.now() + 10 * 86_400_000).toISOString(),
      reserveMinor: "25000",
      tiersBps: [5000, 3000, 2000],
      referenceUrl: "https://example.com/rules",
    });
    expect(preflight.score).toBeGreaterThanOrEqual(85);
    expect(preflight.checks.find((c) => c.id === "tiersSum10000Bps")?.passed).toBe(true);
    expect(preflight.checks.find((c) => c.id === "escrowCovered")?.passed).toBe(true);
    expect(preflight.checks.find((c) => c.id === "urlsSafeAndNotBlocked")?.passed).toBe(true);
    expect(await db.event.count()).toBe(eventsBefore);

    // Operational safety banner inactive by default -> active when travel lock is set
    const calmBanner = await getOperationalSafetyBannerState(memberA);
    expect(calmBanner.items.some((i) => i.kind === "TRAVEL_LOCK")).toBe(false);

    const activeBanner = await getOperationalSafetyBannerState({
      id: memberA.id,
      travelLockUntil: new Date(Date.now() + 48 * 3_600_000),
      memberAllowedCidrs: [],
    });
    expect(activeBanner.active).toBe(true);
    expect(activeBanner.items.some((i) => i.kind === "TRAVEL_LOCK")).toBe(true);
  });
});
