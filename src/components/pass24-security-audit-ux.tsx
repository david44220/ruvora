"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import {
  CheckCircle2,
  Clock,
  Download,
  FileJson,
  FileText,
  FlaskConical,
  KeyRound,
  Link2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Users,
} from "lucide-react";
import { useLocale } from "@/i18n/provider";
import { api } from "@/lib/api";
import { useAction, useResource } from "@/lib/hooks";
import {
  ALLOWED_IDLE_TIMEOUT_MINUTES,
  evaluateAbSignificance,
  type AllowedIdleTimeoutMinutes,
  type UrlPreflightResult,
} from "@/lib/pass24";
import { Notice } from "./ui";
import { HelpTip } from "./pass24-clarity-chrome";

// ============================================================================
// #1 Passkey-Only Sign-In Lock + #2 Session Idle Timeout + #4 2FA Readiness Drill
// ============================================================================

interface PasskeyLockPolicyView {
  passkeyOnlyLogin: boolean;
  passkeysCount: number;
  canEnablePasskeyOnly: boolean;
  sessionIdleTimeoutMinutes: AllowedIdleTimeoutMinutes;
  effectiveIdleTimeoutMinutes: number;
  adminCapApplied: boolean;
  mfaEnabled: boolean;
  mfaLastDrillAt: string | null;
}

export function PasskeyOnlyLockAndDrillPanel({
  mode = "all",
  onChanged,
}: {
  mode?: "all" | "auth" | "sessions";
  onChanged?: () => void;
}) {
  const { locale, t } = useLocale();
  const policyRes = useResource<PasskeyLockPolicyView>("/security/passkey-lock");
  const policy = policyRes.data;

  const [lockPassword, setLockPassword] = useState("");
  const [idleChoice, setIdleChoice] = useState<AllowedIdleTimeoutMinutes | null>(null);
  const [drillMethod, setDrillMethod] = useState<"TOTP" | "RECOVERY">("TOTP");
  const [drillCode, setDrillCode] = useState("");

  const lockAction = useAction();
  const idleAction = useAction();
  const drillAction = useAction();

  const currentIdle: AllowedIdleTimeoutMinutes =
    idleChoice ?? policy?.sessionIdleTimeoutMinutes ?? 10080;

  async function togglePasskeyLock(nextEnabled: boolean) {
    const res = await lockAction.run(
      () =>
        api<{ passkeyOnlyLogin: boolean }>("/security/passkey-lock", {
          enabled: nextEnabled,
          ...(lockPassword.trim() ? { currentPassword: lockPassword.trim() } : {}),
        }),
      nextEnabled ? t("p24PasskeyLockSavedOn") : t("p24PasskeyLockSavedOff"),
    );
    if (res) {
      setLockPassword("");
      void policyRes.reload();
      onChanged?.();
    }
  }

  async function saveIdleTimeout(ev: FormEvent) {
    ev.preventDefault();
    const res = await idleAction.run(
      () =>
        api<{ effectiveIdleTimeoutMinutes: number }>("/security/session-idle", {
          idleTimeoutMinutes: currentIdle,
        }),
      t("p24IdleSavedMsg"),
    );
    if (res) {
      void policyRes.reload();
      onChanged?.();
    }
  }

  async function runDrill(ev: FormEvent) {
    ev.preventDefault();
    const res = await drillAction.run(
      () =>
        api<{ passed: boolean; remainingRecoveryCodes: number }>("/security/mfa/drill", {
          method: drillMethod,
          code: drillCode.trim(),
        }),
      t("p24MfaDrillPassed"),
    );
    if (res?.passed) {
      setDrillCode("");
      void policyRes.reload();
      onChanged?.();
    }
  }

  const idleLabels: Record<AllowedIdleTimeoutMinutes, string> = {
    15: t("p24IdleOpt15m"),
    60: t("p24IdleOpt1h"),
    1440: t("p24IdleOpt24h"),
    10080: t("p24IdleOpt7d"),
  };

  const showAuth = mode === "all" || mode === "auth";
  const showSessions = mode === "all" || mode === "sessions";

  return (
    <div
      className={showAuth && showSessions ? "p24-grid-2" : "stack"}
      style={{ marginTop: 14, gap: 14 }}
      data-testid="p24-security-controls"
    >
      {showAuth ? (
        <section className="p24-card" data-testid="p24-passkey-lock-card">
          <div className="p24-card-head">
            <div>
              <h3 className="p24-card-title">
                <KeyRound size={15} style={{ marginRight: 6, color: "var(--amber)" }} />
                {t("p24PasskeyLockTitle")}
                <HelpTip textKey="p24HelpPasskeyLock" align="right" />
              </h3>
              <p className="p24-card-short">{t("p24PasskeyLockShort")}</p>
            </div>
            <span
              className={`p24-badge ${policy?.passkeyOnlyLogin ? "p24-badge-ok" : ""}`}
              data-testid="p24-passkey-lock-badge"
            >
              {policy?.passkeyOnlyLogin ? t("p24PasskeyLockOn") : t("p24PasskeyLockOff")}
            </span>
          </div>

          {!policy?.canEnablePasskeyOnly && !policy?.passkeyOnlyLogin ? (
            <p className="p24-card-short">{t("p24PasskeyLockNeedKey")}</p>
          ) : (
            <div className="p24-field-row">
              <label className="field" style={{ margin: 0 }}>
                <span>{t("p24PasskeyLockPasswordLabel")}</span>
                <input
                  type="password"
                  value={lockPassword}
                  onChange={(e) => setLockPassword(e.target.value)}
                  autoComplete="current-password"
                />
              </label>
              <button
                type="button"
                className={policy?.passkeyOnlyLogin ? "button button-secondary" : "button"}
                disabled={lockAction.busy}
                onClick={() => void togglePasskeyLock(!policy?.passkeyOnlyLogin)}
                data-testid="p24-passkey-lock-toggle-btn"
              >
                {policy?.passkeyOnlyLogin
                  ? t("p24PasskeyLockDisableBtn")
                  : t("p24PasskeyLockEnableBtn")}
              </button>
            </div>
          )}

          {lockAction.notice ? (
            <Notice message={lockAction.notice} error={lockAction.failed} />
          ) : null}
        </section>
      ) : null}

      {showAuth ? (
        <section className="p24-card" data-testid="p24-mfa-drill-card">
          <div className="p24-card-head">
            <div>
              <h3 className="p24-card-title">
                <ShieldCheck size={15} style={{ marginRight: 6, color: "var(--amber)" }} />
                {t("p24MfaDrillTitle")}
              </h3>
              <p className="p24-card-short">{t("p24MfaDrillShort")}</p>
            </div>
            <span className="p24-badge" data-testid="p24-mfa-drill-last-badge">
              {t("p24MfaDrillLastLabel")}:{" "}
              {policy?.mfaLastDrillAt
                ? new Date(policy.mfaLastDrillAt).toLocaleDateString(
                    locale === "fr" ? "fr-FR" : "en-US",
                  )
                : t("p24MfaDrillNever")}
            </span>
          </div>

          {!policy?.mfaEnabled ? (
            <p className="p24-card-short">{t("p24MfaDrillNeedMfa")}</p>
          ) : (
            <form onSubmit={runDrill} className="stack" style={{ gap: 10 }}>
              <div className="p24-seg-tabs" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={drillMethod === "TOTP"}
                  className="p24-seg-tab"
                  onClick={() => setDrillMethod("TOTP")}
                >
                  {t("p24MfaDrillMethodTotp")}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={drillMethod === "RECOVERY"}
                  className="p24-seg-tab"
                  onClick={() => setDrillMethod("RECOVERY")}
                >
                  {t("p24MfaDrillMethodRecovery")}
                </button>
              </div>
              <div className="p24-inline-row">
                <input
                  type="text"
                  value={drillCode}
                  onChange={(e) => setDrillCode(e.target.value)}
                  placeholder={
                    drillMethod === "TOTP"
                      ? t("p24MfaDrillCodePlaceholderTotp")
                      : t("p24MfaDrillCodePlaceholderRecovery")
                  }
                  style={{ flex: "1 1 180px" }}
                  data-testid="p24-mfa-drill-input"
                  required
                />
                <button
                  type="submit"
                  className="button button-small"
                  disabled={drillAction.busy || !drillCode.trim()}
                  data-testid="p24-mfa-drill-submit"
                >
                  {t("p24MfaDrillRunBtn")}
                </button>
              </div>
            </form>
          )}

          {drillAction.notice ? (
            <Notice message={drillAction.notice} error={drillAction.failed} />
          ) : null}
        </section>
      ) : null}

      {showSessions ? (
        <section className="p24-card" data-testid="p24-idle-timeout-card">
          <div className="p24-card-head">
            <div>
              <h3 className="p24-card-title">
                <Clock size={15} style={{ marginRight: 6, color: "var(--amber)" }} />
                {t("p24IdleTimeoutTitle")}
              </h3>
              <p className="p24-card-short">{t("p24IdleTimeoutShort")}</p>
            </div>
            {policy ? (
              <span className="p24-badge p24-badge-amber" data-testid="p24-idle-effective-badge">
                {t("p24IdleEffectiveBadge")}: {policy.effectiveIdleTimeoutMinutes} min
              </span>
            ) : null}
          </div>

          <form onSubmit={saveIdleTimeout} className="p24-inline-row">
            <select
              aria-label={t("p24IdleTimeoutTitle")}
              value={currentIdle}
              onChange={(e) => setIdleChoice(Number(e.target.value) as AllowedIdleTimeoutMinutes)}
              style={{ flex: "1 1 180px" }}
              data-testid="p24-idle-select"
            >
              {ALLOWED_IDLE_TIMEOUT_MINUTES.map((mins) => (
                <option key={mins} value={mins}>
                  {idleLabels[mins]}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="button button-small"
              disabled={idleAction.busy}
              data-testid="p24-idle-save-btn"
            >
              {t("p24IdleSaveBtn")}
            </button>
          </form>

          {policy?.adminCapApplied ? (
            <p className="p24-card-short" style={{ color: "var(--amber)" }}>
              {t("p24IdleAdminCapNote")}
            </p>
          ) : null}
          {idleAction.notice ? (
            <Notice message={idleAction.notice} error={idleAction.failed} />
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

// ============================================================================
// #3 Pull-Based Admin SIEM Exporters & #5 Live Active Staff Sessions Monitor
// ============================================================================

interface StaffSessionItem {
  id: string;
  staffUserId: string;
  staffDisplayName: string;
  staffHandle: string | null;
  isCurrentSession: boolean;
  isOwnUser: boolean;
  createdAt: string;
  lastActiveAt: string;
  expiresAt: string;
  sudoActive: boolean;
  effectiveIdleMinutes: number;
  uaBound: boolean;
  uaHashPrefix: string | null;
}

export function AdminSiemAndStaffSessionsPanel() {
  const { locale, t } = useLocale();
  const [siemLimit, setSiemLimit] = useState(500);
  const [revokeId, setRevokeId] = useState<string | null>(null);
  const [revokeReason, setRevokeReason] = useState("");

  const staffRes = useResource<{ checkedAt: string; sessions: StaffSessionItem[] }>(
    "/admin/staff-sessions",
  );
  const revokeAction = useAction();

  async function confirmRevoke(sessionId: string) {
    const res = await revokeAction.run(
      () =>
        api<{ revoked: boolean }>(`/admin/staff-sessions/${encodeURIComponent(sessionId)}/revoke`, {
          reason: revokeReason.trim(),
        }),
      t("p24StaffRevokedMsg"),
    );
    if (res?.revoked) {
      setRevokeId(null);
      setRevokeReason("");
      void staffRes.reload();
    }
  }

  return (
    <div
      className="stack"
      style={{ gap: 14, marginBottom: 16 }}
      data-testid="p24-admin-siem-staff-panel"
    >
      <section className="p24-card" data-testid="p24-siem-exporters-card">
        <div className="p24-card-head">
          <div>
            <h3 className="p24-card-title">
              <Terminal size={15} style={{ marginRight: 6, color: "var(--amber)" }} />
              {t("p24SiemTitle")}
              <HelpTip textKey="p24HelpWatermark" align="left" />
            </h3>
            <p className="p24-card-short">{t("p24SiemShort")}</p>
          </div>
          <div className="p24-inline-row">
            <label
              style={{
                fontSize: 12,
                color: "var(--muted)",
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <span>{t("p24SiemLimitLabel")}</span>
              <select
                value={siemLimit}
                onChange={(e) => setSiemLimit(Number(e.target.value))}
                style={{ width: 92 }}
              >
                <option value={100}>100</option>
                <option value={500}>500</option>
                <option value={1000}>1000</option>
                <option value={2000}>2000</option>
              </select>
            </label>
            <a
              className="button button-small"
              href={`/api/admin/exports/audit.jsonl?limit=${siemLimit}`}
              download
              data-testid="p24-siem-download-jsonl"
            >
              <Download size={14} /> {t("p24SiemDownloadJsonl")}
            </a>
            <a
              className="button button-small button-secondary"
              href={`/api/admin/exports/audit.cef?limit=${siemLimit}`}
              download
              data-testid="p24-siem-download-cef"
            >
              <Download size={14} /> {t("p24SiemDownloadCef")}
            </a>
          </div>
        </div>
      </section>

      <section
        className="p24-card"
        id="admin-staff-sessions-monitor"
        data-testid="p24-staff-sessions-card"
      >
        <div className="p24-card-head">
          <div>
            <h3 className="p24-card-title">
              <Users size={15} style={{ marginRight: 6, color: "var(--amber)" }} />
              {t("p24StaffSessionsTitle")}
            </h3>
            <p className="p24-card-short">{t("p24StaffSessionsShort")}</p>
          </div>
          <button
            type="button"
            className="button button-small button-secondary"
            onClick={() => void staffRes.reload()}
            disabled={staffRes.loading}
          >
            <RefreshCw size={14} /> {t("p24StaffRefreshBtn")}
          </button>
        </div>

        {staffRes.error ? (
          <Notice message={t("p24SiemMfaRequired")} error />
        ) : !staffRes.data || staffRes.data.sessions.length === 0 ? (
          <p className="p24-card-short">{t("p24StaffEmpty")}</p>
        ) : (
          <div className="p24-table-wrap">
            <table className="p24-table">
              <thead>
                <tr>
                  <th>{t("p24StaffColAdmin")}</th>
                  <th>{t("p24StaffColLastActive")}</th>
                  <th>{t("p24StaffColIdleCap")}</th>
                  <th>{t("p24StaffColSudo")}</th>
                  <th>{t("p24StaffColAction")}</th>
                </tr>
              </thead>
              <tbody>
                {staffRes.data.sessions.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <strong>{s.staffDisplayName}</strong>
                      {s.staffHandle ? ` (@${s.staffHandle})` : ""}{" "}
                      {s.isCurrentSession ? (
                        <span className="p24-badge p24-badge-amber">
                          {t("p24StaffCurrentPill")}
                        </span>
                      ) : null}
                    </td>
                    <td style={{ fontVariantNumeric: "tabular-nums" }}>
                      {new Date(s.lastActiveAt).toLocaleString(locale === "fr" ? "fr-FR" : "en-US")}
                    </td>
                    <td style={{ fontVariantNumeric: "tabular-nums" }}>
                      {s.effectiveIdleMinutes}m
                    </td>
                    <td>
                      <span className={`p24-badge ${s.sudoActive ? "p24-badge-ok" : ""}`}>
                        {s.sudoActive ? t("p24StaffSudoOn") : t("p24StaffSudoOff")}
                      </span>
                    </td>
                    <td>
                      {s.isOwnUser ? (
                        <span className="p24-card-short">{t("p24StaffSelfLockHint")}</span>
                      ) : revokeId === s.id ? (
                        <div className="p24-inline-row">
                          <input
                            type="text"
                            value={revokeReason}
                            onChange={(e) => setRevokeReason(e.target.value)}
                            placeholder={t("p24StaffRevokeReasonPlaceholder")}
                            style={{ minWidth: 160 }}
                          />
                          <button
                            type="button"
                            className="button button-small"
                            disabled={revokeAction.busy || revokeReason.trim().length < 6}
                            onClick={() => void confirmRevoke(s.id)}
                          >
                            {t("p24StaffRevokeConfirm")}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="button button-small button-secondary"
                          onClick={() => {
                            setRevokeId(s.id);
                            setRevokeReason("");
                          }}
                        >
                          {t("p24StaffRevokeBtn")}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {revokeAction.notice ? (
          <Notice message={revokeAction.notice} error={revokeAction.failed} />
        ) : null}
      </section>
    </div>
  );
}

// ============================================================================
// #6 Member Consolidated Period Audit Pack (.json Signed + .pdf Archival)
// ============================================================================

export function WalletAuditPackCard() {
  const { t } = useLocale();
  const todayIso = new Date().toISOString().slice(0, 10);
  const firstOfMonthIso = `${todayIso.slice(0, 8)}01`;
  const [fromDate, setFromDate] = useState(firstOfMonthIso);
  const [toDate, setToDate] = useState(todayIso);

  const query = `from=${encodeURIComponent(`${fromDate}T00:00:00.000Z`)}&to=${encodeURIComponent(`${toDate}T23:59:59.999Z`)}`;

  return (
    <section
      className="p24-card"
      style={{ marginTop: 14 }}
      data-testid="p24-wallet-audit-pack-card"
    >
      <div className="p24-card-head">
        <div>
          <h3 className="p24-card-title">
            <FileJson size={15} style={{ marginRight: 6, color: "var(--amber)" }} />
            {t("p24AuditPackTitle")}
            <HelpTip textKey="p24HelpMerkleSum" align="left" />
          </h3>
          <p className="p24-card-short">{t("p24AuditPackShort")}</p>
        </div>
        <Link className="button button-small button-secondary" href="/verify-receipt">
          {t("p24AuditPackVerifyLink")}
        </Link>
      </div>

      <div className="p24-field-row">
        <label className="field" style={{ margin: 0 }}>
          <span>{t("p24AuditPackFromLabel")}</span>
          <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
        </label>
        <label className="field" style={{ margin: 0 }}>
          <span>{t("p24AuditPackToLabel")}</span>
          <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
        </label>
        <div className="p24-inline-row">
          <a
            className="button button-small"
            href={`/api/wallet/audit-pack.json?${query}&download=1`}
            download
            data-testid="p24-audit-pack-json-btn"
          >
            <FileJson size={14} /> {t("p24AuditPackJsonBtn")}
          </a>
          <a
            className="button button-small button-secondary"
            href={`/api/wallet/audit-pack.pdf?${query}`}
            download
            data-testid="p24-audit-pack-pdf-btn"
          >
            <FileText size={14} /> {t("p24AuditPackPdfBtn")}
          </a>
        </div>
      </div>
    </section>
  );
}

// ============================================================================
// #7 Unified Public Transparency Bundle Button (/status & /economy)
// ============================================================================

export function UnifiedTransparencyBundleButton() {
  const { t } = useLocale();
  return (
    <div className="p24-inline-row" data-testid="p24-transparency-bundle-bar">
      <a
        className="button button-small"
        href="/api/public/transparency-bundle.json?download=1"
        download
        data-testid="p24-transparency-download-btn"
      >
        <Download size={14} /> {t("p24TransparencyBtn")}
      </a>
      <span className="p24-card-short" style={{ margin: 0 }}>
        {t("p24TransparencyShort")}
      </span>
    </div>
  );
}

// ============================================================================
// #8 A/B Statistical Significance Z-Test (AdvertiserAnalyticsTab)
// ============================================================================

export interface AbCampaignVariantStats {
  campaignId: string;
  campaignName: string;
  variants: { id: string; label: string; clicks: number; conversions: number }[];
}

export function AbSignificanceZTestCard({ campaigns }: { campaigns: AbCampaignVariantStats[] }) {
  const { t } = useLocale();
  const abCampaigns = campaigns.filter((c) => c.variants.length >= 2);

  return (
    <section
      className="p24-card"
      id="ab-significance-ztest"
      style={{ marginTop: 14 }}
      data-testid="p24-ab-ztest-card"
    >
      <div className="p24-card-head">
        <div>
          <h3 className="p24-card-title">
            <FlaskConical size={15} style={{ marginRight: 6, color: "var(--amber)" }} />
            {t("p24AbZTestTitle")}
            <HelpTip textKey="p24HelpZTest" align="left" />
          </h3>
          <p className="p24-card-short">{t("p24AbZTestShort")}</p>
        </div>
      </div>

      {abCampaigns.length === 0 ? (
        <p className="p24-card-short">{t("p24AbZTestNeedTwo")}</p>
      ) : (
        <div className="stack" style={{ gap: 10 }}>
          {abCampaigns.map((camp) => {
            const a = camp.variants[0]!;
            const b = camp.variants[1]!;
            const res = evaluateAbSignificance({
              trialsA: a.clicks,
              conversionsA: a.conversions,
              trialsB: b.clicks,
              conversionsB: b.conversions,
            });
            const winnerName = res.winner === "B" ? b.label : a.label;
            const badgeClass =
              res.confidence === "99%"
                ? "p24-badge p24-badge-ok"
                : res.confidence === "95%"
                  ? "p24-badge p24-badge-amber"
                  : "p24-badge";
            const badgeLabel =
              res.confidence === "99%"
                ? `${t("p24AbZTestWinner99")} (${winnerName})`
                : res.confidence === "95%"
                  ? `${t("p24AbZTestWinner95")} (${winnerName})`
                  : res.confidence === "INSUFFICIENT"
                    ? t("p24AbZTestInsufficient")
                    : t("p24AbZTestInconclusive");

            return (
              <div key={camp.campaignId} className="p24-ztest-row">
                <div>
                  <strong style={{ color: "var(--ivory)" }}>{camp.campaignName}</strong>
                  <div className="p24-ztest-metrics" style={{ marginTop: 4 }}>
                    <span>
                      {a.label}: {(res.rateA * 100).toFixed(2)}% ({a.conversions}/{a.clicks})
                    </span>
                    <span>vs</span>
                    <span>
                      {b.label}: {(res.rateB * 100).toFixed(2)}% ({b.conversions}/{b.clicks})
                    </span>
                  </div>
                </div>
                <div className="p24-inline-row">
                  <span className="p24-ztest-metrics">
                    <span>
                      {t("p24AbZTestLiftLabel")}: {res.relativeLiftPct >= 0 ? "+" : ""}
                      {res.relativeLiftPct}%
                    </span>
                    <span>
                      {t("p24AbZTestZScoreLabel")}: {res.zScore}
                    </span>
                    <span>
                      {t("p24AbZTestPValueLabel")}: {res.pValue}
                    </span>
                  </span>
                  <span className={badgeClass}>{badgeLabel}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

// ============================================================================
// #11 Stateless Zero-SSRF URL Pre-Flight Diagnostic Widget
// ============================================================================

export function UrlPreflightCheckerWidget({
  initialUrl = "",
  compact = false,
}: {
  initialUrl?: string;
  compact?: boolean;
}) {
  const { t } = useLocale();
  const [urlInput, setUrlInput] = useState(initialUrl);
  const [result, setResult] = useState<UrlPreflightResult | null>(null);
  const action = useAction();

  async function runCheck() {
    if (!urlInput.trim()) return;
    const res = await action.run(() =>
      api<UrlPreflightResult>("/tools/url-preflight", { url: urlInput.trim() }),
    );
    if (res) setResult(res);
  }

  return (
    <div
      className="p24-card"
      style={compact ? { padding: 12, marginTop: 10 } : { marginTop: 14 }}
      data-testid="p24-url-preflight"
    >
      <div className="p24-card-head">
        <div>
          <h4 className="p24-card-title" style={{ fontSize: compact ? 13.5 : 15 }}>
            <Link2 size={14} style={{ marginRight: 6, color: "var(--amber)" }} />
            {t("p24UrlPreflightTitle")}
          </h4>
          <p className="p24-card-short">{t("p24UrlPreflightShort")}</p>
        </div>
        {result ? (
          <span
            className={`p24-badge ${result.valid ? "p24-badge-ok" : "p24-badge-danger"}`}
            data-testid="p24-url-preflight-verdict"
          >
            {result.valid ? <CheckCircle2 size={13} /> : <ShieldAlert size={13} />}
            {result.valid ? t("p24UrlPreflightSafe") : t("p24UrlPreflightBlocked")} ({result.score}
            /100)
          </span>
        ) : null}
      </div>

      <div className="p24-inline-row">
        <input
          type="url"
          value={urlInput}
          onChange={(e) => setUrlInput(e.target.value)}
          placeholder={t("p24UrlPreflightPlaceholder")}
          style={{ flex: "1 1 220px" }}
          data-testid="p24-url-preflight-input"
        />
        <button
          type="button"
          className="button button-small button-secondary"
          disabled={action.busy || !urlInput.trim()}
          onClick={() => void runCheck()}
          data-testid="p24-url-preflight-btn"
        >
          {t("p24UrlPreflightCheckBtn")}
        </button>
      </div>

      {result ? (
        <div className="p24-preflight-checks">
          {result.checks.map((c) => (
            <span
              key={c.id}
              className={`p24-badge ${c.passed ? "p24-badge-ok" : "p24-badge-danger"}`}
            >
              {c.passed ? "✓" : "✕"} {c.id}
            </span>
          ))}
        </div>
      ) : null}
      {action.notice ? <Notice message={action.notice} error={action.failed} /> : null}
    </div>
  );
}
