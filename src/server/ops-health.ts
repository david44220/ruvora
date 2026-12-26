import type { User } from "@prisma/client";
import { atomic, db } from "./db";
import { requireRole } from "./auth";
import { assert } from "./errors";
import { requireFreshMfa } from "./security/mfa";
import { appEnvironment } from "./environment";

export interface AdminOpsHealth {
  checkedAt: string;
  environment: string;
  emailProvider: string;
  paymentProvider: string;
  migrationsApplied: number;
  ledger: {
    balanced: boolean;
    netSumMinor: string;
    transactionCount: number;
    unbalancedJournalCount: number;
  };
  approvals: {
    pendingCount: number;
    expiringSoonCount: number;
  };
  mailOutbox: {
    counts: { pending: number; processing: number; delivered: number; failed: number };
    oldestPendingAt: string | null;
    failedByPurpose: { purpose: string; count: number }[];
    recentFailed: {
      id: string;
      purpose: string;
      attempts: number;
      lastErrorCode: string | null;
      createdAt: string;
      nextAttemptAt: string;
    }[];
  };
  webhooks: {
    counts: { received: number; processing: number; processed: number; failed: number };
    oldestPendingAt: string | null;
    recentFailed: {
      id: string;
      provider: string;
      eventType: string;
      attempts: number;
      lastErrorCode: string | null;
      createdAt: string;
    }[];
  };
}

/**
 * Operational health dashboard data for ADMIN accounts.
 * Verifies exact zero-sum ledger balance directly against PostgreSQL,
 * reports MailOutbox and WebhookEvent queues (strictly metadata only;
 * never decrypts or exposes MailOutbox ciphertexts or webhook secrets).
 */
export async function getAdminOpsHealth(admin: User): Promise<AdminOpsHealth> {
  requireRole(admin, "ADMIN");
  const now = new Date();
  const soon = new Date(now.getTime() + 24 * 60 * 60 * 1000);

  const [
    ledgerRows,
    migrationRows,
    mailGrouped,
    mailFailedByPurpose,
    failedMails,
    oldestPendingMail,
    webhookGrouped,
    failedWebhooks,
    oldestPendingWebhook,
    pendingApprovals,
    expiringApprovals,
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
    db.mailOutbox.groupBy({
      by: ["purpose"],
      where: { status: { in: ["DEAD_LETTER", "RETRY"] } },
      _count: { _all: true },
    }),
    db.mailOutbox.findMany({
      where: { status: { in: ["DEAD_LETTER", "RETRY"] } },
      orderBy: { createdAt: "desc" },
      take: 15,
      select: {
        id: true,
        purpose: true,
        attempts: true,
        lastErrorCode: true,
        createdAt: true,
        nextAttemptAt: true,
      },
    }),
    db.mailOutbox.findFirst({
      where: { status: { in: ["PENDING", "RETRY"] } },
      orderBy: { createdAt: "asc" },
      select: { createdAt: true },
    }),
    db.webhookEvent.groupBy({
      by: ["status"],
      _count: { _all: true },
    }),
    db.webhookEvent.findMany({
      where: { status: { in: ["DEAD_LETTER", "RETRY"] } },
      orderBy: { createdAt: "desc" },
      take: 15,
      select: {
        id: true,
        provider: true,
        eventType: true,
        attempts: true,
        lastErrorCode: true,
        createdAt: true,
      },
    }),
    db.webhookEvent.findFirst({
      where: { status: { in: ["RECEIVED", "RETRY"] } },
      orderBy: { createdAt: "asc" },
      select: { createdAt: true },
    }),
    db.financialApproval.count({
      where: { state: "REQUESTED", expiresAt: { gt: now } },
    }),
    db.financialApproval.count({
      where: { state: "REQUESTED", expiresAt: { gt: now, lte: soon } },
    }),
  ]);

  const mailMap = new Map(mailGrouped.map((r) => [r.status, r._count._all]));
  const whMap = new Map(webhookGrouped.map((r) => [r.status, r._count._all]));
  const netSum = ledgerRows[0]?.net_sum ?? 0n;
  const txCount = Number(ledgerRows[0]?.tx_count ?? 0n);
  const unbalanced = Number(ledgerRows[0]?.unbalanced ?? 0n);

  return {
    checkedAt: now.toISOString(),
    environment: appEnvironment(),
    emailProvider: process.env.EMAIL_PROVIDER ?? "disabled",
    paymentProvider: process.env.PAYMENT_PROVIDER ?? "disabled",
    migrationsApplied: Number(migrationRows[0]?.count ?? 0n),
    ledger: {
      balanced: netSum === 0n && unbalanced === 0,
      netSumMinor: netSum.toString(),
      transactionCount: txCount,
      unbalancedJournalCount: unbalanced,
    },
    approvals: {
      pendingCount: pendingApprovals,
      expiringSoonCount: expiringApprovals,
    },
    mailOutbox: {
      counts: {
        pending: mailMap.get("PENDING") ?? 0,
        processing: mailMap.get("PROCESSING") ?? 0,
        delivered: mailMap.get("DELIVERED") ?? 0,
        failed: (mailMap.get("DEAD_LETTER") ?? 0) + (mailMap.get("RETRY") ?? 0),
      },
      oldestPendingAt: oldestPendingMail?.createdAt.toISOString() ?? null,
      failedByPurpose: mailFailedByPurpose
        .map((row) => ({ purpose: row.purpose, count: row._count._all }))
        .sort((a, b) => b.count - a.count || a.purpose.localeCompare(b.purpose)),
      recentFailed: failedMails.map((m) => ({
        id: m.id,
        purpose: m.purpose,
        attempts: m.attempts,
        lastErrorCode: m.lastErrorCode,
        createdAt: m.createdAt.toISOString(),
        nextAttemptAt: m.nextAttemptAt.toISOString(),
      })),
    },
    webhooks: {
      counts: {
        received: whMap.get("RECEIVED") ?? 0,
        processing: whMap.get("PROCESSING") ?? 0,
        processed: whMap.get("PROCESSED") ?? 0,
        failed: (whMap.get("DEAD_LETTER") ?? 0) + (whMap.get("RETRY") ?? 0),
      },
      oldestPendingAt: oldestPendingWebhook?.createdAt.toISOString() ?? null,
      recentFailed: failedWebhooks.map((w) => ({
        id: w.id,
        provider: w.provider,
        eventType: w.eventType,
        attempts: w.attempts,
        lastErrorCode: w.lastErrorCode,
        createdAt: w.createdAt.toISOString(),
      })),
    },
  };
}

/**
 * Re-queues a DEAD_LETTER or RETRY encrypted MailOutbox record for immediate worker pickup.
 * Strictly requires ADMIN role + fresh MFA step-up session and writes an AuditLog entry.
 */
export async function retryFailedMailOutbox(
  admin: User,
  sessionToken: string | undefined,
  mailId: string,
) {
  requireRole(admin, "ADMIN");
  await requireFreshMfa(admin, sessionToken);

  return atomic(async (tx) => {
    const existing = await tx.mailOutbox.findUnique({
      where: { id: mailId },
      select: { id: true, status: true, purpose: true, attempts: true },
    });
    assert(existing, "MAIL_OUTBOX_NOT_FOUND", "This outbox email record could not be found.", 404);
    assert(
      existing.status === "DEAD_LETTER" || existing.status === "RETRY",
      "MAIL_OUTBOX_NOT_RETRYABLE",
      "Only failed outbox deliveries can be manually re-queued.",
      409,
    );

    const updated = await tx.mailOutbox.update({
      where: { id: existing.id },
      data: {
        status: "PENDING",
        nextAttemptAt: new Date(),
        lockedUntil: null,
        leaseToken: null,
        lastErrorCode: null,
      },
      select: { id: true, status: true, purpose: true, nextAttemptAt: true },
    });

    await tx.auditLog.create({
      data: {
        actorId: admin.id,
        action: "ADMIN_MAIL_OUTBOX_RETRIED",
        targetId: existing.id,
        details: { purpose: existing.purpose, previousAttempts: existing.attempts },
      },
    });

    return { retried: true, mail: updated };
  });
}
