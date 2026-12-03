import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { User } from "@prisma/client";
import sharp from "sharp";
import { z } from "zod";
import { db } from "./db";
import { assert } from "./errors";
import { isDevelopment } from "./environment";
import { detectVerifiedImageMime } from "./evidence";

export const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2 MB

const uploadAvatarSchema = z
  .object({
    mimeType: z.enum(["image/png", "image/jpeg", "image/webp"]),
    dataBase64: z.string().min(16).max(3_000_000),
  })
  .strict();

function avatarsRoot(): string {
  return resolve(process.cwd(), ".local", "avatars");
}

function isSafeAvatarKey(key: string | null | undefined): key is string {
  return typeof key === "string" && /^[a-zA-Z0-9-]+\.webp$/.test(key);
}

/** Public avatar URL when a creator has a persisted Sharp WebP avatar. */
export function userAvatarUrl(
  handle: string | null | undefined,
  avatarStorageKey: string | null | undefined,
): string | null {
  if (!handle || !isSafeAvatarKey(avatarStorageKey)) return null;
  const tag = avatarStorageKey.slice(0, 8);
  return `/api/avatars/${encodeURIComponent(handle)}?v=${encodeURIComponent(tag)}`;
}

/**
 * Validates image magic bytes, strips metadata, resizes to 256×256 WebP via Sharp,
 * and stores safely under .local/avatars/ (zero SVG/HTML/JS polyglots possible).
 */
export async function uploadUserAvatar(user: User, input: unknown) {
  const value = uploadAvatarSchema.parse(input);
  const rawBase64 = value.dataBase64.replace(/^data:[^;]+;base64,/, "");
  const bytes = Buffer.from(rawBase64, "base64");

  assert(
    bytes.length > 0 && bytes.length <= MAX_AVATAR_BYTES,
    "AVATAR_TOO_LARGE",
    "Profile avatar must be at most 2 MB.",
    413,
  );

  const detected = detectVerifiedImageMime(bytes);
  assert(
    detected && detected === value.mimeType,
    "INVALID_AVATAR_FORMAT",
    "Only verified PNG, JPEG, or WebP images are accepted for avatars.",
    400,
  );

  // Re-encode with Sharp to strip EXIF/metadata and normalize to 256x256 square WebP.
  let webpBytes: Buffer;
  try {
    webpBytes = await sharp(bytes, { failOn: "truncated", limitInputPixels: 25_000_000 })
      .rotate()
      .resize(256, 256, { fit: "cover", position: "centre" })
      .webp({ quality: 84 })
      .toBuffer();
  } catch {
    assert(
      false,
      "INVALID_AVATAR_FORMAT",
      "Only verified PNG, JPEG, or WebP images are accepted for avatars.",
      400,
    );
  }

  const fresh = await db.user.findUniqueOrThrow({
    where: { id: user.id },
    select: { id: true, handle: true, avatarStorageKey: true },
  });

  const newKey = `${randomUUID()}.webp`;
  const dir = avatarsRoot();
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, newKey), webpBytes);

  await db.user.update({
    where: { id: user.id },
    data: { avatarStorageKey: newKey },
  });

  if (isSafeAvatarKey(fresh.avatarStorageKey)) {
    await unlink(join(dir, fresh.avatarStorageKey)).catch(() => {});
  }

  return {
    avatarStorageKey: newKey,
    avatarUrl: userAvatarUrl(fresh.handle, newKey),
    sizeBytes: webpBytes.length,
  };
}

/** Removes the authenticated user's custom avatar cleanly. */
export async function deleteUserAvatar(user: User) {
  const fresh = await db.user.findUniqueOrThrow({
    where: { id: user.id },
    select: { id: true, avatarStorageKey: true },
  });
  await db.user.update({
    where: { id: user.id },
    data: { avatarStorageKey: null },
  });
  if (isSafeAvatarKey(fresh.avatarStorageKey)) {
    await unlink(join(avatarsRoot(), fresh.avatarStorageKey)).catch(() => {});
  }
  return { removed: true };
}

/** Public read of a creator's optimized WebP avatar with strong ETag. */
export async function readPublicAvatarByHandle(rawHandle: string) {
  const handle = rawHandle.replace(/^@/, "").trim().toLowerCase();
  if (!handle || handle.length > 40) return null;

  const creator = await db.user.findUnique({
    where: { handle },
    select: { avatarStorageKey: true, suspended: true, isDemo: true },
  });
  if (
    !creator ||
    creator.suspended ||
    (!isDevelopment() && creator.isDemo) ||
    !isSafeAvatarKey(creator.avatarStorageKey)
  ) {
    return null;
  }

  try {
    const bytes = await readFile(join(avatarsRoot(), creator.avatarStorageKey));
    const etag = `W/"av-${createHash("sha256").update(bytes).digest("hex").slice(0, 16)}"`;
    return { bytes, etag, mimeType: "image/webp" as const };
  } catch {
    return null;
  }
}

/** Reads an avatar as a base64 data URI for Satori PNG share cards if present. */
export async function readAvatarDataUriByKey(
  avatarStorageKey: string | null | undefined,
): Promise<string | null> {
  if (!isSafeAvatarKey(avatarStorageKey)) return null;
  try {
    const bytes = await readFile(join(avatarsRoot(), avatarStorageKey));
    // Convert WebP to PNG for Satori compatibility (Satori supports PNG/JPEG/SVG data URIs reliably)
    const pngBytes = await sharp(bytes).png().toBuffer();
    return `data:image/png;base64,${pngBytes.toString("base64")}`;
  } catch {
    return null;
  }
}
