"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowUp,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileCheck2,
  FileText,
  KeyRound,
  Lock,
  Printer,
  Radar,
  Search,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  X,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAction, useResource } from "@/lib/hooks";
import { useLocale } from "@/i18n/provider";
import type {
  SignedGovernanceChangelogEnvelope,
  ThreatRadarSummary,
  ThreatRadarWindow,
  WithdrawalsCircuitBreakerState,
} from "@/lib/pass21";
import { SecurePasswordInput } from "./pass20-security-status-ux";
import { ArchivalPrintCartouche, ReadingProgressBar } from "./pass22-a11y-chrome";
import { buildOfflineCliVerifyCommand } from "@/lib/pass24";
import { FloatingBackToTopButton, ZenModeToggle } from "./pass24-clarity-chrome";
import { KeyPinningFingerprintBar } from "./pass26-security-features-ux";
import { ButtonLink, Empty, Eyebrow, Footer, Notice, PublicNav } from "./ui";

// ============================================================================
// #1 Emergency Panic Lock Panel (/app/security)
// ============================================================================

export function EmergencyPanicLockPanel() {
  const { t } = useLocale();
  const router = useRouter();
  const action = useAction();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");

  async function submitPanicLock(e: FormEvent) {
    e.preventDefault();
    const res = await action.run(
      () =>
        api<{ locked: boolean; revokedSessions: number }>("/security/panic-lock", {
          password,
          confirmation: confirmation.trim(),
        }),
      t("p21PanicLockDone"),
    );
    if (res?.locked) {
      setPassword("");
      setConfirmation("");
      router.push("/login");
      router.refresh();
    }
  }

  return (
    <section
      className="panel panel-danger p21-panic-panel"
      data-testid="security-panic-lock-panel"
      style={{ marginTop: 18 }}
    >
      <div className="panel-header">
        <div>
          <h3 className="inline-flex-gap">
            <ShieldAlert size={18} aria-hidden="true" />
            {t("p21PanicLockTitle")}
          </h3>
          <p className="panel-description">{t("p21PanicLockDesc")}</p>
        </div>
        <span className="pill-tag report-status-revoked">ZERO-TRUST</span>
      </div>

      {action.notice && <Notice message={action.notice} error={action.failed} />}

      <form className="form-grid" onSubmit={submitPanicLock} style={{ marginTop: 12 }}>
        <div className="grid-2">
          <SecurePasswordInput
            name="panicLockPassword"
            label={t("p21PanicLockPasswordLabel")}
            value={password}
            onChange={setPassword}
            autoComplete="current-password"
            required
            minLength={12}
            testId="panic-lock-password-input"
          />
          <label className="field">
            <span>{t("p21PanicLockConfirmLabel")}</span>
            <input
              value={confirmation}
              onChange={(e) => setConfirmation(e.target.value)}
              placeholder="LOCK"
              required
              maxLength={16}
              data-testid="panic-lock-confirm-input"
            />
          </label>
        </div>
        <div className="form-actions">
          <button
            type="submit"
            className="button button-danger button-small"
            disabled={action.busy || confirmation.trim() !== "LOCK" || password.length < 12}
            data-testid="panic-lock-submit-btn"
          >
            <AlertTriangle size={14} aria-hidden="true" />
            {t("p21PanicLockBtn")}
          </button>
        </div>
      </form>
    </section>
  );
}

// ============================================================================
// #2 & #6 Admin Zero-Trust Threat Radar (24h/7d) + Withdrawals Circuit Breaker
//         + Panic-Locked Accounts Queue (/admin?tab=audit)
// ============================================================================

interface ThreatRadarPayload {
  summary: ThreatRadarSummary;
  circuitBreaker: WithdrawalsCircuitBreakerState;
  panicLockedUsers: {
    id: string;
    displayName: string;
    handle: string | null;
    lockedAt: string;
  }[];
}

export function AdminZeroTrustThreatRadarCard({
  onFilterAuditAction,
}: {
  onFilterAuditAction?: (actionQuery: string) => void;
}) {
  const { t, locale } = useLocale();
  const [windowRange, setWindowRange] = useState<ThreatRadarWindow>("24h");
  const { data, reload } = useResource<ThreatRadarPayload>(
    `/admin/threat-radar?window=${windowRange}`,
  );
  const breakerAction = useAction();
  const unlockAction = useAction();
  const [breakerReason, setBreakerReason] = useState("");
  const [unlockReasons, setUnlockReasons] = useState<Record<string, string>>({});

  async function toggleBreaker(nextActive: boolean) {
    const ok = await breakerAction.run(
      () =>
        api("/admin/circuit-breaker/withdrawals", {
          active: nextActive,
          reason: breakerReason.trim(),
        }),
      t("p21CircuitBreakerUpdated"),
    );
    if (ok) {
      setBreakerReason("");
      void reload();
    }
  }

  async function unlockPanicUser(userId: string) {
    const reason = (unlockReasons[userId] ?? "").trim();
    const ok = await unlockAction.run(
      () => api(`/admin/users/${userId}/clear-panic-lock`, { reason }),
      t("p21PanicUnlockedNotice"),
    );
    if (ok) {
      setUnlockReasons((prev) => ({ ...prev, [userId]: "" }));
      void reload();
    }
  }

  const summary = data?.summary;
  const breaker = data?.circuitBreaker;
  const severity = summary?.severity ?? "CALM";
  const severityTone =
    severity === "CRITICAL"
      ? "report-status-revoked"
      : severity === "ELEVATED"
        ? "p20-pill-amber"
        : "report-status-active";
  const severityLabel =
    severity === "CRITICAL"
      ? t("p21ThreatSeverityCritical")
      : severity === "ELEVATED"
        ? t("p21ThreatSeverityElevated")
        : t("p21ThreatSeverityCalm");

  const metrics: { key: string; label: string; count: number; query: string }[] = [
    {
      key: "loginBurst",
      label: t("p21ThreatLoginBursts"),
      count: summary?.loginBurstCount ?? 0,
      query: "LOGIN_BRUTE_FORCE_BURST",
    },
    {
      key: "payoutCooldown",
      label: t("p21ThreatPayoutCooldowns"),
      count: summary?.payoutCooldownBlockedCount ?? 0,
      query: "PAYOUT_COOLDOWN_BLOCKED",
    },
    {
      key: "ssrf",
      label: t("p21ThreatSsrfBlocks"),
      count: summary?.ssrfBlockedCount ?? 0,
      query: "SSRF_BLOCKED",
    },
    {
      key: "csp",
      label: t("p21ThreatCspViolations"),
      count: summary?.cspViolationCount ?? 0,
      query: "CSP_VIOLATION_REPORTED",
    },
    {
      key: "panic",
      label: t("p21ThreatPanicLocks"),
      count: summary?.panicLockCount ?? 0,
      query: "ACCOUNT_PANIC_LOCKED",
    },
    {
      key: "breaker",
      label: t("p21ThreatBreakerBlocks"),
      count: summary?.circuitBreakerBlockedCount ?? 0,
      query: "PAYOUT_CIRCUIT_BREAKER_BLOCKED",
    },
    {
      key: "canary",
      label: t("p23ThreatCanaryTile"),
      count: summary?.canaryHoneypotTrips ?? 0,
      query: "CANARY_HONEYTOKEN_TRIPPED",
    },
    {
      key: "adminIp",
      label: t("p23ThreatAdminIpTile"),
      count: summary?.adminIpBlocks ?? 0,
      query: "ADMIN_IP_BLOCKED",
    },
    {
      key: "structuring",
      label: t("p25RadarStructuringLabel"),
      count: summary?.withdrawalStructuringBlocks ?? 0,
      query: "WITHDRAWAL_STRUCTURING_BLOCKED",
    },
    {
      key: "memberIp",
      label: t("p25RadarMemberIpLabel"),
      count: summary?.memberIpBlocks ?? 0,
      query: "MEMBER_IP_BLOCKED",
    },
    {
      key: "ipJumps",
      label: t("p26RadarIpJumps"),
      count: summary?.concurrentIpJumps ?? 0,
      query: "CONCURRENT_IP_JUMP",
    },
    {
      key: "exportBursts",
      label: t("p26RadarExportBursts"),
      count: summary?.exportBurstBlocks ?? 0,
      query: "EXPORT_BURST_BLOCKED",
    },
    {
      key: "commerceVelocity",
      label: t("p29ThreatCommerceVelocity"),
      count: summary?.commerceVelocityBlocks ?? 0,
      query: "COMMERCE_VELOCITY_BLOCKED",
    },
    {
      key: "apiKeyAnomalies",
      label: t("threatRadarApiKeyAnomalies"),
      count: summary?.apiKeyAnomalies ?? 0,
      query: "API_KEY_ANOMALY",
    },
  ];

  return (
    <div className="p21-radar-stack" data-testid="admin-threat-radar-panel">
      <section className="panel">
        <div className="panel-header">
          <div>
            <h3 className="inline-flex-gap">
              <Radar size={18} aria-hidden="true" />
              {t("p21ThreatRadarTitle")}
            </h3>
            <p className="panel-description">{t("p21ThreatRadarDesc")}</p>
          </div>
          <div className="form-actions">
            <span className={`pill-tag ${severityTone}`} data-testid="threat-radar-severity">
              {severityLabel}
            </span>
            <div className="p21-segmented" role="group" aria-label={t("p21ThreatRadarTitle")}>
              <button
                type="button"
                className={`pill-filter ${windowRange === "24h" ? "pill-filter-active" : ""}`}
                onClick={() => setWindowRange("24h")}
                data-testid="threat-radar-window-24h"
              >
                {t("p21ThreatWindow24h")}
              </button>
              <button
                type="button"
                className={`pill-filter ${windowRange === "7d" ? "pill-filter-active" : ""}`}
                onClick={() => setWindowRange("7d")}
                data-testid="threat-radar-window-7d"
              >
                {t("p21ThreatWindow7d")}
              </button>
            </div>
          </div>
        </div>

        <div className="p21-radar-grid" style={{ marginTop: 14 }}>
          {metrics.map((item) => (
            <button
              key={item.key}
              type="button"
              className={`p21-radar-tile ${item.count > 0 ? "p21-radar-tile-alert" : ""}`}
              onClick={() => onFilterAuditAction?.(item.query)}
              data-testid={`threat-radar-tile-${item.key}`}
            >
              <span className="p21-radar-label">{item.label}</span>
              <strong className="p21-radar-value">{item.count}</strong>
            </button>
          ))}
        </div>
      </section>

      <div className="dashboard-grid">
        <section className="panel" data-testid="admin-circuit-breaker-panel">
          <div className="panel-header">
            <div>
              <h3 className="inline-flex-gap">
                <ShieldAlert size={18} aria-hidden="true" />
                {t("p21CircuitBreakerTitle")}
              </h3>
              <p className="panel-description">{t("p21CircuitBreakerDesc")}</p>
            </div>
            <span
              className={`pill-tag ${breaker?.active ? "report-status-revoked" : "report-status-active"}`}
              data-testid="circuit-breaker-status-pill"
            >
              {breaker?.active ? t("p21CircuitBreakerActive") : t("p21CircuitBreakerInactive")}
            </span>
          </div>

          {breakerAction.notice && (
            <Notice message={breakerAction.notice} error={breakerAction.failed} />
          )}

          {breaker?.reason && (
            <p className="muted-small" style={{ marginTop: 8 }}>
              {breaker.reason}
              {breaker.updatedAt
                ? ` · ${new Date(breaker.updatedAt).toLocaleString(locale === "fr" ? "fr-FR" : "en-US")}`
                : ""}
            </p>
          )}

          <div className="form-grid" style={{ marginTop: 12 }}>
            <label className="field">
              <span>{t("p21CircuitBreakerReasonLabel")}</span>
              <input
                value={breakerReason}
                onChange={(e) => setBreakerReason(e.target.value)}
                placeholder={t("p21CircuitBreakerReasonPlaceholder")}
                maxLength={300}
                data-testid="circuit-breaker-reason-input"
              />
            </label>
            <div className="form-actions">
              {breaker?.active ? (
                <button
                  type="button"
                  className="button button-secondary button-small"
                  disabled={breakerAction.busy || breakerReason.trim().length < 10}
                  onClick={() => void toggleBreaker(false)}
                  data-testid="circuit-breaker-reset-btn"
                >
                  <Unlock size={14} aria-hidden="true" />
                  {t("p21CircuitBreakerResetBtn")}
                </button>
              ) : (
                <button
                  type="button"
                  className="button button-danger button-small"
                  disabled={breakerAction.busy || breakerReason.trim().length < 10}
                  onClick={() => void toggleBreaker(true)}
                  data-testid="circuit-breaker-trip-btn"
                >
                  <Lock size={14} aria-hidden="true" />
                  {t("p21CircuitBreakerTripBtn")}
                </button>
              )}
            </div>
          </div>
        </section>

        <section className="panel" data-testid="admin-panic-locked-queue">
          <div className="panel-header">
            <div>
              <h3 className="inline-flex-gap">
                <Lock size={18} aria-hidden="true" />
                {t("p21PanicLockedQueueTitle")}
              </h3>
            </div>
            <span className="pill-tag">{data?.panicLockedUsers?.length ?? 0}</span>
          </div>

          {unlockAction.notice && (
            <Notice message={unlockAction.notice} error={unlockAction.failed} />
          )}

          {!data?.panicLockedUsers?.length ? (
            <Empty>{t("p21PanicLockedQueueEmpty")}</Empty>
          ) : (
            <div className="list-stack" style={{ marginTop: 12 }}>
              {data.panicLockedUsers.map((u) => (
                <div className="p21-panic-user-row" key={u.id}>
                  <div>
                    <strong>{u.displayName}</strong>{" "}
                    {u.handle && <span className="muted-small">@{u.handle}</span>}
                    <div className="muted-small">
                      {new Date(u.lockedAt).toLocaleString(locale === "fr" ? "fr-FR" : "en-US")}
                    </div>
                  </div>
                  <div className="form-actions" style={{ marginTop: 8 }}>
                    <input
                      value={unlockReasons[u.id] ?? ""}
                      onChange={(e) =>
                        setUnlockReasons((prev) => ({ ...prev, [u.id]: e.target.value }))
                      }
                      placeholder={t("p21PanicUnlockReasonPlaceholder")}
                      maxLength={300}
                      aria-label={t("p21PanicUnlockReasonLabel")}
                    />
                    <button
                      type="button"
                      className="button button-secondary button-small"
                      disabled={unlockAction.busy || (unlockReasons[u.id] ?? "").trim().length < 10}
                      onClick={() => void unlockPanicUser(u.id)}
                      data-testid={`clear-panic-lock-btn-${u.id}`}
                    >
                      <Unlock size={14} aria-hidden="true" />
                      {t("p21PanicUnlockBtn")}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

// ============================================================================
// #7 & #8 Wallet Circuit Breaker Banner + Balance Attestation & Receipts Bundle
// ============================================================================

export function WalletCircuitBreakerBanner({
  breaker,
}: {
  breaker?: WithdrawalsCircuitBreakerState | null;
}) {
  const { t } = useLocale();
  if (!breaker?.active) return null;
  return (
    <div
      className="p20-cooldown-banner p21-breaker-banner"
      role="alert"
      data-testid="wallet-circuit-breaker-banner"
    >
      <ShieldAlert size={18} aria-hidden="true" />
      <div>
        <strong>{t("p21WalletBreakerBannerTitle")}</strong>
        <p className="muted-small" style={{ marginTop: 4 }}>
          {t("p21WalletBreakerBannerDesc")}
        </p>
      </div>
    </div>
  );
}

export function WalletCryptoProofsPanel() {
  const { t } = useLocale();
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [sealData, setSealData] = useState<{
    sha256: string;
    keyId: string;
    timestamp: string;
    title: string;
  } | null>(null);
  const previewAction = useAction();

  const bundleParams = new URLSearchParams({ download: "1" });
  if (fromDate) bundleParams.set("from", fromDate);
  if (toDate) bundleParams.set("to", toDate);
  const bundleHref = `/api/wallet/receipts-bundle?${bundleParams.toString()}`;

  async function inspectAttestationSeal() {
    const res = await previewAction.run(() =>
      api<{
        payload: { issuedAt: string };
        canonicalPayloadSha256: string;
        signature: { keyId: string };
      }>("/wallet/balance-attestation"),
    );
    if (res) {
      setSealData({
        sha256: res.canonicalPayloadSha256,
        keyId: res.signature.keyId,
        timestamp: res.payload.issuedAt,
        title: t("p21VerifierKindBalanceAttestation"),
      });
    }
  }

  return (
    <section className="panel" data-testid="wallet-crypto-proofs-panel" style={{ marginTop: 18 }}>
      <div className="panel-header">
        <div>
          <h3 className="inline-flex-gap">
            <FileCheck2 size={18} aria-hidden="true" />
            {t("p21WalletProofsTitle")}
          </h3>
          <p className="panel-description">{t("p21WalletProofsDesc")}</p>
        </div>
        <button
          type="button"
          className="pill-tag p21-seal-pill"
          onClick={() => void inspectAttestationSeal()}
          disabled={previewAction.busy}
          data-testid="wallet-inspect-seal-btn"
        >
          <CheckCircle2 size={13} aria-hidden="true" />
          {t("p21SealPillLabel")}
        </button>
      </div>

      {previewAction.notice && (
        <Notice message={previewAction.notice} error={previewAction.failed} />
      )}

      <div className="p21-bundle-controls" style={{ marginTop: 12 }}>
        <label className="field">
          <span>{t("p21ReceiptsBundleFromLabel")}</span>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            data-testid="wallet-bundle-from"
          />
        </label>
        <label className="field">
          <span>{t("p21ReceiptsBundleToLabel")}</span>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            data-testid="wallet-bundle-to"
          />
        </label>
      </div>

      <div className="form-actions" style={{ marginTop: 12 }}>
        <a
          href="/api/wallet/balance-attestation?download=1"
          className="button button-secondary button-small"
          download
          data-testid="wallet-balance-attestation-btn"
        >
          <Download size={14} aria-hidden="true" />
          {t("p21BalanceAttestationBtn")}
        </a>
        <a
          href={bundleHref}
          className="button button-secondary button-small"
          download
          data-testid="wallet-receipts-bundle-btn"
        >
          <Download size={14} aria-hidden="true" />
          {t("p21ReceiptsBundleBtn")}
        </a>
        <Link href="/economy#sha256-verifier" className="button button-ghost button-small">
          <ShieldCheck size={14} aria-hidden="true" />
          {t("p21SealOpenVerifierBtn")}
        </Link>
      </div>

      {sealData && (
        <CryptoSealInspectorModal
          open
          onClose={() => setSealData(null)}
          sha256={sealData.sha256}
          keyId={sealData.keyId}
          timestamp={sealData.timestamp}
          label={sealData.title}
        />
      )}
    </section>
  );
}

// ============================================================================
// #9 Public Economic Governance Changelog (/economy)
// ============================================================================

export function PublicGovernanceChangelogCard() {
  const { t, locale } = useLocale();
  const { data } = useResource<SignedGovernanceChangelogEnvelope>(
    "/public/economy/governance-changelog",
  );
  const rules = data?.payload?.rules ?? [];

  return (
    <section
      className="panel"
      id="governance-changelog"
      data-testid="economy-governance-changelog"
      style={{ marginTop: 22 }}
    >
      <div className="panel-header">
        <div>
          <h2 className="inline-flex-gap">
            <FileText size={18} aria-hidden="true" />
            {t("p21GovernanceTitle")}
          </h2>
          <p className="panel-description">{t("p21GovernanceDesc")}</p>
        </div>
        <div className="form-actions">
          {data?.canonicalPayloadSha256 && (
            <CryptoSealModalTrigger
              sha256={data.canonicalPayloadSha256}
              keyId={data.signature?.keyId}
              timestamp={data.payload.checkedAt}
              label={t("p21VerifierKindGovernanceChangelog")}
              testId="economy-governance-seal-btn"
            />
          )}
          <a
            href="/api/public/economy/governance-changelog?download=1"
            className="button button-secondary button-small"
            download
            data-testid="economy-governance-export-btn"
          >
            <Download size={14} aria-hidden="true" />
            {t("p21GovernanceExportBtn")}
          </a>
        </div>
      </div>

      {!rules.length ? (
        <Empty>{t("p21GovernanceEmpty")}</Empty>
      ) : (
        <div className="p21-governance-list" style={{ marginTop: 14 }}>
          {rules.map((r) => (
            <div className="p21-governance-item" key={r.version}>
              <div className="panel-header">
                <div className="inline-flex-gap">
                  <strong className="mono">{r.version}</strong>
                  <span
                    className={`pill-tag ${r.active ? "report-status-active" : ""}`}
                    style={{ fontSize: "0.75rem" }}
                  >
                    {r.active ? t("p21GovernanceActiveBadge") : t("p21GovernanceArchivedBadge")}
                  </span>
                </div>
                <span className="muted-small">
                  {new Date(r.createdAt).toLocaleDateString(locale === "fr" ? "fr-FR" : "en-US")}
                </span>
              </div>
              <p className="muted-small" style={{ marginTop: 6 }}>
                {r.summaryNote}
              </p>
            </div>
          ))}
        </div>
      )}

      <div className="form-actions" style={{ marginTop: 14 }}>
        <a
          href="/.well-known/ruvora-signing-key.json"
          className="button button-ghost button-small"
          target="_blank"
          rel="noreferrer"
          data-testid="economy-ed25519-key-link"
        >
          <KeyRound size={14} aria-hidden="true" />
          {t("p21Ed25519PublicKeyLink")}
        </a>
        <a
          href="/.well-known/security.txt"
          className="button button-ghost button-small"
          target="_blank"
          rel="noreferrer"
          data-testid="economy-security-txt-link"
        >
          <ShieldCheck size={14} aria-hidden="true" />
          {t("p21SecurityTxtLink")}
        </a>
      </div>
    </section>
  );
}

// ============================================================================
// #12 Clickable Cryptographic Seal Pill & Inspection Modal
// ============================================================================

export function CryptoSealInspectorModal({
  open,
  onClose,
  sha256,
  keyId,
  timestamp,
  label,
}: {
  open: boolean;
  onClose: () => void;
  sha256: string;
  keyId?: string | null;
  timestamp?: string | null;
  label?: string;
}) {
  const { t, locale } = useLocale();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  async function copySummary() {
    const summary = [
      label ? `Artifact: ${label}` : "Ruvora Cryptographic Seal",
      `SHA-256: ${sha256}`,
      keyId ? `Ed25519 Key ID: ${keyId}` : null,
      timestamp ? `Timestamp: ${timestamp}` : null,
      "Verify: /economy#sha256-verifier",
    ]
      .filter(Boolean)
      .join("\n");
    try {
      await navigator.clipboard.writeText(summary);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard blocked in non-secure contexts
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="modal-card p21-seal-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="p21-seal-modal-title"
        data-testid="crypto-seal-modal"
      >
        <div className="panel-header">
          <div>
            <h3 id="p21-seal-modal-title" className="inline-flex-gap">
              <ShieldCheck size={18} aria-hidden="true" />
              {t("p21SealModalTitle")}
            </h3>
            {label && <p className="muted-small">{label}</p>}
          </div>
          <button
            type="button"
            className="button button-ghost button-small"
            onClick={onClose}
            aria-label={t("close")}
            data-testid="crypto-seal-modal-close"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>

        <p className="panel-description" style={{ marginTop: 8 }}>
          {t("p21SealModalDesc")}
        </p>

        <dl className="p21-seal-dl" style={{ marginTop: 14 }}>
          <div>
            <dt>{t("p21SealSha256Label")}</dt>
            <dd className="mono p21-wrap-anywhere">{sha256 || "—"}</dd>
          </div>
          {keyId && (
            <div>
              <dt>{t("p21Ed25519KeyIdLabel")}</dt>
              <dd className="mono">{keyId}</dd>
            </div>
          )}
          {timestamp && (
            <div>
              <dt>{t("p21SealCheckedAtLabel")}</dt>
              <dd>{new Date(timestamp).toLocaleString(locale === "fr" ? "fr-FR" : "en-US")}</dd>
            </div>
          )}
        </dl>

        <KeyPinningFingerprintBar keyId={keyId} />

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
                      filename: "ruvora-artifact.json",
                      expectedSha256: sha256 || "",
                      keyId,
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
          <code id="ruv-seal-cli-cmd" className="p24-mono-code" data-testid="ruv-seal-cli-cmd">
            {buildOfflineCliVerifyCommand({
              filename: "ruvora-artifact.json",
              expectedSha256: sha256 || "",
              keyId,
            })}
          </code>
        </div>

        {copied && <Notice message={t("p21SealCopiedNotice")} />}

        <div className="form-actions" style={{ marginTop: 14 }}>
          <button
            type="button"
            className="button button-secondary button-small"
            onClick={() => void copySummary()}
            data-testid="crypto-seal-copy-btn"
          >
            {copied ? (
              <Check size={14} aria-hidden="true" />
            ) : (
              <Copy size={14} aria-hidden="true" />
            )}
            {t("p21SealCopyBtn")}
          </button>
          <Link href="/verify-receipt" className="button button-small" onClick={onClose}>
            <ShieldCheck size={14} aria-hidden="true" />
            {t("p21SealOpenVerifierBtn")}
          </Link>
          <a
            href="/.well-known/ruvora-signing-key.json"
            target="_blank"
            rel="noreferrer"
            className="button button-ghost button-small"
          >
            <KeyRound size={14} aria-hidden="true" />
            {t("p21Ed25519PublicKeyLink")}
          </a>
        </div>
      </div>
    </div>
  );
}

export function CryptoSealModalTrigger({
  sha256,
  keyId,
  timestamp,
  label,
  testId = "crypto-seal-trigger",
}: {
  sha256: string;
  keyId?: string | null;
  timestamp?: string | null;
  label?: string;
  testId?: string;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        className="pill-tag p21-seal-pill"
        onClick={() => setOpen(true)}
        data-testid={testId}
      >
        <CheckCircle2 size={13} aria-hidden="true" />
        {t("p21SealPillLabel")}
      </button>
      <CryptoSealInspectorModal
        open={open}
        onClose={() => setOpen(false)}
        sha256={sha256}
        keyId={keyId}
        timestamp={timestamp}
        label={label}
      />
    </>
  );
}

// ============================================================================
// #10 Enriched Institutional Legal & Trust Pages (/privacy & /terms)
// ============================================================================

export function EnrichedLegalDocumentPage({ kind }: { kind: "privacy" | "terms" }) {
  const { t } = useLocale();
  const isPrivacy = kind === "privacy";

  const sections = isPrivacy
    ? [
        { id: "sec-1", title: t("p21PrivacySec1Title"), body: t("p21PrivacySec1Body") },
        { id: "sec-2", title: t("p21PrivacySec2Title"), body: t("p21PrivacySec2Body") },
        { id: "sec-3", title: t("p21PrivacySec3Title"), body: t("p21PrivacySec3Body") },
        { id: "sec-4", title: t("p21PrivacySec4Title"), body: t("p21PrivacySec4Body") },
      ]
    : [
        { id: "sec-1", title: t("p21TermsSec1Title"), body: t("p21TermsSec1Body") },
        { id: "sec-2", title: t("p21TermsSec2Title"), body: t("p21TermsSec2Body") },
        { id: "sec-3", title: t("p21TermsSec3Title"), body: t("p21TermsSec3Body") },
        { id: "sec-4", title: t("p21TermsSec4Title"), body: t("p21TermsSec4Body") },
      ];

  return (
    <>
      <ReadingProgressBar />
      <PublicNav />
      <main className="public-page legal-page" id="main" data-testid={`legal-page-${kind}`}>
        <div className="wrap p21-legal-shell">
          <ArchivalPrintCartouche documentTitle={t(isPrivacy ? "privacyTitle" : "termsTitle")} />
          <header className="p21-legal-header">
            <div>
              <Eyebrow>{t("brand")}</Eyebrow>
              <h1>{t(isPrivacy ? "privacyTitle" : "termsTitle")}</h1>
              <p className="panel-description" style={{ marginTop: 8, maxWidth: 680 }}>
                {t(isPrivacy ? "privacyBody" : "termsBody")}
              </p>
            </div>
            <div className="form-actions no-print">
              <ZenModeToggle />
              <span className="pill-tag">{t("p21LegalUpdatedBadge")}</span>
              <button
                type="button"
                className="button button-secondary button-small"
                onClick={() => window.print()}
                data-testid="legal-print-btn"
              >
                <Printer size={14} aria-hidden="true" />
                {t("p21LegalPrintBtn")}
              </button>
            </div>
          </header>

          <div className="p21-legal-layout">
            <aside className="panel p21-legal-toc no-print" aria-label={t("p21LegalTocTitle")}>
              <strong className="eyebrow">{t("p21LegalTocTitle")}</strong>
              <nav className="p21-legal-toc-list">
                {sections.map((sec) => (
                  <a key={sec.id} href={`#${sec.id}`} className="p21-legal-toc-link">
                    {sec.title}
                  </a>
                ))}
              </nav>
              <hr className="p21-divider" />
              <strong className="eyebrow">{t("p21LegalTrustLinksTitle")}</strong>
              <div className="p21-legal-shortcuts">
                <Link href="/app/security?tab=passkeys" className="p21-legal-toc-link">
                  {t("p5GdprTitle")}
                </Link>
                <Link href="/economy#sha256-verifier" className="p21-legal-toc-link">
                  {t("p21SealOpenVerifierBtn")}
                </Link>
                <Link href="/status" className="p21-legal-toc-link">
                  {t("p20StatusNavLabel")}
                </Link>
                <a href="/.well-known/security.txt" className="p21-legal-toc-link">
                  {t("p21SecurityTxtLink")}
                </a>
                <a href="/.well-known/ruvora-signing-key.json" className="p21-legal-toc-link">
                  {t("p21Ed25519PublicKeyLink")}
                </a>
              </div>
            </aside>

            <article className="p21-legal-article">
              {sections.map((sec) => (
                <section className="panel p21-legal-section" id={sec.id} key={sec.id}>
                  <h2>{sec.title}</h2>
                  <p>{sec.body}</p>
                </section>
              ))}

              {isPrivacy && (
                <section className="panel p21-legal-section" data-testid="privacy-retention-matrix">
                  <h2>{t("p21PrivacySec2Title")}</h2>
                  <div className="table-wrap" style={{ marginTop: 12 }}>
                    <table className="table p21-stacked-table">
                      <thead>
                        <tr>
                          <th>{t("p21PrivacyTableHeaderData")}</th>
                          <th>{t("p21PrivacyTableHeaderProtection")}</th>
                          <th>{t("p21PrivacyTableHeaderRetention")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td data-label={t("p21PrivacyTableHeaderData")}>
                            <strong>{t("p21PrivacyRow1Data")}</strong>
                          </td>
                          <td data-label={t("p21PrivacyTableHeaderProtection")}>
                            {t("p21PrivacyRow1Prot")}
                          </td>
                          <td data-label={t("p21PrivacyTableHeaderRetention")}>
                            {t("p21PrivacyRow1Ret")}
                          </td>
                        </tr>
                        <tr>
                          <td data-label={t("p21PrivacyTableHeaderData")}>
                            <strong>{t("p21PrivacyRow2Data")}</strong>
                          </td>
                          <td data-label={t("p21PrivacyTableHeaderProtection")}>
                            {t("p21PrivacyRow2Prot")}
                          </td>
                          <td data-label={t("p21PrivacyTableHeaderRetention")}>
                            {t("p21PrivacyRow2Ret")}
                          </td>
                        </tr>
                        <tr>
                          <td data-label={t("p21PrivacyTableHeaderData")}>
                            <strong>{t("p21PrivacyRow3Data")}</strong>
                          </td>
                          <td data-label={t("p21PrivacyTableHeaderProtection")}>
                            {t("p21PrivacyRow3Prot")}
                          </td>
                          <td data-label={t("p21PrivacyTableHeaderRetention")}>
                            {t("p21PrivacyRow3Ret")}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              <div className="form-actions no-print" style={{ marginTop: 16 }}>
                <ButtonLink href="/">{t("backHome")}</ButtonLink>
                <Link href={isPrivacy ? "/terms" : "/privacy"} className="button button-secondary">
                  {t(isPrivacy ? "termsTitle" : "privacyTitle")}
                </Link>
              </div>
            </article>
          </div>
        </div>
      </main>
      <FloatingBackToTopButton />
      <Footer />
    </>
  );
}

// ============================================================================
// #11 Sticky Scroll Context Mini-Bar
// ============================================================================

export function StickyContextMiniBar({
  title,
  subtitle,
  rightSlot,
}: {
  title: string;
  subtitle?: string;
  rightSlot?: ReactNode;
}) {
  const { t } = useLocale();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setVisible(window.scrollY > 260);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  if (!visible) return null;

  function scrollToTop() {
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
  }

  return (
    <div
      className="p21-sticky-minibar no-print"
      role="region"
      aria-label={title}
      data-testid="sticky-context-minibar"
    >
      <div className="p21-sticky-minibar-left">
        <strong>{title}</strong>
        {subtitle && <span className="muted-small p21-sticky-sub">{subtitle}</span>}
      </div>
      <div className="p21-sticky-minibar-right">
        {rightSlot}
        <button
          type="button"
          className="button button-ghost button-small"
          onClick={scrollToTop}
          data-testid="sticky-minibar-top-btn"
        >
          <ArrowUp size={13} aria-hidden="true" />
          {t("p21StickyBackToTop")}
        </button>
      </div>
    </div>
  );
}

// ============================================================================
// #13 Smart Table Toolbar (Instant Filter + Row Counter + Reset)
// ============================================================================

export function SmartTableToolbar({
  query,
  onQueryChange,
  visibleCount,
  totalCount,
  placeholder,
  testId = "smart-table-toolbar",
}: {
  query: string;
  onQueryChange: (next: string) => void;
  visibleCount: number;
  totalCount: number;
  placeholder?: string;
  testId?: string;
}) {
  const { t } = useLocale();
  return (
    <div className="p21-smart-toolbar no-print" data-testid={testId}>
      <div className="p21-smart-search">
        <Search size={14} aria-hidden="true" />
        <input
          type="search"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder={placeholder ?? t("p21SmartTableSearchPlaceholder")}
          aria-label={placeholder ?? t("p21SmartTableSearchPlaceholder")}
          data-testid={`${testId}-input`}
        />
      </div>
      <div className="p21-smart-meta">
        <span className="pill-tag" data-testid={`${testId}-count`}>
          {t("p21SmartTableCount")
            .replace("{visible}", String(visibleCount))
            .replace("{total}", String(totalCount))}
        </span>
        {query.trim().length > 0 && (
          <button
            type="button"
            className="button button-ghost button-small"
            onClick={() => onQueryChange("")}
            data-testid={`${testId}-clear`}
          >
            <X size={13} aria-hidden="true" />
            {t("p21SmartTableClear")}
          </button>
        )}
      </div>
    </div>
  );
}
