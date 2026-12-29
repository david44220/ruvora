import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { inspectVerifiableJsonArtifact } from "../src/lib/pass18";
import { verifyEd25519SignatureWebCrypto } from "../src/lib/pass21";
import { verifyMerkleInclusionProofWebCrypto } from "../src/lib/pass22";
import { verifyMerkleSumProofWebCrypto } from "../src/lib/pass23";
import {
  computeSpkiFingerprintSha256WebCrypto,
  normalizeKeyPinFingerprint,
  verifyAuditChainProofWebCrypto,
} from "../src/lib/pass26";

/**
 * Operator CLI: `pnpm ledger:verify-receipt <artifact.json> [--pin <64-hex-spki-sha256>]`
 * Verifies any of Ruvora's 18 cryptographic artifact schemas 100% offline:
 * canonical SHA-256, detached Ed25519 signature, optional SHA-256 key pinning,
 * zero-sum/reserve invariants, RFC-6962 Merkle proof, PoL Merkle-Sum, and Audit Chain Proof.
 */
async function main() {
  const args = process.argv.slice(2);
  const filePath = args.find((a) => !a.startsWith("--"));
  const pinIdx = args.indexOf("--pin");
  const expectedPinRaw = pinIdx >= 0 ? args[pinIdx + 1] : null;
  const expectedPin = expectedPinRaw ? normalizeKeyPinFingerprint(expectedPinRaw) : null;

  if (!filePath) {
    console.error(
      "Usage: pnpm ledger:verify-receipt <path/to/artifact.json> [--pin <64-hex-spki-sha256>]",
    );
    process.exit(2);
  }
  if (expectedPinRaw && !expectedPin) {
    console.error("Invalid --pin value: expected a 64-character hexadecimal SHA-256 fingerprint.");
    process.exit(2);
  }

  const rawText = await readFile(filePath, "utf8");
  const inspected = inspectVerifiableJsonArtifact(rawText);
  const computedSha256 = inspected.canonicalTextToHash
    ? createHash("sha256").update(inspected.canonicalTextToHash, "utf8").digest("hex")
    : createHash("sha256").update(rawText, "utf8").digest("hex");

  const shaMatches = inspected.embeddedSha256
    ? computedSha256 === inspected.embeddedSha256
    : inspected.kind !== "RAW_BYTES";

  let ed25519Status: string = "ABSENT";
  let keyFingerprintSha256: string | null = null;
  let pinMatched: boolean | null = null;

  if (inspected.ed25519Signature && inspected.canonicalTextToHash) {
    const res = await verifyEd25519SignatureWebCrypto(
      inspected.canonicalTextToHash,
      inspected.ed25519Signature,
    );
    ed25519Status = res.status;
    keyFingerprintSha256 = await computeSpkiFingerprintSha256WebCrypto(
      inspected.ed25519Signature.publicKeySpkiBase64,
    );
    if (expectedPin) {
      pinMatched = keyFingerprintSha256 === expectedPin;
    }
  } else if (expectedPin) {
    pinMatched = false;
  }

  let merkleValid: boolean | null = null;
  if (inspected.merkleProof) {
    const m = await verifyMerkleInclusionProofWebCrypto({
      leafCanonical: inspected.merkleProof.leafCanonical,
      rootHash: inspected.merkleProof.rootHash,
      steps: inspected.merkleProof.steps,
    });
    merkleValid = m.valid;
  }

  let merkleSumValid: boolean | null = null;
  if (inspected.merkleSumProof) {
    const pol = await verifyMerkleSumProofWebCrypto({
      accountCommitment: inspected.merkleSumProof.accountCommitment,
      leafBalanceMinor: inspected.merkleSumProof.leafBalanceMinor,
      expectedLeafHash: inspected.merkleSumProof.expectedLeafHash,
      expectedRootHash: inspected.merkleSumProof.rootHash,
      expectedTotalLiabilitiesMinor: inspected.merkleSumProof.totalLiabilitiesMinor,
      steps: inspected.merkleSumProof.steps,
    });
    merkleSumValid = pol.valid;
  }

  let auditChainValid: boolean | null = null;
  if (inspected.auditChainProof) {
    const parsedObj = JSON.parse(rawText) as {
      payload: Parameters<typeof verifyAuditChainProofWebCrypto>[0];
    };
    const ac = await verifyAuditChainProofWebCrypto(parsedObj.payload);
    auditChainValid = ac.valid;
  }

  const passed =
    inspected.kind !== "RAW_BYTES" &&
    shaMatches &&
    (ed25519Status === "VERIFIED" || ed25519Status === "ABSENT") &&
    (pinMatched === null || pinMatched === true) &&
    (inspected.zeroSumVerified === null || inspected.zeroSumVerified === true) &&
    (inspected.reserveConservedVerified === undefined ||
      inspected.reserveConservedVerified === null ||
      inspected.reserveConservedVerified === true) &&
    (merkleValid === null || merkleValid === true) &&
    (merkleSumValid === null || merkleSumValid === true) &&
    (auditChainValid === null || auditChainValid === true);

  console.log(
    JSON.stringify(
      {
        passed,
        kind: inspected.kind,
        summaryLabel: inspected.summaryLabel,
        computedSha256,
        embeddedSha256: inspected.embeddedSha256,
        shaMatches,
        ed25519Status,
        keyFingerprintSha256,
        pinMatched,
        zeroSumVerified: inspected.zeroSumVerified,
        merkleValid,
        merkleSumValid,
        auditChainValid,
      },
      null,
      2,
    ),
  );
  process.exit(passed ? 0 : 1);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
