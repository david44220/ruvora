"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Eye,
  FileCode2,
  GitBranch,
  Globe2,
  KeyRound,
  Layers3,
  Link2,
  Lock,
  Shield,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Wallet,
} from "lucide-react";
import { useLocale } from "@/i18n/provider";
import { api, minorMoney, ruNumber } from "@/lib/api";
import { useAction, useResource } from "@/lib/hooks";
import { canonicalizeJson } from "@/lib/pass18";
import { verifyEd25519SignatureWebCrypto, type Ed25519VerifyStatus } from "@/lib/pass21";
import {
  buildVectorBarChartSvg,
  INDICATIVE_DISPLAY_CURRENCIES,
  type DisplayCurrencyCode,
  type SavedDestinationView,
  type SessionPolicyView,
  type SignedMerkleCheckpointEnvelope,
  type SignedViewKeyPortfolioEnvelope,
  type VectorChartBar,
  type WatchOnlyViewKeyItem,
  type WithdrawalGuardView,
} from "@/lib/pass22";
import { PublicAmbientStage } from "./pass28-public-bento-ux";
import { maskSensitiveText } from "@/lib/pass27";
import { usePrivacyEye } from "./pass17-visual-ux";
import { UnsavedChangesPill } from "./pass25-clarity-ux";
import { WithdrawalGuardSimulatorCard } from "./pass25-security-audit-ux";
import type { CockpitSummary } from "@/lib/types";
import { OfflineSha256VerifierCard } from "./pass18-clarity-crypto";
import { SecurePasswordInput } from "./pass20-security-status-ux";
import {
  AccessibilityToggles,
  ArchivalPrintCartouche,
  ReadingProgressBar,
} from "./pass22-a11y-chrome";
import { FloatingBackToTopButton, HelpTip, ZenModeToggle } from "./pass24-clarity-chrome";
import { useToast } from "./toast";
import { Empty, Eyebrow, Footer, Notice, Orb, PublicNav } from "./ui";

export { AccessibilityToggles, ArchivalPrintCartouche, ReadingProgressBar };

// ============================================================================
// #1, #3, #7 Security Center Pass 22 Panels (/app/security)
// ============================================================================

interface Pass22SecurityState {
  antiPhishing: { configured: boolean; maskedPreview: string | null };
  sessionPolicy: SessionPolicyView;
  viewKeys: WatchOnlyViewKeyItem[];
}

export function Pass22SecurityZeroTrustPanels({
  section,
  onSessionsChanged,
}: {
  section: "auth" | "sessions" | "audit";
  onSessionsChanged?: () => void;
}) {
  const { t, locale } = useLocale();
  const { showToast } = useToast();
  const state = useResource<Pass22SecurityState>("/security/pass22-state");

  // Anti-Phishing state
  const antiAction = useAction();
  const [phrase, setPhrase] = useState("");
  const [antiPassword, setAntiPassword] = useState("");

  // Session Policy state
  const policyAction = useAction();
  const [maxSessionsDraft, setMaxSessionsDraft] = useState<string | null>(null);
  const [strictUaDraft, setStrictUaDraft] = useState<boolean | null>(null);

  // Watch-Only View Keys state (including Pass 23 Canary Honeytokens)
  const viewKeyAction = useAction();
  const [keyLabel, setKeyLabel] = useState("");
  const [keyTtl, setKeyTtl] = useState<7 | 30 | 90>(30);
  const [isCanary, setIsCanary] = useState(false);
  const [canaryAutoFreeze, setCanaryAutoFreeze] = useState(false);
  const [freshToken, setFreshToken] = useState<string | null>(null);
  const [freshWasCanary, setFreshWasCanary] = useState(false);
  const [copiedToken, setCopiedToken] = useState(false);

  const effectiveMaxSessions =
    maxSessionsDraft !== null
      ? maxSessionsDraft
      : state.data?.sessionPolicy.maxConcurrentSessions
        ? String(state.data.sessionPolicy.maxConcurrentSessions)
        : "";
  const effectiveStrictUa =
    strictUaDraft !== null
      ? strictUaDraft
      : Boolean(state.data?.sessionPolicy.strictUserAgentBinding);

  async function saveAntiPhishing(e: FormEvent) {
    e.preventDefault();
    const res = await antiAction.run(
      () =>
        api<{ configured: boolean; maskedPreview: string | null }>("/security/anti-phishing", {
          phrase: phrase.trim(),
          currentPassword: antiPassword,
        }),
      t("p22AntiPhishingSavedMsg"),
    );
    if (res) {
      setPhrase("");
      setAntiPassword("");
      await state.reload();
    }
  }

  async function clearAntiPhishing() {
    if (antiPassword.length < 12) return;
    const res = await antiAction.run(
      () =>
        api<{ configured: boolean }>("/security/anti-phishing/clear", {
          currentPassword: antiPassword,
        }),
      t("p22AntiPhishingClearedMsg"),
    );
    if (res) {
      setAntiPassword("");
      await state.reload();
    }
  }

  async function saveSessionPolicy(e: FormEvent) {
    e.preventDefault();
    const parsedMax = effectiveMaxSessions ? Number.parseInt(effectiveMaxSessions, 10) : null;
    const res = await policyAction.run(
      () =>
        api<{ evictedCount: number }>("/security/session-policy", {
          maxConcurrentSessions: parsedMax,
          strictUserAgentBinding: effectiveStrictUa,
        }),
      t("p22SessionPolicySavedMsg"),
    );
    if (res) {
      setMaxSessionsDraft(null);
      setStrictUaDraft(null);
      if (res.evictedCount > 0) {
        showToast(`${res.evictedCount} ${t("p22SessionPolicyEvictedMsg")}`, "success");
      }
      await state.reload();
      onSessionsChanged?.();
    }
  }

  async function createViewKey(e: FormEvent) {
    e.preventDefault();
    const creatingCanary = isCanary;
    const res = await viewKeyAction.run(
      () =>
        api<{ token: string; item: WatchOnlyViewKeyItem }>("/security/view-keys", {
          label: keyLabel.trim(),
          ttlDays: keyTtl,
          isCanary: creatingCanary,
          canaryAutoFreeze: creatingCanary && canaryAutoFreeze,
        }),
      creatingCanary ? t("p23CanaryCreatedNotice") : t("saved"),
    );
    if (res) {
      setFreshToken(res.token);
      setFreshWasCanary(creatingCanary);
      setKeyLabel("");
      setIsCanary(false);
      setCanaryAutoFreeze(false);
      setCopiedToken(false);
      await state.reload();
    }
  }

  async function revokeViewKey(id: string) {
    const res = await viewKeyAction.run(
      () => api<{ revoked: boolean }>(`/security/view-keys/${encodeURIComponent(id)}/revoke`, {}),
      t("p22ViewKeysStatusRevoked"),
    );
    if (res) {
      await state.reload();
    }
  }

  async function copyFreshToken() {
    if (!freshToken) return;
    try {
      await navigator.clipboard.writeText(freshToken);
    } catch {
      // Ignore clipboard failure
    }
    setCopiedToken(true);
    showToast(t("p22ViewKeysCopied"), "success");
    setTimeout(() => setCopiedToken(false), 2000);
  }

  if (section === "auth") {
    return (
      <section className="panel" data-testid="anti-phishing-panel">
        <div className="panel-header">
          <div>
            <h3>{t("p22AntiPhishingTitle")}</h3>
            <p className="panel-description">{t("p22AntiPhishingDesc")}</p>
          </div>
          <span
            className={`pill-tag ${state.data?.antiPhishing.configured ? "report-status-active" : ""}`}
            data-testid="anti-phishing-status-pill"
          >
            <ShieldCheck size={13} aria-hidden="true" />
            {t(
              state.data?.antiPhishing.configured
                ? "p22AntiPhishingStatusSet"
                : "p22AntiPhishingStatusUnset",
            )}
          </span>
        </div>

        {state.data?.antiPhishing.maskedPreview && (
          <p className="field-hint" style={{ marginTop: 8 }} data-testid="anti-phishing-preview">
            {t("p22AntiPhishingPreviewLabel")}:{" "}
            <strong className="mono">{state.data.antiPhishing.maskedPreview}</strong>
          </p>
        )}

        <form className="form-stack" onSubmit={saveAntiPhishing} style={{ marginTop: 12 }}>
          <label className="field">
            <span>{t("p22AntiPhishingPhraseLabel")}</span>
            <input
              value={phrase}
              onChange={(e) => setPhrase(e.target.value)}
              placeholder={t("p22AntiPhishingPhrasePlaceholder")}
              minLength={4}
              maxLength={48}
              required
              data-testid="anti-phishing-phrase-input"
            />
          </label>
          <SecurePasswordInput
            name="antiPhishingPassword"
            label={t("p22AntiPhishingPasswordLabel")}
            value={antiPassword}
            onChange={setAntiPassword}
            autoComplete="current-password"
            minLength={12}
            required
            testId="anti-phishing-password-input"
          />
          <div className="button-row">
            <button
              type="submit"
              className="button button-small"
              disabled={antiAction.busy}
              data-testid="anti-phishing-save-btn"
            >
              <Lock size={14} aria-hidden="true" /> {t("p22AntiPhishingSave")}
            </button>
            {state.data?.antiPhishing.configured && (
              <button
                type="button"
                className="button button-small button-secondary"
                disabled={antiAction.busy || antiPassword.length < 12}
                onClick={() => void clearAntiPhishing()}
                data-testid="anti-phishing-clear-btn"
              >
                {t("p22AntiPhishingClear")}
              </button>
            )}
          </div>
        </form>
        {antiAction.notice && <Notice message={antiAction.notice} error={antiAction.failed} />}
        <p className="field-hint" style={{ marginTop: 10 }}>
          <Shield size={13} style={{ display: "inline", verticalAlign: "-2px" }} />{" "}
          {t("p22PasswordHistoryNote")}
        </p>
      </section>
    );
  }

  if (section === "sessions") {
    return (
      <section className="panel" data-testid="session-policy-panel">
        <div className="panel-header">
          <div>
            <h3>{t("p22SessionPolicyTitle")}</h3>
            <p className="panel-description">{t("p22SessionPolicyDesc")}</p>
          </div>
          <SlidersHorizontal size={18} className="accent-icon" aria-hidden="true" />
        </div>

        <form className="form-stack" onSubmit={saveSessionPolicy} style={{ marginTop: 12 }}>
          <label className="field">
            <span>{t("p22SessionMaxLabel")}</span>
            <select
              value={effectiveMaxSessions}
              onChange={(e) => setMaxSessionsDraft(e.target.value)}
              data-testid="session-policy-max-select"
            >
              <option value="">{t("p22SessionUnlimited")}</option>
              {[1, 2, 3, 4, 5, 6, 8, 10].map((n) => (
                <option key={n} value={String(n)}>
                  {n} {t("p22SessionMaxOption")}
                </option>
              ))}
            </select>
          </label>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={effectiveStrictUa}
              onChange={(e) => setStrictUaDraft(e.target.checked)}
              data-testid="session-policy-strict-ua-checkbox"
            />
            <span>{t("p22SessionStrictUaLabel")}</span>
          </label>
          <div className="button-row">
            <button
              type="submit"
              className="button button-small"
              disabled={policyAction.busy}
              data-testid="session-policy-save-btn"
            >
              <ShieldCheck size={14} aria-hidden="true" /> {t("p22SessionPolicySave")}
            </button>
          </div>
        </form>
        {policyAction.notice && (
          <Notice message={policyAction.notice} error={policyAction.failed} />
        )}
      </section>
    );
  }

  // section === "audit" -> Watch-Only View Keys
  const viewKeys = state.data?.viewKeys ?? [];
  return (
    <section className="panel full-width" data-testid="watch-only-view-keys-panel">
      <div className="panel-header">
        <div>
          <h3>{t("p22ViewKeysTitle")}</h3>
          <p className="panel-description">{t("p22ViewKeysDesc")}</p>
        </div>
        <Link href="/audit-view" className="button button-small button-secondary">
          <Eye size={14} aria-hidden="true" /> {t("p22ViewKeysOpenPortal")}
        </Link>
      </div>

      {freshToken && (
        <div className="p22-token-secret-box" data-testid="view-key-fresh-token-box">
          <div>
            <p className="field-hint" style={{ marginBottom: 4 }}>
              {freshWasCanary ? t("p23CanaryCreatedNotice") : t("p22ViewKeysCreatedBanner")}
            </p>
            <code data-testid="view-key-fresh-token">{freshToken}</code>
          </div>
          <button
            type="button"
            className="button button-small"
            onClick={() => void copyFreshToken()}
            data-testid="view-key-copy-btn"
          >
            {copiedToken ? <Check size={14} /> : <Copy size={14} />}
            {copiedToken ? t("p22ViewKeysCopied") : t("p22ViewKeysCopyBtn")}
          </button>
        </div>
      )}

      <form className="form-grid" onSubmit={createViewKey} style={{ marginTop: 12 }}>
        <label className="field">
          <span>{t("p22ViewKeysLabelInput")}</span>
          <input
            value={keyLabel}
            onChange={(e) => setKeyLabel(e.target.value)}
            placeholder={t("p22ViewKeysLabelPlaceholder")}
            minLength={2}
            maxLength={60}
            required
            data-testid="view-key-label-input"
          />
        </label>
        <label className="field">
          <span>{t("p22ViewKeysTtlLabel")}</span>
          <select
            value={keyTtl}
            onChange={(e) => setKeyTtl(Number(e.target.value) as 7 | 30 | 90)}
            data-testid="view-key-ttl-select"
          >
            <option value={7}>{t("p22ViewKeysTtl7")}</option>
            <option value={30}>{t("p22ViewKeysTtl30")}</option>
            <option value={90}>{t("p22ViewKeysTtl90")}</option>
          </select>
        </label>
        <div className="p23-canary-box full-width" data-testid="view-key-canary-options">
          <label className="p23-check-row">
            <input
              type="checkbox"
              checked={isCanary}
              onChange={(e) => {
                setIsCanary(e.target.checked);
                if (!e.target.checked) setCanaryAutoFreeze(false);
              }}
              data-testid="view-key-canary-checkbox"
            />
            <span>
              <strong>{t("p23CanaryToggleLabel")}</strong>
            </span>
          </label>
          {isCanary && (
            <label className="p23-check-row">
              <input
                type="checkbox"
                checked={canaryAutoFreeze}
                onChange={(e) => setCanaryAutoFreeze(e.target.checked)}
                data-testid="view-key-canary-autofreeze-checkbox"
              />
              <span>{t("p23CanaryAutoFreezeLabel")}</span>
            </label>
          )}
          <span className="field-hint">{t("p23CanaryHelp")}</span>
        </div>
        <div className="form-actions full-width">
          <button
            type="submit"
            className="button button-small"
            disabled={viewKeyAction.busy}
            data-testid="view-key-create-btn"
          >
            <KeyRound size={14} aria-hidden="true" /> {t("p22ViewKeysCreateBtn")}
          </button>
        </div>
      </form>
      {viewKeyAction.notice && (
        <Notice message={viewKeyAction.notice} error={viewKeyAction.failed} />
      )}

      <div style={{ marginTop: 16 }}>
        {viewKeys.length === 0 ? (
          <Empty>{t("p22ViewKeysEmpty")}</Empty>
        ) : (
          <div className="table-scroll">
            <table className="p21-stacked-table">
              <thead>
                <tr>
                  <th>{t("p22ViewKeysLabelInput")}</th>
                  <th>Prefix</th>
                  <th>{t("status")}</th>
                  <th>TTL</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {viewKeys.map((item) => (
                  <tr key={item.id} data-testid={`view-key-row-${item.id}`}>
                    <td data-label={t("p22ViewKeysLabelInput")}>
                      <strong>{item.label}</strong>
                      {item.isCanary && (
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 4 }}>
                          <span
                            className={`p23-canary-badge ${(item.canaryTrippedCount ?? 0) > 0 ? "tripped" : ""}`}
                            data-testid={`view-key-canary-badge-${item.id}`}
                          >
                            {t("p23CanaryBadge")}
                          </span>
                          {item.canaryAutoFreeze && (
                            <span className="p23-canary-badge">
                              {t("p23CanaryAutoFreezeBadge")}
                            </span>
                          )}
                          {(item.canaryTrippedCount ?? 0) > 0 && (
                            <span
                              className="p23-canary-badge tripped"
                              data-testid={`view-key-tripped-badge-${item.id}`}
                            >
                              {t("p23CanaryTrippedBadge").replace(
                                "{count}",
                                String(item.canaryTrippedCount),
                              )}
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                    <td data-label="Prefix">
                      <code className="mono">{item.keyPrefix}…</code>
                    </td>
                    <td data-label={t("status")}>
                      <span
                        className={`pill-tag ${item.active ? "report-status-active" : "report-status-revoked"}`}
                      >
                        {t(
                          item.revokedAt
                            ? "p22ViewKeysStatusRevoked"
                            : item.active
                              ? "p22ViewKeysStatusActive"
                              : "p22ViewKeysStatusExpired",
                        )}
                      </span>
                    </td>
                    <td data-label="TTL">
                      {new Date(item.expiresAt).toLocaleDateString(
                        locale === "fr" ? "fr-FR" : "en-US",
                      )}
                    </td>
                    <td>
                      {item.active && (
                        <button
                          type="button"
                          className="button button-small button-secondary"
                          onClick={() => void revokeViewKey(item.id)}
                          disabled={viewKeyAction.busy}
                          data-testid={`view-key-revoke-${item.id}`}
                        >
                          <Trash2 size={13} /> {t("p22ViewKeysRevokeBtn")}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

// ============================================================================
// #2 Personal Withdrawal Guard + 24h Ratchet & #5 Saved Payout Destinations
// ============================================================================

interface WalletGuardPayload {
  guard: WithdrawalGuardView;
  destinations: SavedDestinationView[];
}

export function WithdrawalGuardAndDestinationsPanel() {
  const { t, locale } = useLocale();
  const privacyHidden = usePrivacyEye();
  const state = useResource<WalletGuardPayload>("/wallet/guard");
  const guardAction = useAction();
  const destAction = useAction();

  // Guard form state (initialized from loaded guard when edited)
  const [pausedDraft, setPausedDraft] = useState<boolean | null>(null);
  const [allowlistDraft, setAllowlistDraft] = useState<boolean | null>(null);
  const [dailyEurDraft, setDailyEurDraft] = useState<string | null>(null);
  const [maxSingleEurDraft, setMaxSingleEurDraft] = useState<string | null>(null);
  const [startHourDraft, setStartHourDraft] = useState<string | null>(null);
  const [endHourDraft, setEndHourDraft] = useState<string | null>(null);

  // Destination form state
  const [destLabel, setDestLabel] = useState("");
  const [destAccount, setDestAccount] = useState("");
  const [destConfirmLast4, setDestConfirmLast4] = useState("");
  const [destPassword, setDestPassword] = useState("");

  const g = state.data?.guard;
  const paused = pausedDraft ?? Boolean(g?.paused);
  const allowlistOnly = allowlistDraft ?? Boolean(g?.allowlistOnly);
  const dailyEur =
    dailyEurDraft ?? (g?.dailyLimitMinor ? (Number(g.dailyLimitMinor) / 100).toFixed(2) : "");
  const maxSingleEur =
    maxSingleEurDraft ?? (g?.maxSingleMinor ? (Number(g.maxSingleMinor) / 100).toFixed(2) : "");
  const startHour =
    startHourDraft ??
    (g?.blockedStartHourUtc !== null && g?.blockedStartHourUtc !== undefined
      ? String(g.blockedStartHourUtc)
      : "");
  const endHour =
    endHourDraft ??
    (g?.blockedEndHourUtc !== null && g?.blockedEndHourUtc !== undefined
      ? String(g.blockedEndHourUtc)
      : "");
  const guardDirty =
    pausedDraft !== null ||
    allowlistDraft !== null ||
    dailyEurDraft !== null ||
    maxSingleEurDraft !== null ||
    startHourDraft !== null ||
    endHourDraft !== null;

  async function saveGuard(e: FormEvent) {
    e.preventDefault();
    const cleanedDaily = dailyEur.trim().replace(",", ".");
    const dailyLimitMinor =
      cleanedDaily.length > 0 && Number.isFinite(Number(cleanedDaily))
        ? String(Math.max(100, Math.round(Number(cleanedDaily) * 100)))
        : null;
    const cleanedMaxSingle = maxSingleEur.trim().replace(",", ".");
    const maxSingleMinor =
      cleanedMaxSingle.length > 0 && Number.isFinite(Number(cleanedMaxSingle))
        ? String(Math.max(100, Math.round(Number(cleanedMaxSingle) * 100)))
        : null;
    const blockedStartHourUtc = startHour !== "" ? Number.parseInt(startHour, 10) : null;
    const blockedEndHourUtc = endHour !== "" ? Number.parseInt(endHour, 10) : null;

    const res = await guardAction.run(
      () =>
        api<{ appliedImmediately: boolean; guard: WithdrawalGuardView }>("/wallet/guard", {
          paused,
          allowlistOnly,
          dailyLimitMinor,
          maxSingleMinor,
          blockedStartHourUtc,
          blockedEndHourUtc,
        }),
      t("saved"),
    );
    if (res) {
      setPausedDraft(null);
      setAllowlistDraft(null);
      setDailyEurDraft(null);
      setMaxSingleEurDraft(null);
      setStartHourDraft(null);
      setEndHourDraft(null);
      await state.reload();
    }
  }

  async function cancelRelaxation() {
    const res = await guardAction.run(
      () => api<WithdrawalGuardView>("/wallet/guard/cancel-relaxation", {}),
      t("p22GuardRelaxationCancelledMsg"),
    );
    if (res) {
      await state.reload();
    }
  }

  async function addDestination(e: FormEvent) {
    e.preventDefault();
    const res = await destAction.run(
      () =>
        api<SavedDestinationView>("/wallet/destinations", {
          label: destLabel.trim(),
          account: destAccount.trim(),
          currentPassword: destPassword,
          ...(destConfirmLast4.trim() ? { confirmLast4: destConfirmLast4.trim() } : {}),
        }),
      t("p22DestAddedMsg"),
    );
    if (res) {
      setDestLabel("");
      setDestAccount("");
      setDestConfirmLast4("");
      setDestPassword("");
      await state.reload();
    }
  }

  async function revokeDestination(id: string) {
    const res = await destAction.run(
      () => api<{ revoked: boolean }>(`/wallet/destinations/${encodeURIComponent(id)}/revoke`, {}),
      t("p22DestRevokedMsg"),
    );
    if (res) {
      await state.reload();
    }
  }

  const destinations = state.data?.destinations ?? [];

  return (
    <div className="admin-section" data-testid="wallet-guard-section">
      <section className="panel" data-testid="withdrawal-guard-panel">
        <div className="panel-header">
          <div>
            <h3>
              {t("p22GuardTitle")}
              <HelpTip textKey="p24HelpRatchet" align="left" />
            </h3>
            <p className="panel-description">{t("p22GuardDesc")}</p>
          </div>
          <span
            className={`pill-tag ${paused ? "report-status-revoked" : allowlistOnly || g?.dailyLimitMinor || g?.maxSingleMinor ? "report-status-active" : ""}`}
            data-testid="withdrawal-guard-status-pill"
          >
            <Shield size={13} aria-hidden="true" />
            {t(
              paused
                ? "p22GuardStatusPaused"
                : allowlistOnly ||
                    g?.dailyLimitMinor ||
                    g?.maxSingleMinor ||
                    g?.blockedStartHourUtc !== null
                  ? "p22GuardStatusProtected"
                  : "p22GuardStatusStandard",
            )}
          </span>
        </div>

        {g?.pendingRelaxation && g.pendingEffectiveAt && (
          <div className="p22-ratchet-banner" data-testid="withdrawal-guard-ratchet-banner">
            <div>
              <strong>
                <Clock size={14} style={{ display: "inline", verticalAlign: "-2px" }} />{" "}
                {t("p22GuardPendingBannerTitle")}
              </strong>
              <p className="field-hint">
                {t("p22GuardPendingBannerDesc")}{" "}
                {new Date(g.pendingEffectiveAt).toLocaleString(locale === "fr" ? "fr-FR" : "en-US")}
              </p>
            </div>
            <button
              type="button"
              className="button button-small button-secondary"
              disabled={guardAction.busy}
              onClick={() => void cancelRelaxation()}
              data-testid="withdrawal-guard-cancel-relaxation-btn"
            >
              {t("p22GuardCancelRelaxation")}
            </button>
          </div>
        )}

        <form className="form-grid" onSubmit={saveGuard} style={{ marginTop: 14 }}>
          <label className="checkbox-row full-width">
            <input
              type="checkbox"
              checked={paused}
              onChange={(e) => setPausedDraft(e.target.checked)}
              data-testid="guard-paused-checkbox"
            />
            <span>{t("p22GuardPausedLabel")}</span>
          </label>
          <label className="checkbox-row full-width">
            <input
              type="checkbox"
              checked={allowlistOnly}
              onChange={(e) => setAllowlistDraft(e.target.checked)}
              data-testid="guard-allowlist-checkbox"
            />
            <span>{t("p22GuardAllowlistOnlyLabel")}</span>
          </label>
          <label className="field">
            <span>{t("p22GuardDailyLimitLabel")}</span>
            <input
              type="number"
              min="1"
              step="0.01"
              value={dailyEur}
              onChange={(e) => setDailyEurDraft(e.target.value)}
              placeholder={t("p22GuardDailyLimitPlaceholder")}
              data-testid="guard-daily-limit-input"
            />
          </label>
          <label className="field">
            <span>{t("p25GuardMaxSingleLabel")}</span>
            <input
              type="number"
              min="1"
              step="0.01"
              value={maxSingleEur}
              onChange={(e) => setMaxSingleEurDraft(e.target.value)}
              placeholder={t("p25GuardMaxSinglePlaceholder")}
              data-testid="guard-max-single-input"
            />
          </label>
          <div className="grid-2 full-width">
            <label className="field">
              <span>{t("p22GuardBlockStartLabel")}</span>
              <input
                type="number"
                min={0}
                max={23}
                value={startHour}
                onChange={(e) => setStartHourDraft(e.target.value)}
                placeholder="22"
                data-testid="guard-block-start-input"
              />
            </label>
            <label className="field">
              <span>{t("p22GuardBlockEndLabel")}</span>
              <input
                type="number"
                min={0}
                max={23}
                value={endHour}
                onChange={(e) => setEndHourDraft(e.target.value)}
                placeholder="6"
                data-testid="guard-block-end-input"
              />
            </label>
          </div>
          <div className="form-actions full-width">
            <button
              type="submit"
              className="button button-small"
              disabled={guardAction.busy}
              data-testid="guard-save-btn"
            >
              <ShieldCheck size={14} aria-hidden="true" /> {t("p22GuardSave")}
            </button>
            <a
              href="/api/wallet/guard/unlock.ics"
              download="ruvora-security-unlocks.ics"
              className="button button-small button-secondary"
              data-testid="wallet-guard-unlock-ics-btn"
            >
              <Clock size={14} aria-hidden="true" /> {t("p23GuardIcsBtn")}
            </a>
            <UnsavedChangesPill dirty={guardDirty} testId="guard-unsaved-pill" />
          </div>
          <p className="field-hint full-width" style={{ margin: 0 }}>
            {t("p23GuardIcsHint")}
          </p>
        </form>
        {guardAction.notice && <Notice message={guardAction.notice} error={guardAction.failed} />}
      </section>

      <WithdrawalGuardSimulatorCard />

      <section className="panel admin-section" data-testid="saved-destinations-panel">
        <div className="panel-header">
          <div>
            <h3>{t("p22DestTitle")}</h3>
            <p className="panel-description">{t("p22DestDesc")}</p>
          </div>
          <Wallet size={18} className="accent-icon" aria-hidden="true" />
        </div>

        <form className="form-grid" onSubmit={addDestination} style={{ marginTop: 12 }}>
          <label className="field">
            <span>{t("p22DestLabelInput")}</span>
            <input
              value={destLabel}
              onChange={(e) => setDestLabel(e.target.value)}
              placeholder={t("p22DestLabelPlaceholder")}
              minLength={2}
              maxLength={60}
              required
              data-testid="dest-label-input"
            />
          </label>
          <label className="field">
            <span>{t("p22DestAccountInput")}</span>
            <input
              value={destAccount}
              onChange={(e) => setDestAccount(e.target.value)}
              placeholder={t("p22DestAccountPlaceholder")}
              minLength={8}
              maxLength={160}
              required
              data-testid="dest-account-input"
            />
          </label>
          <label className="field">
            <span>{t("p25LookalikeConfirmLabel")}</span>
            <input
              value={destConfirmLast4}
              onChange={(e) => setDestConfirmLast4(e.target.value)}
              placeholder={t("p25LookalikeConfirmPlaceholder")}
              maxLength={4}
              data-testid="dest-confirm-last4-input"
            />
          </label>
          <div className="full-width">
            <SecurePasswordInput
              name="destPassword"
              label={t("p22AntiPhishingPasswordLabel")}
              value={destPassword}
              onChange={setDestPassword}
              autoComplete="current-password"
              minLength={12}
              required
              testId="dest-password-input"
            />
          </div>
          <div className="form-actions full-width">
            <button
              type="submit"
              className="button button-small"
              disabled={destAction.busy}
              data-testid="dest-add-btn"
            >
              <Lock size={14} aria-hidden="true" /> {t("p22DestAddBtn")}
            </button>
          </div>
        </form>
        {destAction.notice && <Notice message={destAction.notice} error={destAction.failed} />}

        <div style={{ marginTop: 16 }}>
          {destinations.length === 0 ? (
            <Empty>{t("p22DestEmpty")}</Empty>
          ) : (
            <div className="list-stack">
              {destinations.map((dest) => (
                <div className="payout-row" key={dest.id} data-testid={`saved-dest-row-${dest.id}`}>
                  <div className="panel-header">
                    <div>
                      <strong>{dest.label}</strong>{" "}
                      <code className="mono">
                        {maskSensitiveText(dest.accountMask, privacyHidden, "generic")}
                      </code>
                    </div>
                    <div className="button-row">
                      <span className={`pill-tag ${dest.active ? "report-status-active" : ""}`}>
                        {dest.active
                          ? t("p22DestStatusActive")
                          : `${t("p22DestStatusQuarantined")} ${new Date(
                              dest.quarantineEndsAt,
                            ).toLocaleString(locale === "fr" ? "fr-FR" : "en-US")}`}
                      </span>
                      <button
                        type="button"
                        className="button button-small button-secondary"
                        onClick={() => void revokeDestination(dest.id)}
                        disabled={destAction.busy}
                        data-testid={`dest-revoke-${dest.id}`}
                      >
                        <Trash2 size={13} /> {t("p22DestRevokeBtn")}
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

// ============================================================================
// #6 Public RFC-6962 Chained Ledger Merkle Checkpoint Card (/economy)
// ============================================================================

export function LedgerMerkleCheckpointCard() {
  const { t, locale } = useLocale();
  const { data } = useResource<SignedMerkleCheckpointEnvelope>("/public/economy/merkle-checkpoint");

  return (
    <section className="wrap" style={{ marginBottom: 28 }}>
      <div className="panel" data-testid="economy-merkle-checkpoint-card">
        <div className="panel-header">
          <div>
            <Eyebrow>RFC-6962 · ED25519</Eyebrow>
            <h2>{t("p22MerkleTitle")}</h2>
            <p className="muted-copy">{t("p22MerkleDesc")}</p>
          </div>
          <GitBranch size={22} className="accent-icon" aria-hidden="true" />
        </div>

        {data && (
          <div className="p22-merkle-grid">
            <div className="estimator-kpi">
              <span>{t("p22MerkleSeqLabel")}</span>
              <strong>#{data.payload.sequence}</strong>
              <small>
                {t("p22MerkleEntriesLabel")}: {data.payload.entryCount.toLocaleString(locale)} ·{" "}
                {data.payload.algorithm}
              </small>
            </div>
            <div className="estimator-kpi">
              <span>{t("p22MerkleRootLabel")}</span>
              <code className="p22-mono-wrap" data-testid="merkle-checkpoint-root">
                {data.payload.rootHash}
              </code>
              <small>
                {t("p22MerklePrevRootLabel")}:{" "}
                {data.payload.previousRootHash
                  ? `${data.payload.previousRootHash.slice(0, 16)}…`
                  : t("p22MerkleGenesis")}
              </small>
            </div>
          </div>
        )}

        <div className="button-row" style={{ marginTop: 14 }}>
          <a
            href="/api/public/economy/merkle-checkpoint?download=1"
            className="button button-small"
            download
            data-testid="economy-merkle-download-btn"
          >
            <Download size={14} aria-hidden="true" /> {t("p22MerkleDownloadBtn")}
          </a>
          <Link href="/verify-receipt" className="button button-small button-secondary">
            <ShieldCheck size={14} aria-hidden="true" /> {t("p22MerkleVerifyLink")}
          </Link>
        </div>
      </div>
    </section>
  );
}

// ============================================================================
// #10 High-Res Vector .SVG Chart Export & Indicative Multi-Currency Selector
// ============================================================================

export function VectorChartSvgExportButton({
  title,
  subtitle,
  bars,
  filename,
  testId = "export-svg-chart-btn",
}: {
  title: string;
  subtitle: string;
  bars: VectorChartBar[];
  filename: string;
  testId?: string;
}) {
  const { t } = useLocale();

  function downloadSvg() {
    const svg = buildVectorBarChartSvg({ title, subtitle, bars });
    const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename.endsWith(".svg") ? filename : `${filename}.svg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <button
      type="button"
      className="button button-small button-secondary no-print"
      onClick={downloadSvg}
      data-testid={testId}
    >
      <FileCode2 size={14} aria-hidden="true" /> {t("p22ExportSvgBtn")}
    </button>
  );
}

export function IndicativeCurrencySelector({
  value,
  onChange,
  testId = "indicative-currency-selector",
}: {
  value: DisplayCurrencyCode;
  onChange: (next: DisplayCurrencyCode) => void;
  testId?: string;
}) {
  const { t } = useLocale();
  return (
    <div className="p22-currency-bar" data-testid={testId}>
      <div className="p22-currency-pills" role="group" aria-label={t("p22CurrencyLabel")}>
        <span className="field-hint" style={{ alignSelf: "center", marginRight: 6 }}>
          <Globe2 size={13} style={{ display: "inline", verticalAlign: "-2px" }} />{" "}
          {t("p22CurrencyLabel")}:
        </span>
        {INDICATIVE_DISPLAY_CURRENCIES.map((cur) => (
          <button
            key={cur.code}
            type="button"
            className={`p22-currency-pill ${value === cur.code ? "is-active" : ""}`}
            aria-pressed={value === cur.code}
            onClick={() => onChange(cur.code)}
            data-testid={`currency-pill-${cur.code}`}
          >
            {cur.code} ({cur.symbol})
          </button>
        ))}
      </div>
      <small className="field-hint">{t("p22CurrencyDisclaimer")}</small>
    </div>
  );
}

// ============================================================================
// #13 4-Cell Account Health Strip on /app Cockpit
// ============================================================================

export function CockpitAccountHealthStrip({ health }: { health?: CockpitSummary["healthStrip"] }) {
  const { t } = useLocale();
  if (!health) return null;

  const guardLabel = health.withdrawalGuardPaused
    ? t("p22GuardStatusPaused")
    : health.withdrawalGuardActive
      ? t("p22GuardStatusProtected")
      : t("p22GuardStatusStandard");

  return (
    <section
      className="p22-health-strip"
      aria-label={t("p22HealthStripTitle")}
      data-testid="cockpit-account-health-strip"
    >
      <Link
        href="/app/security"
        className={`p22-health-cell ${health.securityPostureScore >= 60 ? "is-ok" : "is-warn"}`}
        data-testid="health-cell-security"
      >
        <div className="p22-health-cell-top">
          <span>{t("p22HealthCellSecurity")}</span>
          <ShieldCheck size={15} aria-hidden="true" />
        </div>
        <strong className="p22-health-cell-val">{health.securityPostureScore} / 100</strong>
      </Link>

      <Link
        href="/app/settings"
        className={`p22-health-cell ${health.linkHealthScore >= 70 ? "is-ok" : "is-warn"}`}
        data-testid="health-cell-link"
      >
        <div className="p22-health-cell-top">
          <span>{t("p22HealthCellLink")}</span>
          <Link2 size={15} aria-hidden="true" />
        </div>
        <strong className="p22-health-cell-val">{health.linkHealthScore} / 100</strong>
      </Link>

      <Link
        href="/app/wallet?tab=payouts"
        className={`p22-health-cell ${health.withdrawalGuardActive ? "is-ok" : ""}`}
        data-testid="health-cell-guard"
      >
        <div className="p22-health-cell-top">
          <span>{t("p22HealthCellGuard")}</span>
          <Lock size={15} aria-hidden="true" />
        </div>
        <strong className="p22-health-cell-val">{guardLabel}</strong>
      </Link>

      <Link
        href="/economy"
        className={`p22-health-cell ${health.ledgerZeroSumBalanced ? "is-ok" : "is-warn"}`}
        data-testid="health-cell-ledger"
      >
        <div className="p22-health-cell-top">
          <span>{t("p22HealthCellLedger")}</span>
          <Layers3 size={15} aria-hidden="true" />
        </div>
        <strong className="p22-health-cell-val">
          {t(health.ledgerZeroSumBalanced ? "p22HealthLedgerBalanced" : "p22HealthLedgerAlert")}
        </strong>
      </Link>
    </section>
  );
}

// ============================================================================
// #14 Live 3-in-1 Creative Visualizer in Promotion Studio (/app/promote)
// ============================================================================

export function LiveThreeInOneCreativeVisualizer({
  handle,
  offerTitle,
  hook,
  angleLabel,
  ctaUrl,
  promoCode,
  cardBaseUrl,
}: {
  handle: string | null;
  offerTitle: string;
  hook: string;
  angleLabel: string;
  ctaUrl: string;
  promoCode?: string | null;
  cardBaseUrl: string | null;
}) {
  const { t } = useLocale();
  const buildCardHref = (format: "story" | "square" | "banner") => {
    if (!cardBaseUrl) return null;
    try {
      const u = new URL(cardBaseUrl, "https://ruvora.local");
      u.searchParams.set("format", format);
      return `${u.pathname}${u.search}`;
    } catch {
      return cardBaseUrl;
    }
  };

  const cards: Array<{
    key: "story" | "square" | "banner";
    label: string;
    ratioClass: string;
  }> = [
    { key: "story", label: t("p22VisualizerStoryLabel"), ratioClass: "ratio-story" },
    { key: "square", label: t("p22VisualizerPostLabel"), ratioClass: "ratio-post" },
    { key: "banner", label: t("p22VisualizerOgLabel"), ratioClass: "ratio-og" },
  ];

  return (
    <section className="panel" data-testid="promote-3in1-visualizer">
      <div className="panel-header">
        <div>
          <Eyebrow>3-IN-1 STUDIO SYNC</Eyebrow>
          <h3>{t("p22VisualizerTitle")}</h3>
          <p className="panel-description">{t("p22VisualizerSubtitle")}</p>
        </div>
        <span className="pill-tag">
          <Sparkles size={13} aria-hidden="true" /> {angleLabel}
        </span>
      </div>

      <div className="p22-visualizer-grid">
        {cards.map((card) => {
          const href = buildCardHref(card.key);
          return (
            <div key={card.key} className="p22-viz-card" data-testid={`viz-card-${card.key}`}>
              <div className="p22-viz-head">
                <strong>{card.label}</strong>
                {href && (
                  <a href={href} target="_blank" rel="noreferrer" className="text-link">
                    {t("p22VisualizerOpenCard")} <ArrowUpRight size={12} />
                  </a>
                )}
              </div>
              <div className={`p22-viz-frame ${card.ratioClass}`}>
                <span className="p22-viz-kicker">
                  RUVORA {handle ? `· @${handle}` : ""} {promoCode ? `· ${promoCode}` : ""}
                </span>
                <div>
                  <div className="p22-viz-title">{offerTitle}</div>
                  <p className="p22-viz-hook">{hook}</p>
                </div>
                <span className="p22-viz-cta">{ctaUrl.replace(/^https?:\/\//, "")}</span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

// ============================================================================
// #7 Public Zero-PII Watch-Only Auditor Portal (/audit-view)
// ============================================================================

export function PublicAuditViewPortalPage() {
  const { t, locale } = useLocale();
  const [viewKey, setViewKey] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<SignedViewKeyPortfolioEnvelope | null>(null);
  const [verifyStatus, setVerifyStatus] = useState<{
    shaValid: boolean;
    ed25519: Ed25519VerifyStatus;
    keyId: string;
  } | null>(null);

  async function inspectPortfolio(e: FormEvent) {
    e.preventDefault();
    const cleaned = viewKey.trim();
    if (!cleaned) return;
    setLoading(true);
    setErrorMsg(null);
    setVerifyStatus(null);
    try {
      const res = await fetch("/api/v1/view-key/portfolio", {
        method: "GET",
        headers: {
          Authorization: `Bearer ${cleaned}`,
          Accept: "application/json",
        },
        cache: "no-store",
      });
      const json = (await res.json()) as
        SignedViewKeyPortfolioEnvelope | { error?: { message?: string } };
      if (!res.ok) {
        setSnapshot(null);
        setErrorMsg(("error" in json && json.error?.message) || t("unavailable"));
        return;
      }
      setSnapshot(json as SignedViewKeyPortfolioEnvelope);
    } catch {
      setErrorMsg(t("unavailable"));
    } finally {
      setLoading(false);
    }
  }

  async function verifyInBrowser() {
    if (!snapshot) return;
    const canonical = canonicalizeJson(snapshot.payload);
    const bytes = new TextEncoder().encode(canonical);
    const digestBuf = await crypto.subtle.digest("SHA-256", bytes);
    const computedSha = Array.from(new Uint8Array(digestBuf))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    const ed = await verifyEd25519SignatureWebCrypto(canonical, snapshot.signature);
    setVerifyStatus({
      shaValid: computedSha === snapshot.canonicalPayloadSha256,
      ed25519: ed.status,
      keyId: ed.keyId,
    });
  }

  function downloadSnapshot() {
    if (!snapshot) return;
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ruvora-view-key-portfolio-${snapshot.payload.accountPseudonym}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <>
      <PublicNav />
      <main id="main" className="public-page" data-testid="audit-view-page">
        <section className="wrap explore-hero">
          <div className="explore-hero-copy">
            <Eyebrow>{t("p22AuditViewEyebrow")}</Eyebrow>
            <h1>{t("p22AuditViewTitle")}</h1>
            <p className="lead">{t("p22AuditViewSubtitle")}</p>
            <div className="button-row" style={{ marginTop: 14 }}>
              <span className="pill-tag report-status-active">
                <ShieldCheck size={14} aria-hidden="true" /> {t("p22AuditViewZeroPiiBadge")}
              </span>
              <Link href="/verify-receipt" className="text-link">
                {t("p22VerifyNavLabel")} <ArrowUpRight size={14} />
              </Link>
            </div>
          </div>
          <Orb className="explore-hero-orb" size={200} priority />
        </section>

        <section className="wrap" style={{ marginBottom: 28 }}>
          <div className="panel">
            <form className="form-stack" onSubmit={(e) => void inspectPortfolio(e)}>
              <label className="field">
                <span>{t("p22AuditViewInputLabel")}</span>
                <input
                  type="password"
                  value={viewKey}
                  onChange={(e) => setViewKey(e.target.value)}
                  placeholder={t("p22AuditViewInputPlaceholder")}
                  autoComplete="off"
                  spellCheck={false}
                  required
                  data-testid="audit-view-key-input"
                />
              </label>
              <div className="button-row">
                <button
                  type="submit"
                  className="button button-small"
                  disabled={loading || viewKey.trim().length < 16}
                  data-testid="audit-view-submit-btn"
                >
                  <Eye size={14} aria-hidden="true" />{" "}
                  {loading ? t("p22AuditViewLoading") : t("p22AuditViewSubmitBtn")}
                </button>
                <span className="field-hint">{t("p22AuditViewQueryWarning")}</span>
              </div>
            </form>
            {errorMsg && (
              <div style={{ marginTop: 12 }}>
                <Notice error message={errorMsg} />
              </div>
            )}
          </div>
        </section>

        {snapshot && (
          <section className="wrap" style={{ marginBottom: 28 }} data-testid="audit-view-result">
            <div className="panel">
              <div className="panel-header">
                <div>
                  <Eyebrow>
                    {snapshot.payload.keyLabel} · {snapshot.payload.keyPrefix}…
                  </Eyebrow>
                  <h2>
                    {t("p22AuditViewPseudonym")}:{" "}
                    <code className="mono">{snapshot.payload.accountPseudonym}</code>
                    {snapshot.payload.handle ? ` (@${snapshot.payload.handle})` : ""}
                  </h2>
                </div>
                <div className="button-row">
                  <button
                    type="button"
                    className="button button-small"
                    onClick={() => void verifyInBrowser()}
                    data-testid="audit-view-verify-crypto-btn"
                  >
                    <ShieldCheck size={14} /> {t("p22AuditViewVerifyWebCryptoBtn")}
                  </button>
                  <button
                    type="button"
                    className="button button-small button-secondary"
                    onClick={downloadSnapshot}
                    data-testid="audit-view-download-btn"
                  >
                    <Download size={14} /> {t("p22AuditViewDownloadBtn")}
                  </button>
                </div>
              </div>

              {verifyStatus && (
                <div style={{ marginTop: 12 }} data-testid="audit-view-crypto-status">
                  <Notice
                    error={!verifyStatus.shaValid || verifyStatus.ed25519 === "INVALID"}
                    message={
                      verifyStatus.shaValid && verifyStatus.ed25519 !== "INVALID"
                        ? `${t("p22AuditViewVerifiedBanner")} (${verifyStatus.keyId})`
                        : t("p21Ed25519InvalidBadge")
                    }
                  />
                </div>
              )}

              <div className="economy-metrics-grid" style={{ marginTop: 16 }}>
                <div className="estimator-kpi">
                  <span>{t("p22AuditViewBalanceEur")}</span>
                  <strong data-testid="audit-view-balance">
                    {minorMoney(snapshot.payload.ledgerDerivedBalanceMinor, locale)}
                  </strong>
                  <small>
                    {snapshot.payload.totalLedgerEntries}{" "}
                    {locale === "fr" ? "écritures" : "entries"}
                  </small>
                </div>
                <div className="estimator-kpi">
                  <span>{t("p22AuditViewRu")}</span>
                  <strong>{ruNumber(snapshot.payload.rewardUnitsMicros, locale)} RU</strong>
                  <small>{t("noCashValue")}</small>
                </div>
                <div className="estimator-kpi">
                  <span>{t("p22AuditViewXp")}</span>
                  <strong>{snapshot.payload.xpTotal.toLocaleString(locale)} XP</strong>
                  <small>{t("noCashValue")}</small>
                </div>
                <div className="estimator-kpi">
                  <span>{t("p22AuditViewEp")}</span>
                  <strong>{snapshot.payload.eventPointsTotal.toLocaleString(locale)} EP</strong>
                  <small>
                    {snapshot.payload.merkleCheckpointSequence
                      ? `Merkle #${snapshot.payload.merkleCheckpointSequence}`
                      : "RFC-6962"}
                  </small>
                </div>
              </div>

              <h3 style={{ marginTop: 20, marginBottom: 10 }}>{t("p22AuditViewRecentEntries")}</h3>
              {snapshot.payload.recentEntries.length === 0 ? (
                <Empty />
              ) : (
                <div className="table-scroll">
                  <table className="p21-stacked-table">
                    <thead>
                      <tr>
                        <th>{t("date")}</th>
                        <th>{t("type")}</th>
                        <th className="number">{t("amount")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {snapshot.payload.recentEntries.map((row) => (
                        <tr key={row.entryId}>
                          <td data-label={t("date")}>
                            {new Date(row.createdAt).toLocaleString(
                              locale === "fr" ? "fr-FR" : "en-US",
                            )}
                          </td>
                          <td data-label={t("type")}>{row.kind}</td>
                          <td data-label={t("amount")} className="number">
                            <strong>{minorMoney(row.amountMinor, locale)}</strong>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        )}

        <section className="wrap" style={{ marginBottom: 32 }}>
          <div className="panel">
            <h3>{t("p22AuditViewCurlTitle")}</h3>
            <pre className="p22-mono-wrap" style={{ marginTop: 8 }}>
              {`curl -sS -H "Authorization: Bearer ruv_vk_YOUR_KEY" \\\n  https://ruvora.app/api/v1/view-key/portfolio`}
            </pre>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}

// ============================================================================
// #8 Public Interactive Transparency & Zero-Trust Architecture Guide (/guide)
// ============================================================================

export function PublicZeroTrustGuidePage() {
  const { t } = useLocale();
  return (
    <div className="p28-public-glass-shell p29-public-glass-page">
      <PublicAmbientStage variant="heroBg" />
      <div className="p28-public-glass-content">
        <ReadingProgressBar />
        <PublicNav />
        <main id="main" className="public-page guide-page" data-testid="public-guide-page">
          <section className="wrap explore-hero">
            <div className="explore-hero-copy">
              <Eyebrow>{t("p22GuideEyebrow")}</Eyebrow>
              <h1>{t("p22GuideTitle")}</h1>
              <p className="lead">{t("p22GuideSubtitle")}</p>
              <div className="button-row" style={{ marginTop: 18 }}>
                <Link href="/verify-receipt" className="button button-small">
                  <ShieldCheck size={14} /> {t("p22GuideCtaVerify")}
                </Link>
                <Link href="/audit-view" className="button button-small button-secondary">
                  <Eye size={14} /> {t("p22GuideCtaAudit")}
                </Link>
                <ZenModeToggle />
                <Link href="/economy" className="text-link">
                  {t("p22GuideCtaEconomy")} <ArrowUpRight size={14} />
                </Link>
                <Link href="/status" className="text-link">
                  {t("p22GuideCtaStatus")} <ArrowUpRight size={14} />
                </Link>
              </div>
            </div>
            <Orb className="explore-hero-orb" size={200} priority />
          </section>

          <section className="wrap" style={{ marginBottom: 32 }}>
            <div className="p22-guide-grid">
              <article className="panel">
                <h2>{t("p22GuideSec1Title")}</h2>
                <p className="muted-copy" style={{ marginTop: 8 }}>
                  {t("p22GuideSec1Desc")}
                </p>
                <svg
                  className="p22-guide-diagram"
                  viewBox="0 0 560 150"
                  role="img"
                  aria-label={t("p22GuideSec1Title")}
                >
                  <rect
                    x="16"
                    y="24"
                    width="120"
                    height="102"
                    rx="12"
                    fill="#17130f"
                    stroke="#edbd89"
                    strokeWidth="1.4"
                  />
                  <text
                    x="76"
                    y="64"
                    textAnchor="middle"
                    fill="#edbd89"
                    fontSize="13"
                    fontWeight="700"
                  >
                    EUR
                  </text>
                  <text x="76" y="88" textAnchor="middle" fill="#cfc7bc" fontSize="10">
                    BigInt Cents
                  </text>
                  <text x="76" y="106" textAnchor="middle" fill="#a6e3b8" fontSize="10">
                    SUM = 0
                  </text>

                  <rect
                    x="152"
                    y="24"
                    width="120"
                    height="102"
                    rx="12"
                    fill="#17130f"
                    stroke="#8a7a65"
                    strokeWidth="1.2"
                  />
                  <text
                    x="212"
                    y="64"
                    textAnchor="middle"
                    fill="#f4f0e8"
                    fontSize="13"
                    fontWeight="700"
                  >
                    RU
                  </text>
                  <text x="212" y="88" textAnchor="middle" fill="#cfc7bc" fontSize="10">
                    Reward Units
                  </text>
                  <text x="212" y="106" textAnchor="middle" fill="#edbd89" fontSize="10">
                    Non-Monetary
                  </text>

                  <rect
                    x="288"
                    y="24"
                    width="120"
                    height="102"
                    rx="12"
                    fill="#17130f"
                    stroke="#8a7a65"
                    strokeWidth="1.2"
                  />
                  <text
                    x="348"
                    y="64"
                    textAnchor="middle"
                    fill="#f4f0e8"
                    fontSize="13"
                    fontWeight="700"
                  >
                    XP
                  </text>
                  <text x="348" y="88" textAnchor="middle" fill="#cfc7bc" fontSize="10">
                    Progression
                  </text>
                  <text x="348" y="106" textAnchor="middle" fill="#cfc7bc" fontSize="10">
                    0 EUR Value
                  </text>

                  <rect
                    x="424"
                    y="24"
                    width="120"
                    height="102"
                    rx="12"
                    fill="#17130f"
                    stroke="#8a7a65"
                    strokeWidth="1.2"
                  />
                  <text
                    x="484"
                    y="64"
                    textAnchor="middle"
                    fill="#f4f0e8"
                    fontSize="13"
                    fontWeight="700"
                  >
                    EP
                  </text>
                  <text x="484" y="88" textAnchor="middle" fill="#cfc7bc" fontSize="10">
                    Event Points
                  </text>
                  <text x="484" y="106" textAnchor="middle" fill="#cfc7bc" fontSize="10">
                    Scoped Events
                  </text>
                </svg>
              </article>

              <article className="panel">
                <h2>{t("p22GuideSec2Title")}</h2>
                <p className="muted-copy" style={{ marginTop: 8 }}>
                  {t("p22GuideSec2Desc")}
                </p>
                <svg
                  className="p22-guide-diagram"
                  viewBox="0 0 560 150"
                  role="img"
                  aria-label={t("p22GuideSec2Title")}
                >
                  <rect
                    x="14"
                    y="42"
                    width="116"
                    height="66"
                    rx="10"
                    fill="#17130f"
                    stroke="#edbd89"
                  />
                  <text
                    x="72"
                    y="72"
                    textAnchor="middle"
                    fill="#f4f0e8"
                    fontSize="11"
                    fontWeight="700"
                  >
                    SERIALIZABLE
                  </text>
                  <text x="72" y="90" textAnchor="middle" fill="#cfc7bc" fontSize="10">
                    Double-Entry
                  </text>
                  <line x1="130" y1="75" x2="152" y2="75" stroke="#edbd89" strokeWidth="1.5" />

                  <rect
                    x="152"
                    y="42"
                    width="122"
                    height="66"
                    rx="10"
                    fill="#17130f"
                    stroke="#edbd89"
                  />
                  <text
                    x="213"
                    y="72"
                    textAnchor="middle"
                    fill="#f4f0e8"
                    fontSize="11"
                    fontWeight="700"
                  >
                    RFC-6962
                  </text>
                  <text x="213" y="90" textAnchor="middle" fill="#cfc7bc" fontSize="10">
                    Merkle Root
                  </text>
                  <line x1="274" y1="75" x2="296" y2="75" stroke="#edbd89" strokeWidth="1.5" />

                  <rect
                    x="296"
                    y="42"
                    width="114"
                    height="66"
                    rx="10"
                    fill="#17130f"
                    stroke="#edbd89"
                  />
                  <text
                    x="353"
                    y="72"
                    textAnchor="middle"
                    fill="#f4f0e8"
                    fontSize="11"
                    fontWeight="700"
                  >
                    Ed25519
                  </text>
                  <text x="353" y="90" textAnchor="middle" fill="#cfc7bc" fontSize="10">
                    Signed JSON
                  </text>
                  <line x1="410" y1="75" x2="432" y2="75" stroke="#edbd89" strokeWidth="1.5" />

                  <rect
                    x="432"
                    y="42"
                    width="114"
                    height="66"
                    rx="10"
                    fill="#17130f"
                    stroke="#a6e3b8"
                  />
                  <text
                    x="489"
                    y="72"
                    textAnchor="middle"
                    fill="#a6e3b8"
                    fontSize="11"
                    fontWeight="700"
                  >
                    WebCrypto
                  </text>
                  <text x="489" y="90" textAnchor="middle" fill="#cfc7bc" fontSize="10">
                    100% Offline
                  </text>
                </svg>
              </article>

              <article className="panel">
                <h2>{t("p22GuideSec3Title")}</h2>
                <p className="muted-copy" style={{ marginTop: 8 }}>
                  {t("p22GuideSec3Desc")}
                </p>
                <div className="button-row" style={{ marginTop: 14 }}>
                  <span className="tag">AES-256-GCM ap1:</span>
                  <span className="tag">24h Ratchet Guard</span>
                  <span className="tag">24h IBAN Quarantine</span>
                  <span className="tag">Strict UA Binding</span>
                  <span className="tag">5-Pwd HMAC History</span>
                </div>
              </article>

              <article className="panel">
                <h2>{t("p22GuideSec4Title")}</h2>
                <p className="muted-copy" style={{ marginTop: 8 }}>
                  {t("p22GuideSec4Desc")}
                </p>
                <div className="button-row" style={{ marginTop: 14 }}>
                  <span className="tag">Escrow First</span>
                  <span className="tag">4-Eyes Approvals</span>
                  <span className="tag">Append-Only Audit</span>
                  <span className="tag">RGPD Art. 17 & 20</span>
                </div>
              </article>
            </div>
          </section>
        </main>
        <FloatingBackToTopButton />
        <Footer />
      </div>
    </div>
  );
}

// ============================================================================
// #9 Dedicated /verify-receipt Page
// ============================================================================

export function PublicVerifyReceiptPage() {
  const { t } = useLocale();
  return (
    <>
      <ReadingProgressBar />
      <PublicNav />
      <main id="main" className="public-page" data-testid="verify-receipt-page">
        <section className="wrap explore-hero">
          <div className="explore-hero-copy">
            <Eyebrow>{t("p22VerifyPageEyebrow")}</Eyebrow>
            <h1>{t("p22VerifyPageTitle")}</h1>
            <p className="lead">{t("p22VerifyPageSubtitle")}</p>
            <div className="button-row" style={{ marginTop: 16 }}>
              <a
                href="/.well-known/ruvora-signing-key.json"
                target="_blank"
                rel="noreferrer"
                className="button button-small button-secondary"
              >
                <KeyRound size={14} /> {t("p21Ed25519PublicKeyLink")}
              </a>
              <Link href="/guide" className="text-link">
                {t("p22GuideNavLabel")} <ArrowUpRight size={14} />
              </Link>
              <Link href="/audit-view" className="text-link">
                {t("p22NavAuditView")} <ArrowUpRight size={14} />
              </Link>
            </div>
          </div>
          <Orb className="explore-hero-orb" size={190} priority />
        </section>

        <OfflineSha256VerifierCard />
        <LedgerMerkleCheckpointCard />
      </main>
      <FloatingBackToTopButton />
      <Footer />
    </>
  );
}

export { AlertTriangle, CheckCircle2, ShieldAlert };
