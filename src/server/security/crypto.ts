import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { AppError, assert } from "../errors";
export const secretDigest = (value: string | Buffer) =>
  createHash("sha256").update(value).digest("hex");
export const randomToken = () => randomBytes(32).toString("base64url");
export function validateEncryptionKey() {
  const raw = process.env.SECURITY_ENCRYPTION_KEY ?? "";
  const key = Buffer.from(raw, "base64");
  assert(
    key.length === 32 && key.toString("base64") === raw,
    "SECURITY_KEY_REQUIRED",
    "Configure a 32-byte base64 security encryption key.",
    503,
  );
  return key;
}

/**
 * Optional zero-downtime rotation keys (comma-separated 32-byte base64 keys).
 * Used strictly as decryption fallbacks in `openSecret`; `sealSecret` always uses the active key.
 */
export function validatePreviousEncryptionKeys(): Buffer[] {
  const rawList = (process.env.SECURITY_PREVIOUS_ENCRYPTION_KEYS ?? "").trim();
  if (!rawList) return [];
  const entries = rawList
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  assert(
    entries.length <= 5,
    "SECURITY_KEY_INVALID",
    "At most 5 previous security encryption keys may be configured.",
    503,
  );
  return entries.map((raw) => {
    const key = Buffer.from(raw, "base64");
    assert(
      key.length === 32 && key.toString("base64") === raw,
      "SECURITY_KEY_INVALID",
      "Each SECURITY_PREVIOUS_ENCRYPTION_KEYS entry must be a 32-byte base64 key.",
      503,
    );
    return key;
  });
}

/** AES-256-GCM authenticates both ciphertext and its record/purpose binding. */
export function sealSecret(plaintext: string, context: string): string {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", validateEncryptionKey(), iv);
  cipher.setAAD(Buffer.from(context));
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return [
    "v1",
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    ciphertext.toString("base64url"),
  ].join(".");
}
export function openSecret(box: string, context: string): string {
  const [version, iv, tag, ciphertext, extra] = box.split(".");
  assert(
    version === "v1" && iv && tag && ciphertext && !extra,
    "INVALID_SECRET_BOX",
    "Encrypted security data is invalid.",
    503,
  );
  const candidateKeys = [validateEncryptionKey(), ...validatePreviousEncryptionKeys()];
  const ivBuf = Buffer.from(iv, "base64url");
  const tagBuf = Buffer.from(tag, "base64url");
  const cipherBuf = Buffer.from(ciphertext, "base64url");
  const aadBuf = Buffer.from(context);

  for (const key of candidateKeys) {
    try {
      const decipher = createDecipheriv("aes-256-gcm", key, ivBuf);
      decipher.setAAD(aadBuf);
      decipher.setAuthTag(tagBuf);
      return Buffer.concat([decipher.update(cipherBuf), decipher.final()]).toString("utf8");
    } catch {
      // Try next rotation key
    }
  }
  throw new AppError(
    "INVALID_SECRET_BOX",
    "Encrypted security data could not be authenticated.",
    503,
  );
}
export function equalSecret(a: string, b: string) {
  const left = Buffer.from(a),
    right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
