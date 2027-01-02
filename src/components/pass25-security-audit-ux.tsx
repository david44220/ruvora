"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Database,
  Download,
  FileCheck2,
  FileText,
  GlobeLock,
  Layers,
  Minus,
  Plane,
  ShieldCheck,
  ShieldOff,
  SlidersHorizontal,
  Trash2,
  UserCheck,
  XCircle,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useLocale } from "@/i18n/provider";
import { errorMessage } from "@/i18n/errors";
import { inspectVerifiableJsonArtifact } from "@/lib/pass18";
import { verifyEd25519SignatureWebCrypto } from "@/lib/pass21";
import {
  compareMerkleCheckpointsAntiRollback,
  type AccountClosurePreflightView,
  type BlockedDomainItem,
  type CheckpointAntiRollbackResult,
  type MemberIpAllowlistView,
  type TravelLockStateView,
  type WalletPeriodDeltaView,
  type WithdrawalGuardSimulationResult,
} from "@/lib/pass25";
import { HelpTip } from "./pass24-clarity-chrome";
import { UnsavedChangesPill } from "./pass25-clarity-ux";
import { maskSensitiveText } from "@/lib/pass27";
import { buildVerificationAuditReportJson } from "@/lib/pass30";
import { usePrivacyEye } from "./pass17-visual-ux";

function formatEurMinor(minorStr: string, locale: string): string {
  try {
    const val = BigInt(minorStr);
    const sign = val < 0n ? "-" : "";
    const abs = val < 0n ? -val : val;
    const whole = (abs / 100n).toString();
    const cents = (abs % 100n).toString().padStart(2, "0");
    return locale === "fr" ? `${sign}${whole},${cents} €` : `${sign}€${whole}.${cents}`;
  } catch {
    return "0.00 €";
  }
}

function formatRuMicros(microsStr: string): string {
  try {
    const val = BigInt(microsStr);
    const sign = val < 0n ? "-" : "";
    const abs = val < 0n ? -val : val;
    const whole = (abs / 1_000_000n).toString();
    const frac = ((abs % 1_000_000n) / 10_000n).toString().padStart(2, "0");
    return `${sign}${whole}.${frac} RU`;
  } catch {
    return "0.00 RU";
  }
}

async function sha256HexClient(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const buf = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

// ============================================================================
// #1 Travel / Vacation Vault Lock Panel (/app/security)
// ============================================================================

export function TravelVaultLockPanel({
  initialState,
}: {
  initialState?: TravelLockStateView;
} = {}) {
  const { locale, t } = useLocale();
  const [state, setState] = useState<TravelLockStateView | null>(initialState ?? null);
  const [hours, setHours] = useState<number>(72);
  const [reason, setReason] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    if (initialState) return;
    let active = true;
    void api<TravelLockStateView>("/security/travel-lock")
      .then((data) => {
        if (active) setState(data);
      })
      .catch(() => {
        // ignore initial load error
      });
    return () => {
      active = false;
    };
  }, [initialState]);

  async function handleActivate(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const next = await api<TravelLockStateView>("/security/travel-lock", {
        hours,
        reason,
        currentPassword: password,
      });
      setState(next);
      setPassword("");
      setNotice({ kind: "ok", text: t("p25TravelLockActivatedMsg") });
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? errorMessage(err.code, locale)
          : errorMessage("INTERNAL_ERROR", locale);
      setNotice({ kind: "err", text: msg });
    } finally {
      setBusy(false);
    }
  }

  async function handleLift(mode: "SCHEDULE_12H" | "CANCEL_LIFT" | "IMMEDIATE_STRONG") {
    setBusy(true);
    setNotice(null);
    try {
      const body = mode === "SCHEDULE_12H" ? { mode, currentPassword: password } : { mode };
      const next = await api<TravelLockStateView>("/security/travel-lock/lift", body);
      setState(next);
      setPassword("");
      setNotice({
        kind: "ok",
        text:
          mode === "SCHEDULE_12H"
            ? t("p25TravelLockLiftScheduledMsg")
            : mode === "CANCEL_LIFT"
              ? t("p25TravelLockLiftCancelledMsg")
              : t("p25TravelLockLiftedMsg"),
      });
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? errorMessage(err.code, locale)
          : errorMessage("INTERNAL_ERROR", locale);
      setNotice({ kind: "err", text: msg });
    } finally {
      setBusy(false);
    }
  }

  const badgeText =
    state?.effectiveState === "LIFT_SCHEDULED"
      ? t("p25TravelLockStatusScheduled")
      : state?.active
        ? t("p25TravelLockStatusActive")
        : t("p25TravelLockStatusOff");

  return (
    <section
      id="travel-vault-lock-panel"
      className="p25-card"
      data-testid="travel-vault-lock-panel"
    >
      <div className="p25-card-head">
        <h3>
          <Plane size={16} aria-hidden="true" />
          <span>{t("p25TravelLockTitle")}</span>
          <HelpTip textKey="p25TravelLockTip" align="left" />
        </h3>
        <span
          className={`badge ${state?.active ? "badge-amber" : ""}`}
          data-testid="travel-lock-status-badge"
        >
          {badgeText}
        </span>
      </div>

      {notice && (
        <p
          role="status"
          className={notice.kind === "err" ? "p25-check-fail" : "p25-check-ok"}
          style={{ fontSize: "0.84rem", marginBottom: "0.6rem" }}
        >
          {notice.text}
        </p>
      )}

      {state?.active ? (
        <div className="p25-form-grid">
          <div className="p25-check-row">
            <span>{t("p25TravelLockUntilLabel")}</span>
            <strong>{state.lockedUntil?.slice(0, 16).replace("T", " ")} UTC</strong>
          </div>
          {state.liftScheduledAt && (
            <div className="p25-check-row">
              <span>{t("p25TravelLockLiftAtLabel")}</span>
              <strong className="p25-check-warn">
                {state.liftScheduledAt.slice(0, 16).replace("T", " ")} UTC
              </strong>
            </div>
          )}
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={t("p2CurrentPassword")}
            autoComplete="current-password"
            data-testid="travel-lock-lift-password"
          />
          <div className="p25-inline-actions">
            {state.effectiveState === "LIFT_SCHEDULED" ? (
              <button
                type="button"
                className="button button-secondary"
                disabled={busy}
                onClick={() => void handleLift("CANCEL_LIFT")}
                data-testid="travel-lock-cancel-lift-btn"
              >
                {t("p25TravelLockCancelLiftBtn")}
              </button>
            ) : (
              <button
                type="button"
                className="button button-secondary"
                disabled={busy || password.length < 12}
                onClick={() => void handleLift("SCHEDULE_12H")}
                data-testid="travel-lock-schedule-lift-btn"
              >
                {t("p25TravelLockScheduleLiftBtn")}
              </button>
            )}
            <button
              type="button"
              className="button button-ghost"
              disabled={busy}
              onClick={() => void handleLift("IMMEDIATE_STRONG")}
              data-testid="travel-lock-immediate-lift-btn"
            >
              {t("p25TravelLockImmediateLiftBtn")}
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleActivate} className="p25-form-grid">
          <label>
            <span className="field-hint">{t("p25TravelLockDurationLabel")}</span>
            <select
              value={hours}
              onChange={(e) => setHours(Number(e.target.value))}
              data-testid="travel-lock-hours-select"
            >
              <option value={24}>{t("p25TravelLockDuration24")}</option>
              <option value={72}>{t("p25TravelLockDuration72")}</option>
              <option value={168}>{t("p25TravelLockDuration168")}</option>
              <option value={336}>{t("p25TravelLockDuration336")}</option>
            </select>
          </label>
          <input
            type="text"
            maxLength={160}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={t("p25TravelLockReasonPlaceholder")}
            data-testid="travel-lock-reason-input"
          />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={t("p2CurrentPassword")}
            autoComplete="current-password"
            required
            minLength={12}
            data-testid="travel-lock-password-input"
          />
          <div className="p25-inline-actions">
            <button
              type="submit"
              className="button button-primary"
              disabled={busy || password.length < 12}
              data-testid="travel-lock-activate-btn"
            >
              {t("p25TravelLockActivateBtn")}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

// ============================================================================
// #2 Member Personal IP/CIDR Allowlist Panel (/app/security)
// ============================================================================

export function MemberIpAllowlistPanel({
  initialInfo,
}: {
  initialInfo?: MemberIpAllowlistView;
} = {}) {
  const { locale, t } = useLocale();
  const privacyHidden = usePrivacyEye();
  const initialJoined = initialInfo ? initialInfo.cidrs.join("\n") : "";
  const [info, setInfo] = useState<MemberIpAllowlistView | null>(initialInfo ?? null);
  const [entries, setEntries] = useState(initialJoined);
  const [savedSnapshot, setSavedSnapshot] = useState(initialJoined);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    if (initialInfo) return;
    let active = true;
    void api<MemberIpAllowlistView>("/security/ip-allowlist")
      .then((data) => {
        if (!active) return;
        setInfo(data);
        const joined = data.cidrs.join("\n");
        setEntries(joined);
        setSavedSnapshot(joined);
      })
      .catch(() => {
        // ignore load failure
      });
    return () => {
      active = false;
    };
  }, [initialInfo]);

  const dirty = entries.trim() !== savedSnapshot.trim();

  function addCurrentIp() {
    if (!info?.currentIp || info.currentIp === "loopback") return;
    const line = info.currentIp.includes(":") ? `${info.currentIp}/128` : `${info.currentIp}/32`;
    const lines = entries
      .split(/\n+/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (!lines.includes(line)) {
      setEntries([...lines, line].join("\n"));
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const updated = await api<MemberIpAllowlistView>("/security/ip-allowlist", {
        entries,
        currentPassword: password,
      });
      setInfo(updated);
      const joined = updated.cidrs.join("\n");
      setEntries(joined);
      setSavedSnapshot(joined);
      setPassword("");
      setNotice({ kind: "ok", text: t("p25MemberIpSavedMsg") });
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? errorMessage(err.code, locale)
          : errorMessage("INTERNAL_ERROR", locale);
      setNotice({ kind: "err", text: msg });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      id="member-ip-allowlist-panel"
      className="p25-card"
      data-testid="member-ip-allowlist-panel"
    >
      <div className="p25-card-head">
        <h3>
          <GlobeLock size={16} aria-hidden="true" />
          <span>{t("p25MemberIpTitle")}</span>
          <HelpTip textKey="p25MemberIpTip" align="right" />
        </h3>
        <div className="p25-inline-actions" style={{ marginTop: 0 }}>
          <UnsavedChangesPill dirty={dirty} testId="member-ip-unsaved-pill" />
          <span className={`badge ${info?.enabled ? "badge-amber" : ""}`}>
            {info?.enabled ? t("p25MemberIpActiveBadge") : t("p25MemberIpOpenBadge")}
          </span>
        </div>
      </div>

      {notice && (
        <p
          role="status"
          className={notice.kind === "err" ? "p25-check-fail" : "p25-check-ok"}
          style={{ fontSize: "0.84rem", marginBottom: "0.6rem" }}
        >
          {notice.text}
        </p>
      )}

      <form onSubmit={handleSave} className="p25-form-grid">
        <div className="p25-check-row">
          <span>
            {t("p25MemberIpCurrentLabel")}:{" "}
            <code data-testid="member-ip-current-value">
              {info?.currentIp ? maskSensitiveText(info.currentIp, privacyHidden, "cidr") : "—"}
            </code>
          </span>
          <button
            type="button"
            className="button button-ghost"
            onClick={addCurrentIp}
            disabled={!info?.currentIp || info.currentIp === "loopback"}
            data-testid="member-ip-add-current-btn"
          >
            {t("p25MemberIpAddCurrentBtn")}
          </button>
        </div>
        <textarea
          rows={3}
          value={entries}
          onChange={(e) => setEntries(e.target.value)}
          placeholder={t("p25MemberIpEntriesPlaceholder")}
          data-testid="member-ip-entries-textarea"
        />
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder={t("p2CurrentPassword")}
          autoComplete="current-password"
          required
          minLength={12}
          data-testid="member-ip-password-input"
        />
        <div className="p25-inline-actions">
          <button
            type="submit"
            className="button button-secondary"
            disabled={busy || password.length < 12}
            data-testid="member-ip-save-btn"
          >
            {t("p25MemberIpSaveBtn")}
          </button>
        </div>
      </form>
    </section>
  );
}

// ============================================================================
// #6 Read-Only Account Closure Pre-Flight & #7 Cold Recovery Kit PDF (/app/security)
// ============================================================================

export function AccountClosurePreflightCard() {
  const { locale, t } = useLocale();
  const [data, setData] = useState<AccountClosurePreflightView | null>(null);
  const [busy, setBusy] = useState(false);

  async function runCheck() {
    setBusy(true);
    try {
      const res = await api<AccountClosurePreflightView>("/security/closure-check");
      setData(res);
    } finally {
      setBusy(false);
    }
  }

  const labelForCheck = (id: AccountClosurePreflightView["checks"][number]["id"]) => {
    switch (id) {
      case "notAdmin":
        return t("p25ClosureCheckNotAdmin");
      case "noPendingPayouts":
        return t("p25ClosureCheckNoPayouts");
      case "notTravelLocked":
        return t("p25ClosureCheckNoTravelLock");
      case "noActiveCampaigns":
        return t("p25ClosureCheckNoCampaigns");
      case "noActiveEvents":
        return t("p25ClosureCheckNoEvents");
      case "zeroBalanceRecommended":
        return t("p25ClosureCheckZeroBalance");
    }
  };

  return (
    <section id="closure-preflight-card" className="p25-card" data-testid="closure-preflight-card">
      <div className="p25-card-head">
        <h3>
          <FileCheck2 size={16} aria-hidden="true" />
          <span>{t("p25ClosureTitle")}</span>
          <HelpTip textKey="p25ClosureTip" align="left" />
        </h3>
        {data && (
          <span
            className={`badge ${data.eligible ? "badge-emerald" : "badge-amber"}`}
            data-testid="closure-preflight-badge"
          >
            {data.eligible ? t("p25ClosureEligibleBadge") : t("p25ClosureBlockedBadge")}
          </span>
        )}
      </div>

      <div className="p25-inline-actions" style={{ marginTop: 0 }}>
        <button
          type="button"
          className="button button-secondary"
          disabled={busy}
          onClick={() => void runCheck()}
          data-testid="closure-preflight-run-btn"
        >
          {t("p25ClosureCheckBtn")}
        </button>
        <a
          id="cold-recovery-kit-btn"
          href="/api/security/recovery-kit.pdf"
          className="button button-ghost"
          download
          data-testid="cold-recovery-kit-btn"
        >
          <Download size={14} aria-hidden="true" />
          <span>{t("p25RecoveryKitBtn")}</span>
        </a>
        <HelpTip textKey="p25RecoveryKitTip" align="right" />
      </div>

      {data && (
        <ul className="p25-check-list" data-testid="closure-preflight-list">
          {data.checks.map((c) => (
            <li key={c.id} className="p25-check-row">
              <span>{labelForCheck(c.id)}</span>
              <span
                className={
                  c.passed
                    ? "p25-check-ok"
                    : c.severity === "BLOCKER"
                      ? "p25-check-fail"
                      : "p25-check-warn"
                }
              >
                {c.id === "zeroBalanceRecommended"
                  ? formatEurMinor(c.countOrValue, locale)
                  : c.passed
                    ? "OK"
                    : c.countOrValue}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ============================================================================
// #8 Read-Only Withdrawal Guard Dry-Run Simulator (/app/wallet?tab=payouts)
// ============================================================================

export function WithdrawalGuardSimulatorCard() {
  const { locale, t } = useLocale();
  const [amountEur, setAmountEur] = useState("25.00");
  const [destination, setDestination] = useState("FR7630004000031234567891234");
  const [confirmLast4, setConfirmLast4] = useState("");
  const [result, setResult] = useState<WithdrawalGuardSimulationResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSimulate(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const parsedNum = Number(amountEur.replace(",", "."));
      const minor = Number.isFinite(parsedNum) && parsedNum > 0 ? Math.round(parsedNum * 100) : 0;
      const body: Record<string, unknown> = {
        amountMinor: String(minor),
        destinationAccount: destination.trim(),
      };
      if (confirmLast4.trim().length === 4) {
        body.confirmLast4 = confirmLast4.trim();
      }
      const res = await api<WithdrawalGuardSimulationResult>(
        "/wallet/withdrawal-guard/simulate",
        body,
      );
      setResult(res);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? errorMessage(err.code, locale)
          : errorMessage("INTERNAL_ERROR", locale),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      id="withdrawal-guard-simulator-card"
      className="p25-card"
      style={{ marginTop: "1rem" }}
      data-testid="withdrawal-guard-simulator-card"
    >
      <div className="p25-card-head">
        <h3>
          <SlidersHorizontal size={16} aria-hidden="true" />
          <span>{t("p25SimTitle")}</span>
          <HelpTip textKey="p25SimTip" align="left" />
        </h3>
        <span className="badge">{t("p25SimZeroWritesBadge")}</span>
      </div>

      <form onSubmit={handleSimulate} className="p25-form-grid">
        <div className="p25-grid-2" style={{ marginTop: 0 }}>
          <label>
            <span className="field-hint">{t("p25SimAmountLabel")}</span>
            <input
              type="text"
              inputMode="decimal"
              value={amountEur}
              onChange={(e) => setAmountEur(e.target.value)}
              data-testid="guard-sim-amount-input"
            />
          </label>
          <label>
            <span className="field-hint">{t("p25SimDestLabel")}</span>
            <input
              type="text"
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              data-testid="guard-sim-dest-input"
            />
          </label>
        </div>
        <label>
          <span className="field-hint">{t("p25LookalikeConfirmLabel")}</span>
          <input
            type="text"
            maxLength={4}
            value={confirmLast4}
            onChange={(e) => setConfirmLast4(e.target.value)}
            placeholder={t("p25LookalikeConfirmPlaceholder")}
            data-testid="guard-sim-last4-input"
          />
        </label>
        <div className="p25-inline-actions">
          <button
            type="submit"
            className="button button-secondary"
            disabled={busy}
            data-testid="guard-sim-run-btn"
          >
            {t("p25SimRunBtn")}
          </button>
          {result && (
            <span
              className={`badge ${result.wouldAllow ? "badge-emerald" : "badge-amber"}`}
              data-testid="guard-sim-verdict-badge"
            >
              {result.wouldAllow ? t("p25SimWouldAllow") : t("p25SimWouldBlock")}
            </span>
          )}
        </div>
      </form>

      {error && (
        <p
          role="alert"
          className="p25-check-fail"
          style={{ fontSize: "0.84rem", marginTop: "0.6rem" }}
        >
          {error}
        </p>
      )}

      {result && (
        <ul className="p25-check-list" data-testid="guard-sim-checks">
          {result.checks.map((c) => (
            <li key={c.id} className="p25-check-row">
              <span>{c.detail}</span>
              <span className={c.passed ? "p25-check-ok" : "p25-check-fail"}>
                {c.passed ? <CheckCircle2 size={15} /> : <XCircle size={15} />}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ============================================================================
// #11 Wallet Period-over-Period N vs N-1 Exact BigInt Delta Strip (/app/wallet)
// ============================================================================

export function WalletPeriodDeltaStrip() {
  const { locale, t } = useLocale();
  const [delta, setDelta] = useState<WalletPeriodDeltaView | null>(null);

  useEffect(() => {
    void api<WalletPeriodDeltaView>("/wallet/period-delta")
      .then(setDelta)
      .catch(() => {});
  }, []);

  if (!delta) return null;

  const renderBadge = (dir: "UP" | "DOWN" | "FLAT", pct: number | null) => {
    const cls =
      dir === "UP"
        ? "p25-delta-pill p25-delta-up"
        : dir === "DOWN"
          ? "p25-delta-pill p25-delta-down"
          : "p25-delta-pill p25-delta-flat";
    const Icon = dir === "UP" ? ArrowUpRight : dir === "DOWN" ? ArrowDownRight : Minus;
    return (
      <span className={cls}>
        <Icon size={12} aria-hidden="true" />
        <span>{pct !== null ? `${pct > 0 ? "+" : ""}${pct}%` : dir === "UP" ? "+∞" : "0%"}</span>
      </span>
    );
  };

  return (
    <section
      id="wallet-period-delta-strip"
      className="p25-delta-strip"
      aria-label={t("p25PeriodDeltaTitle")}
      data-testid="wallet-period-delta-strip"
    >
      <div className="p25-delta-tile system-money">
        <div className="p25-delta-label">
          <span>{t("p25PeriodDeltaMoney")}</span>
          {renderBadge(delta.moneyNetMinor.direction, delta.moneyNetMinor.pctChange)}
        </div>
        <div className="p25-delta-main">{formatEurMinor(delta.moneyNetMinor.current, locale)}</div>
        <div className="p25-delta-sub">
          <span>
            {t("p25PeriodDeltaPrev")}: {formatEurMinor(delta.moneyNetMinor.previous, locale)}
          </span>
        </div>
      </div>

      <div className="p25-delta-tile system-ru">
        <div className="p25-delta-label">
          <span>{t("p25PeriodDeltaRu")}</span>
          {renderBadge(delta.ruValidatedMicros.direction, delta.ruValidatedMicros.pctChange)}
        </div>
        <div className="p25-delta-main">{formatRuMicros(delta.ruValidatedMicros.current)}</div>
        <div className="p25-delta-sub">
          <span>
            {t("p25PeriodDeltaPrev")}: {formatRuMicros(delta.ruValidatedMicros.previous)}
          </span>
        </div>
      </div>

      <div className="p25-delta-tile system-xp">
        <div className="p25-delta-label">
          <span>{t("p25PeriodDeltaXp")}</span>
          {renderBadge(delta.xpEarned.direction, delta.xpEarned.pctChange)}
        </div>
        <div className="p25-delta-main">{delta.xpEarned.current} XP</div>
        <div className="p25-delta-sub">
          <span>
            {t("p25PeriodDeltaPrev")}: {delta.xpEarned.previous} XP
          </span>
        </div>
      </div>
    </section>
  );
}

// ============================================================================
// #5 Global Blocked Domains + #9 Backup Attestation & Staff User 360° Dossier (/admin)
// ============================================================================

export function AdminBlockedDomainsAndBackupPanel() {
  const { locale, t } = useLocale();
  const [domains, setDomains] = useState<BlockedDomainItem[]>([]);
  const [domainInput, setDomainInput] = useState("");
  const [reasonInput, setReasonInput] = useState("");
  const [dossierTarget, setDossierTarget] = useState("@mira");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    void api<{ items: BlockedDomainItem[] }>("/admin/blocked-domains")
      .then((res) => {
        if (active) setDomains(res.items);
      })
      .catch(() => {
        // ignore if MFA step-up not yet active
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleAddDomain(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const created = await api<BlockedDomainItem>("/admin/blocked-domains", {
        domain: domainInput.trim(),
        reason: reasonInput.trim(),
      });
      setDomains((prev) => [created, ...prev]);
      setDomainInput("");
      setReasonInput("");
      setNotice({ kind: "ok", text: t("p25BlockedDomainsAddedMsg") });
    } catch (err) {
      setNotice({
        kind: "err",
        text:
          err instanceof ApiError
            ? errorMessage(err.code, locale)
            : errorMessage("INTERNAL_ERROR", locale),
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveDomain(id: string) {
    setBusy(true);
    setNotice(null);
    try {
      await api(`/admin/blocked-domains/${encodeURIComponent(id)}`, undefined, "DELETE");
      setDomains((prev) => prev.filter((d) => d.id !== id));
      setNotice({ kind: "ok", text: t("p25BlockedDomainsRemovedMsg") });
    } catch (err) {
      setNotice({
        kind: "err",
        text:
          err instanceof ApiError
            ? errorMessage(err.code, locale)
            : errorMessage("INTERNAL_ERROR", locale),
      });
    } finally {
      setBusy(false);
    }
  }

  const encodedTarget = encodeURIComponent(dossierTarget.trim() || "mira");

  return (
    <div className="p25-grid-2">
      <section
        id="admin-blocked-domains-panel"
        className="p25-card"
        data-testid="admin-blocked-domains-panel"
      >
        <div className="p25-card-head">
          <h3>
            <ShieldOff size={16} aria-hidden="true" />
            <span>{t("p25BlockedDomainsTitle")}</span>
            <HelpTip textKey="p25BlockedDomainsTip" align="left" />
          </h3>
          <span className="badge">{domains.length}</span>
        </div>

        {notice && (
          <p
            role="status"
            className={notice.kind === "err" ? "p25-check-fail" : "p25-check-ok"}
            style={{ fontSize: "0.84rem", marginBottom: "0.55rem" }}
          >
            {notice.text}
          </p>
        )}

        <form onSubmit={handleAddDomain} className="p25-form-grid">
          <input
            type="text"
            value={domainInput}
            onChange={(e) => setDomainInput(e.target.value)}
            placeholder={t("p25BlockedDomainsPlaceholder")}
            required
            data-testid="admin-blocked-domain-input"
          />
          <input
            type="text"
            value={reasonInput}
            onChange={(e) => setReasonInput(e.target.value)}
            placeholder={t("p25BlockedDomainsReasonPlaceholder")}
            required
            minLength={6}
            data-testid="admin-blocked-domain-reason"
          />
          <div className="p25-inline-actions" style={{ marginTop: 0 }}>
            <button
              type="submit"
              className="button button-secondary"
              disabled={busy}
              data-testid="admin-blocked-domain-add-btn"
            >
              {t("p25BlockedDomainsAddBtn")}
            </button>
          </div>
        </form>

        {domains.length === 0 ? (
          <p className="field-hint" style={{ marginTop: "0.65rem" }}>
            {t("p25BlockedDomainsEmpty")}
          </p>
        ) : (
          <ul className="p25-check-list" data-testid="admin-blocked-domains-list">
            {domains.slice(0, 8).map((item) => (
              <li key={item.id} className="p25-check-row">
                <div>
                  <strong>{item.domain}</strong>
                  <div className="field-hint">{item.reason}</div>
                </div>
                <button
                  type="button"
                  className="button button-ghost"
                  disabled={busy}
                  onClick={() => void handleRemoveDomain(item.id)}
                  data-testid={`admin-blocked-domain-del-${item.domain}`}
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="p25-form-grid">
        <section
          id="admin-backup-attestation-card"
          className="p25-card"
          data-testid="admin-backup-attestation-card"
        >
          <div className="p25-card-head">
            <h3>
              <Database size={16} aria-hidden="true" />
              <span>{t("p25BackupAttTitle")}</span>
              <HelpTip textKey="p25BackupAttTip" align="right" />
            </h3>
            <span className="badge">Ed25519</span>
          </div>
          <div className="p25-inline-actions" style={{ marginTop: 0 }}>
            <a
              href="/api/admin/backup-attestation.json?download=1"
              className="button button-secondary"
              download
              data-testid="admin-backup-attestation-download"
            >
              <Download size={14} aria-hidden="true" />
              <span>{t("p25BackupAttDownloadBtn")}</span>
            </a>
          </div>
        </section>

        <section
          id="admin-user-dossier-card"
          className="p25-card"
          data-testid="admin-user-dossier-card"
        >
          <div className="p25-card-head">
            <h3>
              <UserCheck size={16} aria-hidden="true" />
              <span>{t("p25DossierTitle")}</span>
              <HelpTip textKey="p25DossierTip" align="right" />
            </h3>
            <span className="badge">Zero-Secret</span>
          </div>
          <div className="p25-form-grid">
            <input
              type="text"
              value={dossierTarget}
              onChange={(e) => setDossierTarget(e.target.value)}
              placeholder={t("p25DossierInputPlaceholder")}
              data-testid="admin-dossier-target-input"
            />
            <div className="p25-inline-actions" style={{ marginTop: 0 }}>
              <a
                href={`/api/admin/users/${encodedTarget}/dossier.json?download=1`}
                className="button button-secondary"
                download
                data-testid="admin-dossier-json-btn"
              >
                <FileText size={14} aria-hidden="true" />
                <span>{t("p25DossierJsonBtn")}</span>
              </a>
              <a
                href={`/api/admin/users/${encodedTarget}/dossier.pdf`}
                className="button button-ghost"
                download
                data-testid="admin-dossier-pdf-btn"
              >
                <Download size={14} aria-hidden="true" />
                <span>{t("p25DossierPdfBtn")}</span>
              </a>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

// ============================================================================
// #10 Offline Batch Multi-Artifact Verifier (2..20 JSON) & Anti-Rollback A -> B
// ============================================================================

interface BatchItemResult {
  filename: string;
  kind: string;
  shaOk: boolean;
  sigStatus: "VERIFIED" | "INVALID" | "NONE" | "UNSUPPORTED";
  zeroSumOk: boolean | null;
  overallOk: boolean;
}

export function OfflineBatchAndRollbackVerifier() {
  const { t } = useLocale();
  const [batchResults, setBatchResults] = useState<BatchItemResult[]>([]);
  const [schemaFilter, setSchemaFilter] = useState<string>("ALL");
  const [cpA, setCpA] = useState("");
  const [cpB, setCpB] = useState("");
  const [rollbackResult, setRollbackResult] = useState<CheckpointAntiRollbackResult | null>(null);

  async function handleBatchFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    const selected = Array.from(files).slice(0, 20);
    const out: BatchItemResult[] = [];
    for (const file of selected) {
      const text = await file.text();
      const parsed = inspectVerifiableJsonArtifact(text);
      let shaOk = false;
      if (parsed.canonicalTextToHash && parsed.embeddedSha256) {
        const computed = await sha256HexClient(parsed.canonicalTextToHash);
        shaOk = computed === parsed.embeddedSha256;
      }
      let sigStatus: BatchItemResult["sigStatus"] = "NONE";
      if (parsed.canonicalTextToHash && parsed.ed25519Signature) {
        const verified = await verifyEd25519SignatureWebCrypto(
          parsed.canonicalTextToHash,
          parsed.ed25519Signature,
        );
        sigStatus = verified.status;
      }
      const overallOk =
        parsed.kind !== "RAW_BYTES" &&
        shaOk &&
        sigStatus !== "INVALID" &&
        parsed.zeroSumVerified !== false;
      out.push({
        filename: file.name,
        kind: parsed.kind,
        shaOk,
        sigStatus,
        zeroSumOk: parsed.zeroSumVerified,
        overallOk,
      });
    }
    setSchemaFilter("ALL");
    setBatchResults(out);
  }

  function handleCompareRollback() {
    setRollbackResult(compareMerkleCheckpointsAntiRollback(cpA, cpB));
  }

  function exportBatchAuditJson() {
    if (batchResults.length === 0) return;
    const report = buildVerificationAuditReportJson({
      items: batchResults.map((row) => ({
        label: row.filename,
        kind: row.kind,
        shaMatches: row.shaOk,
        ed25519Status: row.sigStatus,
        keyPinMatched: null,
        zeroSumVerified: row.zeroSumOk,
        reserveConservedVerified: null,
        passed: row.overallOk,
      })),
    });
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "ruvora-batch-verification-audit-v5.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const uniqueKinds = Array.from(new Set(batchResults.map((r) => r.kind)));
  const visibleBatch =
    schemaFilter === "ALL" ? batchResults : batchResults.filter((r) => r.kind === schemaFilter);
  const validCount = batchResults.filter((r) => r.overallOk).length;

  return (
    <div className="p25-grid-2">
      <section id="verify-batch-card" className="p25-card" data-testid="verify-batch-card">
        <div className="p25-card-head">
          <h3>
            <Layers size={16} aria-hidden="true" />
            <span>{t("p25BatchVerifyTitle")}</span>
            <HelpTip textKey="p25BatchVerifyTip" align="left" />
          </h3>
          {batchResults.length > 0 && (
            <span
              className={`badge ${validCount === batchResults.length ? "badge-emerald" : "badge-amber"}`}
              data-testid="verify-batch-summary-badge"
            >
              {validCount}/{batchResults.length} {t("p25BatchVerifySummary")}
            </span>
          )}
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
          <label className="button button-secondary" style={{ cursor: "pointer" }}>
            <span>{t("p25BatchVerifySelectBtn")}</span>
            <input
              type="file"
              accept=".json,application/json"
              multiple
              style={{ display: "none" }}
              onChange={(e) => void handleBatchFiles(e.target.files)}
              data-testid="verify-batch-file-input"
            />
          </label>
          {batchResults.length > 0 && (
            <>
              <select
                value={schemaFilter}
                onChange={(e) => setSchemaFilter(e.target.value)}
                aria-label={t("verifierV5FilterLabel")}
                style={{ width: "auto", fontSize: "0.82rem" }}
                data-testid="verify-batch-schema-filter"
              >
                <option value="ALL">{t("verifierV5FilterAll")}</option>
                {uniqueKinds.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="button button-secondary button-small"
                onClick={exportBatchAuditJson}
                data-testid="verify-batch-export-audit-btn"
              >
                <Download size={13} aria-hidden="true" />
                <span>{t("verifierV5ExportAuditBtn")}</span>
              </button>
            </>
          )}
        </div>

        {visibleBatch.length > 0 && (
          <ul className="p25-check-list" data-testid="verify-batch-results">
            {visibleBatch.map((row) => (
              <li key={row.filename} className="p25-check-row">
                <div>
                  <strong>{row.filename}</strong>
                  <div className="field-hint">
                    {row.kind} · Ed25519: {row.sigStatus}
                  </div>
                </div>
                <span className={row.overallOk ? "p25-check-ok" : "p25-check-fail"}>
                  {row.overallOk ? <ShieldCheck size={16} /> : <AlertTriangle size={16} />}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section id="verify-rollback-card" className="p25-card" data-testid="verify-rollback-card">
        <div className="p25-card-head">
          <h3>
            <ShieldCheck size={16} aria-hidden="true" />
            <span>{t("p25RollbackTitle")}</span>
            <HelpTip textKey="p25RollbackTip" align="right" />
          </h3>
          {rollbackResult && (
            <span
              className={`badge ${rollbackResult.valid ? "badge-emerald" : "badge-amber"}`}
              data-valid={String(rollbackResult.valid)}
              data-testid="verify-rollback-verdict"
            >
              {rollbackResult.valid ? t("p25RollbackPassBadge") : t("p25RollbackFailBadge")}
            </span>
          )}
        </div>

        <div className="p25-form-grid">
          <textarea
            rows={2}
            value={cpA}
            onChange={(e) => setCpA(e.target.value)}
            placeholder={t("p25RollbackLabelA")}
            data-testid="verify-rollback-input-a"
          />
          <textarea
            rows={2}
            value={cpB}
            onChange={(e) => setCpB(e.target.value)}
            placeholder={t("p25RollbackLabelB")}
            data-testid="verify-rollback-input-b"
          />
          <div className="p25-inline-actions" style={{ marginTop: 0 }}>
            <button
              type="button"
              className="button button-secondary"
              disabled={!cpA.trim() || !cpB.trim()}
              onClick={handleCompareRollback}
              data-testid="verify-rollback-compare-btn"
            >
              {t("p25RollbackCompareBtn")}
            </button>
          </div>
        </div>

        {rollbackResult && (
          <ul className="p25-check-list" data-testid="verify-rollback-checks">
            {rollbackResult.checks.map((c) => (
              <li key={c.id} className="p25-check-row">
                <span>{c.detail}</span>
                <span className={c.passed ? "p25-check-ok" : "p25-check-fail"}>
                  {c.passed ? <CheckCircle2 size={15} /> : <XCircle size={15} />}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
