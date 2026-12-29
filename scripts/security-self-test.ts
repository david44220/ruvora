import "dotenv/config";
import { sealSecret, openSecret } from "../src/server/security/crypto";
import {
  getPublicSigningKeyDocument,
  publicKeyFingerprintSha256,
  signCanonicalPayload,
  verifyCanonicalPayloadEd25519,
} from "../src/server/security/ed25519";
import { safeUrl } from "../src/server/validation";
import { detectMixedScriptIdnHomoglyph, detectPayoutLookalike } from "../src/lib/pass25";
import {
  computeSpkiFingerprintSha256WebCrypto,
  etagMatchesIfNoneMatch,
  formatRfc9530ContentDigestSha256,
  formatStrongHexEtag,
} from "../src/lib/pass26";

interface SelfTestCheck {
  id: string;
  passed: boolean;
  detail: string;
}

/**
 * Operator CLI: `pnpm security:self-test`
 * Runs 6 zero-DB, zero-PII cryptographic & Zero-Trust defense self-tests
 * (AES-256-GCM tamper + AAD rejection, Ed25519 sign/verify + SPKI fingerprint parity,
 * RFC 3492 IDN homoglyph detection, Anti-SSRF IPv4/IPv6-hex blocking,
 * RFC 9530 Content-Digest/ETag, and First-Pay Lookalike NFKC/Levenshtein).
 */
async function main() {
  const checks: SelfTestCheck[] = [];

  // 1. AES-256-GCM round-trip + ciphertext tamper + AAD context mismatch rejection
  try {
    const sample = "ruvora-zero-trust-self-test-payload";
    const ctx = "ruvora:self-test:v1";
    const cipher = sealSecret(sample, ctx);
    const plain = openSecret(cipher, ctx);
    let tamperRejected = false;
    try {
      const flipped = `${cipher.slice(0, -2)}${cipher.endsWith("AA") ? "BB" : "AA"}`;
      openSecret(flipped, ctx);
    } catch {
      tamperRejected = true;
    }
    let aadMismatchRejected = false;
    try {
      openSecret(cipher, "ruvora:wrong-context:v1");
    } catch {
      aadMismatchRejected = true;
    }
    const ok = plain === sample && tamperRejected && aadMismatchRejected;
    checks.push({
      id: "aes_256_gcm_roundtrip_and_tamper",
      passed: ok,
      detail: ok
        ? "Authenticated encryption, ciphertext tamper & AAD binding passed"
        : "AES-256-GCM check failed",
    });
  } catch (err) {
    checks.push({
      id: "aes_256_gcm_roundtrip_and_tamper",
      passed: false,
      detail: err instanceof Error ? err.message : "AES check threw",
    });
  }

  // 2. Ed25519 sign/verify + tamper rejection + WebCrypto SHA-256 SPKI fingerprint parity
  try {
    const canonical = '{"probe":"ruvora-self-test","v":1}';
    const sig = signCanonicalPayload(canonical);
    const valid = verifyCanonicalPayloadEd25519(canonical, sig, true);
    const tamperedRejected = !verifyCanonicalPayloadEd25519(`${canonical} `, sig, true);
    const doc = getPublicSigningKeyDocument();
    const webCryptoFp = await computeSpkiFingerprintSha256WebCrypto(doc.publicKeySpkiBase64);
    const fpMatch =
      doc.publicKeyFingerprintSha256 === publicKeyFingerprintSha256() &&
      webCryptoFp === doc.publicKeyFingerprintSha256 &&
      sig.publicKeyFingerprintSha256 === doc.publicKeyFingerprintSha256;
    const ok = valid && tamperedRejected && fpMatch;
    checks.push({
      id: "ed25519_sign_verify_and_key_pinning",
      passed: ok,
      detail: ok
        ? `Ed25519 ${doc.keyId} fp=${doc.publicKeyFingerprintSha256.slice(0, 16)}... verified`
        : "Ed25519 or SPKI fingerprint parity failed",
    });
  } catch (err) {
    checks.push({
      id: "ed25519_sign_verify_and_key_pinning",
      passed: false,
      detail: err instanceof Error ? err.message : "Ed25519 check threw",
    });
  }

  // 3. RFC 3492 Punycode mixed-script IDN homoglyph detection
  {
    const spoof = detectMixedScriptIdnHomoglyph("p\u0430ypal.example");
    const punySpoof = detectMixedScriptIdnHomoglyph("xn--pypal-4ve.example");
    const clean = detectMixedScriptIdnHomoglyph("ruvora.com");
    const ok = spoof.suspicious && punySpoof.suspicious && !clean.suspicious;
    checks.push({
      id: "idn_mixed_script_homoglyph_rfc3492",
      passed: ok,
      detail: ok
        ? "Cyrillic/Latin spoof & Punycode blocked; clean ASCII allowed"
        : "IDN homoglyph check failed",
    });
  }

  // 4. Anti-SSRF IPv4 / IPv6 / IPv4-mapped hex blocking
  {
    const ssrfTargets = [
      "http://127.0.0.1/admin",
      "https://169.254.169.254/latest/meta-data/",
      "https://[::ffff:7f00:1]/internal",
      "https://[::ffff:a9fe:a9fe]/metadata",
    ];
    const allBlocked = ssrfTargets.every((url) => !safeUrl.safeParse(url).success);
    const publicAllowed = safeUrl.safeParse("https://ruvora.example/campaign").success;
    const ok = allBlocked && publicAllowed;
    checks.push({
      id: "anti_ssrf_ipv4_ipv6_mapped_guard",
      passed: ok,
      detail: ok ? "All 4 SSRF targets rejected fail-closed" : "Anti-SSRF check failed",
    });
  }

  // 5. RFC 9530 Content-Digest + Strong 64-Hex ETag matching
  {
    const sha = "a".repeat(64);
    const cd = formatRfc9530ContentDigestSha256(sha);
    const etag = formatStrongHexEtag(sha);
    const ok =
      cd.startsWith("sha-256=:") &&
      cd.endsWith(":") &&
      etag === `"${sha}"` &&
      etagMatchesIfNoneMatch(etag, etag) &&
      etagMatchesIfNoneMatch(`W/${etag}`, etag) &&
      !etagMatchesIfNoneMatch(`"${"b".repeat(64)}"`, etag);
    checks.push({
      id: "rfc9530_content_digest_and_strong_etag",
      passed: ok,
      detail: ok ? "Content-Digest & ETag 304 matching verified" : "RFC 9530 check failed",
    });
  }

  // 6. First-Pay Lookalike NFKC + Levenshtein <= 2 detection
  {
    const saved = [
      {
        id: "dest1",
        label: "Primary",
        accountMask: "••••1234",
        plaintextAccount: "FR7630004000031234567891234",
      },
    ];
    const match = detectPayoutLookalike("FR7630004000031234567891235", saved);
    const far = detectPayoutLookalike("DE89370400440532013000", saved);
    const ok = Boolean(match.isLookalike && match.distance === 1 && !far.isLookalike);
    checks.push({
      id: "first_pay_lookalike_nfkc_levenshtein",
      passed: ok,
      detail: ok ? "1-char IBAN spoof flagged; distinct IBAN clean" : "Lookalike check failed",
    });
  }

  const passed = checks.every((c) => c.passed);
  const report = {
    schema: "ruvora.security_self_test.v1",
    generatedAt: new Date().toISOString(),
    zeroPiiGuarantee: true,
    passed,
    passedCount: checks.filter((c) => c.passed).length,
    totalCount: checks.length,
    checks,
  };

  console.log(JSON.stringify(report, null, 2));
  process.exit(passed ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
