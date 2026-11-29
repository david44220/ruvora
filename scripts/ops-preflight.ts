import "dotenv/config";
import { evaluatePreflightChecks, type PreflightCheck } from "../src/lib/preflight";
import { db } from "../src/server/db";

/**
 * Ruvora Production Pre-Flight CLI (`pnpm ops:preflight`).
 * Validates environment posture, encryption key strength, provider isolation,
 * database connectivity, applied Prisma migrations, and live zero-sum ledger balance
 * without ever printing secret values.
 */
async function main() {
  const args = new Set(process.argv.slice(2));
  const jsonOutput = args.has("--json");
  const forceStrict = args.has("--strict") || args.has("--mode=production");
  const skipDb = args.has("--skip-db");

  const report = evaluatePreflightChecks(process.env, { forceStrict });
  const dbChecks: PreflightCheck[] = [];

  if (!skipDb) {
    try {
      const started = Date.now();
      const [migRows, ledgerRows] = await Promise.all([
        db.$queryRaw<[{ count: bigint }]>`
          SELECT COUNT(*)::bigint AS count
          FROM "_prisma_migrations"
          WHERE "finished_at" IS NOT NULL AND "rolled_back_at" IS NULL
        `,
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
      ]);
      const latencyMs = Date.now() - started;
      const migrations = Number(migRows[0]?.count ?? 0n);
      const netSum = ledgerRows[0]?.net_sum ?? 0n;
      const txCount = Number(ledgerRows[0]?.tx_count ?? 0n);
      const unbalanced = Number(ledgerRows[0]?.unbalanced ?? 0n);

      dbChecks.push({
        id: "database_connectivity",
        status: migrations >= 15 ? "PASS" : "WARN",
        message: `PostgreSQL connected (${latencyMs}ms), ${migrations} migrations applied.`,
      });
      dbChecks.push({
        id: "ledger_zero_sum",
        status: netSum === 0n && unbalanced === 0 ? "PASS" : "FAIL",
        message:
          netSum === 0n && unbalanced === 0
            ? `Ledger balanced (netSum=0, transactions=${txCount}, unbalanced=0).`
            : `Ledger imbalance detected (netSum=${netSum.toString()}, unbalanced=${unbalanced}).`,
      });
    } catch (error) {
      dbChecks.push({
        id: "database_connectivity",
        status: "FAIL",
        message: `Database connectivity check failed: ${error instanceof Error ? error.message : "unknown error"}`,
      });
    } finally {
      await db.$disconnect();
    }
  }

  const allChecks = [...report.checks, ...dbChecks];
  const ok = !allChecks.some((c) => c.status === "FAIL");
  const fullReport = {
    ok,
    environment: report.environment,
    strictMode: report.strictMode,
    checks: allChecks,
  };

  if (jsonOutput) {
    console.log(JSON.stringify(fullReport, null, 2));
  } else {
    console.log(
      `Ruvora Pre-Flight Check [env=${fullReport.environment}, strict=${fullReport.strictMode}]`,
    );
    for (const c of allChecks) {
      const icon = c.status === "PASS" ? "PASS" : c.status === "WARN" ? "WARN" : "FAIL";
      console.log(`  [${icon}] ${c.id}: ${c.message}`);
    }
    console.log(`Result: ${ok ? "PASS" : "FAIL"}`);
  }

  process.exit(ok ? 0 : 1);
}

main().catch((error) => {
  console.error("Preflight check aborted:", error instanceof Error ? error.message : error);
  process.exit(1);
});
