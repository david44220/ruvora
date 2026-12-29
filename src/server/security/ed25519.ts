import {
  createHash,
  createHmac,
  createPrivateKey,
  createPublicKey,
  sign as cryptoSign,
  verify as cryptoVerify,
  type KeyObject,
} from "node:crypto";
import { assert } from "../errors";
import { validateEncryptionKey } from "./crypto";
import type { Ed25519SignatureBlock, PublicSigningKeyDocument } from "../../lib/pass21";

// RFC 8410 ASN.1 DER prefix for a 32-byte Ed25519 PKCS#8 PrivateKeyInfo
const ED25519_PKCS8_PREFIX = Buffer.from("302e020100300506032b657004220420", "hex");

let cachedKeyMaterial: {
  sourceFingerprint: string;
  privateKey: KeyObject;
  publicKey: KeyObject;
  publicKeySpkiBase64: string;
  publicKeyFingerprintSha256: string;
  publicKeyPem: string;
  keyId: string;
} | null = null;

/**
 * Validates optional `SECURITY_ED25519_PRIVATE_KEY` (PKCS#8 PEM, supports literal `\n`).
 * Fails closed with 503 if configured with a non-Ed25519 or malformed PEM.
 */
export function validateOptionalEd25519SigningKey(): KeyObject | null {
  const raw = (process.env.SECURITY_ED25519_PRIVATE_KEY ?? "").trim();
  if (!raw) return null;
  const normalizedPem = raw.replace(/\\n/g, "\n");
  try {
    const key = createPrivateKey({ key: normalizedPem, format: "pem" });
    assert(
      key.asymmetricKeyType === "ed25519",
      "SECURITY_SIGNING_KEY_INVALID",
      "SECURITY_ED25519_PRIVATE_KEY must be a valid Ed25519 PKCS#8 private key.",
      503,
    );
    return key;
  } catch (err) {
    if (err instanceof Error && err.name === "AppError") throw err;
    assert(
      false,
      "SECURITY_SIGNING_KEY_INVALID",
      "SECURITY_ED25519_PRIVATE_KEY could not be parsed as an Ed25519 private key.",
      503,
    );
  }
}

function resolveSigningKeyMaterial() {
  const envPem = (process.env.SECURITY_ED25519_PRIVATE_KEY ?? "").trim();
  const encKeyRaw = process.env.SECURITY_ENCRYPTION_KEY ?? "";
  const sourceFingerprint = createHash("sha256")
    .update(envPem ? `pem:${envPem}` : `derived:${encKeyRaw}`)
    .digest("hex");

  if (cachedKeyMaterial && cachedKeyMaterial.sourceFingerprint === sourceFingerprint) {
    return cachedKeyMaterial;
  }

  let privateKey = validateOptionalEd25519SigningKey();
  if (!privateKey) {
    // Domain-separated deterministic Ed25519 seed derived from SECURITY_ENCRYPTION_KEY
    // (never exposes or reuses SECURITY_ENCRYPTION_KEY directly).
    const master = validateEncryptionKey();
    const seed = createHmac("sha256", master).update("ruvora:ed25519:artifact-signing:v1").digest();
    const pkcs8Der = Buffer.concat([ED25519_PKCS8_PREFIX, seed]);
    privateKey = createPrivateKey({ key: pkcs8Der, format: "der", type: "pkcs8" });
  }

  const publicKey = createPublicKey(privateKey);
  const spkiDer = publicKey.export({ format: "der", type: "spki" });
  const publicKeySpkiBase64 = Buffer.from(spkiDer).toString("base64");
  const publicKeyPem = String(publicKey.export({ format: "pem", type: "spki" }));
  const publicKeyFingerprintSha256 = createHash("sha256").update(spkiDer).digest("hex");
  const keyId = `ruv-ed25519-${publicKeyFingerprintSha256.slice(0, 16)}`;

  cachedKeyMaterial = {
    sourceFingerprint,
    privateKey,
    publicKey,
    publicKeySpkiBase64,
    publicKeyFingerprintSha256,
    publicKeyPem,
    keyId,
  };
  return cachedKeyMaterial;
}

/**
 * Returns the exact 64-hex SHA-256 fingerprint of the active Ed25519 SPKI DER public key
 * for cryptographic key pinning.
 */
export function publicKeyFingerprintSha256(): string {
  return resolveSigningKeyMaterial().publicKeyFingerprintSha256;
}

/**
 * Produces a detached Ed25519 cryptographic signature over the exact canonical JSON UTF-8 bytes.
 */
export function signCanonicalPayload(canonicalJson: string): Ed25519SignatureBlock {
  const mat = resolveSigningKeyMaterial();
  const sig = cryptoSign(null, Buffer.from(canonicalJson, "utf8"), mat.privateKey);
  return {
    algorithm: "Ed25519",
    keyId: mat.keyId,
    publicKeySpkiBase64: mat.publicKeySpkiBase64,
    publicKeyFingerprintSha256: mat.publicKeyFingerprintSha256,
    signatureBase64Url: sig.toString("base64url"),
  };
}

/**
 * Verifies a detached Ed25519 signature server-side (Node crypto).
 */
export function verifyCanonicalPayloadEd25519(
  canonicalJson: string,
  block: Ed25519SignatureBlock,
  useActiveServerKey = true,
): boolean {
  try {
    const pubKey = useActiveServerKey
      ? resolveSigningKeyMaterial().publicKey
      : createPublicKey({
          key: Buffer.from(block.publicKeySpkiBase64, "base64"),
          format: "der",
          type: "spki",
        });
    return cryptoVerify(
      null,
      Buffer.from(canonicalJson, "utf8"),
      pubKey,
      Buffer.from(block.signatureBase64Url, "base64url"),
    );
  } catch {
    return false;
  }
}

/**
 * Public zero-secret Ed25519 signing key document served at `/.well-known/ruvora-signing-key.json`.
 */
export function getPublicSigningKeyDocument(): PublicSigningKeyDocument {
  const mat = resolveSigningKeyMaterial();
  return {
    schema: "ruvora.signing_key.v1",
    algorithm: "Ed25519",
    keyId: mat.keyId,
    publicKeySpkiBase64: mat.publicKeySpkiBase64,
    publicKeyFingerprintSha256: mat.publicKeyFingerprintSha256,
    publicKeyPem: mat.publicKeyPem,
    wellKnownPath: "/.well-known/ruvora-signing-key.json",
    verificationTarget: "/economy#sha256-verifier",
    generatedAt: new Date().toISOString(),
  };
}
