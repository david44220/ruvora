"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, useSyncExternalStore, type FormEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Calendar,
  CheckCircle2,
  Download,
  Fingerprint,
  Globe,
  KeyRound,
  Lock,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
} from "lucide-react";
import { useLocale } from "@/i18n/provider";
import type { MessageKey } from "@/i18n/messages";
import { api, minorMoney } from "@/lib/api";
import { useAction, useResource } from "@/lib/hooks";
import { formatIndicativeCurrencyFromEurMinor, type DisplayCurrencyCode } from "@/lib/pass22";
import {
  evaluateCampaignPreflightReadiness,
  getCockpitModeSnapshot,
  SERVER_COCKPIT_MODE,
  setCockpitMode,
  simulatePublicEventPrizes,
  subscribeCockpitMode,
  type CockpitViewMode,
  type EmergencyAlertInspection,
  type ForensicWatermarkLookupResult,
  type PublicEventTierPresetKey,
  type PublicProofOfLiabilitiesRoot,
  type TrustedDeviceItem,
} from "@/lib/pass23";
import type { User } from "@/lib/types";
import { Eyebrow, Footer, Notice, PublicNav } from "./ui";
import { IndicativeCurrencySelector } from "./pass22-security-merkle-ux";
import { HelpTip } from "./pass24-clarity-chrome";

export type CampaignPreflightCardInput = Parameters<typeof evaluateCampaignPreflightReadiness>[0];

export const DEVICE_CHALLENGE_STORAGE_KEY = "ruvora_pending_device_challenge";

export interface PendingDeviceChallengeState {
  challengeToken: string;
  deviceLabel: string;
  mfaAvailable: boolean;
  expiresAt: string;
}

export function useCockpitViewMode(): CockpitViewMode {
  return useSyncExternalStore(
    subscribeCockpitMode,
    getCockpitModeSnapshot,
    () => SERVER_COCKPIT_MODE,
  );
}

// ============================================================================
// #4 New-Device Step-Up Challenge Page (/device-challenge)
// ============================================================================

const noopSubscribe = () => () => {};
let cachedChallengeRaw: string | null | undefined = undefined;
let cachedChallengeState: PendingDeviceChallengeState | null = null;

function readPendingDeviceChallengeSnapshot(): PendingDeviceChallengeState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(DEVICE_CHALLENGE_STORAGE_KEY);
    if (raw === cachedChallengeRaw) return cachedChallengeState;
    cachedChallengeRaw = raw;
    if (!raw) {
      cachedChallengeState = null;
      return null;
    }
    const parsed = JSON.parse(raw) as PendingDeviceChallengeState;
    cachedChallengeState = parsed && typeof parsed.challengeToken === "string" ? parsed : null;
    return cachedChallengeState;
  } catch {
    return null;
  }
}

export function DeviceChallengePageClient() {
  const { t } = useLocale();
  const router = useRouter();
  const action = useAction();
  const hydrated = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
  const challenge = useSyncExternalStore(
    noopSubscribe,
    readPendingDeviceChallengeSnapshot,
    () => null,
  );
  const [method, setMethod] = useState<"EMAIL_OTP" | "TOTP">("EMAIL_OTP");
  const [code, setCode] = useState("");

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!challenge) return;
    const res = await action.run(() =>
      api<{ user: User; returnTo: string }>("/auth/device-challenge/verify", {
        challengeToken: challenge.challengeToken,
        code: code.replace(/\s+/g, ""),
        method,
      }),
    );
    if (res) {
      try {
        window.sessionStorage.removeItem(DEVICE_CHALLENGE_STORAGE_KEY);
        cachedChallengeRaw = null;
        cachedChallengeState = null;
      } catch {
        // Ignore storage cleanup error
      }
      router.push(res.user.onboarded ? res.returnTo : "/onboarding");
      router.refresh();
    }
  }

  return (
    <>
      <PublicNav />
      <main id="main" className="p23-security-shell" data-testid="device-challenge-page">
        <div className="p23-security-card">
          <Eyebrow>{t("p23ChallengePageEyebrow")}</Eyebrow>
          <h1 style={{ margin: 0 }}>{t("p23ChallengePageTitle")}</h1>
          <p className="muted-copy" style={{ margin: 0 }}>
            {t("p23ChallengePageSub")}
          </p>

          {!hydrated ? null : !challenge ? (
            <>
              <Notice error message={t("p23ChallengeMissingToken")} />
              <div>
                <Link href="/login" className="button button-small">
                  <ArrowLeft size={14} aria-hidden="true" /> {t("p23ChallengeBackLogin")}
                </Link>
              </div>
            </>
          ) : (
            <form onSubmit={onSubmit} className="form-stack">
              <div className="p23-pol-stat">
                <span className="field-hint">{t("p23ChallengeDeviceLabel")}</span>
                <strong data-testid="device-challenge-label">{challenge.deviceLabel}</strong>
              </div>

              {challenge.mfaAvailable && (
                <div className="pill-row" role="group" aria-label={t("p23ChallengeCodeLabel")}>
                  <button
                    type="button"
                    className={`pill-btn ${method === "EMAIL_OTP" ? "is-active" : ""}`}
                    onClick={() => setMethod("EMAIL_OTP")}
                    data-testid="device-challenge-method-email"
                  >
                    {t("p23ChallengeMethodEmail")}
                  </button>
                  <button
                    type="button"
                    className={`pill-btn ${method === "TOTP" ? "is-active" : ""}`}
                    onClick={() => setMethod("TOTP")}
                    data-testid="device-challenge-method-totp"
                  >
                    {t("p23ChallengeMethodTotp")}
                  </button>
                </div>
              )}

              <label className="field">
                <span>{t("p23ChallengeCodeLabel")}</span>
                <input
                  className="p23-otp-input"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  minLength={6}
                  pattern="[0-9]{6}"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="000000"
                  required
                  data-testid="device-challenge-code-input"
                />
              </label>

              <p className="field-hint" style={{ margin: 0 }}>
                {t("p23ChallengeDevHint")}
              </p>

              {action.notice && <Notice message={action.notice} error={action.failed} />}

              <div className="button-row">
                <button
                  type="submit"
                  className="button"
                  disabled={action.busy || code.length !== 6}
                  data-testid="device-challenge-submit-btn"
                >
                  <ShieldCheck size={16} aria-hidden="true" />
                  {t(action.busy ? "working" : "p23ChallengeSubmit")}
                </button>
                <Link href="/login" className="button button-secondary button-small">
                  {t("p23ChallengeBackLogin")}
                </Link>
              </div>
            </form>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}

// ============================================================================
// #5 Safe-GET "Not Me" Emergency Lock Page (/security-alert/[token])
// ============================================================================

export function SafeGetNotMeAlertPageClient({
  token,
  initialInspection,
}: {
  token: string;
  initialInspection: EmergencyAlertInspection;
}) {
  const { t, locale } = useLocale();
  const action = useAction();
  const [lockedResult, setLockedResult] = useState<{
    locked: boolean;
    revokedSessions: number;
  } | null>(null);

  async function confirmEmergencyLock() {
    const res = await action.run(() =>
      api<{ locked: boolean; revokedSessions: number }>(
        `/public/security-alert/${encodeURIComponent(token)}/lock`,
        {},
      ),
    );
    if (res?.locked) {
      setLockedResult(res);
    }
  }

  return (
    <>
      <PublicNav />
      <main id="main" className="p23-security-shell" data-testid="safe-get-not-me-page">
        <div className="p23-security-card">
          <Eyebrow>{t("p23NotMeEyebrow")}</Eyebrow>

          {lockedResult ? (
            <div className="form-stack" data-testid="not-me-locked-confirmation">
              <h1 style={{ margin: 0 }}>
                <ShieldCheck
                  size={24}
                  style={{ display: "inline", verticalAlign: "-4px", marginRight: 8 }}
                />
                {t("p23NotMeLockedTitle")}
              </h1>
              <Notice
                message={t("p23NotMeLockedBody").replace(
                  "{count}",
                  String(lockedResult.revokedSessions),
                )}
              />
              <div className="button-row">
                <Link href="/status" className="button button-small">
                  {t("p23NotMeViewStatus")}
                </Link>
                <Link href="/" className="button button-secondary button-small">
                  {t("p23NotMeBackHome")}
                </Link>
              </div>
            </div>
          ) : !initialInspection.valid ? (
            <div className="form-stack" data-testid="not-me-invalid-state">
              <h1 style={{ margin: 0 }}>{t("p23NotMeInvalidTitle")}</h1>
              <Notice error message={t("p23NotMeInvalidBody")} />
              <div className="button-row">
                <Link href="/" className="button button-small button-secondary">
                  {t("p23NotMeBackHome")}
                </Link>
              </div>
            </div>
          ) : (
            <div className="form-stack">
              <h1 style={{ margin: 0 }}>
                <ShieldAlert
                  size={24}
                  style={{ display: "inline", verticalAlign: "-4px", marginRight: 8 }}
                />
                {t("p23NotMeTitle")}
              </h1>

              <div className="p23-safeget-banner" data-testid="safe-get-readonly-banner">
                <strong>Safe-GET:</strong> {t("p23NotMeReadOnlyNotice")}
              </div>

              <div className="p23-pol-grid">
                <div className="p23-pol-stat">
                  <span className="field-hint">{t("p23NotMeEventLabel")}</span>
                  <strong className="mono">{initialInspection.triggerEvent}</strong>
                </div>
                {initialInspection.issuedAt && (
                  <div className="p23-pol-stat">
                    <span className="field-hint">{t("p23NotMeIssuedLabel")}</span>
                    <strong>
                      {new Date(initialInspection.issuedAt).toLocaleString(
                        locale === "fr" ? "fr-FR" : "en-US",
                      )}
                    </strong>
                  </div>
                )}
                {initialInspection.expiresAt && (
                  <div className="p23-pol-stat">
                    <span className="field-hint">{t("p23NotMeExpiresLabel")}</span>
                    <strong>
                      {new Date(initialInspection.expiresAt).toLocaleString(
                        locale === "fr" ? "fr-FR" : "en-US",
                      )}
                    </strong>
                  </div>
                )}
              </div>

              {action.notice && <Notice message={action.notice} error={action.failed} />}

              <div className="button-row">
                <button
                  type="button"
                  className="p23-danger-btn"
                  disabled={action.busy}
                  onClick={() => void confirmEmergencyLock()}
                  data-testid="not-me-confirm-lock-btn"
                >
                  <Lock size={16} aria-hidden="true" />
                  {t(action.busy ? "p23NotMeLocking" : "p23NotMeLockBtn")}
                </button>
                <Link href="/" className="button button-secondary button-small">
                  {t("p23NotMeBackHome")}
                </Link>
              </div>
            </div>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}

// ============================================================================
// #4 New-Device Step-Up Policy & Trusted Devices Panel (/app/security?tab=sessions)
// ============================================================================

interface DeviceStepUpState {
  requireNewDeviceStepUp: boolean;
  devices: TrustedDeviceItem[];
}

export function NewDeviceStepUpAndTrustedDevicesPanel() {
  const { t, locale } = useLocale();
  const state = useResource<DeviceStepUpState>("/security/device-stepup");
  const action = useAction();

  async function togglePolicy(nextVal: boolean) {
    const res = await action.run(
      () =>
        api<{ requireNewDeviceStepUp: boolean }>("/security/device-stepup", {
          requireNewDeviceStepUp: nextVal,
        }),
      t("p23DeviceStepUpSaved"),
    );
    if (res) await state.reload();
  }

  async function revokeDevice(id: string) {
    const res = await action.run(
      () =>
        api<{ revoked: boolean }>(`/security/trusted-devices/${encodeURIComponent(id)}/revoke`, {}),
      t("p23TrustedDeviceRevoked"),
    );
    if (res) await state.reload();
  }

  const enabled = Boolean(state.data?.requireNewDeviceStepUp);
  const devices = state.data?.devices ?? [];

  return (
    <section className="panel" data-testid="device-stepup-panel">
      <div className="panel-header">
        <div>
          <h3>{t("p23DeviceStepUpTitle")}</h3>
          <p className="panel-description">{t("p23DeviceStepUpSub")}</p>
        </div>
        <Smartphone size={18} className="accent-icon" aria-hidden="true" />
      </div>

      <label className="p23-check-row" style={{ marginTop: 12 }}>
        <input
          type="checkbox"
          checked={enabled}
          disabled={action.busy || state.loading}
          onChange={(e) => void togglePolicy(e.target.checked)}
          data-testid="device-stepup-toggle-checkbox"
        />
        <span>{t("p23DeviceStepUpToggle")}</span>
      </label>

      {action.notice && <Notice message={action.notice} error={action.failed} />}

      <div style={{ marginTop: 14 }}>
        <h4 style={{ margin: "0 0 8px 0" }}>{t("p23TrustedDevicesTitle")}</h4>
        {devices.length === 0 ? (
          <p className="field-hint">{t("p23TrustedDevicesEmpty")}</p>
        ) : (
          <div className="list-stack">
            {devices.map((d) => (
              <div
                key={d.id}
                className="p23-pol-stat"
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                }}
                data-testid={`trusted-device-row-${d.id}`}
              >
                <div>
                  <strong>{d.label}</strong>{" "}
                  {d.current && (
                    <span className="pill-tag report-status-active">
                      {t("p23TrustedDeviceCurrent")}
                    </span>
                  )}
                  <div className="field-hint">
                    {t("p23TrustedDeviceLastSeen")}:{" "}
                    {new Date(d.lastSeenAt).toLocaleString(locale === "fr" ? "fr-FR" : "en-US")}
                  </div>
                </div>
                <button
                  type="button"
                  className="button button-small button-secondary"
                  disabled={action.busy}
                  onClick={() => void revokeDevice(d.id)}
                  data-testid={`trusted-device-revoke-${d.id}`}
                >
                  <Trash2 size={13} aria-hidden="true" /> {t("p23TrustedDeviceRevoke")}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

// ============================================================================
// #2 Forensic Export Watermark Lookup + #3 Admin IP/CIDR Allowlist (/admin?tab=audit)
// ============================================================================

interface AdminIpAllowlistPayload {
  cidrs: string[];
  currentIp: string;
  currentIpMatches: boolean;
}

export function AdminIpAllowlistAndWatermarkPanel() {
  const { t, locale } = useLocale();
  const searchParams = useSearchParams();
  const ipState = useResource<AdminIpAllowlistPayload>("/admin/ip-allowlist");
  const ipAction = useAction();
  const wmAction = useAction();

  const [cidrsDraft, setCidrsDraft] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [wmCode, setWmCode] = useState(() => (searchParams.get("watermark") ?? "").toUpperCase());
  const [wmResult, setWmResult] = useState<ForensicWatermarkLookupResult | null>(null);

  const effectiveCidrsText = cidrsDraft ?? ipState.data?.cidrs.join("\n") ?? "";

  async function saveAllowlist(e: FormEvent) {
    e.preventDefault();
    const lines = effectiveCidrsText
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const res = await ipAction.run(
      () =>
        api<AdminIpAllowlistPayload>("/admin/ip-allowlist", {
          cidrs: lines,
          reason: reason.trim(),
        }),
      t("p23AdminIpSaved"),
    );
    if (res) {
      setCidrsDraft(null);
      setReason("");
      await ipState.reload();
    }
  }

  function addCurrentIpToDraft() {
    const cur = ipState.data?.currentIp;
    if (!cur) return;
    const suffix = cur.includes(":") ? "/128" : "/32";
    const entry = `${cur}${suffix}`;
    const existing = effectiveCidrsText
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!existing.includes(entry)) {
      setCidrsDraft([...existing, entry].join("\n"));
    }
  }

  async function lookupWatermark(e: FormEvent) {
    e.preventDefault();
    const cleaned = wmCode.trim().toUpperCase();
    if (!cleaned) return;
    const res = await wmAction.run(() =>
      api<ForensicWatermarkLookupResult>(
        `/admin/watermarks/lookup?code=${encodeURIComponent(cleaned)}`,
      ),
    );
    if (res) setWmResult(res);
  }

  const activeCount = ipState.data?.cidrs.length ?? 0;

  return (
    <div className="dashboard-grid" style={{ marginTop: 16 }}>
      {/* #3 Admin IP/CIDR Allowlist */}
      <section className="panel" data-testid="admin-ip-allowlist-panel">
        <div className="panel-header">
          <div>
            <h3 className="inline-flex-gap">
              <Globe size={18} aria-hidden="true" />
              {t("p23AdminIpTitle")}
            </h3>
            <p className="panel-description">{t("p23AdminIpSub")}</p>
          </div>
          <span
            className={`pill-tag ${activeCount > 0 ? "report-status-active" : ""}`}
            data-testid="admin-ip-allowlist-status"
          >
            {activeCount > 0
              ? t("p23AdminIpActiveStatus").replace("{count}", String(activeCount))
              : t("p23AdminIpOpenStatus")}
          </span>
        </div>

        {ipState.data?.currentIp && (
          <p className="field-hint" style={{ marginTop: 8 }}>
            {t("p23AdminIpCurrentLabel")}:{" "}
            <code className="p23-mono-chip" data-testid="admin-detected-ip">
              {ipState.data.currentIp}
            </code>
          </p>
        )}

        <form onSubmit={saveAllowlist} className="form-stack" style={{ marginTop: 10 }}>
          <label className="field">
            <span>{t("p23AdminIpTextareaLabel")}</span>
            <textarea
              rows={3}
              value={effectiveCidrsText}
              onChange={(e) => setCidrsDraft(e.target.value)}
              placeholder={t("p23AdminIpTextareaPlaceholder")}
              data-testid="admin-ip-cidrs-input"
            />
          </label>
          <label className="field">
            <span>{t("p23AdminIpReasonLabel")}</span>
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t("p23AdminIpReasonPlaceholder")}
              minLength={6}
              maxLength={300}
              required
              data-testid="admin-ip-reason-input"
            />
          </label>
          <div className="button-row">
            <button
              type="button"
              className="button button-small button-secondary"
              onClick={addCurrentIpToDraft}
              data-testid="admin-ip-add-current-btn"
            >
              {t("p23AdminIpAddCurrentBtn")}
            </button>
            <button
              type="submit"
              className="button button-small"
              disabled={ipAction.busy || reason.trim().length < 6}
              data-testid="admin-ip-save-btn"
            >
              <Shield size={14} aria-hidden="true" /> {t("p23AdminIpSaveBtn")}
            </button>
          </div>
        </form>
        {ipAction.notice && <Notice message={ipAction.notice} error={ipAction.failed} />}
      </section>

      {/* #2 Forensic Export Watermark Attribution Lookup */}
      <section className="panel" data-testid="admin-watermark-lookup-panel">
        <div className="panel-header">
          <div>
            <h3 className="inline-flex-gap">
              <Fingerprint size={18} aria-hidden="true" />
              {t("p23WatermarkSectionTitle")}
              <HelpTip textKey="p24HelpWatermark" align="left" />
            </h3>
            <p className="panel-description">{t("p23WatermarkSectionSub")}</p>
          </div>
        </div>

        <form onSubmit={lookupWatermark} className="form-stack" style={{ marginTop: 10 }}>
          <label className="field">
            <span>X-Ruvora-Watermark</span>
            <input
              value={wmCode}
              onChange={(e) => setWmCode(e.target.value.toUpperCase())}
              placeholder={t("p23WatermarkPlaceholder")}
              spellCheck={false}
              maxLength={24}
              required
              data-testid="admin-watermark-code-input"
            />
          </label>
          <div className="button-row">
            <button
              type="submit"
              className="button button-small"
              disabled={wmAction.busy || !wmCode.trim()}
              data-testid="admin-watermark-lookup-btn"
            >
              <Search size={14} aria-hidden="true" /> {t("p23WatermarkLookupBtn")}
            </button>
          </div>
        </form>
        {wmAction.notice && <Notice message={wmAction.notice} error={wmAction.failed} />}

        {wmResult && (
          <div style={{ marginTop: 12 }} data-testid="admin-watermark-lookup-result">
            {!wmResult.found || !wmResult.watermark ? (
              <Notice error message={t("p23WatermarkNotFound")} />
            ) : (
              <div className="p23-wm-result">
                <strong>
                  <CheckCircle2
                    size={15}
                    style={{ display: "inline", verticalAlign: "-2px", marginRight: 6 }}
                  />
                  {t("p23WatermarkFoundTitle")} · {wmResult.watermark.code}
                </strong>
                <div className="p23-wm-grid">
                  <div>
                    <span className="field-hint">{t("p23WatermarkActor")}</span>
                    <div>
                      <strong>{wmResult.watermark.actorDisplayName}</strong>
                      {wmResult.watermark.actorHandle
                        ? ` (@${wmResult.watermark.actorHandle})`
                        : ""}
                    </div>
                  </div>
                  <div>
                    <span className="field-hint">{t("p23WatermarkKind")}</span>
                    <div className="mono">{wmResult.watermark.exportKind}</div>
                  </div>
                  <div>
                    <span className="field-hint">{t("p23WatermarkCreatedAt")}</span>
                    <div>
                      {new Date(wmResult.watermark.createdAt).toLocaleString(
                        locale === "fr" ? "fr-FR" : "en-US",
                      )}
                    </div>
                  </div>
                  {wmResult.watermark.artifactSha256 && (
                    <div>
                      <span className="field-hint">{t("p23WatermarkSha256")}</span>
                      <div className="p23-mono-chip">
                        {wmResult.watermark.artifactSha256.slice(0, 24)}…
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

// ============================================================================
// #6 Proof of Liabilities (Merkle-Sum Tree) Card (/economy, /status, /app/wallet)
// ============================================================================

export function ProofOfLiabilitiesCard({
  mode,
  initialRoot,
}: {
  mode: "public" | "personal";
  initialRoot?: {
    rootHash: string;
    totalLiabilitiesMinor: string;
    includedAccountsCount: number;
  } | null;
}) {
  const { t, locale } = useLocale();
  const [pol, setPol] = useState(initialRoot ?? null);

  useEffect(() => {
    if (initialRoot?.rootHash) return;
    let active = true;
    void api<PublicProofOfLiabilitiesRoot>("/public/economy/pol-root")
      .then((res) => {
        if (active) {
          setPol({
            rootHash: res.rootHash,
            totalLiabilitiesMinor: res.totalLiabilitiesMinor,
            includedAccountsCount: res.includedAccountsCount,
          });
        }
      })
      .catch(() => {
        // Non-blocking decorative cryptographic widget
      });
    return () => {
      active = false;
    };
  }, [initialRoot]);

  return (
    <section
      className="p23-pol-card"
      id="proof-of-liabilities"
      data-testid={`pol-merkle-sum-card-${mode}`}
    >
      <div className="panel-header">
        <div>
          <h3 style={{ margin: 0 }} className="inline-flex-gap">
            <ShieldCheck size={18} className="accent-icon" aria-hidden="true" />
            {t("p23PolCardTitle")}
          </h3>
          <p className="panel-description" style={{ marginTop: 4 }}>
            {t("p23PolCardSub")}
          </p>
        </div>
        <span className="pill-tag report-status-active">Merkle-Sum · BigInt</span>
      </div>

      {pol && (
        <div className="p23-pol-grid">
          <div className="p23-pol-stat">
            <span className="field-hint">{t("p23PolTotalLabel")}</span>
            <strong data-testid="pol-total-liabilities">
              {minorMoney(pol.totalLiabilitiesMinor, locale)}
            </strong>
          </div>
          <div className="p23-pol-stat">
            <span className="field-hint">{t("p23PolAccountsLabel")}</span>
            <strong data-testid="pol-accounts-count">{pol.includedAccountsCount}</strong>
          </div>
          <div className="p23-pol-stat">
            <span className="field-hint">{t("p23PolRootHashLabel")}</span>
            <code className="p23-mono-chip" data-testid="pol-root-hash">
              {pol.rootHash.slice(0, 24)}…
            </code>
          </div>
        </div>
      )}

      <div className="button-row">
        {mode === "personal" ? (
          <>
            <a
              href="/api/wallet/proof-of-liabilities?download=1"
              download
              className="button button-small"
              data-testid="wallet-download-pol-btn"
            >
              <Download size={14} aria-hidden="true" /> {t("p23PolDownloadBtn")}
            </a>
            <Link
              href="/verify-receipt"
              className="button button-small button-secondary"
              data-testid="wallet-pol-verify-link"
            >
              <ShieldCheck size={14} aria-hidden="true" /> {t("p23PolVerifyBtn")}
            </Link>
          </>
        ) : (
          <>
            <Link
              href="/app/wallet"
              className="button button-small"
              data-testid="public-pol-wallet-link"
            >
              <KeyRound size={14} aria-hidden="true" /> {t("p23PolStatusLink")}
            </Link>
            <Link href="/verify-receipt" className="button button-small button-secondary">
              {t("p23PolVerifyBtn")}
            </Link>
          </>
        )}
      </div>
    </section>
  );
}

// ============================================================================
// #7 RFC 5545 Security & Withdrawal Guard Unlock Calendar Button
// ============================================================================

export function SecurityUnlockCalendarButton() {
  const { t } = useLocale();
  return (
    <div style={{ marginTop: 10, display: "grid", gap: 4 }}>
      <div>
        <a
          href="/api/wallet/guard/unlock.ics"
          download="ruvora-security-unlocks.ics"
          className="button button-small button-secondary"
          data-testid="wallet-guard-unlock-ics-btn"
        >
          <Calendar size={14} aria-hidden="true" /> {t("p23GuardIcsBtn")}
        </a>
      </div>
      <span className="field-hint">{t("p23GuardIcsHint")}</span>
    </div>
  );
}

// ============================================================================
// #8 Signed Creator Performance Attestation Card (/app/creator?tab=monetization)
// ============================================================================

export function CreatorPerformanceAttestationCard() {
  const { t } = useLocale();
  return (
    <section className="panel" data-testid="creator-performance-attestation-card">
      <div className="panel-header">
        <div>
          <h3 className="inline-flex-gap">
            <Award size={18} className="accent-icon" aria-hidden="true" />
            {t("p23CreatorAttTitle")}
          </h3>
          <p className="panel-description">{t("p23CreatorAttSub")}</p>
        </div>
        <span className="pill-tag report-status-active">{t("p23CreatorAttZeroEurBadge")}</span>
      </div>
      <div className="button-row" style={{ marginTop: 12 }}>
        <a
          href="/api/creator/performance-attestation?download=1"
          download
          className="button button-small"
          data-testid="creator-download-perf-attestation-btn"
        >
          <Download size={14} aria-hidden="true" /> {t("p23CreatorAttDownloadBtn")}
        </a>
        <Link
          href="/verify-receipt"
          className="button button-small button-secondary"
          data-testid="creator-verify-perf-attestation-link"
        >
          <ShieldCheck size={14} aria-hidden="true" /> {t("p23CreatorAttVerifyBtn")}
        </Link>
      </div>
      <p className="field-hint" style={{ marginTop: 8 }}>
        {t("p23WatermarkHeaderHint")}
      </p>
    </section>
  );
}

// ============================================================================
// #9 Public Sponsored Event Prize & Tier Simulator (10,000 bps BigInt)
// ============================================================================

export function PublicEventPrizeSimulatorCard() {
  const { t, locale } = useLocale();
  const [poolEur, setPoolEur] = useState("1000");
  const [preset, setPreset] = useState<PublicEventTierPresetKey>("TOP_10");
  const [displayCurrency, setDisplayCurrency] = useState<DisplayCurrencyCode>("EUR");

  const simulation = useMemo(() => {
    const parsed = Number.parseFloat(poolEur.replace(",", "."));
    const safePoolEur = Number.isFinite(parsed) && parsed > 0 ? parsed : 1000;
    return simulatePublicEventPrizes({ poolEur: safePoolEur, preset, participants: 50 });
  }, [poolEur, preset]);

  return (
    <section
      className="p23-sim-card"
      id="event-prize-simulator"
      data-testid="public-event-prize-simulator"
    >
      <div className="panel-header">
        <div>
          <h2 style={{ margin: 0 }}>{t("p23EventSimTitle")}</h2>
          <p className="muted-copy" style={{ marginTop: 4 }}>
            {t("p23EventSimSub")}
          </p>
        </div>
        <span className="pill-tag">10,000 bps · 0 EUR / 0 RU</span>
      </div>

      <IndicativeCurrencySelector
        value={displayCurrency}
        onChange={setDisplayCurrency}
        testId="event-sim-currency-selector"
      />

      <div className="p23-sim-controls">
        <label className="field">
          <span>{t("p23EventSimPoolLabel")}</span>
          <input
            type="number"
            min={50}
            max={250000}
            step={10}
            value={poolEur}
            onChange={(e) => setPoolEur(e.target.value)}
            data-testid="event-sim-pool-input"
          />
        </label>
        <label className="field">
          <span>{t("p23EventSimPresetLabel")}</span>
          <select
            value={preset}
            onChange={(e) => setPreset(e.target.value as PublicEventTierPresetKey)}
            data-testid="event-sim-preset-select"
          >
            <option value="TOP_1">{t("p23EventSimPresetTop1")}</option>
            <option value="TOP_3">{t("p23EventSimPresetTop3")}</option>
            <option value="TOP_10">{t("p23EventSimPresetTop10")}</option>
            <option value="TOP_25">{t("p23EventSimPresetTop25")}</option>
          </select>
        </label>
      </div>

      <div className="p23-sim-table-wrap">
        <table className="p23-sim-table">
          <thead>
            <tr>
              <th>{t("p23EventSimRankCol")}</th>
              <th>{t("p23EventSimShareCol")}</th>
              <th>{t("p23EventSimPerWinnerCol")}</th>
              <th>{t("p23EventSimTierTotalCol")}</th>
            </tr>
          </thead>
          <tbody>
            {simulation.tiers.map((row) => {
              const rankLabel =
                row.rankFrom === row.rankTo
                  ? `#${row.rankFrom}`
                  : `#${row.rankFrom}–#${row.rankTo}`;
              return (
                <tr key={rankLabel} data-testid={`event-sim-row-${row.rankFrom}-${row.rankTo}`}>
                  <td>
                    <strong>{rankLabel}</strong>
                  </td>
                  <td>
                    {row.shareBps} bps ({(row.shareBps / 100).toFixed(2)}%)
                  </td>
                  <td>
                    {formatIndicativeCurrencyFromEurMinor(
                      row.perWinnerMinor,
                      displayCurrency,
                      locale,
                    )}
                  </td>
                  <td>
                    <strong>
                      {formatIndicativeCurrencyFromEurMinor(
                        row.tierPoolMinor,
                        displayCurrency,
                        locale,
                      )}
                    </strong>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="field-hint" style={{ margin: 0 }} data-testid="event-sim-invariant">
        <CheckCircle2
          size={14}
          style={{ display: "inline", verticalAlign: "-2px", marginRight: 5 }}
        />
        {t("p23EventSimExactInvariant")}
      </p>
    </section>
  );
}

// ============================================================================
// #10 Advertiser Campaign Pre-Flight Readiness Score (0-100)
// ============================================================================

const PREFLIGHT_LABEL_MAP: Record<string, MessageKey> = {
  brief: "p23PreflightCritTitle",
  webhook: "p23PreflightCritObjective",
  budgetCapacity: "p23PreflightCritBudget",
  destinationUrl: "p23PreflightCritLanding",
  schedule: "p23PreflightCritSchedule",
  targeting: "p23PreflightCritTargeting",
};

export function CampaignPreflightReadinessCard({ input }: { input: CampaignPreflightCardInput }) {
  const { t } = useLocale();
  const result = useMemo(() => evaluateCampaignPreflightReadiness(input), [input]);
  const isReady = result.status === "READY";
  const barColor = result.score >= 80 ? "#0f766e" : result.score >= 50 ? "#b45309" : "#b91c1c";

  return (
    <div className="p23-preflight-card" data-testid="campaign-preflight-readiness-card">
      <div className="p23-preflight-head">
        <strong>
          {t("p23PreflightTitle")}:{" "}
          <span data-testid="campaign-preflight-score">{result.score}/100</span>
        </strong>
        <span
          className={`pill-tag ${isReady ? "report-status-active" : ""}`}
          data-testid="campaign-preflight-badge"
        >
          {t(isReady ? "p23PreflightReady" : "p23PreflightNeedsWork")}
        </span>
      </div>
      <div className="p23-preflight-bar" aria-hidden="true">
        <span style={{ width: `${result.score}%`, background: barColor }} />
      </div>
      <ul className="p23-preflight-list">
        {result.checks.map((c) => (
          <li key={c.id} className="p23-preflight-item">
            <span className={`p23-preflight-dot ${c.passed ? "ok" : "pending"}`} />
            <span>{t(PREFLIGHT_LABEL_MAP[c.id] ?? "p23PreflightCritTitle")}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ============================================================================
// #11 Customizable /app Cockpit Mode Switch (Essentiel vs Complet)
// ============================================================================

export function CockpitViewModeSwitch() {
  const { t } = useLocale();
  const mode = useCockpitViewMode();

  return (
    <div
      className="p23-cockpit-switch"
      role="group"
      aria-label={t("p23CockpitModeLabel")}
      data-testid="cockpit-mode-switch"
    >
      <button
        type="button"
        aria-pressed={mode === "essential"}
        onClick={() => setCockpitMode("essential")}
        data-testid="cockpit-mode-essential-btn"
      >
        {t("p23CockpitModeEssential")}
      </button>
      <button
        type="button"
        aria-pressed={mode === "full"}
        onClick={() => setCockpitMode("full")}
        data-testid="cockpit-mode-full-btn"
      >
        {t("p23CockpitModeFull")}
      </button>
    </div>
  );
}

// ============================================================================
// #12 Sequential Prev/Next Navigation (.seq-nav + Alt+← / Alt+→)
// ============================================================================

export function SequentialEntityNav({
  kind,
  prev,
  next,
}: {
  kind: "offer" | "event";
  prev: { href: string; title: string } | null;
  next: { href: string; title: string } | null;
}) {
  const { t } = useLocale();
  const router = useRouter();

  useEffect(() => {
    if (!prev && !next) return;
    function onKeyDown(e: KeyboardEvent) {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === "ArrowLeft" && prev) {
        e.preventDefault();
        router.push(prev.href);
      } else if (e.key === "ArrowRight" && next) {
        e.preventDefault();
        router.push(next.href);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [prev, next, router]);

  if (!prev && !next) return null;

  return (
    <nav className="seq-nav" aria-label={t("p23SeqNavAria")} data-testid={`seq-nav-${kind}`}>
      {prev ? (
        <Link href={prev.href} className="seq-nav-link prev" data-testid="seq-nav-prev">
          <span className="seq-nav-kicker">
            <ArrowLeft size={12} style={{ display: "inline", verticalAlign: "-2px" }} />{" "}
            {t(kind === "offer" ? "p23SeqPrevOffer" : "p23SeqPrevEvent")}
          </span>
          <span className="seq-nav-title">{prev.title}</span>
        </Link>
      ) : (
        <span />
      )}

      <span className="seq-nav-hint" aria-hidden="true">
        {t("p23SeqHint")}
      </span>

      {next ? (
        <Link href={next.href} className="seq-nav-link next" data-testid="seq-nav-next">
          <span className="seq-nav-kicker">
            {t(kind === "offer" ? "p23SeqNextOffer" : "p23SeqNextEvent")}{" "}
            <ArrowRight size={12} style={{ display: "inline", verticalAlign: "-2px" }} />
          </span>
          <span className="seq-nav-title">{next.title}</span>
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}

export { FooterMerkleFreshnessPill } from "./pass23-footer-pill";
