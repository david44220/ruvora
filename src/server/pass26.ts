import { createHash } from "node:crypto";
import type { User } from "@prisma/client";
import { db } from "./db";
import { assert } from "./errors";
import { isDevelopment } from "./environment";
import { limitRate, requireRole } from "./auth";
import { requireFreshMfa } from "./security/mfa";
import { balance } from "./ledger";
import { buildPdfDocument, type PdfLine } from "./pdf";
import { csvCell } from "./export";
import { signCanonicalPayload } from "./security/ed25519";
import { stampForensicWatermark } from "./security/pass23-primitives";
import { getWithdrawalsCircuitBreakerState } from "./pass21";
import { resolveAdvertiserWorkspace } from "./workspaces";
import { evaluateUrlPreflightRequest } from "./pass24";
import { canonicalizeJson } from "../lib/pass18";
import { normalizeDomainEntry, WITHDRAWAL_STRUCTURING_WINDOW_MS } from "../lib/pass25";
import {
  AUDIT_CHAIN_GENESIS_HASH,
  MAX_DOCUMENT_ANCHORS_PER_USER,
  adminPolicyDryRunSchema,
  buildAuditChainLinkInput,
  createDocumentAnchorSchema,
  evaluateEventPreflightReadiness,
  eventPreflightInputSchema,
  savedCampaignNoteSchema,
  type AdminPolicyDryRunFinding,
  type AdminPolicyDryRunResult,
  type CanonicalAuditChainEntry,
  type CanonicalAuditChainProofPayload,
  type CanonicalDocumentAnchorPayload,
  type DocumentAnchorCategory,
  type DocumentAnchorView,
  type EventPreflightResult,
  type OperationalSafetyBannerItem,
  type OperationalSafetyBannerState,
  type SignedAuditChainProofEnvelope,
  type SignedDocumentAnchorEnvelope,
} from "../lib/pass26";

function sha256Hex(text: string | Buffer): string {
  return createHash("sha256").update(text).digest("hex");
}

function pseudonym(prefix: string, id: string | null | undefined): string {
  if (!id) return "system";
  return `${prefix}_${sha256Hex(`ruvora:pass26:${prefix}:${id}`).slice(0, 12)}`;
}

function formatEurMinorAscii(minor: bigint): string {
  const sign = minor < 0n ? "-" : "";
  const abs = minor < 0n ? -minor : minor;
  const whole = (abs / 100n).toString();
  const cents = (abs % 100n).toString().padStart(2, "0");
  return `${sign}${whole}.${cents} EUR`;
}

// ============================================================================
// #4 Signed Audit Chain Proof (17th Verifiable Schema: ruvora.audit_chain_proof.v1)
// ============================================================================

export async function exportAdminAuditChainProof(
  admin: User,
  sessionToken: string | undefined,
): Promise<{
  envelope: SignedAuditChainProofEnvelope;
  body: string;
  canonicalPayloadSha256: string;
  signatureEd25519: string;
  ed25519KeyId: string;
  watermarkCode: string;
}> {
  requireRole(admin, "ADMIN");
  await requireFreshMfa(admin, sessionToken);
  await limitRate("admin-audit-chain-proof", admin.id, 20, 900);

  const recentRows = await db.auditLog.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      id: true,
      actorId: true,
      action: true,
      targetId: true,
      createdAt: true,
    },
  });

  // Chronological order (oldest -> newest) for forward-chained hashing
  const ordered = [...recentRows].reverse();
  const entries: CanonicalAuditChainEntry[] = [];
  let prevHash = AUDIT_CHAIN_GENESIS_HASH;

  for (let i = 0; i < ordered.length; i++) {
    const row = ordered[i]!;
    const base = {
      sequence: i + 1,
      createdAt: row.createdAt.toISOString(),
      action: row.action,
      actorPseudonym: pseudonym("usr", row.actorId),
      targetRef: pseudonym("tgt", row.targetId),
      previousHash: prevHash,
    };
    const entryHash = sha256Hex(buildAuditChainLinkInput(base));
    entries.push({ ...base, entryHash });
    prevHash = entryHash;
  }

  const payload: CanonicalAuditChainProofPayload = {
    schema: "ruvora.audit_chain_proof.v1",
    environment: isDevelopment() ? "DEVELOPMENT_SIMULATED" : "PRODUCTION",
    generatedAt: new Date().toISOString(),
    zeroPiiGuarantee: true,
    genesisHash: AUDIT_CHAIN_GENESIS_HASH,
    entryCount: entries.length,
    chainHeadHash: prevHash,
    entries,
  };

  const canonical = canonicalizeJson(payload);
  const canonicalPayloadSha256 = sha256Hex(canonical);
  const signature = signCanonicalPayload(canonical);

  const envelope: SignedAuditChainProofEnvelope = {
    payload,
    canonicalPayloadSha256,
    signature,
    verificationTarget: "/verify-receipt",
  };
  const body = JSON.stringify(envelope, null, 2);

  const wm = await stampForensicWatermark(
    admin.id,
    "ADMIN_AUDIT_CHAIN_PROOF",
    canonicalPayloadSha256,
    { entryCount: entries.length, chainHeadPrefix: prevHash.slice(0, 16) },
  );

  return {
    envelope,
    body,
    canonicalPayloadSha256,
    signatureEd25519: signature.signatureBase64Url,
    ed25519KeyId: signature.keyId,
    watermarkCode: wm.code,
  };
}

// ============================================================================
// #5 Read-Only Admin Security Policy Dry-Run Simulator (Strictly 0 DB Writes)
// ============================================================================

export async function simulateAdminSecurityPolicy(
  admin: User,
  input: unknown,
): Promise<AdminPolicyDryRunResult> {
  requireRole(admin, "ADMIN");
  const parsed = adminPolicyDryRunSchema.parse(input);
  const now = new Date();
  const findings: AdminPolicyDryRunFinding[] = [];
  let affectedPrimaryCount = 0;
  let normalizedTarget: string | null = null;

  if (parsed.policyKind === "BLOCK_DOMAIN") {
    const clean = normalizeDomainEntry(parsed.domain ?? "");
    assert(clean, "INVALID_DOMAIN", "Enter a valid public domain to simulate.", 400);
    normalizedTarget = clean;

    const [campaigns, usersWithLinks, alreadyBlocked] = await Promise.all([
      db.campaign.findMany({
        where: { state: { in: ["ACTIVE", "PENDING_REVIEW", "PAUSED"] } },
        select: { id: true, destinationUrl: true, state: true },
        take: 500,
      }),
      db.user.findMany({
        where: { suspended: false },
        select: { id: true, customLinks: true, socialLinks: true },
        take: 500,
      }),
      db.blockedDomain.findUnique({ where: { domain: clean }, select: { id: true } }),
    ]);

    const hostMatches = (rawUrl: string): boolean => {
      try {
        const host = new URL(rawUrl).hostname.toLowerCase();
        return host === clean || host.endsWith(`.${clean}`);
      } catch {
        return false;
      }
    };

    const matchedCampaigns = campaigns.filter((c) => hostMatches(c.destinationUrl));
    let matchedProfiles = 0;
    for (const u of usersWithLinks) {
      const urls: string[] = [];
      if (Array.isArray(u.customLinks)) {
        for (const item of u.customLinks) {
          if (
            item &&
            typeof item === "object" &&
            typeof (item as { url?: unknown }).url === "string"
          ) {
            urls.push((item as { url: string }).url);
          }
        }
      }
      if (u.socialLinks && typeof u.socialLinks === "object" && !Array.isArray(u.socialLinks)) {
        for (const val of Object.values(u.socialLinks as Record<string, unknown>)) {
          if (typeof val === "string") urls.push(val);
        }
      }
      if (urls.some(hostMatches)) matchedProfiles += 1;
    }

    affectedPrimaryCount = matchedCampaigns.length + matchedProfiles;
    findings.push(
      {
        code: "MATCHING_ACTIVE_OR_PENDING_CAMPAIGNS",
        count: matchedCampaigns.length,
        severity: matchedCampaigns.length > 0 ? "warn" : "info",
      },
      {
        code: "MATCHING_CREATOR_PROFILES",
        count: matchedProfiles,
        severity: matchedProfiles > 0 ? "warn" : "info",
      },
      {
        code: "ALREADY_IN_BLOCKLIST",
        count: alreadyBlocked ? 1 : 0,
        severity: alreadyBlocked ? "info" : "info",
      },
    );
  } else if (parsed.policyKind === "WITHDRAWAL_STRUCTURING") {
    const cap = parsed.structuringMaxPerHour ?? 3;
    const windowMins =
      parsed.windowMinutes ?? Math.round(WITHDRAWAL_STRUCTURING_WINDOW_MS / 60_000);
    normalizedTarget = `max=${cap}/${windowMins}m`;
    const since = new Date(now.getTime() - windowMins * 60_000);
    const grouped = await db.payoutRequest.groupBy({
      by: ["userId"],
      where: { createdAt: { gte: since } },
      _count: { _all: true },
    });
    const wouldBlockAccounts = grouped.filter((g) => g._count._all >= cap).length;
    const recentTotalRequests = grouped.reduce((acc, g) => acc + g._count._all, 0);
    affectedPrimaryCount = wouldBlockAccounts;
    findings.push(
      {
        code: "ACCOUNTS_EXCEEDING_CAP_IN_WINDOW",
        count: wouldBlockAccounts,
        severity: wouldBlockAccounts > 0 ? "blocked" : "info",
      },
      {
        code: "RECENT_PAYOUT_REQUESTS_IN_WINDOW",
        count: recentTotalRequests,
        severity: "info",
      },
    );
  } else if (parsed.policyKind === "MEMBER_IP_ENFORCEMENT") {
    const [activeSessions, usersWithAllowlist, recentIpJumps] = await Promise.all([
      db.session.count({ where: { expiresAt: { gt: now } } }),
      db.user.count({ where: { memberAllowedCidrs: { not: { equals: null } } } }),
      db.riskEvent.count({
        where: {
          kind: "CONCURRENT_IP_JUMP",
          createdAt: { gte: new Date(now.getTime() - 24 * 60 * 60_000) },
        },
      }),
    ]);
    affectedPrimaryCount = activeSessions;
    findings.push(
      { code: "ACTIVE_SESSIONS_TOTAL", count: activeSessions, severity: "info" },
      { code: "ACCOUNTS_WITH_MEMBER_CIDR", count: usersWithAllowlist, severity: "info" },
      {
        code: "CONCURRENT_IP_JUMPS_24H",
        count: recentIpJumps,
        severity: recentIpJumps > 0 ? "warn" : "info",
      },
    );
  } else if (parsed.policyKind === "CIRCUIT_BREAKER_TRIP") {
    const [openPayouts, eligibleCreators, currentBreaker] = await Promise.all([
      db.payoutRequest.count({ where: { state: { in: ["REQUESTED", "PROCESSING"] } } }),
      db.user.count({ where: { suspended: false, kycStatus: "VERIFIED" } }),
      getWithdrawalsCircuitBreakerState(),
    ]);
    affectedPrimaryCount = openPayouts;
    findings.push(
      {
        code: "OPEN_PAYOUT_REQUESTS_PAUSED",
        count: openPayouts,
        severity: openPayouts > 0 ? "warn" : "info",
      },
      { code: "VERIFIED_ACCOUNTS_AFFECTED", count: eligibleCreators, severity: "blocked" },
      {
        code: "CIRCUIT_BREAKER_ALREADY_ACTIVE",
        count: currentBreaker.active ? 1 : 0,
        severity: currentBreaker.active ? "warn" : "info",
      },
    );
  }

  const impactLevel: AdminPolicyDryRunResult["impactLevel"] =
    parsed.policyKind === "CIRCUIT_BREAKER_TRIP" || affectedPrimaryCount >= 10
      ? "HIGH"
      : affectedPrimaryCount > 0
        ? "MEDIUM"
        : "LOW";

  return {
    dryRunOnly: true,
    zeroDbWrites: true,
    policyKind: parsed.policyKind,
    evaluatedAt: now.toISOString(),
    impactLevel,
    affectedPrimaryCount,
    findings,
    normalizedTarget,
  };
}

// ============================================================================
// #6 Zero-Upload Document Anchors (18th Verifiable Schema: ruvora.document_anchor.v1)
// ============================================================================

function toAnchorView(row: {
  id: string;
  label: string;
  category: string;
  fileName: string;
  fileSizeBytes: bigint;
  sha256Hex: string;
  note: string;
  createdAt: Date;
}): DocumentAnchorView {
  return {
    id: row.id,
    label: row.label,
    category: row.category as DocumentAnchorCategory,
    fileName: row.fileName,
    fileSizeBytes: row.fileSizeBytes.toString(),
    sha256Hex: row.sha256Hex,
    note: row.note,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listDocumentAnchors(user: User): Promise<{ items: DocumentAnchorView[] }> {
  const rows = await db.documentAnchor.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    take: MAX_DOCUMENT_ANCHORS_PER_USER,
  });
  return { items: rows.map(toAnchorView) };
}

export async function createDocumentAnchor(
  user: User,
  input: unknown,
): Promise<DocumentAnchorView> {
  await limitRate("document-anchor-create", user.id, 30, 3600);
  const value = createDocumentAnchorSchema.parse(input);

  const [count, existing] = await Promise.all([
    db.documentAnchor.count({ where: { userId: user.id } }),
    db.documentAnchor.findUnique({
      where: { userId_sha256Hex: { userId: user.id, sha256Hex: value.sha256Hex } },
    }),
  ]);

  assert(
    !existing,
    "ANCHOR_ALREADY_EXISTS",
    "This exact SHA-256 file fingerprint is already anchored on your account.",
    409,
  );
  assert(
    count < MAX_DOCUMENT_ANCHORS_PER_USER,
    "ANCHOR_LIMIT_REACHED",
    `You can store up to ${MAX_DOCUMENT_ANCHORS_PER_USER} zero-upload document anchors.`,
    409,
  );

  const created = await db.documentAnchor.create({
    data: {
      userId: user.id,
      label: value.label,
      category: value.category,
      fileName: value.fileName,
      fileSizeBytes: BigInt(value.fileSizeBytes),
      sha256Hex: value.sha256Hex,
      note: value.note,
    },
  });

  await db.auditLog.create({
    data: {
      actorId: user.id,
      action: "DOCUMENT_ANCHOR_CREATED",
      targetId: created.id,
      details: {
        category: created.category,
        sha256Prefix: created.sha256Hex.slice(0, 16),
        fileSizeBytes: created.fileSizeBytes.toString(),
        zeroUpload: true,
      },
    },
  });

  return toAnchorView(created);
}

export async function deleteDocumentAnchor(user: User, anchorId: string) {
  const existing = await db.documentAnchor.findUnique({ where: { id: anchorId } });
  assert(
    existing && existing.userId === user.id,
    "ANCHOR_NOT_FOUND",
    "Document anchor not found.",
    404,
  );
  await db.documentAnchor.delete({ where: { id: existing.id } });
  await db.auditLog.create({
    data: {
      actorId: user.id,
      action: "DOCUMENT_ANCHOR_DELETED",
      targetId: existing.id,
      details: { sha256Prefix: existing.sha256Hex.slice(0, 16) },
    },
  });
  return { deleted: true, id: existing.id };
}

export async function exportDocumentAnchorCertificate(
  user: User,
  anchorId: string,
): Promise<{
  envelope: SignedDocumentAnchorEnvelope;
  body: string;
  filename: string;
  canonicalPayloadSha256: string;
  signatureEd25519: string;
  ed25519KeyId: string;
  watermarkCode: string;
}> {
  const row = await db.documentAnchor.findUnique({ where: { id: anchorId } });
  assert(row && row.userId === user.id, "ANCHOR_NOT_FOUND", "Document anchor not found.", 404);

  const simulated = isDevelopment() || user.isDemo;
  const payload: CanonicalDocumentAnchorPayload = {
    schema: "ruvora.document_anchor.v1",
    environment: simulated ? "DEVELOPMENT_SIMULATED" : "PRODUCTION",
    zeroUploadGuarantee: true,
    zeroPiiGuarantee: true,
    anchorId: row.id,
    holderHandle: user.handle ?? null,
    holderPseudonymSha256: sha256Hex(`ruvora:holder:${user.id}`),
    label: row.label,
    category: row.category as DocumentAnchorCategory,
    fileName: row.fileName,
    fileSizeBytes: row.fileSizeBytes.toString(),
    documentSha256: row.sha256Hex,
    anchoredAt: row.createdAt.toISOString(),
    issuedAt: new Date().toISOString(),
  };

  const canonical = canonicalizeJson(payload);
  const canonicalPayloadSha256 = sha256Hex(canonical);
  const signature = signCanonicalPayload(canonical);

  const envelope: SignedDocumentAnchorEnvelope = {
    payload,
    canonicalPayloadSha256,
    signature,
    verificationTarget: "/verify-receipt",
  };
  const body = JSON.stringify(envelope, null, 2);
  const wm = await stampForensicWatermark(
    user.id,
    "DOCUMENT_ANCHOR_CERT_JSON",
    canonicalPayloadSha256,
    { anchorId: row.id, docShaPrefix: row.sha256Hex.slice(0, 16) },
  );

  return {
    envelope,
    body,
    filename: `ruvora-document-anchor-${row.id.slice(0, 10)}.json`,
    canonicalPayloadSha256,
    signatureEd25519: signature.signatureBase64Url,
    ed25519KeyId: signature.keyId,
    watermarkCode: wm.code,
  };
}

// ============================================================================
// #7 Archival Dispute Transcript PDF (%PDF-1.4, Strict Internal Note Redaction)
// ============================================================================

export async function exportDisputeTranscriptPdf(
  actor: User,
  disputeId: string,
): Promise<{
  buffer: Buffer;
  filename: string;
  sha256: string;
  watermarkCode: string;
  internalFieldsRedacted: boolean;
}> {
  const dispute = await db.activityDispute.findUnique({
    where: { id: disputeId },
    include: {
      activity: {
        include: {
          campaign: { select: { id: true, name: true } },
        },
      },
    },
  });
  assert(dispute, "DISPUTE_NOT_FOUND", "Dispute not found.", 404);

  const isAdmin = actor.roles.includes("ADMIN");
  const isOwner =
    dispute.creatorId === actor.id ||
    dispute.activity.userId === actor.id ||
    dispute.activity.creatorId === actor.id;
  assert(isAdmin || isOwner, "DISPUTE_NOT_FOUND", "Dispute not found.", 404);

  const internalFieldsRedacted = !isAdmin;
  const attachment = dispute.attachmentId
    ? await db.evidenceAttachment.findUnique({
        where: { id: dispute.attachmentId },
        select: {
          id: true,
          filename: true,
          mimeType: true,
          sizeBytes: true,
          sha256: true,
          createdAt: true,
        },
      })
    : null;

  const lines: PdfLine[] = [
    {
      text: `Dispute Transcript Archive (${isDevelopment() || actor.isDemo ? "DEVELOPMENT / SIMULATED" : "OFFICIAL"})`,
      bold: true,
      size: 12,
    },
    { text: `Dispute ID: ${dispute.id}   |   State: ${dispute.state}`, size: 9, gapBefore: 4 },
    { text: `Campaign: ${dispute.activity.campaign.name}`, size: 9 },
    {
      text: `Activity ID: ${dispute.activityId}   |   Type: ${dispute.activity.type}   |   State: ${dispute.activity.state}`,
      size: 9,
    },
    { text: `Filed At (UTC): ${dispute.createdAt.toISOString()}`, size: 9 },
    { text: "1. Member Appeal Statement", bold: true, size: 11, gapBefore: 10 },
    { text: `Reason: ${dispute.reason.slice(0, 140)}`, size: 9 },
    ...(dispute.reason.length > 140
      ? [{ text: `        ${dispute.reason.slice(140, 280)}`, size: 9 }]
      : []),
    ...(dispute.evidenceNote
      ? [{ text: `Evidence Note: ${dispute.evidenceNote.slice(0, 140)}`, size: 9 }]
      : []),
    ...(attachment
      ? [
          {
            text: "2. Linked Evidence Attachment (Metadata Only)",
            bold: true,
            size: 11,
            gapBefore: 8,
          },
          {
            text: `File: ${attachment.filename} (${attachment.mimeType}, ${attachment.sizeBytes} bytes)`,
            size: 9,
          },
          { text: `SHA-256: ${attachment.sha256}`, size: 8 },
        ]
      : []),
    { text: "3. Four-Eyes Resolution Summary", bold: true, size: 11, gapBefore: 10 },
    {
      text: dispute.resolvedAt
        ? `Resolved At (UTC): ${dispute.resolvedAt.toISOString()}   |   Outcome: ${dispute.state}`
        : "Status: Pending independent 4-eyes administrator review.",
      size: 9,
    },
    ...(dispute.reopenedActivityId
      ? [{ text: `Compensating Activity ID: ${dispute.reopenedActivityId}`, size: 9 }]
      : []),
    ...(internalFieldsRedacted
      ? [
          {
            text: "Privacy & Security Redaction: Internal staff review notes, risk signals and reviewer IDs are strictly redacted from member transcripts.",
            size: 8,
            gapBefore: 6,
          },
        ]
      : [
          {
            text: `Staff Resolution Note (Admin Copy): ${(dispute.resolutionNote || "None").slice(0, 140)}`,
            size: 9,
          },
          {
            text: `Internal Risk Score: ${dispute.activity.riskScore}   |   Original Reviewer Ref: ${pseudonym("adm", dispute.originalReviewerId)}   |   Resolver Ref: ${pseudonym("adm", dispute.resolvedById)}`,
            size: 8,
          },
        ]),
  ];

  const preliminaryBuffer = buildPdfDocument(
    `Dispute Transcript ${dispute.id.slice(0, 12)}`,
    lines,
  );
  const prelimSha = sha256Hex(preliminaryBuffer);
  const wm = await stampForensicWatermark(
    actor.id,
    isAdmin ? "DISPUTE_TRANSCRIPT_PDF_ADMIN" : "DISPUTE_TRANSCRIPT_PDF_MEMBER",
    prelimSha,
    { disputeId: dispute.id, internalFieldsRedacted },
  );

  lines.push({
    text: `Forensic Watermark: ${wm.code}   |   Scope: ${internalFieldsRedacted ? "MEMBER_REDACTED" : "ADMIN_FULL"}`,
    size: 8,
    gapBefore: 12,
  });
  const buffer = buildPdfDocument(`Dispute Transcript ${dispute.id.slice(0, 12)}`, lines);
  const sha256 = sha256Hex(buffer);

  return {
    buffer,
    filename: `ruvora-dispute-transcript-${dispute.id.slice(0, 10)}.pdf`,
    sha256,
    watermarkCode: wm.code,
    internalFieldsRedacted,
  };
}

// ============================================================================
// #8 Saved Campaign Private Notes (Anti-IDOR) & OWASP CSV Export (0 EUR / 0 RU)
// ============================================================================

export async function updateSavedCampaignNote(user: User, campaignId: string, input: unknown) {
  const { privateNote } = savedCampaignNoteSchema.parse(input);
  const existing = await db.savedCampaign.findUnique({
    where: { userId_campaignId: { userId: user.id, campaignId } },
  });
  assert(
    existing,
    "SAVED_CAMPAIGN_NOT_FOUND",
    "Save this offer to your watchlist before adding a private note.",
    404,
  );
  const updated = await db.savedCampaign.update({
    where: { id: existing.id },
    data: { privateNote },
  });
  return {
    campaignId: updated.campaignId,
    privateNote: updated.privateNote,
    updatedAt: new Date().toISOString(),
  };
}

export async function exportSavedCampaignsCsv(user: User): Promise<{
  csv: string;
  filename: string;
  sha256: string;
  watermarkCode: string;
}> {
  const dev = isDevelopment();
  const rows = await db.savedCampaign.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    include: {
      campaign: {
        select: {
          id: true,
          name: true,
          objective: true,
          state: true,
          unitCostMinor: true,
          endAt: true,
          isDemo: true,
          advertiser: { select: { displayName: true } },
        },
      },
    },
  });
  const visible = rows.filter((r) => dev || !r.campaign.isDemo);
  const header = [
    "campaign_id",
    "campaign_name",
    "advertiser",
    "objective",
    "state",
    "unit_cost_eur",
    "end_at_utc",
    "saved_at_utc",
    "private_note",
  ].join(",");

  const bodyLines = visible.map((r) =>
    [
      csvCell(r.campaignId),
      csvCell(r.campaign.name),
      csvCell(r.campaign.advertiser.displayName),
      csvCell(r.campaign.objective),
      csvCell(r.campaign.state),
      csvCell(formatEurMinorAscii(r.campaign.unitCostMinor)),
      csvCell(r.campaign.endAt.toISOString()),
      csvCell(r.createdAt.toISOString()),
      csvCell(r.privateNote),
    ].join(","),
  );
  const csv = [header, ...bodyLines].join("\n") + "\n";
  const sha256 = sha256Hex(csv);
  const wm = await stampForensicWatermark(user.id, "SAVED_CAMPAIGNS_CSV", sha256, {
    rowCount: visible.length,
  });

  return {
    csv,
    filename: `ruvora-saved-offers-${new Date().toISOString().slice(0, 10)}.csv`,
    sha256,
    watermarkCode: wm.code,
  };
}

// ============================================================================
// #9 Agency Workspace Executive Multi-Campaign Digest (.pdf & .csv, Zero PII)
// ============================================================================

async function computeWorkspaceExecutiveDigestData(user: User, workspaceId?: string | null) {
  const ctx = await resolveAdvertiserWorkspace(user, workspaceId, "MANAGE_CAMPAIGNS");
  const owner = await db.user.findUniqueOrThrow({
    where: { id: ctx.ownerId },
    select: { id: true, displayName: true, handle: true, isDemo: true },
  });
  const dev = isDevelopment();
  const campaigns = await db.campaign.findMany({
    where: { advertiserId: ctx.ownerId, ...(dev ? {} : { isDemo: false }) },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      name: true,
      objective: true,
      state: true,
      budgetMinor: true,
      unitCostMinor: true,
      createdAt: true,
      endAt: true,
    },
  });

  const campaignIds = campaigns.map((c) => c.id);
  const accountIds = campaignIds.map((id) => `campaign:${id}`);
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60_000);

  const [escrowSums, validatedAggs, recent7dAggs] = await Promise.all([
    accountIds.length
      ? db.ledgerEntry.groupBy({
          by: ["accountId"],
          where: { accountId: { in: accountIds } },
          _sum: { amountMinor: true },
        })
      : Promise.resolve([]),
    campaignIds.length
      ? db.activity.groupBy({
          by: ["campaignId"],
          where: { campaignId: { in: campaignIds }, state: "VALIDATED" },
          _count: { _all: true },
          _sum: { billableMinor: true },
        })
      : Promise.resolve([]),
    campaignIds.length
      ? db.activity.aggregate({
          where: {
            campaignId: { in: campaignIds },
            state: "VALIDATED",
            createdAt: { gte: sevenDaysAgo },
          },
          _sum: { billableMinor: true },
        })
      : Promise.resolve({ _sum: { billableMinor: 0n } }),
  ]);

  const escrowMap = new Map(escrowSums.map((s) => [s.accountId, s._sum.amountMinor ?? 0n]));
  const valMap = new Map(
    validatedAggs.map((v) => [
      v.campaignId,
      { count: v._count._all, spentMinor: v._sum.billableMinor ?? 0n },
    ]),
  );

  let totalBudgetMinor = 0n;
  let totalEscrowMinor = 0n;
  let totalSpentMinor = 0n;
  let totalValidatedCount = 0;

  const rows = campaigns.map((c) => {
    const escrowMinor = escrowMap.get(`campaign:${c.id}`) ?? 0n;
    const val = valMap.get(c.id) ?? { count: 0, spentMinor: 0n };
    const cpaMinor = val.count > 0 ? val.spentMinor / BigInt(val.count) : 0n;
    totalBudgetMinor += c.budgetMinor;
    totalEscrowMinor += escrowMinor;
    totalSpentMinor += val.spentMinor;
    totalValidatedCount += val.count;
    return {
      id: c.id,
      name: c.name,
      objective: c.objective,
      state: c.state,
      budgetMinor: c.budgetMinor,
      escrowMinor,
      spentMinor: val.spentMinor,
      validatedCount: val.count,
      cpaMinor,
      endAt: c.endAt.toISOString().slice(0, 10),
    };
  });

  const avgCpaMinor = totalValidatedCount > 0 ? totalSpentMinor / BigInt(totalValidatedCount) : 0n;
  const spent7dMinor = recent7dAggs._sum.billableMinor ?? 0n;
  const dailyBurn7dMinor = spent7dMinor / 7n;
  const runwayDays = dailyBurn7dMinor > 0n ? Number(totalEscrowMinor / dailyBurn7dMinor) : null;

  return {
    workspaceOwner: owner,
    actorRole: ctx.role,
    simulated: dev || owner.isDemo,
    totalCampaigns: rows.length,
    activeCampaigns: rows.filter((r) => r.state === "ACTIVE").length,
    totalBudgetMinor,
    totalEscrowMinor,
    totalSpentMinor,
    totalValidatedCount,
    avgCpaMinor,
    dailyBurn7dMinor,
    runwayDays,
    rows,
  };
}

export async function exportWorkspaceExecutiveDigestPdf(
  user: User,
  workspaceId?: string | null,
): Promise<{ buffer: Buffer; filename: string; sha256: string; watermarkCode: string }> {
  const data = await computeWorkspaceExecutiveDigestData(user, workspaceId);
  const dateTag = new Date().toISOString().slice(0, 10);

  const lines: PdfLine[] = [
    {
      text: `Agency Executive Digest - ${data.workspaceOwner.displayName} (${data.simulated ? "DEVELOPMENT / SIMULATED" : "LIVE"})`,
      bold: true,
      size: 12,
    },
    {
      text: `Generated (UTC): ${new Date().toISOString()}   |   Role: ${data.actorRole}   |   Zero Creator PII`,
      size: 8,
      gapBefore: 2,
    },
    {
      text: "1. Multi-Campaign Financial & Escrow Summary (Exact EUR)",
      bold: true,
      size: 11,
      gapBefore: 10,
    },
    {
      text: `Campaigns: ${data.totalCampaigns} total (${data.activeCampaigns} active)   |   Validated Actions: ${data.totalValidatedCount}`,
      size: 9,
    },
    {
      text: `Total Budget: ${formatEurMinorAscii(data.totalBudgetMinor)}   |   Escrow Remaining: ${formatEurMinorAscii(data.totalEscrowMinor)}`,
      size: 9,
    },
    {
      text: `Validated Spend: ${formatEurMinorAscii(data.totalSpentMinor)}   |   Average CPA: ${formatEurMinorAscii(data.avgCpaMinor)}`,
      size: 9,
    },
    {
      text: `7d Daily Burn: ${formatEurMinorAscii(data.dailyBurn7dMinor)}/d   |   Estimated Runway: ${data.runwayDays !== null ? `${data.runwayDays} days` : "Stable (0 burn)"}`,
      size: 9,
    },
    { text: "2. Top Campaigns Breakdown", bold: true, size: 11, gapBefore: 10 },
    ...data.rows.slice(0, 14).map((r) => ({
      text: `${r.name.slice(0, 32)} [${r.state}]  Budget ${formatEurMinorAscii(r.budgetMinor)} | Escrow ${formatEurMinorAscii(r.escrowMinor)} | Val ${r.validatedCount} | CPA ${formatEurMinorAscii(r.cpaMinor)}`,
      size: 8,
    })),
  ];

  const prelim = buildPdfDocument(`Agency Executive Digest ${dateTag}`, lines);
  const wm = await stampForensicWatermark(
    user.id,
    "WORKSPACE_EXECUTIVE_DIGEST_PDF",
    sha256Hex(prelim),
    { workspaceOwnerId: data.workspaceOwner.id, campaignsCount: data.totalCampaigns },
  );
  lines.push({
    text: `Forensic Watermark: ${wm.code}   |   Exact BigInt EUR accounting (0 RU minted by report)`,
    size: 8,
    gapBefore: 10,
  });

  const buffer = buildPdfDocument(`Agency Executive Digest ${dateTag}`, lines);
  return {
    buffer,
    filename: `ruvora-executive-digest-${dateTag}.pdf`,
    sha256: sha256Hex(buffer),
    watermarkCode: wm.code,
  };
}

export async function exportWorkspaceExecutiveDigestCsv(
  user: User,
  workspaceId?: string | null,
): Promise<{ csv: string; filename: string; sha256: string; watermarkCode: string }> {
  const data = await computeWorkspaceExecutiveDigestData(user, workspaceId);
  const dateTag = new Date().toISOString().slice(0, 10);
  const header = [
    "campaign_id",
    "name",
    "objective",
    "state",
    "budget_eur",
    "escrow_remaining_eur",
    "validated_spend_eur",
    "validated_count",
    "avg_cpa_eur",
    "end_date",
  ].join(",");

  const bodyLines = data.rows.map((r) =>
    [
      csvCell(r.id),
      csvCell(r.name),
      csvCell(r.objective),
      csvCell(r.state),
      csvCell(formatEurMinorAscii(r.budgetMinor)),
      csvCell(formatEurMinorAscii(r.escrowMinor)),
      csvCell(formatEurMinorAscii(r.spentMinor)),
      csvCell(String(r.validatedCount)),
      csvCell(formatEurMinorAscii(r.cpaMinor)),
      csvCell(r.endAt),
    ].join(","),
  );
  const csv = [header, ...bodyLines].join("\n") + "\n";
  const sha256 = sha256Hex(csv);
  const wm = await stampForensicWatermark(user.id, "WORKSPACE_EXECUTIVE_DIGEST_CSV", sha256, {
    workspaceOwnerId: data.workspaceOwner.id,
    campaignsCount: data.totalCampaigns,
  });

  return {
    csv,
    filename: `ruvora-executive-digest-${dateTag}.csv`,
    sha256,
    watermarkCode: wm.code,
  };
}

// ============================================================================
// #10 Sponsored Event Pre-Flight & Integrity Readiness (0–100, 0 DB Writes)
// ============================================================================

export async function evaluateServerEventPreflight(
  user: User,
  input: unknown,
): Promise<EventPreflightResult> {
  const parsed = eventPreflightInputSchema.parse(input);
  let reserveMinor = 0n;
  try {
    reserveMinor = BigInt(String(parsed.reserveMinor).replace(/[^\d-]/g, "") || "0");
  } catch {
    reserveMinor = 0n;
  }

  const [availableBalanceMinor, mfaAdminCount] = await Promise.all([
    balance(db, `user:${user.id}`),
    db.user.count({
      where: {
        roles: { has: "ADMIN" },
        mfaEnabledAt: { not: null },
        suspended: false,
      },
    }),
  ]);

  let urlSafe = true;
  let urlRejectionReason: string | null = null;
  if (parsed.referenceUrl.trim().length > 0) {
    const preflight = await evaluateUrlPreflightRequest(user, { url: parsed.referenceUrl.trim() });
    urlSafe = preflight.valid;
    urlRejectionReason = preflight.rejectionReason;
  }

  return evaluateEventPreflightReadiness({
    title: parsed.title,
    summary: parsed.summary,
    rulesText: parsed.rulesText,
    startAtIso: parsed.startAt,
    endAtIso: parsed.endAt,
    reserveMinor,
    availableBalanceMinor,
    tiersBps: parsed.tiersBps,
    urlSafe,
    urlRejectionReason,
    mfaAdminCount,
  });
}

// ============================================================================
// #14 Operational Safety Status Banner (Hydrated into Dashboard, Zero Extra Fetch)
// ============================================================================

export async function getOperationalSafetyBannerState(
  user: Pick<User, "id" | "travelLockUntil" | "memberAllowedCidrs">,
): Promise<OperationalSafetyBannerState> {
  const now = new Date();
  const [breaker, guard] = await Promise.all([
    getWithdrawalsCircuitBreakerState(),
    db.withdrawalGuard.findUnique({
      where: { userId: user.id },
      select: { pendingEffectiveAt: true },
    }),
  ]);

  const items: OperationalSafetyBannerItem[] = [];
  if (breaker.active) {
    items.push({
      kind: "CIRCUIT_BREAKER",
      severity: "blocked",
      untilIso: null,
      href: "/app/wallet?tab=payouts",
    });
  }
  if (user.travelLockUntil && user.travelLockUntil.getTime() > now.getTime()) {
    items.push({
      kind: "TRAVEL_LOCK",
      severity: "warn",
      untilIso: user.travelLockUntil.toISOString(),
      href: "/app/security?tab=sessions",
    });
  }
  if (guard?.pendingEffectiveAt && guard.pendingEffectiveAt.getTime() > now.getTime()) {
    items.push({
      kind: "GUARD_RATCHET_PENDING",
      severity: "info",
      untilIso: guard.pendingEffectiveAt.toISOString(),
      href: "/app/wallet?tab=payouts",
    });
  }

  return {
    active: items.length > 0,
    items,
  };
}
