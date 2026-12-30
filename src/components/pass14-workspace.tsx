"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  Activity as ActivityIcon,
  Ban,
  Calculator,
  CheckCircle2,
  Circle,
  Copy,
  Download,
  ExternalLink,
  Link2,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import { useLocale } from "@/i18n/provider";
import type { MessageKey } from "@/i18n/messages";
import { api, ApiError } from "@/lib/api";
import { errorMessage } from "@/i18n/errors";
import type { Campaign } from "@/lib/types";
import {
  computeSecurityPosture,
  type ReachBudgetEstimateResult,
  type SecurityPostureInput,
} from "@/lib/pass14";
import { Empty, Eyebrow, Notice } from "./ui";
import { useToast } from "./toast";

interface CampaignShareReportItem {
  id: string;
  campaignId: string;
  campaignName: string;
  label: string;
  tokenPrefix: string;
  includeBudget: boolean;
  expiresAt: string | null;
  revokedAt: string | null;
  viewCount: number;
  lastViewedAt: string | null;
  createdAt: string;
  status: "ACTIVE" | "REVOKED" | "EXPIRED";
}

/**
 * Revocable Agency Client Campaign Share Reports manager inside /app/advertiser?tab=ops.
 */
export function CampaignShareReportsPanel({
  campaigns,
  workspaceId,
}: {
  campaigns: Campaign[];
  workspaceId?: string;
}) {
  const { t, locale } = useLocale();
  const { showToast } = useToast();
  const [reports, setReports] = useState<CampaignShareReportItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [campaignId, setCampaignId] = useState("");
  const [label, setLabel] = useState("");
  const [includeBudget, setIncludeBudget] = useState(true);
  const [expiresInDays, setExpiresInDays] = useState("30");
  const [createdUrl, setCreatedUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const wsQuery = workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : "";
  const resolvedCampaignId = campaignId || campaigns[0]?.id || "";

  async function reload() {
    try {
      const res = await api<{ reports: CampaignShareReportItem[] }>(
        `/advertiser/reports${wsQuery}`,
      );
      setReports(res.reports);
    } catch (ex) {
      setError(errorMessage(ex instanceof ApiError ? ex.code : "REQUEST_FAILED", locale));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    api<{ reports: CampaignShareReportItem[] }>(`/advertiser/reports${wsQuery}`)
      .then((res) => {
        if (active) setReports(res.reports);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [wsQuery]);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (!resolvedCampaignId) return;
    setBusy(true);
    setError(null);
    setCreatedUrl(null);
    try {
      const res = await api<{ shareUrl: string; report: CampaignShareReportItem }>(
        `/advertiser/reports${wsQuery}`,
        {
          campaignId: resolvedCampaignId,
          label: label.trim(),
          includeBudget,
          expiresInDays: Number(expiresInDays),
        },
      );
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      setCreatedUrl(`${origin}${res.shareUrl}`);
      setLabel("");
      showToast(t("p14ReportsUrlCopied"), "success");
      await reload();
    } catch (ex) {
      setError(errorMessage(ex instanceof ApiError ? ex.code : "REQUEST_FAILED", locale));
    } finally {
      setBusy(false);
    }
  }

  async function handleRevoke(id: string) {
    setBusy(true);
    setError(null);
    try {
      await api(`/advertiser/reports/${encodeURIComponent(id)}/revoke${wsQuery}`, {});
      showToast(t("p14ReportsRevokedToast"), "info");
      await reload();
    } catch (ex) {
      setError(errorMessage(ex instanceof ApiError ? ex.code : "REQUEST_FAILED", locale));
    } finally {
      setBusy(false);
    }
  }

  async function copyUrl(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      showToast(t("p14ReportsUrlCopied"), "success");
    } catch {
      showToast(t("p14ReportsUrlCopied"), "info");
    }
  }

  const statusText = (s: CampaignShareReportItem["status"]) =>
    s === "REVOKED"
      ? t("p14ReportsStatusRevoked")
      : s === "EXPIRED"
        ? t("p14ReportsStatusExpired")
        : t("p14ReportsStatusActive");

  return (
    <section className="panel reports-panel" data-testid="advertiser-reports-panel">
      <div className="section-head-inline">
        <div>
          <Eyebrow>{t("p14ReportsEyebrow")}</Eyebrow>
          <h3>
            <Link2 size={17} /> {t("p14ReportsTitle")}
          </h3>
          <p className="muted-copy">{t("p14ReportsDesc")}</p>
        </div>
        <span className="pill-tag">{reports.filter((r) => r.status === "ACTIVE").length}</span>
      </div>

      {error && <Notice message={error} error />}

      {campaigns.length > 0 && (
        <form className="reports-create-form" onSubmit={(e) => void handleCreate(e)}>
          <div className="form-grid">
            <label className="field">
              {t("campaigns")}
              <select
                value={resolvedCampaignId}
                onChange={(e) => setCampaignId(e.target.value)}
                data-testid="report-campaign-select"
              >
                {campaigns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              {t("p14ReportsLabelInput")}
              <input
                type="text"
                maxLength={100}
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder={t("p14ReportsLabelPlaceholder")}
                data-testid="report-label-input"
              />
            </label>
            <label className="field">
              {t("p14ReportsExpiryLabel")}
              <select value={expiresInDays} onChange={(e) => setExpiresInDays(e.target.value)}>
                <option value="7">{t("p14ReportsExpiry7d")}</option>
                <option value="30">{t("p14ReportsExpiry30d")}</option>
                <option value="90">{t("p14ReportsExpiry90d")}</option>
                <option value="0">{t("p14ReportsExpiryNever")}</option>
              </select>
            </label>
            <div className="field" style={{ justifyContent: "center" }}>
              <label className="checkbox-field">
                <input
                  type="checkbox"
                  checked={includeBudget}
                  onChange={(e) => setIncludeBudget(e.target.checked)}
                />
                {t("p14ReportsIncludeBudget")}
              </label>
            </div>
          </div>
          <div>
            <button
              type="submit"
              className="button button-small"
              disabled={busy}
              data-testid="create-client-report-btn"
            >
              <Link2 size={14} />
              {t("p14ReportsCreateBtn")}
            </button>
          </div>
        </form>
      )}

      {createdUrl && (
        <div className="report-created-banner" data-testid="created-report-url-box">
          <p>{t("p14ReportsCreatedBanner")}</p>
          <div className="share-copy">
            <code data-testid="created-report-url-code">{createdUrl}</code>
            <button
              type="button"
              className="button button-small button-secondary"
              onClick={() => void copyUrl(createdUrl)}
            >
              <Copy size={13} />
              {t("p14ReportsCopyUrl")}
            </button>
            <a
              href={createdUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="button button-small button-secondary"
            >
              <ExternalLink size={13} />
            </a>
          </div>
        </div>
      )}

      {loading ? (
        <p className="muted-copy">{t("loading")}</p>
      ) : reports.length === 0 ? (
        <Empty>{t("p14ReportsEmpty")}</Empty>
      ) : (
        <div className="reports-list">
          {reports.map((rep) => (
            <article key={rep.id} className="report-row" data-testid={`report-row-${rep.id}`}>
              <div className="report-row-meta">
                <strong>{rep.label || rep.campaignName}</strong>
                <span>
                  {rep.campaignName} · <code>{rep.tokenPrefix}…</code> · {rep.viewCount}{" "}
                  {t("p14ReportsViewsLabel")}
                  {rep.expiresAt ? ` · ${new Date(rep.expiresAt).toLocaleDateString(locale)}` : ""}
                </span>
              </div>
              <div className="button-row">
                <span className={`pill-tag report-status-${rep.status.toLowerCase()}`}>
                  {statusText(rep.status)}
                </span>
                {rep.status === "ACTIVE" && (
                  <button
                    type="button"
                    className="button button-small button-secondary"
                    disabled={busy}
                    onClick={() => void handleRevoke(rep.id)}
                    data-testid={`revoke-report-${rep.id}`}
                  >
                    <Ban size={13} />
                    {t("p14ReportsRevokeBtn")}
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

const ESTIMATOR_PLATFORMS = ["Instagram", "TikTok", "YouTube", "Twitch", "X", "Discord"] as const;
const ESTIMATOR_OBJECTIVES = [
  "CLICK",
  "QUALIFIED_VIEW",
  "CONVERSION",
  "SPONSORED_MISSION",
] as const;

/**
 * Interactive Live Reach & Budget Estimator (queries live opt-in creators).
 * Used on both /explore (public) and /app/advertiser?tab=campaigns. Strictly 0 EUR / 0 RU.
 */
export function ReachBudgetEstimator({ compact = false }: { compact?: boolean }) {
  const { t, locale } = useLocale();
  const [country, setCountry] = useState("");
  const [category, setCategory] = useState("");
  const [platform, setPlatform] = useState("");
  const [objective, setObjective] = useState<
    "CLICK" | "QUALIFIED_VIEW" | "CONVERSION" | "SPONSORED_MISSION"
  >("CLICK");
  const [budgetEur, setBudgetEur] = useState("500");
  const [unitEur, setUnitEur] = useState("0.50");
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ReachBudgetEstimateResult | null>(null);

  async function runEstimate(e?: FormEvent) {
    if (e) e.preventDefault();
    setBusy(true);
    try {
      const budgetMinor = Math.max(
        100,
        Math.round(Number(budgetEur.replace(",", ".")) * 100 || 50000),
      );
      const unitMinor = Math.max(1, Math.round(Number(unitEur.replace(",", ".")) * 100 || 50));
      const sp = new URLSearchParams();
      if (country.trim()) sp.set("country", country.trim().toUpperCase());
      if (category.trim()) sp.set("category", category.trim());
      if (platform) sp.set("platform", platform);
      if (verifiedOnly) sp.set("verifiedOnly", "1");
      sp.set("objective", objective);
      sp.set("budgetMinor", String(budgetMinor));
      sp.set("unitCostMinor", String(unitMinor));
      const data = await api<ReachBudgetEstimateResult>(`/public/reach-estimator?${sp.toString()}`);
      setResult(data);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    let active = true;
    api<ReachBudgetEstimateResult>(
      "/public/reach-estimator?objective=CLICK&budgetMinor=50000&unitCostMinor=50",
    )
      .then((data) => {
        if (active) setResult(data);
      })
      .catch(() => {
        // Ignore initial preview load error; user can retry via form
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <section
      className={`panel reach-estimator-panel ${compact ? "is-compact" : ""}`}
      data-testid="reach-budget-estimator"
    >
      <div className="section-head-inline">
        <div>
          <Eyebrow>{t("p14EstimatorEyebrow")}</Eyebrow>
          <h3>
            <Calculator size={17} /> {t("p14EstimatorTitle")}
          </h3>
          <p className="muted-copy">{t("p14EstimatorDesc")}</p>
        </div>
        {result && (
          <span className={`pill-tag coverage-${result.supplyCoverage.toLowerCase()}`}>
            <Sparkles size={12} />
            {t(`p14EstimatorCoverage${result.supplyCoverage}` as MessageKey)}
          </span>
        )}
      </div>

      <form className="reach-estimator-form" onSubmit={(e) => void runEstimate(e)}>
        <div className="form-grid">
          <label className="field">
            {t("country")}
            <input
              type="text"
              maxLength={2}
              placeholder="FR"
              value={country}
              onChange={(e) => setCountry(e.target.value.toUpperCase())}
              data-testid="estimator-country-input"
            />
          </label>
          <label className="field">
            {t("category")}
            <input
              type="text"
              maxLength={40}
              placeholder="Design, Tech..."
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            />
          </label>
          <label className="field">
            {t("p4AllowedPlatforms")}
            <select value={platform} onChange={(e) => setPlatform(e.target.value)}>
              <option value="">{t("p7ExploreFilterAllPlatforms")}</option>
              {ESTIMATOR_PLATFORMS.map((pl) => (
                <option key={pl} value={pl}>
                  {pl}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            {t("objective")}
            <select
              value={objective}
              onChange={(e) =>
                setObjective(
                  e.target.value as "CLICK" | "QUALIFIED_VIEW" | "CONVERSION" | "SPONSORED_MISSION",
                )
              }
            >
              {ESTIMATOR_OBJECTIVES.map((obj) => (
                <option key={obj} value={obj}>
                  {t(`objective${obj}` as MessageKey)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            {t("p14EstimatorBudgetEur")}
            <input
              type="number"
              min="5"
              step="5"
              value={budgetEur}
              onChange={(e) => setBudgetEur(e.target.value)}
              data-testid="estimator-budget-input"
            />
          </label>
          <label className="field">
            {t("p14EstimatorUnitEur")}
            <input
              type="number"
              min="0.01"
              step="0.05"
              value={unitEur}
              onChange={(e) => setUnitEur(e.target.value)}
              data-testid="estimator-unit-input"
            />
          </label>
        </div>
        <div className="reach-estimator-actions">
          <label className="checkbox-field">
            <input
              type="checkbox"
              checked={verifiedOnly}
              onChange={(e) => setVerifiedOnly(e.target.checked)}
            />
            {t("p14CreatorsFilterVerifiedOnly")}
          </label>
          <button
            type="submit"
            className="button button-small"
            disabled={busy}
            data-testid="estimator-run-btn"
          >
            <Calculator size={14} />
            {t("p14EstimatorRunBtn")}
          </button>
        </div>
      </form>

      {result && (
        <div className="reach-estimator-results" data-testid="estimator-results-grid">
          <div className="estimator-kpi">
            <span>
              <Users size={13} /> {t("p14EstimatorMatchingCreators")}
            </span>
            <strong>{result.matchingCreators.toLocaleString(locale)}</strong>
            <small>
              {result.verifiedCreators} {t("p14EstimatorVerifiedCreators")}
            </small>
          </div>
          <div className="estimator-kpi">
            <span>{t("p14EstimatorTotalReach")}</span>
            <strong>{result.totalFollowersReach.toLocaleString(locale)}</strong>
            <small>{t("followers")}</small>
          </div>
          <div className="estimator-kpi">
            <span>{t("p14EstimatorActionCapacity")}</span>
            <strong>{result.estimatedMaxActions.toLocaleString(locale)}</strong>
            <small>{t(`objective${objective}` as MessageKey)}</small>
          </div>
          <div className="estimator-kpi">
            <span>{t("p14EstimatorImpressionsRange")}</span>
            <strong>
              {result.estimatedImpressionsLow.toLocaleString(locale)} –{" "}
              {result.estimatedImpressionsHigh.toLocaleString(locale)}
            </strong>
            <small>
              {t("p14EstimatorClicksRange")}: {result.estimatedClicksLow.toLocaleString(locale)} –{" "}
              {result.estimatedClicksHigh.toLocaleString(locale)}
            </small>
          </div>
        </div>
      )}
      <p className="field-hint" style={{ marginTop: 12 }}>
        {t("p14EstimatorDisclaimer")}
      </p>
    </section>
  );
}

/**
 * Security Center V2 — Security Posture Score (0–100) + Actionable Checklist.
 */
export function SecurityPostureCard({ input }: { input: SecurityPostureInput }) {
  const { t } = useLocale();
  const posture = computeSecurityPosture(input);

  const labelByCheck: Record<SecurityPostureInputCheckId, MessageKey> = {
    email: "p14SecCheckEmail",
    mfa: "p14SecCheckMfa",
    passkey: "p14SecCheckPasskey",
    recovery: "p14SecCheckRecovery",
    sessions: "p14SecCheckSessions",
  };

  const ringRadius = 24;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - Math.max(0, Math.min(100, posture.score)) / 100);

  return (
    <section
      className="panel security-posture-card p27-sec-health-card"
      data-testid="security-posture-card"
      style={{ marginBottom: 18 }}
    >
      <div className="p27-sec-ring-wrap">
        <div className="p27-sec-ring" aria-hidden="true">
          <svg width={62} height={62} viewBox="0 0 62 62">
            <circle
              cx="31"
              cy="31"
              r={ringRadius}
              fill="none"
              stroke="rgba(214, 175, 118, 0.16)"
              strokeWidth="4.5"
            />
            <circle
              cx="31"
              cy="31"
              r={ringRadius}
              fill="none"
              stroke={posture.score >= 80 ? "#7bc09a" : posture.score >= 50 ? "#e0b369" : "#df8976"}
              strokeWidth="4.5"
              strokeLinecap="round"
              strokeDasharray={ringCircumference}
              strokeDashoffset={ringOffset}
            />
          </svg>
          <span className="p27-sec-ring-value">{posture.score}</span>
        </div>
        <div>
          <Eyebrow>{t("p14SecPostureEyebrow")}</Eyebrow>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <h3 style={{ margin: 0, display: "inline-flex", alignItems: "center", gap: 6 }}>
              <ShieldCheck size={16} aria-hidden="true" /> {t("p14SecPostureTitle")}
            </h3>
            <span className={`posture-score-badge grade-${posture.grade.toLowerCase()}`}>
              <strong>{posture.score}/100</strong>
              <span>{t(`p14SecPostureGrade${posture.grade}` as MessageKey)}</span>
            </span>
          </div>
        </div>
      </div>

      <ul className="p27-sec-chips" aria-label={t("p14SecPostureTitle")}>
        {posture.checks.map((check) => (
          <li
            key={check.id}
            className={`p27-sec-chip ${check.passed ? "is-passed" : "is-missing"}`}
          >
            {check.passed ? (
              <CheckCircle2 size={13} className="checklist-done-icon" aria-hidden="true" />
            ) : (
              <Circle size={13} className="checklist-todo-icon" aria-hidden="true" />
            )}
            <span>{t(labelByCheck[check.id])}</span>
            <small>
              +{check.points}/{check.maxPoints}
            </small>
          </li>
        ))}
      </ul>
    </section>
  );
}

type SecurityPostureInputCheckId = "email" | "mfa" | "passkey" | "recovery" | "sessions";

/**
 * Security Center V2 — Personal Security Activity Log (scoped read-only AuditLog for current user).
 */
export function SecurityActivityLogPanel({
  refreshKey = 0,
  initialEvents,
}: {
  refreshKey?: number;
  initialEvents?: { id: string; action: string; severity?: string; createdAt: string }[];
}) {
  const { t, locale } = useLocale();
  const [highRiskOnly, setHighRiskOnly] = useState(false);
  const [fetchedEvents, setFetchedEvents] = useState<
    { id: string; action: string; severity?: string; createdAt: string }[] | null
  >(null);
  const [loading, setLoading] = useState(initialEvents === undefined);

  const useInitial = initialEvents !== undefined && refreshKey === 0 && !highRiskOnly;
  const events = useInitial ? initialEvents : (fetchedEvents ?? initialEvents ?? []);

  useEffect(() => {
    if (useInitial) return;
    let active = true;
    const path = highRiskOnly ? "/security/activity?severity=HIGH" : "/security/activity";
    api<{ events: { id: string; action: string; severity?: string; createdAt: string }[] }>(path)
      .then((res) => {
        if (active) setFetchedEvents(res.events);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshKey, highRiskOnly, useInitial]);

  return (
    <section
      className="panel admin-section"
      data-testid="security-activity-log"
      style={{ marginTop: 22 }}
    >
      <div className="panel-header" style={{ flexWrap: "wrap", gap: 10 }}>
        <div>
          <h3 style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <ActivityIcon size={17} /> {t("p14SecActivityTitle")}
          </h3>
          <p className="panel-description">{t("p14SecActivityDesc")}</p>
        </div>
        <div className="button-row">
          <div className="pill-row" role="group" aria-label={t("p14SecActivityTitle")}>
            <button
              type="button"
              className={`pill-btn ${!highRiskOnly ? "is-active" : ""}`}
              aria-pressed={!highRiskOnly}
              onClick={() => setHighRiskOnly(false)}
              data-testid="security-activity-filter-all"
            >
              {t("p25ActivityFilterAll")}
            </button>
            <button
              type="button"
              className={`pill-btn ${highRiskOnly ? "is-active" : ""}`}
              aria-pressed={highRiskOnly}
              onClick={() => setHighRiskOnly(true)}
              data-testid="security-activity-filter-high"
            >
              {t("p25ActivityFilterHigh")}
            </button>
          </div>
          <span className="pill-tag">{events.length}</span>
          <a
            href="/api/security/activity/export?format=csv"
            download
            className="button button-secondary button-small"
            data-testid="security-export-csv-btn"
          >
            <Download size={13} /> {t("p17SecExportCsv")}
          </a>
          <a
            href="/api/security/activity/export?format=json"
            download
            className="button button-secondary button-small"
            data-testid="security-export-json-btn"
          >
            <Download size={13} /> {t("p17SecExportJson")}
          </a>
        </div>
      </div>
      {loading ? (
        <p className="muted-copy">{t("loading")}</p>
      ) : events.length === 0 ? (
        <Empty>{t("p14SecActivityEmpty")}</Empty>
      ) : (
        <div className="compact-list security-activity-list">
          {events.map((ev) => (
            <div key={ev.id}>
              <span
                style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}
              >
                <code>{ev.action}</code>
                {ev.severity && (ev.severity === "HIGH" || ev.severity === "CRITICAL") && (
                  <span className="p25-sla-badge p25-sla-overdue">{ev.severity}</span>
                )}
              </span>
              <time>{new Date(ev.createdAt).toLocaleString(locale)}</time>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
