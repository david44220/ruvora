import "dotenv/config";
import { db } from "../src/server/db";
import {
  verifyCanonicalPayloadEd25519,
  getPublicSigningKeyDocument,
} from "../src/server/security/ed25519";
import { canonicalizeJson } from "../src/lib/pass18";

/**
 * Operator CLI: `pnpm ledger:verify-chain`
 * Verifies:
 * 1. Exact double-entry zero-sum accounting across every LedgerTransaction (`SUM = 0`).
 * 2. Chained RFC-6962 `LedgerMerkleCheckpoint` sequence monotonicity, `previousRootHash`
 *    linkage, and Ed25519 signatures.
 * Emits zero-PII JSON report and exits 0 (valid) or 1 (integrity failure).
 */
async function main() {
  const [globalSum, perTxSums, checkpoints] = await Promise.all([
    db.ledgerEntry.aggregate({ _sum: { amountMinor: true }, _count: { _all: true } }),
    db.ledgerEntry.groupBy({
      by: ["transactionId"],
      _sum: { amountMinor: true },
    }),
    db.ledgerMerkleCheckpoint.findMany({
      orderBy: { sequence: "asc" },
    }),
  ]);

  const netSumMinor = globalSum._sum.amountMinor ?? 0n;
  const unbalancedTransactions = perTxSums.filter((t) => (t._sum.amountMinor ?? 0n) !== 0n).length;
  const ledgerBalanced = netSumMinor === 0n && unbalancedTransactions === 0;

  const signingKey = getPublicSigningKeyDocument();
  let chainValid = true;
  let chainError: string | null = null;
  let prevRoot: string | null = null;
  let prevSeq = 0;
  let prevEntryCount = 0;

  for (const cp of checkpoints) {
    if (cp.sequence <= prevSeq) {
      chainValid = false;
      chainError = `Non-monotonic checkpoint sequence at #${cp.sequence}`;
      break;
    }
    if (cp.entryCount < prevEntryCount) {
      chainValid = false;
      chainError = `Rollback entryCount at checkpoint #${cp.sequence}`;
      break;
    }
    if (prevRoot !== null && cp.previousRootHash !== prevRoot) {
      chainValid = false;
      chainError = `Broken previousRootHash link at checkpoint #${cp.sequence}`;
      break;
    }
    const payload = {
      sequence: cp.sequence,
      entryCount: cp.entryCount,
      lastEntryId: cp.lastEntryId,
      rootHash: cp.rootHash,
      previousRootHash: cp.previousRootHash,
      createdAt: cp.createdAt.toISOString(),
      ledgerZeroSumVerified: true,
      algorithm: "RFC6962-SHA256" as const,
    };
    const sigOk = verifyCanonicalPayloadEd25519(
      canonicalizeJson(payload),
      {
        algorithm: "Ed25519",
        keyId: cp.ed25519KeyId,
        publicKeySpkiBase64: signingKey.publicKeySpkiBase64,
        signatureBase64Url: cp.signatureEd25519,
      },
      true,
    );
    if (!sigOk) {
      chainValid = false;
      chainError = `Invalid Ed25519 signature on checkpoint #${cp.sequence}`;
      break;
    }
    prevSeq = cp.sequence;
    prevEntryCount = cp.entryCount;
    prevRoot = cp.rootHash;
  }

  const passed = ledgerBalanced && chainValid;
  const report = {
    schema: "ruvora.ledger_chain_verification.v1",
    verifiedAt: new Date().toISOString(),
    zeroPiiGuarantee: true,
    passed,
    ledger: {
      balanced: ledgerBalanced,
      netSumMinor: netSumMinor.toString(),
      transactionsCount: perTxSums.length,
      entriesCount: globalSum._count._all,
      unbalancedTransactions,
    },
    merkleCheckpoints: {
      count: checkpoints.length,
      latestSequence: checkpoints.at(-1)?.sequence ?? 0,
      latestRootHash: checkpoints.at(-1)?.rootHash ?? null,
      chainValid,
      chainError,
    },
    signingKeyFingerprintSha256: signingKey.publicKeyFingerprintSha256,
  };

  console.log(JSON.stringify(report, null, 2));
  await db.$disconnect();
  process.exit(passed ? 0 : 1);
}

main().catch(async (err) => {
  console.error(err);
  await db.$disconnect();
  process.exit(1);
});
