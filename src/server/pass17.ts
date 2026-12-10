import { createHash, createHmac } from "node:crypto";
import type { User } from "@prisma/client";
import { db } from "./db";
import { assert } from "./errors";
import { isDevelopment } from "./environment";
import { validateEncryptionKey } from "./security/crypto";
import { listPersonalSecurityActivity } from "./security/mfa";
import { buildCsv } from "./export";
import { generateAdvertiserInvoicePdf, generateCreatorStatementPdf } from "./pdf";
import { resolveAdvertiserWorkspace } from "./workspaces";
import { buildZipArchive } from "../lib/zip";
import { buildMonthlyAccountingManifest, formatBioChallengeTokenFromHex } from "../lib/pass17";

function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function minorToDecimal(minor: bigint): string {
  const neg = minor < 0n;
  const abs = neg ? -minor : minor;
  const whole = abs / 100n;
  const cents = String(abs % 100n).padStart(2, "0");
  return `${neg ? "-" : ""}${whole.toString()}.${cents}`;
}

/**
 * Deterministic domain-separated HMAC-SHA256 Bio Challenge Token (`ruvora-verify-XXXXXXXX`).
 * Never exposes `SECURITY_ENCRYPTION_KEY`; matches `/^ruvora-verify-[A-F0-9]{8}$/`.
 */
export function computeDeterministicBioChallenge(userId: string, platform: string): string {
  const subkey = createHmac("sha256", validateEncryptionKey())
    .update("ruvora-audience-bio-token-v1")
    .digest();
  const hex = createHmac("sha256", subkey)
    .update(`${userId}:${platform.trim().toLowerCase()}`)
    .digest("hex");
  return formatBioChallengeTokenFromHex(hex);
}

/**
 * Admin-only read-only audit of recent AudienceVerificationSnapshot rows with deterministic Bio Token provenance.
 * Zero private email PII exposed.
 */
export async function listAdminAudienceVerifications(adminUser: User) {
  assert(adminUser.roles.includes("ADMIN"), "FORBIDDEN", "Administrator access is required.", 403);
  const rows = await db.audienceVerificationSnapshot.findMany({
    orderBy: { verifiedAt: "desc" },
    take: 40,
    include: {
      user: {
        select: {
          id: true,
          handle: true,
          displayName: true,
          audienceStatus: true,
        },
      },
    },
  });

  return {
    snapshots: rows.map((row) => ({
      id: row.id,
      userId: row.userId,
      handle: row.user.handle,
      displayName: row.user.displayName,
      audienceStatus: row.user.audienceStatus,
      platform: row.platform,
      handleUrl: row.handleUrl,
      declaredFollowers: row.declaredFollowers,
      provenance: row.provenance,
      verifiedAt: row.verifiedAt.toISOString(),
      expectedBioToken: computeDeterministicBioChallenge(row.userId, row.platform),
    })),
  };
}

/**
 * Scoped personal security activity export (CSV or JSON) with SHA-256 content digest.
 * Strictly read-only, zero tokens/secrets/other-user records exposed.
 */
export async function exportPersonalSecurityActivity(user: User, format: "csv" | "json") {
  const { events } = await listPersonalSecurityActivity(user);
  const encoder = new TextEncoder();

  if (format === "json") {
    const payload = JSON.stringify(
      {
        accountId: user.id,
        handle: user.handle,
        exportedAt: new Date().toISOString(),
        events,
      },
      null,
      2,
    );
    const bytes = encoder.encode(payload);
    return {
      filename: "ruvora-security-activity.json",
      contentType: "application/json; charset=utf-8",
      body: payload,
      sha256: sha256Hex(bytes),
    };
  }

  const csv = buildCsv(
    ["event_id", "action", "timestamp_utc"],
    events.map((ev) => [ev.id, ev.action, ev.createdAt]),
  );
  const bytes = encoder.encode(csv);
  return {
    filename: "ruvora-security-activity.csv",
    contentType: "text/csv; charset=utf-8",
    body: csv,
    sha256: sha256Hex(bytes),
  };
}

/**
 * Generates a 1-click read-only Monthly Accounting & Audit .ZIP archive (0 EUR / 0 RU).
 * Bundles official %PDF-1.4 statement/invoice + formula-safe ledger CSV + activities CSV + SHA-256 manifest.
 */
export async function generateMonthlyAccountingZip(
  user: User,
  input: { period: string; scope: "creator" | "advertiser"; workspaceId?: string },
) {
  const period = input.period.trim();
  assert(
    /^\d{4}-(0[1-9]|1[0-2])$/.test(period),
    "INVALID_PERIOD",
    "Period must follow YYYY-MM format.",
    400,
  );
  assert(
    input.scope === "creator" || input.scope === "advertiser",
    "INVALID_SCOPE",
    "Scope must be creator or advertiser.",
    400,
  );

  const [y, m] = period.split("-").map(Number) as [number, number];
  const start = new Date(Date.UTC(y, m - 1, 1, 0, 0, 0));
  const end = new Date(Date.UTC(y, m, 1, 0, 0, 0));
  const encoder = new TextEncoder();
  const isDemo = isDevelopment();

  if (input.scope === "advertiser") {
    const ws = await resolveAdvertiserWorkspace(user, input.workspaceId, "BILLING");
    const [pdfDoc, ownerCampaigns, ownerUser] = await Promise.all([
      generateAdvertiserInvoicePdf(user, period, ws.ownerId),
      db.campaign.findMany({
        where: { advertiserId: ws.ownerId },
        select: { id: true, name: true },
      }),
      db.user.findUniqueOrThrow({
        where: { id: ws.ownerId },
        select: { handle: true, displayName: true },
      }),
    ]);

    const accountIds = [
      `advertiser:${ws.ownerId}`,
      ...ownerCampaigns.map((c) => `campaign:${c.id}`),
    ];

    const [ledgerEntries, activities] = await Promise.all([
      db.ledgerEntry.findMany({
        where: {
          accountId: { in: accountIds },
          createdAt: { gte: start, lt: end },
        },
        include: { transaction: true },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      }),
      db.activity.findMany({
        where: {
          campaign: { advertiserId: ws.ownerId },
          createdAt: { gte: start, lt: end },
        },
        include: { campaign: { select: { name: true, isDemo: true } } },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      }),
    ]);

    const ledgerCsv = buildCsv(
      [
        "entry_id",
        "date_utc",
        "account_id",
        "kind",
        "description",
        "amount_eur",
        "currency",
        "demo",
      ],
      ledgerEntries.map((e) => [
        e.id,
        e.createdAt.toISOString(),
        e.accountId,
        e.transaction.kind,
        e.transaction.description,
        minorToDecimal(e.amountMinor),
        "EUR",
        e.transaction.isDemo ? "true" : "false",
      ]),
    );

    const activitiesCsv = buildCsv(
      ["activity_id", "date_utc", "campaign_name", "type", "state", "billable_eur", "demo"],
      activities.map((a) => [
        a.id,
        a.createdAt.toISOString(),
        a.campaign.name,
        a.type,
        a.state,
        minorToDecimal(a.billableMinor),
        a.campaign.isDemo ? "true" : "false",
      ]),
    );

    const pdfBytes = new Uint8Array(pdfDoc.buffer);
    const ledgerBytes = encoder.encode(ledgerCsv);
    const activitiesBytes = encoder.encode(activitiesCsv);
    const pdfName = `01-invoice-${period}.pdf`;
    const ledgerName = `02-ledger-${period}.csv`;
    const activitiesName = `03-activities-${period}.csv`;

    const manifestTxt = buildMonthlyAccountingManifest({
      period,
      scope: "advertiser",
      actorLabel: ownerUser.handle ? `@${ownerUser.handle}` : ownerUser.displayName,
      isDemo,
      generatedAtIso: new Date().toISOString(),
      files: [
        { name: pdfName, sha256: sha256Hex(pdfBytes), bytes: pdfBytes.byteLength },
        { name: ledgerName, sha256: sha256Hex(ledgerBytes), bytes: ledgerBytes.byteLength },
        {
          name: activitiesName,
          sha256: sha256Hex(activitiesBytes),
          bytes: activitiesBytes.byteLength,
        },
      ],
    });
    const manifestBytes = encoder.encode(manifestTxt);
    const zipBytes = buildZipArchive([
      { name: pdfName, data: pdfBytes },
      { name: ledgerName, data: ledgerBytes },
      { name: activitiesName, data: activitiesBytes },
      { name: "04-manifest-sha256.txt", data: manifestBytes },
    ]);

    return {
      filename: `ruvora-advertiser-archive-${period}.zip`,
      zipBytes,
      manifestSha256: sha256Hex(manifestBytes),
    };
  }

  // Creator / User monthly archive
  const [pdfDoc, ledgerEntries, activities] = await Promise.all([
    generateCreatorStatementPdf(user, period),
    db.ledgerEntry.findMany({
      where: {
        accountId: `user:${user.id}`,
        createdAt: { gte: start, lt: end },
      },
      include: { transaction: true },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    }),
    db.activity.findMany({
      where: {
        OR: [{ userId: user.id }, { creatorId: user.id }],
        createdAt: { gte: start, lt: end },
      },
      include: { campaign: { select: { name: true, isDemo: true } } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    }),
  ]);

  const ledgerCsv = buildCsv(
    [
      "entry_id",
      "date_utc",
      "transaction_id",
      "kind",
      "description",
      "amount_eur",
      "currency",
      "demo",
    ],
    ledgerEntries.map((e) => [
      e.id,
      e.createdAt.toISOString(),
      e.transactionId,
      e.transaction.kind,
      e.transaction.description,
      minorToDecimal(e.amountMinor),
      "EUR",
      e.transaction.isDemo ? "true" : "false",
    ]),
  );

  const activitiesCsv = buildCsv(
    ["activity_id", "date_utc", "campaign_name", "type", "state", "demo"],
    activities.map((a) => [
      a.id,
      a.createdAt.toISOString(),
      a.campaign.name,
      a.type,
      a.state,
      a.campaign.isDemo ? "true" : "false",
    ]),
  );

  const pdfBytes = new Uint8Array(pdfDoc.buffer);
  const ledgerBytes = encoder.encode(ledgerCsv);
  const activitiesBytes = encoder.encode(activitiesCsv);
  const pdfName = `01-statement-${period}.pdf`;
  const ledgerName = `02-ledger-${period}.csv`;
  const activitiesName = `03-activities-${period}.csv`;

  const manifestTxt = buildMonthlyAccountingManifest({
    period,
    scope: "creator",
    actorLabel: user.handle ? `@${user.handle}` : user.displayName,
    isDemo,
    generatedAtIso: new Date().toISOString(),
    files: [
      { name: pdfName, sha256: sha256Hex(pdfBytes), bytes: pdfBytes.byteLength },
      { name: ledgerName, sha256: sha256Hex(ledgerBytes), bytes: ledgerBytes.byteLength },
      {
        name: activitiesName,
        sha256: sha256Hex(activitiesBytes),
        bytes: activitiesBytes.byteLength,
      },
    ],
  });
  const manifestBytes = encoder.encode(manifestTxt);
  const zipBytes = buildZipArchive([
    { name: pdfName, data: pdfBytes },
    { name: ledgerName, data: ledgerBytes },
    { name: activitiesName, data: activitiesBytes },
    { name: "04-manifest-sha256.txt", data: manifestBytes },
  ]);

  return {
    filename: `ruvora-creator-archive-${period}.zip`,
    zipBytes,
    manifestSha256: sha256Hex(manifestBytes),
  };
}
