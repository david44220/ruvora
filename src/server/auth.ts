import { createHash, randomBytes, randomUUID } from "node:crypto";
import { cookies, headers } from "next/headers";
import { Role, type User } from "@prisma/client";
import { z } from "zod";
import { atomic, db, type Tx } from "./db";
import { AppError, assert } from "./errors";
import {
  assertPasswordNotCompromised,
  hashPassword,
  passwordNeedsRehash,
  verifyPassword,
} from "./security/password";
import { appOrigin, isDevelopment } from "./environment";
import { userAvatarUrl } from "./avatars";
import { notifyUser } from "./notifications";
import { normalizePartnershipAvailability } from "../lib/pass18";
import {
  assertPasswordNotRecentlyUsed,
  enforceSessionConcurrencyFifo,
  recordPasswordHistory,
  userAgentDigest,
} from "./security/pass22-primitives";
import {
  createDeviceStepUpChallengeTx,
  deriveDeviceFingerprint,
  issueEmergencyActionTokenTx,
  queueEncryptedSecurityMailLeafTx,
} from "./security/pass23-primitives";
import { isSessionIdleExpired, SESSION_TOUCH_THROTTLE_MS } from "./security/pass24-primitives";
import { checkMemberIpAllowedForLogin } from "./security/pass25-primitives";
export const sessionCookieName = () =>
  !isDevelopment() ? "__Host-ruvora_session" : "ruvora_session";
export const SESSION_COOKIE = sessionCookieName();
export const tokenDigest = (token: string) => createHash("sha256").update(token).digest("hex");
/** Extracts a normalized client network key for hashed rate-limit buckets only (never persisted raw). */
export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  const candidate = forwarded?.split(",")[0]?.trim() || request.headers.get("x-real-ip")?.trim();
  if (candidate && /^[0-9a-fA-F:.,]{2,64}$/.test(candidate)) return candidate;
  return "loopback";
}
const credentials = z.object({
  email: z
    .email()
    .max(254)
    .transform((v) => v.toLowerCase().trim()),
  password: z.string().min(12).max(128),
});
const registration = credentials
  .extend({
    displayName: z.string().trim().min(2).max(60),
    role: z.enum(["USER", "CREATOR", "ADVERTISER"]).default("USER"),
    locale: z.enum(["en", "fr"]).default("en"),
  })
  .strict();
export function publicUser(user: User) {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    handle: user.handle,
    roles: user.roles,
    locale: user.locale,
    onboarded: user.onboarded,
    country: user.country,
    city: user.city,
    preferredLanguages: user.preferredLanguages,
    autoMonetize: user.autoMonetize,
    directoryOptIn: user.directoryOptIn,
    leaderboardOptIn: user.leaderboardOptIn,
    audienceCaptureEnabled: user.audienceCaptureEnabled,
    audienceCapturePrompt: user.audienceCapturePrompt,
    avatarUrl: userAvatarUrl(user.handle, user.avatarStorageKey),
    brandInquiriesEnabled: user.brandInquiriesEnabled,
    spotlightBanner: user.spotlightBanner,
    serviceOffers: user.serviceOffers,
    partnershipAvailability: normalizePartnershipAvailability(user.partnershipAvailability),
    notificationPrefs: user.notificationPrefs,
    kycStatus: user.kycStatus,
    billingEntityName: user.billingEntityName,
    vatNumber: user.vatNumber,
    profileTheme: user.profileTheme,
    bio: user.bio,
    category: user.category,
    socialLinks: user.socialLinks,
    customLinks: user.customLinks,
    followers: user.followers,
    audienceStatus: user.audienceStatus,
    audienceVerifyCode: user.audienceVerifyCode,
    audienceVerifiedAt: user.audienceVerifiedAt,
    audienceVerifiedPlatform: user.audienceVerifiedPlatform,
    audienceVerifiedSource: user.audienceVerifiedSource,
    economicHold: user.economicHold,
    isDemo: user.isDemo,
    profileModules: user.profileModules,
    emailVerifiedAt: user.emailVerifiedAt,
    mfaEnabledAt: user.mfaEnabledAt,
    emailVerified: Boolean(user.emailVerifiedAt),
    mfaEnabled: Boolean(user.mfaEnabledAt),
  };
}
export async function limitRate(scope: string, identifier: string, limit = 10, seconds = 900) {
  const window = Math.floor(Date.now() / (seconds * 1000));
  const key = tokenDigest(scope + ":" + identifier + ":" + window);
  const record = await db.rateLimit.upsert({
    where: { key },
    create: { key, count: 1, windowEnd: new Date((window + 1) * seconds * 1000) },
    update: { count: { increment: 1 } },
  });
  assert(record.count <= limit, "RATE_LIMITED", "Too many attempts. Please try again later.", 429);
}
export async function pruneExpiredRateLimits() {
  return db.rateLimit.deleteMany({ where: { windowEnd: { lt: new Date() } } });
}
export async function createSession(
  tx: Tx,
  userId: string,
  options?: { userAgent?: string | null; maxConcurrentSessions?: number | null },
) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + 7 * 86400_000);
  const id = randomUUID();
  await tx.session.create({
    data: {
      id,
      tokenHash: tokenDigest(token),
      userId,
      expiresAt,
      authenticatedAt: new Date(),
      userAgentHash: userAgentDigest(options?.userAgent),
    },
  });
  await enforceSessionConcurrencyFifo(tx, userId, options?.maxConcurrentSessions, id);
  return { token, expiresAt };
}
export async function register(input: unknown, ip?: string, userAgent?: string | null) {
  // Referral identity is bound separately from server-issued opaque attribution.
  const value = registration.parse(input);
  if (ip) await limitRate("register-ip", ip, 20, 900);
  await limitRate("register", value.email, 5);
  assertPasswordNotCompromised(value.password, value.email);
  const passwordHash = await hashPassword(value.password);
  return atomic(async (tx) => {
    assert(
      !(await tx.user.findUnique({ where: { email: value.email } })),
      "EMAIL_EXISTS",
      "An account already uses this email.",
      409,
    );
    const user = await tx.user.create({
      data: {
        email: value.email,
        passwordHash,
        displayName: value.displayName,
        roles: value.role === "USER" ? [Role.USER] : [Role.USER, value.role],
        locale: value.locale,
      },
    });
    await recordPasswordHistory(tx, user.id, value.password);
    await tx.auditLog.create({
      data: { actorId: user.id, action: "ACCOUNT_REGISTERED", targetId: user.id, details: {} },
    });
    return {
      user: publicUser(user),
      session: await createSession(tx, user.id, {
        userAgent,
        maxConcurrentSessions: user.maxConcurrentSessions,
      }),
    };
  });
}
export async function loginInteractive(input: unknown, ip?: string, userAgent?: string | null) {
  const value = credentials.strict().parse(input);
  if (ip) await limitRate("login-ip", ip, 40, 900);
  await limitRate("login", value.email);
  const user = await db.user.findUnique({ where: { email: value.email } });
  const valid = await verifyPassword(
    value.password,
    user?.passwordHash ?? "scrypt2$32768$8$1$" + "0".repeat(32) + "$" + "0".repeat(128),
  );
  if (!user || !valid || user.suspended || (!isDevelopment() && user.isDemo)) {
    const emailTargetDigest = tokenDigest(value.email);
    await db.auditLog.create({
      data: { action: "LOGIN_REJECTED", targetId: emailTargetDigest, details: {} },
    });
    if (user && !user.suspended && (isDevelopment() || !user.isDemo)) {
      const windowStart = new Date(Date.now() - 15 * 60_000);
      const recentFailures = await db.auditLog.count({
        where: {
          action: "LOGIN_REJECTED",
          targetId: emailTargetDigest,
          createdAt: { gte: windowStart },
        },
      });
      if (recentFailures >= 5) {
        const existingBurst = await db.riskEvent.findFirst({
          where: {
            userId: user.id,
            kind: "LOGIN_BRUTE_FORCE_BURST",
            createdAt: { gte: windowStart },
          },
          select: { id: true },
        });
        if (!existingBurst) {
          await atomic(async (tx) => {
            await tx.riskEvent.create({
              data: {
                userId: user.id,
                kind: "LOGIN_BRUTE_FORCE_BURST",
                detail: `${recentFailures} failed login attempts in 15m`,
              },
            });
            await tx.auditLog.create({
              data: {
                actorId: user.id,
                action: "LOGIN_BRUTE_FORCE_BURST",
                targetId: user.id,
                details: { failedAttempts15m: recentFailures, windowMinutes: 15 },
              },
            });
            await notifyUser(tx, {
              userId: user.id,
              kind: "SECURITY",
              titleKey: "notifLoginBruteForceBurst",
              bodyParams: { count: String(recentFailures) },
              href: "/app/security",
            });
            const emergency = await issueEmergencyActionTokenTx(
              tx,
              user.id,
              "LOGIN_BRUTE_FORCE_BURST",
            );
            await queueEncryptedSecurityMailLeafTx(tx, user, "LOGIN_BRUTE_FORCE_ALERT", {
              count: String(recentFailures),
              notMeUrl: emergency.url,
              url: `${appOrigin()}/app/security`,
            });
          });
        }
      }
    }
    throw new AppError("INVALID_CREDENTIALS", "Email or password is incorrect.", 401);
  }
  if (user.passkeyOnlyLogin) {
    await db.auditLog.create({
      data: {
        actorId: user.id,
        action: "LOGIN_BLOCKED_PASSKEY_ONLY",
        targetId: user.id,
        details: { method: "PASSWORD" },
      },
    });
    throw new AppError("INVALID_CREDENTIALS", "Email or password is incorrect.", 401);
  }
  const memberIpAllowed = await checkMemberIpAllowedForLogin(user, ip);
  if (!memberIpAllowed) {
    throw new AppError("INVALID_CREDENTIALS", "Email or password is incorrect.", 401);
  }
  const upgradedHash = passwordNeedsRehash(user.passwordHash)
    ? await hashPassword(value.password)
    : null;
  return atomic(async (tx) => {
    const current = await tx.user.findUniqueOrThrow({ where: { id: user.id } });
    assert(
      current.passwordHash === user.passwordHash &&
        !current.suspended &&
        !current.passkeyOnlyLogin &&
        (isDevelopment() || !current.isDemo),
      "INVALID_CREDENTIALS",
      "Email or password is incorrect.",
      401,
    );
    if (upgradedHash)
      await tx.user.update({ where: { id: current.id }, data: { passwordHash: upgradedHash } });

    if (current.requireNewDeviceStepUp) {
      const deviceFingerprint = deriveDeviceFingerprint(userAgent, ip);
      const trusted = await tx.trustedDevice.findUnique({
        where: { userId_deviceFingerprint: { userId: current.id, deviceFingerprint } },
      });
      if (!trusted || trusted.revokedAt) {
        return createDeviceStepUpChallengeTx(tx, current, ip, userAgent);
      }
      await tx.trustedDevice.update({
        where: { id: trusted.id },
        data: { lastSeenAt: new Date() },
      });
    }

    const session = await createSession(tx, current.id, {
      userAgent,
      maxConcurrentSessions: current.maxConcurrentSessions,
    });
    await tx.auditLog.create({
      data: {
        actorId: current.id,
        action: "LOGIN_SUCCEEDED",
        targetId: current.id,
        details: { method: "PASSWORD", mfaElevation: false, hashUpgraded: Boolean(upgradedHash) },
      },
    });
    return { requiresDeviceStepUp: false as const, user: publicUser(current), session };
  });
}
export async function login(input: unknown, ip?: string, userAgent?: string | null) {
  const result = await loginInteractive(input, ip, userAgent);
  if (result.requiresDeviceStepUp) {
    throw new AppError(
      "DEVICE_CHALLENGE_INVALID",
      "New device verification is required before completing sign-in.",
      403,
    );
  }
  return { user: result.user, session: result.session };
}
export async function changePassword(user: User, token: string | undefined, input: unknown) {
  const value = z
    .object({
      currentPassword: z.string().min(12).max(128),
      newPassword: z.string().min(12).max(128),
    })
    .strict()
    .parse(input);
  assert(
    value.currentPassword !== value.newPassword,
    "VALIDATION_ERROR",
    "Choose a new password different from the current password.",
    400,
  );
  await limitRate("password-change", user.id, 6, 900);
  const loaded = await db.user.findUniqueOrThrow({ where: { id: user.id } });
  assertPasswordNotCompromised(value.newPassword, loaded.email);
  assert(
    await verifyPassword(value.currentPassword, loaded.passwordHash),
    "INVALID_CREDENTIALS",
    "Password verification failed.",
    401,
  );
  await assertPasswordNotRecentlyUsed(db, user.id, value.newPassword);
  const newHash = await hashPassword(value.newPassword);
  return atomic(async (tx) => {
    assert(token && token.length <= 128, "UNAUTHENTICATED", "Sign in to continue.", 401);
    const session = await tx.session.findUnique({
      where: { tokenHash: tokenDigest(token) },
      include: { user: true },
    });
    assert(
      session &&
        session.userId === user.id &&
        session.expiresAt > new Date() &&
        !session.user.suspended &&
        session.user.passwordHash === loaded.passwordHash &&
        (isDevelopment() || !session.user.isDemo),
      "UNAUTHENTICATED",
      "Sign in to continue.",
      401,
    );
    await assertPasswordNotRecentlyUsed(tx, user.id, value.newPassword);
    // Backfill current password into history if user predates Pass 22 history tracking
    const existingHistCount = await tx.passwordHistory.count({ where: { userId: user.id } });
    if (existingHistCount === 0) {
      await recordPasswordHistory(tx, user.id, value.currentPassword);
    }
    await tx.user.update({ where: { id: user.id }, data: { passwordHash: newHash } });
    await recordPasswordHistory(tx, user.id, value.newPassword);
    const revoked = await tx.session.deleteMany({
      where: { userId: user.id, id: { not: session.id } },
    });
    await tx.session.update({
      where: { id: session.id },
      data: { authenticatedAt: new Date() },
    });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "PASSWORD_CHANGED_OTHER_SESSIONS_REVOKED",
        targetId: user.id,
        details: { revokedOtherSessions: revoked.count },
      },
    });
    return { ok: true, revokedOtherSessions: revoked.count };
  });
}
export async function sessionFromToken(
  token?: string,
  requestUserAgent?: string | null,
  requestIp?: string | null,
) {
  if (!token || token.length > 128) return null;
  const session = await db.session.findUnique({
    where: { tokenHash: tokenDigest(token) },
    include: { user: true },
  });
  if (
    !session ||
    session.expiresAt <= new Date() ||
    session.user.suspended ||
    (!isDevelopment() && session.user.isDemo)
  ) {
    return null;
  }
  const now = new Date();
  const idleCheck = isSessionIdleExpired(
    session.lastActiveAt,
    session.user.sessionIdleTimeoutMinutes,
    session.user.roles,
    now.getTime(),
  );
  if (idleCheck.expired) {
    await db.session.deleteMany({ where: { id: session.id } });
    await db.auditLog.create({
      data: {
        actorId: session.userId,
        action: "SESSION_IDLE_EXPIRED",
        targetId: session.id,
        details: {
          configuredMinutes: session.user.sessionIdleTimeoutMinutes,
          effectiveMinutes: idleCheck.effectiveMinutes,
          isAdmin: session.user.roles.includes("ADMIN"),
        },
      },
    });
    return null;
  }
  if (session.user.strictUserAgentBinding && session.userAgentHash) {
    const incomingHash = userAgentDigest(requestUserAgent);
    if (incomingHash && incomingHash !== session.userAgentHash) {
      await db.session.deleteMany({ where: { id: session.id } });
      await db.riskEvent.create({
        data: {
          userId: session.userId,
          kind: "SESSION_UA_MISMATCH",
          detail: "Strict User-Agent binding rejected mismatched browser fingerprint.",
        },
      });
      await db.auditLog.create({
        data: {
          actorId: session.userId,
          action: "SESSION_UA_MISMATCH",
          targetId: session.id,
          details: { strictUserAgentBinding: true },
        },
      });
      return null;
    }
  }
  if (now.getTime() - session.lastActiveAt.getTime() >= SESSION_TOUCH_THROTTLE_MS) {
    await db.session.updateMany({
      where: { id: session.id },
      data: { lastActiveAt: now },
    });
  }
  if (requestIp) {
    const { trackAndDetectSessionIpJump } = await import("./security/pass26-primitives");
    await trackAndDetectSessionIpJump({
      sessionId: session.id,
      userId: session.userId,
      previousIpHash: session.lastIpHash ?? null,
      previousIpSeenAt: session.lastIpSeenAt ?? null,
      requestIp,
      now,
    });
  }
  return session;
}
export async function userFromToken(
  token?: string,
  requestUserAgent?: string | null,
  requestIp?: string | null,
) {
  return (await sessionFromToken(token, requestUserAgent, requestIp))?.user ?? null;
}
export async function getCurrentUser() {
  const jar = await cookies();
  let ua: string | null = null;
  let ip: string | null = null;
  try {
    const hdrs = await headers();
    ua = hdrs.get("user-agent");
    ip = hdrs.get("x-forwarded-for")?.split(",")[0]?.trim() || hdrs.get("x-real-ip") || null;
  } catch {
    // Outside request headers context (e.g., direct unit call)
  }
  return userFromToken(
    jar.get(sessionCookieName())?.value ?? jar.get("ruvora_session")?.value,
    ua,
    ip,
  );
}
export async function requireUser() {
  const user = await getCurrentUser();
  assert(user, "UNAUTHENTICATED", "Sign in to continue.", 401);
  return user;
}
export function requireRole(user: Pick<User, "roles">, role: Role) {
  if (!user.roles.includes(role))
    throw new AppError("FORBIDDEN", "Your account does not have this permission.", 403);
}
export async function logout(token?: string) {
  if (token) await db.session.deleteMany({ where: { tokenHash: tokenDigest(token) } });
}
export function assertOrigin(request: Request) {
  const expected = new URL(process.env.APP_URL ?? "http://localhost:3000").origin;
  assert(
    request.headers.get("origin") === expected,
    "INVALID_ORIGIN",
    "This request origin is not allowed.",
    403,
  );
  const site = request.headers.get("sec-fetch-site");
  assert(
    !site || site === "same-origin" || site === "none",
    "INVALID_ORIGIN",
    "This request origin is not allowed.",
    403,
  );
}
