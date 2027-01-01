"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Archive,
  ArrowUpRight,
  Award,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronUp,
  Edit3,
  FileText,
  Flame,
  Inbox,
  Mail,
  Sparkles,
  Target,
  TrendingUp,
} from "lucide-react";
import { useLocale } from "@/i18n/provider";
import { errorMessage } from "@/i18n/errors";
import { api, ApiError } from "@/lib/api";
import type { CockpitSummary, CreatorGoalProgress } from "@/lib/types";
import { buildInquiryReplyTemplates } from "@/lib/pass13";
import { useToast } from "./toast";
import { Empty, Eyebrow, Notice } from "./ui";
import { DealRoomAgreementPanel } from "./pass28-monetization-ops-ux";

function SparklineSvg({
  values,
  stroke = "#edbd89",
  label,
}: {
  values: number[];
  stroke?: string;
  label: string;
}) {
  const w = 180;
  const h = 44;
  const pad = 4;
  const max = Math.max(1, ...values);
  const pts = values.map((v, idx) => {
    const x = values.length <= 1 ? w / 2 : pad + (idx / (values.length - 1)) * (w - pad * 2);
    const y = h - pad - (v / max) * (h - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const total = values.reduce((acc, v) => acc + v, 0);
  const lastPoint = pts[pts.length - 1]?.split(",") ?? ["0", "0"];
  return (
    <div className="sparkline-box">
      <div className="sparkline-meta">
        <span>{label}</span>
        <strong>{total}</strong>
      </div>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="sparkline-svg"
        role="img"
        aria-label={`${label}: ${total}`}
      >
        <polyline
          fill="none"
          stroke={stroke}
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={pts.join(" ")}
        />
        <circle cx={lastPoint[0]} cy={lastPoint[1]} r="3" fill={stroke} />
      </svg>
    </div>
  );
}

export function CreatorGoalsCard({
  initialGoal,
  onUpdated,
}: {
  initialGoal?: CreatorGoalProgress;
  onUpdated?: () => void;
}) {
  const { t, locale } = useLocale();
  const { showToast } = useToast();
  const [localGoal, setLocalGoal] = useState<CreatorGoalProgress | null>(null);
  const goal = localGoal ?? initialGoal ?? null;
  const [editing, setEditing] = useState(false);
  const [clicksTarget, setClicksTarget] = useState(goal?.clicksTarget ?? 50);
  const [postsTarget, setPostsTarget] = useState(goal?.postsTarget ?? 8);
  const [subscribersTarget, setSubscribersTarget] = useState(goal?.subscribersTarget ?? 10);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialGoal) return;
    let active = true;
    api<CreatorGoalProgress>("/creator/goals")
      .then((g) => {
        if (!active) return;
        setLocalGoal(g);
        setClicksTarget(g.clicksTarget);
        setPostsTarget(g.postsTarget);
        setSubscribersTarget(g.subscribersTarget);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [initialGoal]);

  function toggleEditing() {
    if (!editing && goal) {
      setClicksTarget(goal.clicksTarget);
      setPostsTarget(goal.postsTarget);
      setSubscribersTarget(goal.subscribersTarget);
    }
    setEditing((v) => !v);
  }

  async function saveGoals(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const updated = await api<CreatorGoalProgress>("/creator/goals", {
        clicksTarget: Number(clicksTarget),
        postsTarget: Number(postsTarget),
        subscribersTarget: Number(subscribersTarget),
      });
      setLocalGoal(updated);
      setEditing(false);
      showToast(t("p12GoalsSaved"), "success");
      onUpdated?.();
    } catch (ex) {
      setError(errorMessage(ex instanceof ApiError ? ex.code : "REQUEST_FAILED", locale));
    } finally {
      setBusy(false);
    }
  }

  async function claimMilestone() {
    if (!goal) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ goal: CreatorGoalProgress }>("/creator/goals/claim", {
        periodMonth: goal.periodMonth,
      });
      setLocalGoal(res.goal);
      showToast(t("p12GoalsClaimedBadge"), "success");
      onUpdated?.();
    } catch (ex) {
      setError(errorMessage(ex instanceof ApiError ? ex.code : "REQUEST_FAILED", locale));
    } finally {
      setBusy(false);
    }
  }

  if (!goal) return null;

  const pct = (actual: number, target: number) =>
    Math.min(100, Math.round((actual / Math.max(1, target)) * 100));

  const bars = [
    {
      label: t("p12GoalsClicks"),
      actual: goal.clicksActual,
      target: goal.clicksTarget,
      percent: pct(goal.clicksActual, goal.clicksTarget),
    },
    {
      label: t("p12GoalsPosts"),
      actual: goal.postsActual,
      target: goal.postsTarget,
      percent: pct(goal.postsActual, goal.postsTarget),
    },
    {
      label: t("p12GoalsSubscribers"),
      actual: goal.subscribersActual,
      target: goal.subscribersTarget,
      percent: pct(goal.subscribersActual, goal.subscribersTarget),
    },
  ];

  return (
    <section className="panel goals-card" data-testid="creator-goals-card">
      <div className="section-head-inline">
        <div>
          <Eyebrow>{t("p12GoalsEyebrow")}</Eyebrow>
          <h3>
            <Target size={17} /> {t("p12GoalsTitle")} ({goal.periodMonth})
          </h3>
          <p className="muted-copy">{t("p12GoalsSubtitle")}</p>
        </div>
        <button
          type="button"
          className="button button-small button-secondary"
          onClick={toggleEditing}
        >
          <Edit3 size={14} />
          {editing ? t("close") : t("p12GoalsEditBtn")}
        </button>
      </div>

      {error && <Notice message={error} error />}

      <div className="goals-bars">
        {bars.map((bar) => (
          <div key={bar.label} className="goal-bar-item">
            <div className="goal-bar-head">
              <span>{bar.label}</span>
              <strong>
                {bar.actual} / {bar.target} ({bar.percent}%)
              </strong>
            </div>
            <div className="goal-track" aria-hidden="true">
              <div className="goal-fill" style={{ width: `${bar.percent}%` }} />
            </div>
          </div>
        ))}
      </div>

      {goal.xpMilestoneClaimedAt ? (
        <div className="verified-badge goal-claimed-pill">
          <Award size={14} />
          {t("p12GoalsClaimedBadge")}
        </div>
      ) : goal.canClaimMilestone ? (
        <button
          type="button"
          className="button button-small"
          disabled={busy}
          onClick={claimMilestone}
          data-testid="claim-goal-xp-btn"
        >
          <Sparkles size={15} />
          {t("p12GoalsClaimXpBtn")}
        </button>
      ) : null}

      {editing && (
        <form className="goals-edit-form" onSubmit={saveGoals}>
          <div className="three-col">
            <label>
              {t("p12GoalsClicks")}
              <input
                type="number"
                min={5}
                max={100000}
                value={clicksTarget}
                onChange={(e) => setClicksTarget(Number(e.target.value))}
              />
            </label>
            <label>
              {t("p12GoalsPosts")}
              <input
                type="number"
                min={1}
                max={200}
                value={postsTarget}
                onChange={(e) => setPostsTarget(Number(e.target.value))}
              />
            </label>
            <label>
              {t("p12GoalsSubscribers")}
              <input
                type="number"
                min={1}
                max={50000}
                value={subscribersTarget}
                onChange={(e) => setSubscribersTarget(Number(e.target.value))}
              />
            </label>
          </div>
          <button type="submit" className="button button-small" disabled={busy}>
            <Check size={14} />
            {t("p12GoalsSaveBtn")}
          </button>
        </form>
      )}
    </section>
  );
}

export function OverviewCockpit({
  cockpit,
  onReload,
}: {
  cockpit: CockpitSummary;
  onReload?: () => void;
}) {
  const { t, locale } = useLocale();
  const { sparkline14d, priorities, goal } = cockpit;

  const priorityRows: { id: string; label: string; badge: string; href: string }[] = [];
  if ((priorities.overdueBrandFollowUps ?? 0) > 0) {
    priorityRows.push({
      id: "overdue-followups",
      label: t("p17CockpitOverdueFollowUps"),
      badge: String(priorities.overdueBrandFollowUps),
      href: "/app/creator",
    });
  }
  if (priorities.newBrandInquiries > 0) {
    priorityRows.push({
      id: "inquiries",
      label: t("p12CockpitPriorityInquiries"),
      badge: String(priorities.newBrandInquiries),
      href: "/app/creator",
    });
  }
  if (priorities.pendingInvitations > 0) {
    priorityRows.push({
      id: "invitations",
      label: t("p12CockpitPriorityInvites"),
      badge: String(priorities.pendingInvitations),
      href: "/app/opportunities",
    });
  }
  if (priorities.pendingUgcReview > 0) {
    priorityRows.push({
      id: "ugc",
      label: t("p12CockpitPriorityUgc"),
      badge: String(priorities.pendingUgcReview),
      href: "/app/opportunities",
    });
  }
  if (priorities.lowBudgetSavedOffers > 0) {
    priorityRows.push({
      id: "low-budget",
      label: t("p12CockpitPriorityLowBudget"),
      badge: String(priorities.lowBudgetSavedOffers),
      href: "/app/opportunities",
    });
  }

  return (
    <div className="cockpit-grid cockpit-grid-focused" data-testid="overview-cockpit">
      <section className="panel cockpit-sparklines">
        <div className="section-head-inline">
          <div>
            <Eyebrow>{t("p12CockpitEyebrow")}</Eyebrow>
            <h3>
              <TrendingUp size={16} /> {t("p12CockpitSparkTitle")}
            </h3>
          </div>
          <Link href="/app/promote?tab=stats" className="button button-small button-secondary">
            {t("p10TabStats")}
            <ArrowUpRight size={14} />
          </Link>
        </div>
        <div className="sparklines-row">
          <SparklineSvg
            values={sparkline14d.map((d) => d.clicks)}
            stroke="#edbd89"
            label={t("p12CockpitSparkClicks")}
          />
          <SparklineSvg
            values={sparkline14d.map((d) => d.sessions)}
            stroke="#e3c8a5"
            label={t("p12CockpitSparkSessions")}
          />
          <SparklineSvg
            values={sparkline14d.map((d) => d.validated)}
            stroke="#8bd49c"
            label={t("p12CockpitSparkValidated")}
          />
        </div>

        <div className="cockpit-priorities">
          <h4>
            <Flame size={15} /> {t("p12CockpitPriorityTitle")}
          </h4>
          {priorityRows.length === 0 && !priorities.nextPostPlan ? (
            <p className="muted-copy">{t("p12CockpitPriorityNone")}</p>
          ) : (
            <div className="priority-list">
              {priorityRows.map((row) => (
                <Link key={row.id} href={row.href} className="priority-item">
                  <span>{row.label}</span>
                  <span className="nav-badge">{row.badge}</span>
                </Link>
              ))}
              {priorities.nextPostPlan && (
                <Link href="/app/promote?tab=audience" className="priority-item">
                  <span>
                    <CalendarClock size={14} /> {t("p12CockpitPriorityNextPost")}:{" "}
                    <strong>{priorities.nextPostPlan.title}</strong> (
                    {new Date(priorities.nextPostPlan.scheduledFor).toLocaleDateString(
                      locale === "fr" ? "fr-FR" : "en-US",
                    )}
                    )
                  </span>
                  <ArrowUpRight size={14} />
                </Link>
              )}
            </div>
          )}
        </div>
      </section>

      <div className="cockpit-goals-span">
        <CreatorGoalsCard initialGoal={goal} onUpdated={onReload} />
      </div>
    </div>
  );
}

import { BRAND_INQUIRY_STATUSES, type BrandInquiryStatus } from "@/lib/pass14";
import {
  computeSnoozedFollowUpDateInput,
  filterAndSortBrandInquiries,
  isInquiryFollowUpOverdue,
} from "@/lib/pass17";

interface BrandInquiryItem {
  id: string;
  brandName: string;
  contactEmail: string;
  network: string;
  budgetRange: string;
  message: string;
  status: BrandInquiryStatus;
  creatorNote: string | null;
  agreedEstimateLabel?: string | null;
  followUpAt?: string | null;
  linkedPostPlanId?: string | null;
  createdAt: string;
}

export function BrandInquiriesInboxPanel({
  onChanged,
  creatorName,
  creatorHandle,
}: {
  onChanged?: () => void;
  creatorName?: string;
  creatorHandle?: string | null;
}) {
  const { t, locale } = useLocale();
  const { showToast } = useToast();
  const [items, setItems] = useState<BrandInquiryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState<"ALL" | BrandInquiryStatus>("ALL");
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<"recent" | "followup">("recent");
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [estimateDrafts, setEstimateDrafts] = useState<Record<string, string>>({});
  const [followUpDrafts, setFollowUpDrafts] = useState<Record<string, string>>({});
  const [nowMs] = useState(() => Date.now());
  const followUpDueCutoffMs = nowMs + 2 * 86_400_000;
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let active = true;
    api<{ inquiries: BrandInquiryItem[] }>("/creator/inquiries")
      .then((res) => {
        if (!active) return;
        setItems(res.inquiries);
        const notes: Record<string, string> = {};
        const estimates: Record<string, string> = {};
        const followUps: Record<string, string> = {};
        for (const it of res.inquiries) {
          notes[it.id] = it.creatorNote ?? "";
          estimates[it.id] = it.agreedEstimateLabel ?? "";
          followUps[it.id] = it.followUpAt ? it.followUpAt.slice(0, 10) : "";
        }
        setNoteDrafts(notes);
        setEstimateDrafts(estimates);
        setFollowUpDrafts(followUps);
      })
      .catch((ex) => {
        if (active) {
          setError(errorMessage(ex instanceof ApiError ? ex.code : "REQUEST_FAILED", locale));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [locale]);

  async function updateInquiry(
    id: string,
    status: BrandInquiryStatus,
    extra?: {
      creatorNote?: string;
      agreedEstimateLabel?: string;
      followUpAt?: string | null;
    },
    customToast?: string,
  ) {
    setBusyId(id);
    setError(null);
    try {
      const updated = await api<{
        status: BrandInquiryStatus;
        creatorNote: string;
        agreedEstimateLabel: string;
        followUpAt: string | null;
        linkedPostPlanId: string | null;
      }>(`/creator/inquiries/${encodeURIComponent(id)}/status`, {
        status,
        ...(extra?.creatorNote !== undefined ? { creatorNote: extra.creatorNote } : {}),
        ...(extra?.agreedEstimateLabel !== undefined
          ? { agreedEstimateLabel: extra.agreedEstimateLabel }
          : {}),
        ...(extra?.followUpAt !== undefined ? { followUpAt: extra.followUpAt } : {}),
      });
      setItems((prev) =>
        prev.map((it) =>
          it.id === id
            ? {
                ...it,
                status: updated.status,
                creatorNote: updated.creatorNote,
                agreedEstimateLabel: updated.agreedEstimateLabel,
                followUpAt: updated.followUpAt,
                linkedPostPlanId: updated.linkedPostPlanId,
              }
            : it,
        ),
      );
      showToast(customToast ?? (extra ? t("p13InquiryNoteSaved") : statusLabel(status)), "success");
      onChanged?.();
    } catch (ex) {
      setError(errorMessage(ex instanceof ApiError ? ex.code : "REQUEST_FAILED", locale));
    } finally {
      setBusyId(null);
    }
  }

  async function snoozeFollowUp(item: BrandInquiryItem, addDays: number) {
    const nextDate = computeSnoozedFollowUpDateInput(item.followUpAt, addDays);
    setFollowUpDrafts((prev) => ({ ...prev, [item.id]: nextDate }));
    await updateInquiry(item.id, item.status, { followUpAt: nextDate }, t("p17CrmSnoozedToast"));
  }

  async function schedulePost(id: string) {
    setBusyId(id);
    setError(null);
    try {
      const res = await api<{ linkedPostPlanId: string }>(
        `/creator/inquiries/${encodeURIComponent(id)}/schedule-post`,
        {},
      );
      setItems((prev) =>
        prev.map((it) =>
          it.id === id
            ? {
                ...it,
                linkedPostPlanId: res.linkedPostPlanId,
                status: it.status === "NEW" || it.status === "REPLIED" ? "ACCEPTED" : it.status,
              }
            : it,
        ),
      );
      showToast(t("p14InquiryScheduledToast"), "success");
      onChanged?.();
    } catch (ex) {
      setError(errorMessage(ex instanceof ApiError ? ex.code : "REQUEST_FAILED", locale));
    } finally {
      setBusyId(null);
    }
  }

  async function copyReplyTemplate(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(t("p13InquiryTplCopied"), "success");
    } catch {
      showToast(t("p13InquiryTplCopied"), "info");
    }
  }

  const budgetLabel = (code: string) => {
    if (code === "UNDER_500") return t("p12InquiryBudgetUnder500");
    if (code === "500_2000") return t("p12InquiryBudget500_2000");
    if (code === "2000_5000") return t("p12InquiryBudget2000_5000");
    if (code === "OVER_5000") return t("p12InquiryBudgetOver5000");
    return t("p12InquiryBudgetCustom");
  };

  const statusLabel = (status: string) => {
    if (status === "REPLIED") return t("p12InquiryStatusReplied");
    if (status === "NEGOTIATING") return t("p14InquiryStatusNEGOTIATING");
    if (status === "ACCEPTED") return t("p14InquiryStatusACCEPTED");
    if (status === "COMPLETED") return t("p14InquiryStatusCOMPLETED");
    if (status === "ARCHIVED") return t("p12InquiryStatusArchived");
    return t("p12InquiryStatusNew");
  };

  const countByStatus = (st: "ALL" | BrandInquiryStatus) =>
    st === "ALL" ? items.length : items.filter((it) => it.status === st).length;

  const overdueCount = items.filter((it) => isInquiryFollowUpOverdue(it, nowMs)).length;

  const filteredItems = filterAndSortBrandInquiries(
    items,
    {
      status: filterStatus,
      overdueOnly,
      query: searchQuery,
      sort: sortBy,
    },
    nowMs,
  );
  const mediaKitUrl = creatorHandle
    ? `https://ruvora.app/media-kit/${encodeURIComponent(creatorHandle)}`
    : "https://ruvora.app";

  const filterTabs: { id: "ALL" | BrandInquiryStatus; label: string }[] = [
    { id: "ALL", label: t("p13InquiryFilterAll") },
    { id: "NEW", label: t("p13InquiryFilterNew") },
    { id: "REPLIED", label: t("p13InquiryFilterReplied") },
    { id: "NEGOTIATING", label: t("p14InquiryFilterNegotiating") },
    { id: "ACCEPTED", label: t("p14InquiryFilterAccepted") },
    { id: "COMPLETED", label: t("p14InquiryFilterCompleted") },
    { id: "ARCHIVED", label: t("p13InquiryFilterArchived") },
  ];

  return (
    <section className="panel brand-inquiries-inbox" data-testid="brand-inquiries-inbox">
      <div className="section-head-inline">
        <div>
          <Eyebrow>{t("p12InquiryInboxEyebrow")}</Eyebrow>
          <h3>
            <Inbox size={17} /> {t("p12InquiryInboxTitle")}
          </h3>
          <p className="muted-copy">{t("p12InquiryInboxDesc")}</p>
        </div>
        <div className="button-row">
          <span className="pill-tag">{items.length}</span>
          {filteredItems.length > 1 && (
            <button
              type="button"
              className="button button-small button-secondary"
              onClick={() => {
                const anyCollapsed = filteredItems.some(
                  (it, idx) => !(expandedIds[it.id] ?? idx === 0),
                );
                const next: Record<string, boolean> = {};
                for (const it of filteredItems) next[it.id] = anyCollapsed;
                setExpandedIds(next);
              }}
              data-testid="crm-toggle-all-btn"
            >
              {filteredItems.some((it, idx) => !(expandedIds[it.id] ?? idx === 0))
                ? t("p16CrmExpandAll")
                : t("p16CrmCollapseAll")}
            </button>
          )}
          <a
            href="/api/creator/inquiries/export"
            download="ruvora-brand-inquiries.csv"
            className="button button-small button-secondary"
            data-testid="export-inquiries-csv"
          >
            <ArrowUpRight size={14} />
            {t("p13InquiryExportCsv")}
          </a>
        </div>
      </div>

      <div
        className="pill-row inquiry-filter-row"
        role="tablist"
        aria-label={t("p12InquiryInboxTitle")}
      >
        {filterTabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={filterStatus === tab.id && !overdueOnly}
            className={`pill-btn ${filterStatus === tab.id && !overdueOnly ? "is-active" : ""}`}
            onClick={() => {
              setFilterStatus(tab.id);
              if (tab.id === "ALL") setOverdueOnly(false);
            }}
            data-testid={`inquiry-filter-${tab.id.toLowerCase()}`}
          >
            {tab.label} ({countByStatus(tab.id)})
          </button>
        ))}
        <button
          type="button"
          className={`pill-btn ${overdueOnly ? "is-active" : ""}`}
          onClick={() => setOverdueOnly((v) => !v)}
          data-testid="inquiry-filter-overdue"
        >
          <CalendarClock size={13} />{" "}
          {t("p17CrmFilterOverdue").replace("{count}", String(overdueCount))}
        </button>
      </div>

      <div className="crm-v4-toolbar">
        <label className="field" style={{ flex: "1 1 240px", margin: 0 }}>
          <span className="sr-only">{t("p17CrmSearchPlaceholder")}</span>
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t("p17CrmSearchPlaceholder")}
            data-testid="crm-search-input"
          />
        </label>
        <label className="field" style={{ width: "auto", minWidth: 180, margin: 0 }}>
          <span className="sr-only">{t("p14OppSortLabel")}</span>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as "recent" | "followup")}
            data-testid="crm-sort-select"
          >
            <option value="recent">{t("p17CrmSortRecent")}</option>
            <option value="followup">{t("p17CrmSortFollowUp")}</option>
          </select>
        </label>
      </div>

      {error && <Notice message={error} error />}

      {loading ? (
        <p className="muted-copy">{t("loading")}</p>
      ) : filteredItems.length === 0 ? (
        <Empty>{t("p12InquiryEmpty")}</Empty>
      ) : (
        <div className="inquiries-list">
          {filteredItems.map((item, idx) => {
            const isExpanded = expandedIds[item.id] ?? idx === 0;
            const replyTemplates = buildInquiryReplyTemplates({
              locale,
              creatorName: creatorName || "Creator",
              handle: creatorHandle || "creator",
              brandName: item.brandName,
              mediaKitUrl,
            });
            const isOverdue = isInquiryFollowUpOverdue(item, nowMs);
            const isFollowUpDue = Boolean(
              !isOverdue &&
              item.followUpAt &&
              new Date(item.followUpAt).getTime() <= followUpDueCutoffMs &&
              !["COMPLETED", "ARCHIVED"].includes(item.status),
            );
            return (
              <article
                key={item.id}
                className="inquiry-card"
                data-testid={`inquiry-card-${item.id}`}
              >
                <div className="inquiry-card-head">
                  <div>
                    <strong>{item.brandName}</strong>
                    <span className="inquiry-meta">
                      {item.network} · {budgetLabel(item.budgetRange)} ·{" "}
                      {new Date(item.createdAt).toLocaleDateString(
                        locale === "fr" ? "fr-FR" : "en-US",
                      )}
                    </span>
                  </div>
                  <div className="button-row">
                    {isOverdue ? (
                      <span
                        className="crm-overdue-pill"
                        data-testid={`inquiry-overdue-badge-${item.id}`}
                      >
                        <CalendarClock size={12} /> {t("p17CrmOverdueBadge")}
                      </span>
                    ) : isFollowUpDue ? (
                      <span className="pill-tag pacing-status-fast_burn">
                        <CalendarClock size={12} /> {t("p14InquiryFollowUpDue")}
                      </span>
                    ) : null}
                    <span className={`status status-${item.status.toLowerCase()}`}>
                      {statusLabel(item.status)}
                    </span>
                    <button
                      type="button"
                      className="button button-small button-secondary"
                      aria-expanded={isExpanded}
                      onClick={() =>
                        setExpandedIds((prev) => ({ ...prev, [item.id]: !isExpanded }))
                      }
                      data-testid={`inquiry-expand-toggle-${item.id}`}
                    >
                      {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      {isExpanded ? t("p16CrmCollapseDetails") : t("p16CrmManageDetails")}
                    </button>
                  </div>
                </div>
                <p className="inquiry-message">{item.message}</p>

                {!isExpanded &&
                  (item.agreedEstimateLabel || item.followUpAt || item.contactEmail) && (
                    <div className="crm-card-compact-summary">
                      <span className="inquiry-meta">
                        {[
                          item.agreedEstimateLabel,
                          item.followUpAt
                            ? `${t("p14InquiryFollowUpLabel")}: ${item.followUpAt.slice(0, 10)}`
                            : null,
                          item.contactEmail,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </div>
                  )}

                {isExpanded && (
                  <>
                    <div className="inquiry-templates-box">
                      <span className="inquiry-meta">{t("p13InquiryTemplatesLabel")}</span>
                      <div className="button-row">
                        {replyTemplates.map((tpl) => {
                          const label =
                            tpl.key === "ACCEPT_MEDIA_KIT"
                              ? t("p13InquiryTplAccept")
                              : tpl.key === "ASK_BRIEF"
                                ? t("p13InquiryTplBrief")
                                : t("p13InquiryTplDecline");
                          return (
                            <button
                              key={tpl.key}
                              type="button"
                              className="pill-btn"
                              onClick={() =>
                                void copyReplyTemplate(`${tpl.subject}\n\n${tpl.body}`)
                              }
                              data-testid={`inquiry-tpl-${tpl.key.toLowerCase()}`}
                            >
                              {label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="inquiry-crm-fields">
                      <label className="field">
                        <span>{t("p14InquiryPipelineLabel")}</span>
                        <select
                          value={item.status}
                          disabled={busyId === item.id}
                          onChange={(e) =>
                            void updateInquiry(item.id, e.target.value as BrandInquiryStatus)
                          }
                          data-testid={`inquiry-stage-select-${item.id}`}
                        >
                          {BRAND_INQUIRY_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {statusLabel(st)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="field">
                        <span>{t("p14InquiryAgreedLabel")}</span>
                        <input
                          type="text"
                          maxLength={120}
                          value={estimateDrafts[item.id] ?? item.agreedEstimateLabel ?? ""}
                          onChange={(e) =>
                            setEstimateDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                          }
                          placeholder={t("p14InquiryAgreedPlaceholder")}
                          data-testid={`inquiry-estimate-input-${item.id}`}
                        />
                      </label>
                      <div className="field">
                        <span>{t("p14InquiryFollowUpLabel")}</span>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <input
                            type="date"
                            value={
                              followUpDrafts[item.id] ??
                              (item.followUpAt ? item.followUpAt.slice(0, 10) : "")
                            }
                            onChange={(e) =>
                              setFollowUpDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                            }
                            data-testid={`inquiry-followup-input-${item.id}`}
                            style={{ flex: 1, minWidth: 0 }}
                          />
                          <button
                            type="button"
                            className="pill-btn"
                            disabled={busyId === item.id}
                            onClick={() => void snoozeFollowUp(item, 3)}
                            data-testid={`inquiry-snooze-3d-${item.id}`}
                          >
                            {t("p17CrmSnooze3d")}
                          </button>
                          <button
                            type="button"
                            className="pill-btn"
                            disabled={busyId === item.id}
                            onClick={() => void snoozeFollowUp(item, 7)}
                            data-testid={`inquiry-snooze-7d-${item.id}`}
                          >
                            {t("p17CrmSnooze7d")}
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="inquiry-note-row">
                      <input
                        type="text"
                        maxLength={500}
                        value={noteDrafts[item.id] ?? item.creatorNote ?? ""}
                        onChange={(e) =>
                          setNoteDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                        }
                        placeholder={t("p13InquiryNotePlaceholder")}
                        aria-label={t("p13InquiryNoteLabel")}
                        data-testid={`inquiry-note-input-${item.id}`}
                      />
                      <button
                        type="button"
                        className="button button-small button-secondary"
                        disabled={busyId === item.id}
                        onClick={() =>
                          void updateInquiry(item.id, item.status, {
                            creatorNote: noteDrafts[item.id] ?? item.creatorNote ?? "",
                            agreedEstimateLabel:
                              estimateDrafts[item.id] ?? item.agreedEstimateLabel ?? "",
                            followUpAt: followUpDrafts[item.id] || null,
                          })
                        }
                        data-testid={`inquiry-note-save-${item.id}`}
                      >
                        <Edit3 size={13} />
                        {t("p13InquiryNoteSave")}
                      </button>
                    </div>

                    <DealRoomAgreementPanel inquiryId={item.id} brandName={item.brandName} />

                    <div className="inquiry-card-foot">
                      {item.contactEmail && (
                        <a
                          href={`mailto:${encodeURIComponent(item.contactEmail)}?subject=${encodeURIComponent(replyTemplates[0]!.subject)}&body=${encodeURIComponent(replyTemplates[0]!.body)}`}
                          className="button button-small button-secondary"
                        >
                          <Mail size={14} />
                          {item.contactEmail}
                        </a>
                      )}
                      <div className="button-row">
                        {item.status !== "ARCHIVED" && (
                          <a
                            href={`/api/creator/inquiries/${encodeURIComponent(item.id)}/proposal-pdf`}
                            className="button button-small button-secondary"
                            download
                            title={t("p15ProposalPdfHint")}
                            data-testid={`inquiry-proposal-pdf-${item.id}`}
                          >
                            <FileText size={14} />
                            {t("p15ProposalPdfBtn")}
                          </a>
                        )}
                        {item.linkedPostPlanId ? (
                          <Link
                            href="/app/promote?tab=audience"
                            className="pill-tag"
                            data-testid={`inquiry-scheduled-badge-${item.id}`}
                          >
                            <CalendarClock size={12} />
                            {t("p14InquiryScheduledBadge")}
                          </Link>
                        ) : (
                          <button
                            type="button"
                            className="button button-small button-secondary"
                            disabled={busyId === item.id}
                            onClick={() => void schedulePost(item.id)}
                            data-testid={`inquiry-schedule-post-${item.id}`}
                          >
                            <CalendarClock size={14} />
                            {t("p14InquirySchedulePostBtn")}
                          </button>
                        )}
                        {item.status !== "REPLIED" && item.status !== "COMPLETED" && (
                          <button
                            type="button"
                            className="button button-small"
                            disabled={busyId === item.id}
                            onClick={() => void updateInquiry(item.id, "REPLIED")}
                          >
                            <Check size={14} />
                            {t("p12InquiryMarkReplied")}
                          </button>
                        )}
                        {item.status !== "ARCHIVED" && (
                          <button
                            type="button"
                            className="button button-small button-secondary"
                            disabled={busyId === item.id}
                            onClick={() => void updateInquiry(item.id, "ARCHIVED")}
                          >
                            <Archive size={14} />
                            {t("p12InquiryArchive")}
                          </button>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
