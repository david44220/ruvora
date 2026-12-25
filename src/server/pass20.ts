import { createHash } from "node:crypto";
import { db } from "./db";
import { appEnvironment, isDevelopment } from "./environment";
import { canonicalizeJson } from "../lib/pass18";
import type { Ed25519SignatureBlock } from "../lib/pass21";
import { signCanonicalPayload } from "./security/ed25519";
import { getWithdrawalsCircuitBreakerState } from "./pass21";
import { getPublicProofOfLiabilitiesRoot } from "./pass23";

export interface LedgerAccountClassSummary {
  accountType: string;
  accountCount: number;
  netMinor: string;
}

export interface VerifiableLedgerSolvencyProof {
  payload: {
    schema: "ruvora.ledger_solvency_proof.v1";
    environment: "DEVELOPMENT_SIMULATED" | "PRODUCTION";
    checkedAt: string;
    currency: "EUR";
    transactionCount: number;
    entryCount: number;
    unbalancedTransactions: number;
    netSumMinor: string;
    balanced: boolean;
    accountClasses: LedgerAccountClassSummary[];
    disclaimer: string;
  };
  canonicalPayloadSha256: string;
  signature: Ed25519SignatureBlock;
  verificationTarget: string;
}

/**
 * Exports a public, zero-PII, cryptographically verifiable proof of global
 * zero-sum ledger solvency (`SUM(entries) = 0`, 0 unbalanced transactions)
 * aggregated strictly by `LedgerAccountType`, signed with SHA-256 + Ed25519. Generates 0 EUR / 0 RU.
 */
export async function exportPublicLedgerSolvencyProof(): Promise<VerifiableLedgerSolvencyProof> {
  const [summaryRows, classRows] = await Promise.all([
    db.$queryRaw<[{ net_sum: bigint; tx_count: bigint; entry_count: bigint; unbalanced: bigint }]>`
      SELECT
        COALESCE(SUM(e."amountMinor"), 0)::bigint AS net_sum,
        (SELECT COUNT(*)::bigint FROM "LedgerTransaction") AS tx_count,
        COUNT(e."id")::bigint AS entry_count,
        (
          SELECT COUNT(*)::bigint FROM (
            SELECT "transactionId"
            FROM "LedgerEntry"
            GROUP BY "transactionId"
            HAVING SUM("amountMinor") <> 0
          ) AS bad
        ) AS unbalanced
      FROM "LedgerEntry" e
    `,
    db.$queryRaw<{ account_type: string; account_count: bigint; net_minor: bigint }[]>`
      SELECT
        a."kind"::text AS account_type,
        COUNT(DISTINCT a."id")::bigint AS account_count,
        COALESCE(SUM(e."amountMinor"), 0)::bigint AS net_minor
      FROM "LedgerAccount" a
      LEFT JOIN "LedgerEntry" e ON e."accountId" = a."id"
      GROUP BY a."kind"
      ORDER BY a."kind"::text ASC
    `,
  ]);

  const summary = summaryRows[0] ?? {
    net_sum: 0n,
    tx_count: 0n,
    entry_count: 0n,
    unbalanced: 0n,
  };
  const accountClasses: LedgerAccountClassSummary[] = classRows.map((row) => ({
    accountType: row.account_type,
    accountCount: Number(row.account_count),
    netMinor: row.net_minor.toString(),
  }));

  const sumOfClasses = classRows.reduce((acc, r) => acc + r.net_minor, 0n);
  const balanced = summary.net_sum === 0n && summary.unbalanced === 0n && sumOfClasses === 0n;
  const devMode = isDevelopment();

  const payload: VerifiableLedgerSolvencyProof["payload"] = {
    schema: "ruvora.ledger_solvency_proof.v1",
    environment: devMode ? "DEVELOPMENT_SIMULATED" : "PRODUCTION",
    checkedAt: new Date().toISOString(),
    currency: "EUR",
    transactionCount: Number(summary.tx_count),
    entryCount: Number(summary.entry_count),
    unbalancedTransactions: Number(summary.unbalanced),
    netSumMinor: summary.net_sum.toString(),
    balanced,
    accountClasses,
    disclaimer: devMode
      ? "Development simulated ledger totals. Zero personal data or internal user IDs exposed."
      : "Aggregated double-entry ledger solvency proof. Zero personal data or internal user IDs exposed.",
  };

  const canonical = canonicalizeJson(payload);
  const canonicalPayloadSha256 = createHash("sha256").update(canonical, "utf8").digest("hex");
  const signature = signCanonicalPayload(canonical);

  return {
    payload,
    canonicalPayloadSha256,
    signature,
    verificationTarget: "/economy#sha256-verifier",
  };
}

export interface PublicOperationalStatus {
  schema: "ruvora.system_status.v1";
  status: "OPERATIONAL" | "DEGRADED";
  environment: string;
  isDevelopment: boolean;
  checkedAt: string;
  withdrawalsPaused: boolean;
  database: {
    connected: boolean;
    migrationsApplied: number;
  };
  ledger: {
    balanced: boolean;
    netSumMinor: string;
    transactionCount: number;
    unbalancedTransactions: number;
  };
  merkleCheckpoint: {
    sequence: number;
    rootHash: string;
    entryCount: number;
    createdAt: string;
  } | null;
  proofOfLiabilities: {
    rootHash: string;
    totalLiabilitiesMinor: string;
    includedAccountsCount: number;
  };
  queues: {
    mailPending: number;
    mailFailed: number;
    webhooksPending: number;
    webhooksFailed: number;
  };
  integrity: {
    algorithm: "SHA-256";
    canonicalPayloadSha256: string;
    ed25519KeyId: string;
  };
  signature?: Ed25519SignatureBlock;
}

/**
 * Public zero-PII operational status snapshot for `/status` and `GET /api/public/status`.
 * Never exposes email addresses, secrets, payloads, or user identifiers.
 */
export async function getPublicOperationalStatus(): Promise<PublicOperationalStatus> {
  const checkedAt = new Date().toISOString();
  const environment = appEnvironment();
  const devMode = isDevelopment();

  const [
    ledgerRows,
    migrationRows,
    mailGrouped,
    webhookGrouped,
    circuitBreaker,
    latestCheckpoint,
    polRoot,
  ] = await Promise.all([
    db.$queryRaw<[{ net_sum: bigint; tx_count: bigint; unbalanced: bigint }]>`
        SELECT
          COALESCE(SUM(e."amountMinor"), 0)::bigint AS net_sum,
          (SELECT COUNT(*)::bigint FROM "LedgerTransaction") AS tx_count,
          (
            SELECT COUNT(*)::bigint FROM (
              SELECT "transactionId"
              FROM "LedgerEntry"
              GROUP BY "transactionId"
              HAVING SUM("amountMinor") <> 0
            ) AS bad
          ) AS unbalanced
        FROM "LedgerEntry" e
      `,
    db.$queryRaw<[{ count: bigint }]>`
        SELECT COUNT(*)::bigint AS count
        FROM "_prisma_migrations"
        WHERE "finished_at" IS NOT NULL AND "rolled_back_at" IS NULL
      `,
    db.mailOutbox.groupBy({
      by: ["status"],
      _count: { _all: true },
    }),
    db.webhookEvent.groupBy({
      by: ["status"],
      _count: { _all: true },
    }),
    getWithdrawalsCircuitBreakerState(),
    db.ledgerMerkleCheckpoint.findFirst({
      orderBy: { sequence: "desc" },
      select: { sequence: true, rootHash: true, entryCount: true, createdAt: true },
    }),
    getPublicProofOfLiabilitiesRoot(),
  ]);

  const ledger = ledgerRows[0] ?? { net_sum: 0n, tx_count: 0n, unbalanced: 0n };
  const migrationsApplied = Number(migrationRows[0]?.count ?? 0n);

  const countBy = (rows: { status: string; _count: { _all: number } }[], key: string) =>
    rows.find((r) => r.status === key)?._count._all ?? 0;

  const mailPending = countBy(mailGrouped, "PENDING") + countBy(mailGrouped, "PROCESSING");
  const mailFailed = countBy(mailGrouped, "RETRY") + countBy(mailGrouped, "DEAD_LETTER");
  const webhooksPending =
    countBy(webhookGrouped, "RECEIVED") + countBy(webhookGrouped, "PROCESSING");
  const webhooksFailed = countBy(webhookGrouped, "RETRY") + countBy(webhookGrouped, "DEAD_LETTER");

  const balanced = ledger.net_sum === 0n && ledger.unbalanced === 0n;
  const status: "OPERATIONAL" | "DEGRADED" =
    balanced && migrationsApplied > 0 && !circuitBreaker.active ? "OPERATIONAL" : "DEGRADED";

  const body = {
    schema: "ruvora.system_status.v1" as const,
    status,
    environment,
    isDevelopment: devMode,
    checkedAt,
    withdrawalsPaused: circuitBreaker.active,
    database: {
      connected: true,
      migrationsApplied,
    },
    ledger: {
      balanced,
      netSumMinor: ledger.net_sum.toString(),
      transactionCount: Number(ledger.tx_count),
      unbalancedTransactions: Number(ledger.unbalanced),
    },
    merkleCheckpoint: latestCheckpoint
      ? {
          sequence: latestCheckpoint.sequence,
          rootHash: latestCheckpoint.rootHash,
          entryCount: latestCheckpoint.entryCount,
          createdAt: latestCheckpoint.createdAt.toISOString(),
        }
      : null,
    proofOfLiabilities: {
      rootHash: polRoot.rootHash,
      totalLiabilitiesMinor: polRoot.totalLiabilitiesMinor,
      includedAccountsCount: polRoot.includedAccountsCount,
    },
    queues: {
      mailPending,
      mailFailed,
      webhooksPending,
      webhooksFailed,
    },
  };

  const canonical = canonicalizeJson(body);
  const canonicalPayloadSha256 = createHash("sha256").update(canonical, "utf8").digest("hex");
  const signature = signCanonicalPayload(canonical);

  return {
    ...body,
    integrity: {
      algorithm: "SHA-256",
      canonicalPayloadSha256,
      ed25519KeyId: signature.keyId,
    },
    signature,
  };
}
