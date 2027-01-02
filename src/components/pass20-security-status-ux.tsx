"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Database,
  Download,
  Eye,
  EyeOff,
  FileJson2,
  Fingerprint,
  FlaskConical,
  KeyRound,
  Lock,
  Mail,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Upload,
  Webhook,
  XCircle,
} from "lucide-react";
import { useLocale } from "@/i18n/provider";
import { api } from "@/lib/api";
import { useAction } from "@/lib/hooks";
import type { User } from "@/lib/types";
import { ProofOfLiabilitiesCard } from "./pass23-security-pol-ux";
import { PublicAmbientStage } from "./pass28-public-bento-ux";
import {
  buildProfileBackupJson,
  computeCampaignBurnGuardrail,
  computeMfaWindowRemaining,
  evaluatePasswordStrength,
  evaluateWebhookReplayWindow,
  parseAndDiffProfileBackup,
  parseWebhookSignatureHeader,
  type PayoutCooldownState,
  type ProfileBackupDiffEntry,
  type ProfileBackupDraftInput,
  type ProfileBackupV1,
} from "@/lib/pass20";
import type { PublicOperationalStatus } from "@/server/pass20";
import { Eyebrow, Footer, Notice, Orb, PublicNav } from "./ui";
import { ArchivalPrintCartouche, ReadingProgressBar } from "./pass22-a11y-chrome";
import { buildOfflineCliVerifyCommand } from "@/lib/pass24";
import { FloatingBackToTopButton } from "./pass24-clarity-chrome";
import { UnifiedTransparencyBundleButton } from "./pass24-security-audit-ux";
import { useToast } from "./toast";

// ============================================================================
// WebAuthn Base64URL Browser Helpers
// ============================================================================

function bytesToBase64Url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]!);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(input: string): Uint8Array<ArrayBuffer> {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((input.length + 3) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

// ============================================================================
// #12 SecurePasswordInput (Eye Toggle, Live CapsLock, 4-Tier Strength Meter)
// ============================================================================

export function SecurePasswordInput({
  name = "password",
  label,
  autoComplete = "current-password",
  minLength = 12,
  maxLength = 128,
  required = true,
  showStrength = false,
  hint,
  value,
  onChange,
  testId = "secure-password-input",
}: {
  name?: string;
  label: string;
  autoComplete?: string;
  minLength?: number;
  maxLength?: number;
  required?: boolean;
  showStrength?: boolean;
  hint?: string;
  value?: string;
  onChange?: (next: string) => void;
  testId?: string;
}) {
  const { t } = useLocale();
  const [visible, setVisible] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [internalVal, setInternalVal] = useState("");
  const currentVal = value !== undefined ? value : internalVal;

  const strength = useMemo(
    () => (showStrength ? evaluatePasswordStrength(currentVal) : null),
    [showStrength, currentVal],
  );

  function handleKeyEvent(e: KeyboardEvent<HTMLInputElement>) {
    if (typeof e.getModifierState === "function") {
      setCapsLock(e.getModifierState("CapsLock"));
    }
  }

  function handleInputChange(e: ChangeEvent<HTMLInputElement>) {
    const next = e.target.value;
    if (value === undefined) setInternalVal(next);
    onChange?.(next);
  }

  const tierLabel =
    strength?.tier === "STRONG"
      ? t("p20PwdStrengthStrong")
      : strength?.tier === "GOOD"
        ? t("p20PwdStrengthGood")
        : strength?.tier === "FAIR"
          ? t("p20PwdStrengthFair")
          : strength?.tier === "WEAK"
            ? t("p20PwdStrengthWeak")
            : "";

  return (
    <label className="field secure-password-field">
      <span>{label}</span>
      <div className="secure-password-wrap">
        <input
          name={name}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          minLength={minLength}
          maxLength={maxLength}
          required={required}
          value={value !== undefined ? value : undefined}
          onChange={handleInputChange}
          onKeyUp={handleKeyEvent}
          onKeyDown={handleKeyEvent}
          data-testid={testId}
        />
        <button
          type="button"
          className="secure-password-eye"
          aria-label={t(visible ? "p20PwdHide" : "p20PwdShow")}
          aria-pressed={visible}
          onClick={() => setVisible((v) => !v)}
          data-testid={`${testId}-eye`}
        >
          {visible ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
        </button>
      </div>

      {capsLock && (
        <span className="pwd-capslock-warning" role="status" data-testid={`${testId}-capslock`}>
          <AlertTriangle size={13} aria-hidden="true" /> {t("p20PwdCapsLock")}
        </span>
      )}

      {showStrength && strength && strength.score > 0 && (
        <div
          className={`pwd-strength-box tier-${strength.tier.toLowerCase()}`}
          data-testid={`${testId}-strength`}
          data-tier={strength.tier}
        >
          <div className="pwd-strength-head">
            <div className="pwd-strength-bars" aria-hidden="true">
              {[1, 2, 3, 4].map((seg) => (
                <span key={seg} className={seg <= strength.score ? "is-lit" : ""} />
              ))}
            </div>
            <strong className="pwd-strength-label">{tierLabel}</strong>
          </div>
          {strength.denylistFlag && (
            <p className="pwd-capslock-warning" role="alert" data-testid={`${testId}-denylist`}>
              <AlertTriangle size={13} aria-hidden="true" /> {t("p21PasswordDenylistWarning")}
            </p>
          )}
          <ul className="pwd-rules-list" aria-label={label}>
            <li className={strength.checks.length12 ? "is-ok" : ""}>
              {strength.checks.length12 ? <Check size={11} /> : "•"} {t("p20PwdRule12")}
            </li>
            <li className={strength.checks.lower ? "is-ok" : ""}>
              {strength.checks.lower ? <Check size={11} /> : "•"} {t("p20PwdRuleLower")}
            </li>
            <li className={strength.checks.upper ? "is-ok" : ""}>
              {strength.checks.upper ? <Check size={11} /> : "•"} {t("p20PwdRuleUpper")}
            </li>
            <li className={strength.checks.digit ? "is-ok" : ""}>
              {strength.checks.digit ? <Check size={11} /> : "•"} {t("p20PwdRuleDigit")}
            </li>
            <li className={strength.checks.symbol ? "is-ok" : ""}>
              {strength.checks.symbol ? <Check size={11} /> : "•"} {t("p20PwdRuleSymbol")}
            </li>
          </ul>
        </div>
      )}

      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

// ============================================================================
// #5 Native FIDO2 WebAuthn Passkey Login Button (/login)
// ============================================================================

export function PasskeyLoginButton() {
  const { t } = useLocale();
  const router = useRouter();
  const action = useAction();

  async function signInWithPasskey() {
    if (
      typeof window === "undefined" ||
      !("PublicKeyCredential" in window) ||
      !navigator.credentials?.get
    ) {
      await action.run(async () => {
        throw new Error(t("p20PasskeyLoginUnsupported"));
      });
      return;
    }

    const result = await action.run(async () => {
      const options = await api<{
        challenge: string;
        rpId: string;
        timeout: number;
        userVerification?: UserVerificationRequirement;
      }>("/auth/passkey/begin", {});

      const assertion = (await navigator.credentials.get({
        publicKey: {
          challenge: base64UrlToBytes(options.challenge),
          rpId: options.rpId,
          timeout: options.timeout,
          userVerification: options.userVerification ?? "preferred",
        },
      })) as PublicKeyCredential | null;

      if (!assertion) throw new Error(t("p20PasskeyLoginUnsupported"));
      const resp = assertion.response as AuthenticatorAssertionResponse;
      return api<{ user: User; returnTo: string }>("/auth/passkey/verify", {
        challenge: options.challenge,
        credentialId: assertion.id,
        clientDataJSON: bytesToBase64Url(resp.clientDataJSON),
        authenticatorData: bytesToBase64Url(resp.authenticatorData),
        signature: bytesToBase64Url(resp.signature),
      });
    });

    if (result) {
      router.push(result.user.onboarded ? result.returnTo : "/onboarding");
      router.refresh();
    }
  }

  return (
    <div className="passkey-login-box" data-testid="passkey-login-section">
      <div className="passkey-divider" aria-hidden="true">
        <span>{t("p20PasskeyLoginDivider")}</span>
      </div>
      <button
        type="button"
        className="button button-secondary passkey-login-btn"
        disabled={action.busy}
        onClick={() => void signInWithPasskey()}
        data-testid="passkey-login-btn"
      >
        <Fingerprint size={17} aria-hidden="true" />
        {t(action.busy ? "p20PasskeyLoginBusy" : "p20PasskeyLoginBtn")}
      </button>
      {action.notice && <Notice message={action.notice} error={action.failed} />}
    </div>
  );
}

// ============================================================================
// #5 Live Admin 15-Min MFA Step-Up Countdown Pill & Banner
// ============================================================================

export function AdminMfaCountdownBanner({
  mfaVerifiedAt,
  onLocked,
}: {
  mfaVerifiedAt: string | null | undefined;
  onLocked?: () => Promise<void> | void;
}) {
  const { t } = useLocale();
  const { showToast } = useToast();
  const lockAction = useAction();
  const [locallyLocked, setLocallyLocked] = useState(false);

  const freshUntilIso = useMemo(() => {
    if (!mfaVerifiedAt || locallyLocked) return null;
    const ms = new Date(mfaVerifiedAt).getTime();
    if (!Number.isFinite(ms)) return null;
    return new Date(ms + 15 * 60_000).toISOString();
  }, [mfaVerifiedAt, locallyLocked]);

  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    if (!freshUntilIso) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [freshUntilIso]);

  const rem = computeMfaWindowRemaining(freshUntilIso, nowMs);

  async function lockSudoNow() {
    const ok = await lockAction.run(() => api<{ locked: boolean }>("/security/mfa/lock", {}));
    if (ok?.locked) {
      setLocallyLocked(true);
      showToast(t("p21AdminSudoLockedNotice"), "info");
      await onLocked?.();
    }
  }

  return (
    <div
      className={`panel mfa-status-banner ${rem.active ? "mfa-fresh" : "mfa-stale"}`}
      data-testid="admin-mfa-countdown-banner"
    >
      <div className="admin-mfa-banner-meta">
        <strong>{t(rem.active ? "p2MfaStatusFresh" : "p2MfaStatusRequired")}</strong>
        <span
          className={`mfa-countdown-pill ${rem.active ? "is-fresh" : "is-expired"}`}
          data-testid="admin-mfa-countdown-pill"
        >
          <Clock size={13} aria-hidden="true" />
          {rem.active
            ? t("p20AdminMfaCountdown").replace("{mmss}", rem.formattedMmSs)
            : t("p20AdminMfaExpiredBadge")}
        </span>
      </div>
      <div className="form-actions">
        {rem.active && (
          <button
            type="button"
            className="button button-small button-danger"
            disabled={lockAction.busy}
            onClick={() => void lockSudoNow()}
            data-testid="admin-mfa-sudo-lock-btn"
          >
            <Lock size={13} aria-hidden="true" />
            {t("p21AdminSudoLockBtn")}
          </button>
        )}
        <Link className="button button-small button-secondary" href="/app/security?tab=auth">
          {t("p2StepUp")}
        </Link>
      </div>
    </div>
  );
}

// ============================================================================
// #1 Anti-ATO 60-Min Payout Cooldown Alert Banner (/app/wallet?tab=payouts)
// ============================================================================

export function PayoutCooldownAlertBanner({
  cooldown,
}: {
  cooldown: PayoutCooldownState | null | undefined;
}) {
  const { t, locale } = useLocale();
  if (!cooldown?.active) return null;

  const unlockTime = cooldown.endsAtIso
    ? new Date(cooldown.endsAtIso).toLocaleTimeString(locale === "fr" ? "fr-FR" : "en-US", {
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";

  return (
    <div className="payout-cooldown-banner" role="alert" data-testid="payout-cooldown-banner">
      <ShieldAlert size={18} aria-hidden="true" />
      <div className="payout-cooldown-copy">
        <strong>{t("p20PayoutCooldownTitle")}</strong>
        <p>{t("p20PayoutCooldownBody").replace("{minutes}", String(cooldown.remainingMinutes))}</p>
        {unlockTime && (
          <small>
            {t("p20PayoutCooldownUntil")} : <strong>{unlockTime}</strong>
          </small>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// #2 Replay-Guarded MFA Recovery Codes Regeneration Panel (/app/security)
// ============================================================================

export function MfaRecoveryRegenPanel({
  mfaEnabled,
  recoveryCodesRemaining,
  onRegenerated,
}: {
  mfaEnabled: boolean;
  recoveryCodesRemaining: number;
  onRegenerated: () => Promise<void>;
}) {
  const { t } = useLocale();
  const { showToast } = useToast();
  const action = useAction();
  const [freshCodes, setFreshCodes] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);

  if (!mfaEnabled) return null;

  async function submitRegen(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formEl = e.currentTarget;
    const raw = Object.fromEntries(new FormData(formEl));
    const res = await action.run(
      () =>
        api<{ recoveryCodes: string[]; count: number }>("/security/mfa/recovery-codes/regenerate", {
          password: raw.password,
          code: raw.code,
        }),
      t("p20RegenRecoveryDone"),
    );
    if (res?.recoveryCodes) {
      setFreshCodes(res.recoveryCodes);
      formEl.reset();
      await onRegenerated();
    }
  }

  function downloadTxt() {
    if (!freshCodes.length) return;
    const content = [
      "Ruvora MFA Recovery Codes (single-use, store offline)",
      `Generated: ${new Date().toISOString()}`,
      "",
      ...freshCodes,
      "",
    ].join("\n");
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ruvora-recovery-codes-${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function copyCodes() {
    if (!freshCodes.length) return;
    try {
      await navigator.clipboard.writeText(freshCodes.join("\n"));
      setCopied(true);
      showToast(t("p20RecoveryCopied"), "success");
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // Clipboard fallback
    }
  }

  return (
    <section className="panel" data-testid="mfa-recovery-regen-panel">
      <div className="panel-header">
        <div>
          <h3>{t("p20RegenRecoveryTitle")}</h3>
          <p className="panel-description">{t("p20RegenRecoveryIntro")}</p>
        </div>
        <span className="tag" data-testid="recovery-codes-remaining-tag">
          <KeyRound size={13} aria-hidden="true" /> {recoveryCodesRemaining} / 10
        </span>
      </div>

      <form className="form-stack" onSubmit={(e) => void submitRegen(e)}>
        <SecurePasswordInput
          name="password"
          label={t("password")}
          autoComplete="current-password"
          testId="regen-recovery-password"
        />
        <label className="field">
          {t("p2MfaCode")}
          <input
            name="code"
            autoComplete="one-time-code"
            inputMode="numeric"
            pattern="[0-9]{6}"
            maxLength={6}
            required
            data-testid="regen-recovery-totp"
          />
        </label>
        <button
          className="button button-small button-secondary"
          disabled={action.busy}
          data-testid="regen-recovery-submit"
        >
          <RefreshCw size={14} aria-hidden="true" /> {t("p20RegenRecoveryBtn")}
        </button>
      </form>

      {action.notice && <Notice message={action.notice} error={action.failed} />}

      {freshCodes.length > 0 && (
        <div className="recovery-codes" data-testid="fresh-recovery-codes-box">
          <p>{t("p2RecoveryNote")}</p>
          <pre>{freshCodes.join("\n")}</pre>
          <div className="button-row" style={{ marginTop: 10 }}>
            <button
              type="button"
              className="button button-small"
              onClick={downloadTxt}
              data-testid="recovery-download-txt-btn"
            >
              <Download size={14} aria-hidden="true" /> {t("p20RecoveryDownloadTxt")}
            </button>
            <button
              type="button"
              className="button button-small button-secondary"
              onClick={() => void copyCodes()}
              data-testid="recovery-copy-all-btn"
            >
              {copied ? <Check size={14} /> : <Copy size={14} />} {t("p20RecoveryCopyAll")}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

// ============================================================================
// #6 Public Zero-PII Operational Status Page (/status)
// ============================================================================

export function PublicOperationalStatusPage({ initial }: { initial: PublicOperationalStatus }) {
  const { t, locale } = useLocale();
  const [status, setStatus] = useState<PublicOperationalStatus>(initial);
  const [busy, setBusy] = useState(false);
  const [sealOpen, setSealOpen] = useState(false);
  const [sealCopied, setSealCopied] = useState(false);

  async function refresh() {
    setBusy(true);
    try {
      const fresh = await api<PublicOperationalStatus>("/public/status");
      setStatus(fresh);
    } catch {
      // Keep last known snapshot on transient error
    } finally {
      setBusy(false);
    }
  }

  async function copyStatusSeal() {
    const summary = [
      `Artifact: ${status.schema}`,
      `SHA-256: ${status.integrity.canonicalPayloadSha256}`,
      status.integrity.ed25519KeyId ? `Ed25519 Key ID: ${status.integrity.ed25519KeyId}` : null,
      `Timestamp: ${status.checkedAt}`,
      "Verify: /economy#sha256-verifier",
    ]
      .filter(Boolean)
      .join("\n");
    try {
      await navigator.clipboard.writeText(summary);
      setSealCopied(true);
      setTimeout(() => setSealCopied(false), 2400);
    } catch {
      // Clipboard blocked
    }
  }

  const isOp = status.status === "OPERATIONAL";
  const mailTotalPending = status.queues.mailPending;
  const mailFailed = status.queues.mailFailed;
  const whPending = status.queues.webhooksPending;
  const whFailed = status.queues.webhooksFailed;

  return (
    <div className="p28-public-glass-shell p29-public-glass-page">
      <PublicAmbientStage variant="heroCard" />
      <div className="p28-public-glass-content">
        <ReadingProgressBar />
        <PublicNav />
        <main id="main" className="public-page" data-testid="public-status-page">
          <div className="wrap">
            <ArchivalPrintCartouche
              documentTitle={t("p20StatusTitle")}
              sha256={status.integrity.canonicalPayloadSha256}
              keyId={status.integrity.ed25519KeyId}
            />
          </div>
          <section className="wrap explore-hero">
            <div className="explore-hero-copy">
              <Eyebrow>{t("p20StatusEyebrow")}</Eyebrow>
              <h1>{t("p20StatusTitle")}</h1>
              <p className="lead">{t("p20StatusSubtitle")}</p>
              <div className="button-row" style={{ marginTop: 18 }}>
                <span
                  className={`pill-tag ${isOp ? "report-status-active" : "report-status-revoked"}`}
                  data-testid="status-overall-badge"
                >
                  {isOp ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
                  {t(isOp ? "p20StatusOperational" : "p20StatusDegraded")}
                </span>
                {status.integrity.canonicalPayloadSha256 && (
                  <button
                    type="button"
                    className="pill-tag p21-seal-pill"
                    onClick={() => setSealOpen(true)}
                    data-testid="status-crypto-seal-btn"
                  >
                    <CheckCircle2 size={13} aria-hidden="true" />
                    {t("p21SealPillLabel")}
                  </button>
                )}
                {status.isDevelopment && (
                  <span className="dev-banner compact">
                    <FlaskConical size={14} /> {t("development")}
                  </span>
                )}
                <button
                  type="button"
                  className="button button-small button-secondary"
                  disabled={busy}
                  onClick={() => void refresh()}
                  data-testid="status-refresh-btn"
                >
                  <RefreshCw size={14} /> {t("p11OpsRefreshBtn")}
                </button>
              </div>
              <div style={{ marginTop: 12 }}>
                <UnifiedTransparencyBundleButton />
              </div>
            </div>
            <Orb className="explore-hero-orb" size={200} priority />
          </section>

          <section className="wrap" style={{ marginBottom: 24 }}>
            <div className="status-kpi-grid" data-testid="status-core-metrics">
              <article className="panel status-kpi-card">
                <div className="status-kpi-head">
                  <Database size={17} aria-hidden="true" />
                  <span>{t("p20StatusDbLabel")}</span>
                </div>
                <strong>
                  {status.database.connected ? t("p20StatusDbConnected") : t("unavailable")}
                </strong>
                <span className={`queue-dot ${status.database.connected ? "is-ok" : "is-crit"}`}>
                  {status.environment}
                </span>
              </article>

              <article className="panel status-kpi-card">
                <div className="status-kpi-head">
                  <Activity size={17} aria-hidden="true" />
                  <span>{t("p20StatusMigrationsLabel")}</span>
                </div>
                <strong data-testid="status-migrations-count">
                  {status.database.migrationsApplied}
                </strong>
                <span className="field-hint">forward-only PostgreSQL</span>
              </article>

              <article className="panel status-kpi-card">
                <div className="status-kpi-head">
                  <ShieldCheck size={17} aria-hidden="true" />
                  <span>{t("p20StatusLedgerLabel")}</span>
                </div>
                <strong data-testid="status-ledger-balanced">
                  {t(
                    status.ledger.balanced
                      ? "p20StatusLedgerBalanced"
                      : "p20StatusLedgerUnbalanced",
                  )}
                </strong>
                <span className="field-hint">
                  {status.ledger.transactionCount.toLocaleString(locale)} tx ·{" "}
                  {status.ledger.unbalancedTransactions} err
                </span>
              </article>

              <article className="panel status-kpi-card" data-testid="status-circuit-breaker-card">
                <div className="status-kpi-head">
                  <Lock size={17} aria-hidden="true" />
                  <span>{t("p21StatusWithdrawalsLabel")}</span>
                </div>
                <strong>
                  {t(
                    status.withdrawalsPaused
                      ? "p21StatusWithdrawalsPaused"
                      : "p21StatusWithdrawalsOpen",
                  )}
                </strong>
                <span className={`queue-dot ${status.withdrawalsPaused ? "is-crit" : "is-ok"}`}>
                  {status.withdrawalsPaused ? "CIRCUIT BREAKER" : "FAIL-CLOSED"}
                </span>
              </article>
            </div>
          </section>

          <section className="wrap" style={{ marginBottom: 24 }}>
            <div className="panel">
              <div className="panel-header" style={{ marginBottom: 14, flexWrap: "wrap", gap: 10 }}>
                <h2 className="status-queues-title">{t("p20StatusQueuesTitle")}</h2>
                <span className="tag">
                  {new Date(status.checkedAt).toLocaleString(locale === "fr" ? "fr-FR" : "en-US")}
                </span>
              </div>
              <div className="status-queues-grid">
                <div className="status-queue-box">
                  <div className="status-kpi-head">
                    <Mail size={16} aria-hidden="true" />
                    <strong>{t("p20StatusMailQueue")}</strong>
                  </div>
                  <div className="pill-row" style={{ marginTop: 10 }}>
                    <span
                      className={`queue-health-pill ${mailTotalPending > 20 ? "is-warn" : "is-ok"}`}
                    >
                      {t("p20StatusPending")}: <strong>{mailTotalPending}</strong>
                    </span>
                    <span className={`queue-health-pill ${mailFailed > 0 ? "is-crit" : "is-ok"}`}>
                      {t("p20StatusFailed")}: <strong>{mailFailed}</strong>
                    </span>
                  </div>
                </div>
                <div className="status-queue-box">
                  <div className="status-kpi-head">
                    <Webhook size={16} aria-hidden="true" />
                    <strong>{t("p20StatusWebhookQueue")}</strong>
                  </div>
                  <div className="pill-row" style={{ marginTop: 10 }}>
                    <span className={`queue-health-pill ${whPending > 20 ? "is-warn" : "is-ok"}`}>
                      {t("p20StatusPending")}: <strong>{whPending}</strong>
                    </span>
                    <span className={`queue-health-pill ${whFailed > 0 ? "is-crit" : "is-ok"}`}>
                      {t("p20StatusFailed")}: <strong>{whFailed}</strong>
                    </span>
                  </div>
                </div>
              </div>

              <div className="verifier-digest-row" style={{ marginTop: 18 }}>
                <span className="field-hint">
                  SHA-256 ({status.schema})
                  {status.integrity.ed25519KeyId
                    ? ` · Ed25519 ${status.integrity.ed25519KeyId}`
                    : ""}
                </span>
                <code className="verifier-hash-code" data-testid="status-sha256">
                  {status.integrity.canonicalPayloadSha256}
                </code>
              </div>

              <div className="button-row" style={{ marginTop: 16 }}>
                <a
                  href="/api/public/status?download=1"
                  className="button button-small"
                  download
                  data-testid="status-download-json-btn"
                >
                  <Download size={14} aria-hidden="true" /> {t("p20StatusDownloadJson")}
                </a>
                <a
                  href="/api/public/economy/solvency-proof?download=1"
                  className="button button-small button-secondary"
                  download
                  data-testid="status-download-solvency-btn"
                >
                  <ShieldCheck size={14} aria-hidden="true" /> {t("p20StatusSolvencyLink")}
                </a>
                <a
                  href="/.well-known/ruvora-signing-key.json"
                  className="button button-small button-ghost"
                  target="_blank"
                  rel="noreferrer"
                  data-testid="status-ed25519-key-link"
                >
                  <KeyRound size={14} aria-hidden="true" /> {t("p21Ed25519PublicKeyLink")}
                </a>
                <a
                  href="/.well-known/security.txt"
                  className="button button-small button-ghost"
                  target="_blank"
                  rel="noreferrer"
                  data-testid="status-security-txt-link"
                >
                  <ShieldAlert size={14} aria-hidden="true" /> {t("p21SecurityTxtLink")}
                </a>
                <Link href="/economy#sha256-verifier" className="text-link">
                  {t("p20StatusOpenVerifier")} <ArrowUpRight size={14} aria-hidden="true" />
                </Link>
              </div>
            </div>
          </section>

          <section className="wrap" style={{ marginBottom: 24 }}>
            <ProofOfLiabilitiesCard mode="public" initialRoot={status.proofOfLiabilities} />
          </section>

          {sealOpen && (
            <div
              className="modal-backdrop"
              role="presentation"
              onClick={(e) => {
                if (e.target === e.currentTarget) setSealOpen(false);
              }}
            >
              <div
                className="modal-card p21-seal-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="status-seal-title"
                data-testid="crypto-seal-modal"
              >
                <div className="panel-header">
                  <h3 id="status-seal-title" className="inline-flex-gap">
                    <ShieldCheck size={18} aria-hidden="true" /> {t("p21SealModalTitle")}
                  </h3>
                  <button
                    type="button"
                    className="button button-ghost button-small"
                    onClick={() => setSealOpen(false)}
                    aria-label={t("close")}
                    data-testid="crypto-seal-modal-close"
                  >
                    <XCircle size={15} aria-hidden="true" />
                  </button>
                </div>
                <p className="panel-description" style={{ marginTop: 8 }}>
                  {t("p21SealModalDesc")}
                </p>
                <dl className="p21-seal-dl" style={{ marginTop: 14 }}>
                  <div>
                    <dt>{t("p21SealSha256Label")}</dt>
                    <dd className="mono p21-wrap-anywhere">
                      {status.integrity.canonicalPayloadSha256}
                    </dd>
                  </div>
                  {status.integrity.ed25519KeyId && (
                    <div>
                      <dt>{t("p21Ed25519KeyIdLabel")}</dt>
                      <dd className="mono">{status.integrity.ed25519KeyId}</dd>
                    </div>
                  )}
                  <div>
                    <dt>{t("p21SealCheckedAtLabel")}</dt>
                    <dd>
                      {new Date(status.checkedAt).toLocaleString(
                        locale === "fr" ? "fr-FR" : "en-US",
                      )}
                    </dd>
                  </div>
                </dl>
                <div className="p24-cli-box">
                  <div className="p24-inline-row" style={{ justifyContent: "space-between" }}>
                    <small className="field-hint">{t("p24SealCliLabel")}</small>
                    <button
                      type="button"
                      id="ruv-seal-cli-copy-btn"
                      className="button button-ghost button-small"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(
                            buildOfflineCliVerifyCommand({
                              filename: "ruvora-system-status.json",
                              expectedSha256: status.integrity.canonicalPayloadSha256,
                              keyId: status.integrity.ed25519KeyId,
                            }),
                          );
                        } catch {
                          // Clipboard fallback
                        }
                      }}
                    >
                      <Copy size={12} aria-hidden="true" /> {t("p24SealCliCopy")}
                    </button>
                  </div>
                  <code
                    id="ruv-seal-cli-cmd"
                    className="p24-mono-code"
                    data-testid="ruv-seal-cli-cmd"
                  >
                    {buildOfflineCliVerifyCommand({
                      filename: "ruvora-system-status.json",
                      expectedSha256: status.integrity.canonicalPayloadSha256,
                      keyId: status.integrity.ed25519KeyId,
                    })}
                  </code>
                </div>
                {sealCopied && <Notice message={t("p21SealCopiedNotice")} />}
                <div className="form-actions" style={{ marginTop: 14 }}>
                  <button
                    type="button"
                    className="button button-secondary button-small"
                    onClick={() => void copyStatusSeal()}
                    data-testid="crypto-seal-copy-btn"
                  >
                    {sealCopied ? <Check size={14} /> : <Copy size={14} />} {t("p21SealCopyBtn")}
                  </button>
                  <Link
                    href="/verify-receipt"
                    className="button button-small"
                    onClick={() => setSealOpen(false)}
                  >
                    <ShieldCheck size={14} aria-hidden="true" /> {t("p21SealOpenVerifierBtn")}
                  </Link>
                </div>
              </div>
            </div>
          )}
        </main>
        <FloatingBackToTopButton />
        <Footer />
      </div>
    </div>
  );
}

// ============================================================================
// #7 Portable Ruvora Link Backup & Diff Restore (/app/settings)
// ============================================================================

export function ProfileBackupRestorePanel({
  currentDraft,
  onApplyBackup,
}: {
  currentDraft: ProfileBackupDraftInput;
  onApplyBackup: (backup: ProfileBackupV1) => void;
}) {
  const { t } = useLocale();
  const { showToast } = useToast();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [parsedBackup, setParsedBackup] = useState<ProfileBackupV1 | null>(null);
  const [diffs, setDiffs] = useState<ProfileBackupDiffEntry[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  function exportBackup() {
    const payload = buildProfileBackupJson(currentDraft);
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ruvora-profile-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function onFileSelected(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    if (file.size > 512_000) {
      setErrorMsg(t("p20BackupInvalid"));
      return;
    }
    const text = await file.text();
    const res = parseAndDiffProfileBackup(text, currentDraft);
    if (!res.ok) {
      setParsedBackup(null);
      setDiffs([]);
      setErrorMsg(`${t("p20BackupInvalid")} (${res.error})`);
      return;
    }
    setParsedBackup(res.backup);
    setDiffs(res.diffs);
  }

  function applyNow() {
    if (!parsedBackup) return;
    onApplyBackup(parsedBackup);
    showToast(t("p20BackupAppliedNotice"), "success");
    setParsedBackup(null);
    setDiffs([]);
    if (fileRef.current) fileRef.current.value = "";
  }

  const changedCount = diffs.filter((d) => d.changed).length;

  return (
    <section className="panel profile-backup-panel" data-testid="profile-backup-panel">
      <div className="panel-header">
        <div>
          <Eyebrow>{t("p20BackupEyebrow")}</Eyebrow>
          <h3>{t("p20BackupTitle")}</h3>
          <p className="panel-description">{t("p20BackupIntro")}</p>
        </div>
        <FileJson2 size={18} className="accent-icon" aria-hidden="true" />
      </div>

      <div className="button-row" style={{ marginTop: 12 }}>
        <button
          type="button"
          className="button button-small button-secondary"
          onClick={exportBackup}
          data-testid="profile-backup-export-btn"
        >
          <Download size={14} aria-hidden="true" /> {t("p20BackupExportBtn")}
        </button>
        <label className="button button-small button-secondary backup-import-label">
          <Upload size={14} aria-hidden="true" /> {t("p20BackupImportBtn")}
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => void onFileSelected(e)}
            style={{ display: "none" }}
            data-testid="profile-backup-import-input"
          />
        </label>
      </div>

      {errorMsg && <Notice error message={errorMsg} />}

      {parsedBackup && (
        <div className="backup-diff-box" data-testid="profile-backup-diff-box">
          <div className="panel-header" style={{ marginBottom: 10 }}>
            <strong>{t("p20BackupDiffTitle")}</strong>
            <span className="tag">{changedCount} Δ</span>
          </div>
          {changedCount === 0 ? (
            <p className="field-hint">{t("p20BackupNoChanges")}</p>
          ) : (
            <div className="backup-diff-list">
              {diffs
                .filter((d) => d.changed)
                .map((d) => (
                  <div key={d.field} className="backup-diff-row">
                    <code>{d.field}</code>
                    <span className="backup-diff-old">{d.currentValue}</span>
                    <span aria-hidden="true">→</span>
                    <strong className="backup-diff-new">{d.incomingValue}</strong>
                  </div>
                ))}
            </div>
          )}
          <div className="button-row" style={{ marginTop: 12 }}>
            <button
              type="button"
              className="button button-small"
              onClick={applyNow}
              data-testid="profile-backup-apply-btn"
            >
              <Check size={14} aria-hidden="true" /> {t("p20BackupApplyBtn")}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

// ============================================================================
// #9 Offline Browser WebCrypto HMAC-SHA256 Webhook Sandbox & cURL Generator
// ============================================================================

async function webCryptoHmacSha256Hex(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function OfflineWebhookHmacSandboxCard({
  defaultProvider = "advertiser-demo",
}: {
  defaultProvider?: string;
}) {
  const { t } = useLocale();
  const { showToast } = useToast();
  const [provider, setProvider] = useState(defaultProvider);
  const [secret, setSecret] = useState("whsec_local_sandbox_test_key_2026");
  const [timestamp, setTimestamp] = useState(() => String(Math.floor(Date.now() / 1000)));
  const [rawBody, setRawBody] = useState(
    JSON.stringify(
      {
        eventId: "evt_sandbox_001",
        type: "CONVERSION",
        amountMinor: 2500,
        currency: "EUR",
      },
      null,
      2,
    ),
  );
  const [signatureHeader, setSignatureHeader] = useState("");
  const [verifyState, setVerifyState] = useState<{
    checked: boolean;
    valid: boolean;
    withinWindow: boolean;
    skewSeconds: number;
  } | null>(null);

  async function signLocally() {
    const cleanTs = /^\d+$/.test(timestamp.trim())
      ? timestamp.trim()
      : String(Math.floor(Date.now() / 1000));
    setTimestamp(cleanTs);
    // Exact byte-for-byte signing message matching src/server/security/webhook-signature.ts
    const message = `${provider.trim()}.${cleanTs}.${rawBody}`;
    const hex = await webCryptoHmacSha256Hex(secret, message);
    const header = `t=${cleanTs},v1=${hex}`;
    setSignatureHeader(header);
    const win = evaluateWebhookReplayWindow(Number.parseInt(cleanTs, 10));
    setVerifyState({
      checked: true,
      valid: true,
      withinWindow: win.withinWindow,
      skewSeconds: win.skewSeconds,
    });
  }

  async function verifyLocally() {
    const parsed = parseWebhookSignatureHeader(signatureHeader);
    if (!parsed.validFormat || !parsed.timestampSec || !parsed.v1Hex) {
      setVerifyState({ checked: true, valid: false, withinWindow: false, skewSeconds: 0 });
      return;
    }
    const message = `${provider.trim()}.${parsed.timestampSec}.${rawBody}`;
    const expectedHex = await webCryptoHmacSha256Hex(secret, message);
    const valid = expectedHex.toLowerCase() === parsed.v1Hex.toLowerCase();
    const win = evaluateWebhookReplayWindow(parsed.timestampSec);
    setVerifyState({
      checked: true,
      valid,
      withinWindow: win.withinWindow,
      skewSeconds: win.skewSeconds,
    });
  }

  async function copyCurl() {
    const origin = typeof window !== "undefined" ? window.location.origin : "https://ruvora.app";
    const escapedBody = rawBody.replace(/'/g, "'\\''");
    const cmd = [
      `curl -X POST '${origin}/api/webhooks/${encodeURIComponent(provider.trim())}' \\`,
      `  -H 'Content-Type: application/json' \\`,
      `  -H 'x-ruvora-signature: ${signatureHeader}' \\`,
      `  -d '${escapedBody}'`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(cmd);
      showToast(t("p20HmacCurlCopied"), "success");
    } catch {
      // Clipboard fallback
    }
  }

  return (
    <section
      className="panel admin-section hmac-sandbox-card"
      data-testid="offline-hmac-webhook-sandbox"
    >
      <div className="panel-header">
        <div>
          <Eyebrow>{t("p20HmacEyebrow")}</Eyebrow>
          <h3>{t("p20HmacTitle")}</h3>
          <p className="panel-description">{t("p20HmacIntro")}</p>
        </div>
        <Terminal size={19} className="accent-icon" aria-hidden="true" />
      </div>

      <div className="form-grid" style={{ marginTop: 12 }}>
        <label className="field">
          {t("p20HmacProviderLabel")}
          <input
            value={provider}
            onChange={(e) => setProvider(e.target.value)}
            maxLength={64}
            data-testid="hmac-sandbox-provider"
          />
        </label>
        <label className="field">
          {t("p20HmacTimestampLabel")}
          <input
            value={timestamp}
            onChange={(e) => setTimestamp(e.target.value)}
            inputMode="numeric"
            data-testid="hmac-sandbox-timestamp"
          />
        </label>
        <label className="field full-width">
          {t("p20HmacSecretLabel")}
          <input
            type="text"
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
            spellCheck={false}
            autoComplete="off"
            data-testid="hmac-sandbox-secret"
          />
        </label>
        <label className="field full-width">
          {t("p20HmacPayloadLabel")}
          <textarea
            rows={4}
            value={rawBody}
            onChange={(e) => setRawBody(e.target.value)}
            className="mono-input"
            spellCheck={false}
            data-testid="hmac-sandbox-payload"
          />
        </label>
        <label className="field full-width">
          {t("p20HmacSignatureLabel")}
          <input
            value={signatureHeader}
            onChange={(e) => setSignatureHeader(e.target.value)}
            placeholder="t=1735000000,v1=..."
            className="mono-input"
            spellCheck={false}
            data-testid="hmac-sandbox-signature"
          />
        </label>
      </div>

      <div className="button-row" style={{ marginTop: 12 }}>
        <button
          type="button"
          className="button button-small"
          onClick={() => void signLocally()}
          data-testid="hmac-sandbox-sign-btn"
        >
          <Lock size={14} aria-hidden="true" /> {t("p20HmacSignBtn")}
        </button>
        <button
          type="button"
          className="button button-small button-secondary"
          onClick={() => void verifyLocally()}
          data-testid="hmac-sandbox-verify-btn"
        >
          <ShieldCheck size={14} aria-hidden="true" /> {t("p20HmacVerifyBtn")}
        </button>
        {signatureHeader && (
          <button
            type="button"
            className="button button-small button-secondary"
            onClick={() => void copyCurl()}
            data-testid="hmac-sandbox-copy-curl-btn"
          >
            <Copy size={14} aria-hidden="true" /> {t("p20HmacCopyCurlBtn")}
          </button>
        )}
      </div>

      {verifyState?.checked && (
        <div className="button-row" style={{ marginTop: 12 }} data-testid="hmac-sandbox-result">
          <span
            className={`pill-tag ${verifyState.valid ? "report-status-active" : "report-status-revoked"}`}
            data-testid="hmac-sandbox-valid-badge"
          >
            {verifyState.valid ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
            {t(verifyState.valid ? "p20HmacValidBadge" : "p20HmacInvalidBadge")}
          </span>
          <span
            className={`pill-tag ${verifyState.withinWindow ? "report-status-active" : "report-status-revoked"}`}
          >
            <Clock size={13} />
            {t(verifyState.withinWindow ? "p20HmacWindowOk" : "p20HmacWindowExpired").replace(
              "{sec}",
              String(verifyState.skewSeconds),
            )}
          </span>
        </div>
      )}
    </section>
  );
}

// ============================================================================
// #10 Advertiser Exact BigInt Campaign Burn-Rate Guardrail Badge
// ============================================================================

export function CampaignBurnGuardrailBadge({
  budgetMinor,
  spentMinor,
  dailyBudgetMinor,
  createdAt,
}: {
  budgetMinor: string;
  spentMinor: string;
  dailyBudgetMinor?: string | null;
  createdAt?: string | null;
}) {
  const { t } = useLocale();
  const guardrail = useMemo(
    () =>
      computeCampaignBurnGuardrail({
        budgetMinor,
        spentMinor,
        dailyBudgetMinor,
        createdAtIso: createdAt,
      }),
    [budgetMinor, spentMinor, dailyBudgetMinor, createdAt],
  );

  const label =
    guardrail.severity === "DEPLETED"
      ? t("p20BurnDepleted")
      : guardrail.severity === "CRITICAL_95"
        ? t("p20BurnCrit95").replace("{pct}", String(guardrail.utilizationPct))
        : guardrail.severity === "WARNING_80"
          ? t("p20BurnWarn80").replace("{pct}", String(guardrail.utilizationPct))
          : t("p20BurnHealthy").replace("{pct}", String(guardrail.utilizationPct));

  return (
    <div
      className={`burn-guardrail-strip severity-${guardrail.severity.toLowerCase()}`}
      data-testid="campaign-burn-guardrail"
      data-severity={guardrail.severity}
    >
      <span className="burn-guardrail-label">
        {guardrail.severity === "HEALTHY" ? (
          <ShieldCheck size={13} aria-hidden="true" />
        ) : (
          <AlertTriangle size={13} aria-hidden="true" />
        )}
        {label}
      </span>
      {guardrail.estimatedRunwayDays !== null && guardrail.estimatedDepletionDateIso && (
        <small className="burn-guardrail-runway">
          {t("p20BurnRunway")
            .replace("{days}", String(guardrail.estimatedRunwayDays))
            .replace("{date}", guardrail.estimatedDepletionDateIso)}
        </small>
      )}
    </div>
  );
}

export { PwaOfflineBanner } from "./ui";
