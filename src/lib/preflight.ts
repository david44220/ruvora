/**
 * Pure production pre-flight configuration validator.
 * Never logs, prints, or returns raw secret values.
 */

export type PreflightStatus = "PASS" | "WARN" | "FAIL";

export interface PreflightCheck {
  id: string;
  status: PreflightStatus;
  message: string;
}

export interface PreflightReport {
  ok: boolean;
  environment: "development" | "staging" | "production";
  strictMode: boolean;
  checks: PreflightCheck[];
}

function isStrongEncryptionKey(raw: string | undefined): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (/^[0-9a-f]{64}$/i.test(trimmed)) return true;
  try {
    const decoded = Buffer.from(trimmed, "base64");
    if (decoded.length >= 32) return true;
  } catch {
    // ignore
  }
  return Buffer.byteLength(trimmed, "utf8") >= 32;
}

export function evaluatePreflightChecks(
  env: Record<string, string | undefined>,
  options: { forceStrict?: boolean } = {},
): PreflightReport {
  const rawAppEnv = env.APP_ENV;
  const environment: "development" | "staging" | "production" =
    options.forceStrict || env.NODE_ENV === "production"
      ? rawAppEnv === "staging"
        ? "staging"
        : "production"
      : rawAppEnv === "staging" || rawAppEnv === "production"
        ? rawAppEnv
        : "development";
  const strictMode = options.forceStrict || environment !== "development";
  const checks: PreflightCheck[] = [];

  // 1. APP_ENV validity
  if (rawAppEnv && !["development", "staging", "production"].includes(rawAppEnv)) {
    checks.push({
      id: "app_env",
      status: "FAIL",
      message: "APP_ENV must be one of development, staging, or production.",
    });
  } else {
    checks.push({
      id: "app_env",
      status: "PASS",
      message: `Resolved environment: ${environment}.`,
    });
  }

  // 2. DATABASE_URL syntax
  const dbUrl = env.DATABASE_URL ?? "";
  try {
    const parsedDb = new URL(dbUrl);
    const validScheme = parsedDb.protocol === "postgres:" || parsedDb.protocol === "postgresql:";
    if (!validScheme) {
      checks.push({
        id: "database_url",
        status: "FAIL",
        message: "DATABASE_URL must use postgres:// or postgresql://.",
      });
    } else if (strictMode && parsedDb.hostname === "127.0.0.1") {
      checks.push({
        id: "database_url",
        status: "WARN",
        message: "DATABASE_URL points to loopback 127.0.0.1 in a non-development profile.",
      });
    } else {
      checks.push({
        id: "database_url",
        status: "PASS",
        message: "DATABASE_URL syntax is valid.",
      });
    }
  } catch {
    checks.push({
      id: "database_url",
      status: "FAIL",
      message: "DATABASE_URL is missing or malformed.",
    });
  }

  // 3. APP_URL origin & HTTPS
  const appUrlRaw = env.APP_URL ?? "";
  try {
    const origin = new URL(appUrlRaw);
    if (origin.username || origin.password) {
      checks.push({
        id: "app_url",
        status: "FAIL",
        message: "APP_URL must not contain embedded credentials.",
      });
    } else if (strictMode && origin.protocol !== "https:") {
      checks.push({
        id: "app_url",
        status: "FAIL",
        message: "APP_URL must use https:// outside development.",
      });
    } else {
      checks.push({
        id: "app_url",
        status: "PASS",
        message: `APP_URL origin verified (${origin.protocol}//${origin.host}).`,
      });
    }
  } catch {
    checks.push({
      id: "app_url",
      status: strictMode ? "FAIL" : "WARN",
      message: "APP_URL is missing or invalid.",
    });
  }

  // 4. Encryption key (SECURITY_ENCRYPTION_KEY — 32-byte base64 used by AES-256-GCM crypto.ts)
  const encKey = env.SECURITY_ENCRYPTION_KEY;
  if (isStrongEncryptionKey(encKey)) {
    checks.push({
      id: "encryption_key",
      status: "PASS",
      message: "SECURITY_ENCRYPTION_KEY (AES-256-GCM) meets 32-byte minimum length.",
    });
  } else {
    checks.push({
      id: "encryption_key",
      status: strictMode ? "FAIL" : "WARN",
      message: "Configure a 32-byte base64 SECURITY_ENCRYPTION_KEY.",
    });
  }

  const prevKeysRaw = (env.SECURITY_PREVIOUS_ENCRYPTION_KEYS ?? "").trim();
  if (prevKeysRaw) {
    const entries = prevKeysRaw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const allValid = entries.length <= 5 && entries.every((k) => isStrongEncryptionKey(k));
    checks.push({
      id: "previous_encryption_keys",
      status: allValid ? "PASS" : "FAIL",
      message: allValid
        ? `SECURITY_PREVIOUS_ENCRYPTION_KEYS configured (${entries.length} valid rotation fallback key(s)).`
        : "SECURITY_PREVIOUS_ENCRYPTION_KEYS must contain up to 5 comma-separated 32-byte base64 keys.",
    });
  }

  const ed25519Raw = (env.SECURITY_ED25519_PRIVATE_KEY ?? "").trim();
  if (ed25519Raw) {
    const normalized = ed25519Raw.replace(/\\n/g, "\n");
    const looksPem =
      normalized.includes("-----BEGIN PRIVATE KEY-----") &&
      normalized.includes("-----END PRIVATE KEY-----");
    checks.push({
      id: "ed25519_signing_key",
      status: looksPem ? "PASS" : "FAIL",
      message: looksPem
        ? "SECURITY_ED25519_PRIVATE_KEY PEM envelope detected."
        : "SECURITY_ED25519_PRIVATE_KEY must be a PKCS#8 Ed25519 PEM private key.",
    });
  }

  // 5. Forbidden development flags & demo secrets outside development
  const devFlagsPresent = [
    env.ALLOW_DEV_SEED === "true" ? "ALLOW_DEV_SEED" : null,
    env.ALLOW_DEMO_FUNDING === "true" ? "ALLOW_DEMO_FUNDING" : null,
    env.DEMO_PASSWORD ? "DEMO_PASSWORD" : null,
    env.DEMO_TOTP_SECRET ? "DEMO_TOTP_SECRET" : null,
  ].filter((flag): flag is string => Boolean(flag));
  if (strictMode && devFlagsPresent.length > 0) {
    checks.push({
      id: "dev_isolation",
      status: "FAIL",
      message: `Development flags/secrets forbidden outside development: ${devFlagsPresent.join(", ")}.`,
    });
  } else if (!strictMode && devFlagsPresent.length > 0) {
    checks.push({
      id: "dev_isolation",
      status: "WARN",
      message: `Development flags active (allowed in development only): ${devFlagsPresent.join(", ")}.`,
    });
  } else {
    checks.push({
      id: "dev_isolation",
      status: "PASS",
      message: "No development seed or demo credential flags detected.",
    });
  }

  // 6. Email provider posture
  const emailProvider = env.EMAIL_PROVIDER ?? "";
  if (emailProvider === "resend") {
    const keyOk = Boolean(env.RESEND_API_KEY?.startsWith("re_"));
    const fromOk = Boolean(env.EMAIL_FROM && env.EMAIL_FROM.includes("@"));
    checks.push({
      id: "email_provider",
      status: keyOk && fromOk ? "PASS" : "FAIL",
      message:
        keyOk && fromOk
          ? "Resend email adapter configured."
          : "EMAIL_PROVIDER=resend requires RESEND_API_KEY (re_*) and EMAIL_FROM.",
    });
  } else if (emailProvider === "development") {
    checks.push({
      id: "email_provider",
      status: strictMode ? "FAIL" : "WARN",
      message: strictMode
        ? "EMAIL_PROVIDER=development is forbidden outside development."
        : "EMAIL_PROVIDER=development active (simulated local encrypted outbox).",
    });
  } else {
    checks.push({
      id: "email_provider",
      status: strictMode ? "FAIL" : "WARN",
      message: "EMAIL_PROVIDER is not configured (set resend in production).",
    });
  }

  // 7. Payment provider posture
  const paymentProvider = env.PAYMENT_PROVIDER ?? "";
  if (paymentProvider === "stripe") {
    const keyOk = Boolean(env.STRIPE_SECRET_KEY?.startsWith("sk_"));
    const whOk = Boolean(env.STRIPE_WEBHOOK_SECRET?.startsWith("whsec_"));
    checks.push({
      id: "payment_provider",
      status: keyOk && whOk ? "PASS" : "FAIL",
      message:
        keyOk && whOk
          ? "Stripe payment adapter credentials detected."
          : "PAYMENT_PROVIDER=stripe requires STRIPE_SECRET_KEY (sk_*) and STRIPE_WEBHOOK_SECRET (whsec_*).",
    });
  } else if (paymentProvider === "development") {
    checks.push({
      id: "payment_provider",
      status: strictMode ? "FAIL" : "WARN",
      message: strictMode
        ? "PAYMENT_PROVIDER=development is forbidden outside development."
        : "PAYMENT_PROVIDER=development active (simulated ledger deposits only).",
    });
  } else {
    checks.push({
      id: "payment_provider",
      status: strictMode ? "WARN" : "WARN",
      message: "PAYMENT_PROVIDER is disabled (external payment rail not enabled).",
    });
  }

  // 8. Global conversion webhook signing secret
  const whSecret = env.WEBHOOK_SIGNING_SECRET ?? "";
  if (whSecret.length >= 24) {
    checks.push({
      id: "webhook_signing",
      status: "PASS",
      message: "WEBHOOK_SIGNING_SECRET length is adequate (>= 24 chars).",
    });
  } else {
    checks.push({
      id: "webhook_signing",
      status: strictMode ? "FAIL" : "WARN",
      message: "WEBHOOK_SIGNING_SECRET should be at least 24 characters.",
    });
  }

  const ok = !checks.some((c) => c.status === "FAIL");
  return { ok, environment, strictMode, checks };
}
