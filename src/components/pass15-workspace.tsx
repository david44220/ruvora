"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Activity as ActivityIcon,
  ArrowUpRight,
  BadgeCheck,
  BarChart3,
  Bell,
  Bookmark,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Clock,
  Download,
  Mail,
  Plus,
  Trash2,
  TrendingUp,
  Users,
  Webhook,
} from "lucide-react";
import { useLocale } from "@/i18n/provider";
import type { MessageKey } from "@/i18n/messages";
import { ApiError, api, minorMoney } from "@/lib/api";
import { errorMessage } from "@/i18n/errors";
import {
  computeActivityStatusSummary,
  computeOnboardingChecklist,
  computeReferralFunnelMetrics,
  formatQueueAgeMinutes,
  type TimeRangeFilter,
} from "@/lib/pass15";
import type { AdvertiserCohortsResult } from "@/server/pass15";
import { EventPrizeSimulatorCard } from "./pass13-wallet-events";
import { Empty, Eyebrow, Notice } from "./ui";
import { useToast } from "./toast";

// ============================================================================
// 1. Role-Aware Getting-Started Checklist Card on /app Cockpit
// ============================================================================

export function OnboardingChecklistCard({
  roles,
  hasAvatar,
  hasBio,
  hasLinksOrSocials,
  audienceVerified,
  mfaEnabled,
  hasShareLinks,
  hasCampaigns,
}: {
  roles: readonly string[];
  hasAvatar: boolean;
  hasBio: boolean;
  hasLinksOrSocials: boolean;
  audienceVerified: boolean;
  mfaEnabled: boolean;
  hasShareLinks: boolean;
  hasCampaigns: boolean;
}) {
  const { t } = useLocale();
  const [collapsed, setCollapsed] = useState(false);

  const checklist = useMemo(
    () =>
      computeOnboardingChecklist({
        roles,
        hasAvatar,
        hasBio,
        hasLinksOrSocials,
        audienceVerified,
        mfaEnabled,
        hasShareLinks,
        hasCampaigns,
      }),
    [
      roles,
      hasAvatar,
      hasBio,
      hasLinksOrSocials,
      audienceVerified,
      mfaEnabled,
      hasShareLinks,
      hasCampaigns,
    ],
  );

  return (
    <section className="panel onboarding-checklist-card" data-testid="onboarding-checklist-card">
      <div className="panel-header" style={{ marginBottom: collapsed ? 0 : 12 }}>
        <div>
          <Eyebrow>{t("p15ChecklistEyebrow")}</Eyebrow>
          <h3>
            {t("p15ChecklistTitle")} · {checklist.completed}/{checklist.total} ({checklist.percent}
            %)
          </h3>
        </div>
        <button
          type="button"
          className="button button-small button-secondary"
          onClick={() => setCollapsed((v) => !v)}
          aria-expanded={!collapsed}
          data-testid="toggle-checklist-btn"
        >
          {collapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
          {collapsed ? t("p15ChecklistShow") : t("p15ChecklistHide")}
        </button>
      </div>

      {!collapsed && (
        <>
          <div className="pacing-bar-track" style={{ marginBottom: 12 }}>
            <div className="pacing-bar-fill" style={{ width: `${checklist.percent}%` }} />
          </div>
          {checklist.percent === 100 ? (
            <p className="field-hint">{t("p15ChecklistDoneAll")}</p>
          ) : (
            <ul className="checklist-steps-grid">
              {checklist.steps.map((step) => (
                <li key={step.id} className={step.done ? "is-done" : ""}>
                  <Link href={step.href} className="checklist-step-link">
                    {step.done ? (
                      <CheckCircle2 size={15} className="status-ok-icon" />
                    ) : (
                      <Circle size={15} className="muted-icon" />
                    )}
                    <span>{t(step.labelKey as MessageKey)}</span>
                    {!step.done && <ArrowUpRight size={13} />}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

// ============================================================================
// 2. Saved Opportunity Filters & In-App Alerts Bar (/app/opportunities)
// ============================================================================

export interface SavedOpportunityFilterItem {
  id: string;
  name: string;
  query: string;
  objective: string;
  deliveryMode: string;
  category: string;
  notifyInApp: boolean;
  createdAt: string;
}

export function SavedOpportunityFiltersBar({
  currentCriteria,
  onApply,
}: {
  currentCriteria: { query: string; objective: string; deliveryMode: string; category: string };
  onApply: (criteria: {
    query: string;
    objective: string;
    deliveryMode: string;
    category: string;
  }) => void;
}) {
  const { t, locale } = useLocale();
  const { showToast } = useToast();
  const [filters, setFilters] = useState<SavedOpportunityFilterItem[]>([]);
  const [name, setName] = useState("");
  const [notifyInApp, setNotifyInApp] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api<{ filters: SavedOpportunityFilterItem[] }>("/opportunities/filters")
      .then((res) => {
        if (active) setFilters(res.filters);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  async function saveCurrent(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ filter: SavedOpportunityFilterItem }>("/opportunities/filters", {
        name: name.trim(),
        query: currentCriteria.query,
        objective: currentCriteria.objective,
        deliveryMode: currentCriteria.deliveryMode,
        category: currentCriteria.category,
        notifyInApp,
      });
      setFilters((prev) => [res.filter, ...prev]);
      setName("");
      showToast(t("p15SavedFilterSaved"), "success");
    } catch (ex) {
      setError(errorMessage(ex instanceof ApiError ? ex.code : "REQUEST_FAILED", locale));
    } finally {
      setBusy(false);
    }
  }

  async function removeFilter(id: string) {
    setBusy(true);
    try {
      await api(`/opportunities/filters/${id}/delete`, {});
      setFilters((prev) => prev.filter((f) => f.id !== id));
      showToast(t("p15SavedFilterDeleted"), "info");
    } catch (ex) {
      setError(errorMessage(ex instanceof ApiError ? ex.code : "REQUEST_FAILED", locale));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="saved-filters-box" data-testid="saved-opportunity-filters">
      <div className="saved-filters-head">
        <span className="saved-filters-title">
          <Bookmark size={14} /> {t("p15SavedFiltersLabel")} ({filters.length}/5)
        </span>
        <small className="field-hint">{t("p15SavedFilterLimitHint")}</small>
      </div>

      {filters.length > 0 && (
        <div className="saved-filters-chips">
          {filters.map((f) => (
            <div key={f.id} className="saved-filter-chip" data-testid={`saved-filter-${f.id}`}>
              <button
                type="button"
                className="saved-filter-apply"
                onClick={() => {
                  onApply({
                    query: f.query,
                    objective: f.objective,
                    deliveryMode: f.deliveryMode,
                    category: f.category,
                  });
                  showToast(t("p15SavedFilterApplied"), "info");
                }}
              >
                {f.notifyInApp && <Bell size={12} />}
                <span>{f.name}</span>
              </button>
              <button
                type="button"
                className="saved-filter-del"
                onClick={() => void removeFilter(f.id)}
                disabled={busy}
                aria-label={`${t("remove")} ${f.name}`}
                data-testid={`delete-saved-filter-${f.id}`}
              >
                <Trash2 size={12} />
              </button>
            </div>
          ))}
        </div>
      )}

      {filters.length < 5 && (
        <form className="saved-filters-form" onSubmit={saveCurrent}>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={60}
            placeholder={t("p15SavedFilterNamePlaceholder")}
            aria-label={t("p15SavedFilterNamePlaceholder")}
            data-testid="saved-filter-name-input"
          />
          <label className="checkbox-inline">
            <input
              type="checkbox"
              checked={notifyInApp}
              onChange={(e) => setNotifyInApp(e.target.checked)}
            />
            <span>{t("p15SavedFilterNotify")}</span>
          </label>
          <button
            type="submit"
            className="button button-small button-secondary"
            disabled={busy || !name.trim()}
            data-testid="save-opportunity-filter-btn"
          >
            <Plus size={13} /> {t("p15SavedFilterSaveBtn")}
          </button>
        </form>
      )}

      {error && <Notice message={error} error />}
    </div>
  );
}

// ============================================================================
// 3. Advertiser Analytics V3 — Weekly Performance Cohorts & Creator Quality
// ============================================================================

export function AdvertiserCohortsPanel({ workspaceId }: { workspaceId?: string }) {
  const { t, locale } = useLocale();
  const [data, setData] = useState<AdvertiserCohortsResult | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const qs = workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : "";
    api<AdvertiserCohortsResult>(`/advertiser/analytics/cohorts${qs}`)
      .then((res) => {
        if (active) setData(res);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [workspaceId]);

  const maxValidated = useMemo(() => {
    if (!data || data.weeklyCohorts.length === 0) return 1;
    return Math.max(1, ...data.weeklyCohorts.map((w) => w.validated));
  }, [data]);

  return (
    <section className="panel" data-testid="advertiser-cohorts-panel">
      <div className="panel-header" style={{ marginBottom: 12 }}>
        <div>
          <Eyebrow>{t("p15CohortsEyebrow")}</Eyebrow>
          <h3>
            <BarChart3 size={17} /> {t("p15CohortsTitle")}
          </h3>
          <p className="muted-copy">{t("p15CohortsDesc")}</p>
        </div>
      </div>

      {loading ? (
        <p className="muted-copy">{t("loading")}</p>
      ) : !data || data.weeklyCohorts.length === 0 ? (
        <Empty>{t("p15CohortsEmpty")}</Empty>
      ) : (
        <>
          <div className="cohort-svg-wrap">
            <svg
              viewBox={`0 0 ${Math.max(320, data.weeklyCohorts.length * 56)} 110`}
              className="cohort-svg-chart"
              role="img"
              aria-label={t("p15CohortsTitle")}
            >
              <defs>
                <linearGradient id="cohortBarGrad" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor="#edbd89" stopOpacity="0.95" />
                  <stop offset="100%" stopColor="#edbd89" stopOpacity="0.35" />
                </linearGradient>
              </defs>
              {data.weeklyCohorts.map((row, idx) => {
                const barH = Math.max(6, Math.round((row.validated / maxValidated) * 72));
                const x = 14 + idx * 54;
                return (
                  <g key={row.weekStart}>
                    <rect
                      x={x}
                      y={84 - barH}
                      width={34}
                      height={barH}
                      rx={6}
                      fill="url(#cohortBarGrad)"
                    />
                    <text
                      x={x + 17}
                      y={102}
                      textAnchor="middle"
                      fontSize="9"
                      fill="rgba(244,240,232,0.65)"
                    >
                      {row.weekStart.slice(5)}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="table-scroll" style={{ marginTop: 12 }}>
            <table>
              <thead>
                <tr>
                  <th>{t("p15CohortsColWeek")}</th>
                  <th className="number">{t("p15CohortsColSubmitted")}</th>
                  <th className="number">{t("p15CohortsColValidated")}</th>
                  <th className="number">{t("p15CohortsColRate")}</th>
                  <th className="number">{t("p15CohortsColSpend")}</th>
                  <th className="number">{t("p15CohortsColEffCost")}</th>
                </tr>
              </thead>
              <tbody>
                {data.weeklyCohorts.map((row) => (
                  <tr key={row.weekStart}>
                    <td>{row.weekStart}</td>
                    <td className="number">{row.submitted}</td>
                    <td className="number">{row.validated}</td>
                    <td className="number">{row.validationRatePct}%</td>
                    <td className="number">{minorMoney(row.spendMinor, locale)}</td>
                    <td className="number">{minorMoney(row.effectiveUnitCostMinor, locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {data.topCreators.length > 0 && (
            <div style={{ marginTop: 18 }}>
              <h4 style={{ marginBottom: 10 }}>
                <Users size={15} /> {t("p15CohortsTopCreators")}
              </h4>
              <div className="cohort-creators-grid">
                {data.topCreators.map((c) => (
                  <div key={c.creatorId} className="cohort-creator-card">
                    <div>
                      <strong>{c.displayName}</strong>{" "}
                      <small className="handle">· @{c.handle}</small>
                    </div>
                    <div className="profile-badge-row" style={{ justifyContent: "flex-start" }}>
                      {c.audienceStatus === "VERIFIED" && (
                        <span className="tag tag-verified">
                          <BadgeCheck size={12} /> {t("p4AudienceVerifiedBadge")}
                        </span>
                      )}
                      <span className="tag">
                        {c.validatedCount}/{c.submittedCount} ({c.approvalRatePct}%{" "}
                        {t("p15CohortsApprovalRate")})
                      </span>
                      <span className="tag">{minorMoney(c.spendMinor, locale)}</span>
                    </div>
                    <Link href={`/media-kit/${encodeURIComponent(c.handle)}`} className="text-link">
                      {t("p15CompareOpenKit")} <ArrowUpRight size={13} />
                    </Link>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}

// ============================================================================
// 4. Referrals V3 — Visual Funnel SVG, Time Range & CSV Export
// ============================================================================

export function ReferralsFunnelVisual({
  clicks,
  signups,
  validatedActivities,
  range,
  onRangeChange,
}: {
  clicks: number;
  signups: number;
  validatedActivities: number;
  range: TimeRangeFilter;
  onRangeChange: (r: TimeRangeFilter) => void;
}) {
  const { t, locale } = useLocale();
  const m = useMemo(
    () => computeReferralFunnelMetrics({ clicks, signups, validatedActivities }),
    [clicks, signups, validatedActivities],
  );
  const maxVal = Math.max(1, m.clicks, m.signups, m.validatedActivities);

  const stages = [
    { label: t("p6ColClicks"), value: m.clicks, sub: "100%" },
    {
      label: t("p6ColSignups"),
      value: m.signups,
      sub: `${t("p15RefFunnelClickSignup")}: ${m.clickToSignupPct}%`,
    },
    {
      label: t("p6ColValidated"),
      value: m.validatedActivities,
      sub: `${t("p15RefFunnelSignupValid")}: ${m.signupToValidatedPct}%`,
    },
  ];

  const ranges: Array<{ id: TimeRangeFilter; label: string }> = [
    { id: "7d", label: t("p15Range7d") },
    { id: "30d", label: t("p15Range30d") },
    { id: "90d", label: t("p15Range90d") },
    { id: "all", label: t("p15RangeAll") },
  ];

  return (
    <section className="panel" data-testid="referrals-visual-funnel">
      <div className="panel-header" style={{ flexWrap: "wrap", gap: 10, marginBottom: 14 }}>
        <h3>
          <TrendingUp size={17} /> {t("p15RefFunnelVisualTitle")}
        </h3>
        <div className="button-row">
          <div className="pill-row" role="group" aria-label={t("p15RefFunnelVisualTitle")}>
            {ranges.map((r) => (
              <button
                key={r.id}
                type="button"
                className={`pill-btn ${range === r.id ? "is-active" : ""}`}
                onClick={() => onRangeChange(r.id)}
                data-testid={`ref-range-${r.id}`}
              >
                {r.label}
              </button>
            ))}
          </div>
          <a
            href={`/api/referrals/export?range=${range}`}
            className="button button-small button-secondary"
            download
            data-testid="export-referrals-csv-btn"
          >
            <Download size={14} /> {t("p15ExportReferralsCsv")}
          </a>
        </div>
      </div>

      <div className="funnel-bars-stack">
        {stages.map((st) => {
          const pct = Math.max(4, Math.round((st.value / maxVal) * 100));
          return (
            <div key={st.label} className="funnel-bar-row">
              <div className="funnel-bar-meta">
                <strong>{st.label}</strong>
                <span>
                  {st.value.toLocaleString(locale)} · <small>{st.sub}</small>
                </span>
              </div>
              <div className="pacing-bar-track">
                <div className="pacing-bar-fill" style={{ width: `${pct}%` }} />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

// ============================================================================
// 5. Activity V2 — Period Range, Status Summary & Filtered CSV Export
// ============================================================================

export function ActivityOverviewControls({
  items,
  range,
  onRangeChange,
  statusFilter,
}: {
  items: ReadonlyArray<{ state: string }>;
  range: TimeRangeFilter;
  onRangeChange: (r: TimeRangeFilter) => void;
  statusFilter: string;
}) {
  const { t, locale } = useLocale();
  const summary = useMemo(() => computeActivityStatusSummary(items), [items]);
  const ranges: Array<{ id: TimeRangeFilter; label: string }> = [
    { id: "7d", label: t("p15Range7d") },
    { id: "30d", label: t("p15Range30d") },
    { id: "90d", label: t("p15Range90d") },
    { id: "all", label: t("p15RangeAll") },
  ];
  const exportHref = `/api/activity/export?range=${range}${statusFilter ? `&status=${encodeURIComponent(statusFilter)}` : ""}`;

  return (
    <section className="panel" data-testid="activity-overview-controls">
      <div className="panel-header" style={{ flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
        <h3>
          <ActivityIcon size={17} /> {t("p15ActivitySummaryTitle")}
        </h3>
        <div className="button-row">
          <div className="pill-row">
            {ranges.map((r) => (
              <button
                key={r.id}
                type="button"
                className={`pill-btn ${range === r.id ? "is-active" : ""}`}
                onClick={() => onRangeChange(r.id)}
                data-testid={`act-range-${r.id}`}
              >
                {r.label}
              </button>
            ))}
          </div>
          <a
            href={exportHref}
            className="button button-small button-secondary"
            download
            data-testid="export-activity-csv-btn"
          >
            <Download size={14} /> {t("p15ExportActivityCsv")}
          </a>
        </div>
      </div>

      <div className="activity-summary-strip">
        <div className="estimator-kpi">
          <span>{t("p15ActivityStatValidated")}</span>
          <strong>{summary.validated.toLocaleString(locale)}</strong>
        </div>
        <div className="estimator-kpi">
          <span>{t("p15ActivityStatPending")}</span>
          <strong>{summary.pending.toLocaleString(locale)}</strong>
        </div>
        <div className="estimator-kpi">
          <span>{t("p15ActivityStatRejected")}</span>
          <strong>{summary.rejected.toLocaleString(locale)}</strong>
        </div>
        <div className="estimator-kpi">
          <span>{t("p15ActivityStatReversed")}</span>
          <strong>{summary.reversed.toLocaleString(locale)}</strong>
        </div>
      </div>
    </section>
  );
}

// ============================================================================
// 6. Standalone Interactive Event Prize Simulator (?tab=simulator)
// ============================================================================

export function EventStandalonePrizeSimulator() {
  const { t } = useLocale();
  const [prizeMinor, setPrizeMinor] = useState("100000");
  const [participantCap, setParticipantCap] = useState(50);

  const parsedBudget = (() => {
    const clean = prizeMinor.replace(/[^0-9]/g, "");
    if (!clean) return 0n;
    try {
      return BigInt(clean);
    } catch {
      return 0n;
    }
  })();

  return (
    <section className="panel" data-testid="event-standalone-simulator">
      <h3>{t("p15EventStandaloneSimTitle")}</h3>
      <p className="muted-copy" style={{ marginBottom: 14 }}>
        {t("p15EventStandaloneSimDesc")}
      </p>
      <div className="form-grid" style={{ maxWidth: 560, marginBottom: 14 }}>
        <label className="field">
          <span>{t("p2PrizeBudget")}</span>
          <input
            type="number"
            min={100}
            max={50000000}
            step={100}
            value={prizeMinor}
            onChange={(e) => setPrizeMinor(e.target.value)}
            data-testid="standalone-sim-budget-input"
          />
        </label>
        <label className="field">
          <span>{t("p2ParticipantCap")}</span>
          <input
            type="number"
            min={3}
            max={10000}
            step={1}
            value={participantCap}
            onChange={(e) => setParticipantCap(Math.max(3, Number(e.target.value) || 3))}
          />
        </label>
      </div>
      <EventPrizeSimulatorCard
        prizeBudgetMinor={parsedBudget}
        participantCap={participantCap}
        tierSharesBps={[5000, 3000, 2000]}
      />
    </section>
  );
}

// ============================================================================
// 7. Admin V3 — Outbox & Webhook Queue Observability Panel
// ============================================================================

export function AdminOpsQueueObservability({
  mailCounts,
  mailOldestPendingAt,
  webhookCounts,
  webhookOldestPendingAt,
}: {
  mailCounts: { pending: number; processing: number; delivered: number; failed: number };
  mailOldestPendingAt?: string | null;
  webhookCounts: { received: number; processing: number; processed: number; failed: number };
  webhookOldestPendingAt?: string | null;
}) {
  const { t } = useLocale();
  const [nowMs] = useState(() => Date.now());
  const mailAge = formatQueueAgeMinutes(mailOldestPendingAt ?? null, nowMs);
  const whAge = formatQueueAgeMinutes(webhookOldestPendingAt ?? null, nowMs);

  return (
    <section className="panel" data-testid="admin-ops-queue-observability">
      <h3 style={{ marginBottom: 12 }}>
        <Clock size={16} /> {t("p15OpsQueuesTitle")}
      </h3>
      <div className="two-col">
        <div className="estimator-kpi">
          <span>
            <Mail size={14} /> {t("p15OpsMailQueue")}
          </span>
          <strong>
            {mailCounts.delivered} OK · {mailCounts.pending} pending · {mailCounts.failed} failed
          </strong>
          <small>
            {t("p15OpsOldestPending")}:{" "}
            {mailAge === null ? t("p15OpsQueueClean") : `${mailAge} ${t("p15OpsMinutesUnit")}`}
          </small>
        </div>
        <div className="estimator-kpi">
          <span>
            <Webhook size={14} /> {t("p15OpsWebhookQueue")}
          </span>
          <strong>
            {webhookCounts.processed} OK · {webhookCounts.received} queued · {webhookCounts.failed}{" "}
            failed
          </strong>
          <small>
            {t("p15OpsOldestPending")}:{" "}
            {whAge === null ? t("p15OpsQueueClean") : `${whAge} ${t("p15OpsMinutesUnit")}`}
          </small>
        </div>
      </div>
    </section>
  );
}
