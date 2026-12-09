"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Printer,
  Scale,
  ShieldCheck,
  Sparkles,
  Wrench,
} from "lucide-react";
import { useLocale } from "@/i18n/provider";
import type { MessageKey } from "@/i18n/messages";
import { minorMoney } from "@/lib/api";
import {
  buildEditorialCalendarMonth,
  buildLegalDisclosure,
  computeProfileLinkHealth,
  computeWhatIfScenarios,
  ensureCaptionWithDisclosure,
  hasLegalDisclosure,
  type EditorialCalendarItem,
  type EditorialCalendarItemKind,
  type ProfileHealthInput,
  type WhatIfScenarioRow,
} from "@/lib/pass16";
import { useResource } from "@/lib/hooks";
import { Eyebrow } from "./ui";
import { useToast } from "./toast";

// ============================================================================
// 1. Ruvora Link Health Score (0-100) — mounted in ProfileForm (/app/settings)
// ============================================================================

export function ProfileLinkHealthCard({
  input,
  onJumpSection,
}: {
  input: Omit<ProfileHealthInput, "nowMs">;
  onJumpSection?: (section: "identity" | "links" | "monetization" | "audience") => void;
}) {
  const { t } = useLocale();
  const [nowMs] = useState(() => Date.now());
  const health = useMemo(() => computeProfileLinkHealth({ ...input, nowMs }), [input, nowMs]);

  const tierLabel =
    health.tier === "EXCELLENT"
      ? t("p16HealthTierExcellent")
      : health.tier === "GOOD"
        ? t("p16HealthTierGood")
        : t("p16HealthTierNeeds");

  return (
    <section className="profile-health-card" data-testid="profile-health-card">
      <div className="profile-health-top">
        <div>
          <Eyebrow>{t("p16HealthEyebrow")}</Eyebrow>
          <h3 style={{ margin: "4px 0 4px" }}>{t("p16HealthTitle")}</h3>
          <p className="muted-copy" style={{ margin: 0, fontSize: "0.84rem" }}>
            {t("p16HealthDesc")}
          </p>
        </div>
        <div className="profile-health-score-pill" data-testid="profile-health-score">
          <span>{health.score}/100</span>
          <small style={{ fontSize: "0.74rem", fontWeight: 500, opacity: 0.88 }}>
            · {tierLabel}
          </small>
        </div>
      </div>

      <ul className="profile-health-list">
        {health.checks.map((check) => (
          <li
            key={check.id}
            className="profile-health-row"
            data-testid={`profile-health-check-${check.id}`}
          >
            <span>
              {check.passed ? (
                <CheckCircle2 size={14} style={{ color: "#8bd49c", flexShrink: 0 }} />
              ) : (
                <AlertTriangle size={14} style={{ color: "#edbd89", flexShrink: 0 }} />
              )}
              <span>{t(check.labelKey as MessageKey)}</span>
            </span>
            {!check.passed &&
              (check.sectionTarget === "audience" ? (
                <Link
                  href="/app/creator?tab=audience"
                  className="button button-secondary button-small"
                  style={{ flexShrink: 0 }}
                >
                  <Wrench size={12} /> {t("p16HealthFixBtn")}
                </Link>
              ) : onJumpSection ? (
                <button
                  type="button"
                  className="button button-secondary button-small"
                  style={{ flexShrink: 0 }}
                  onClick={() => onJumpSection(check.sectionTarget)}
                >
                  <Wrench size={12} /> {t("p16HealthFixBtn")}
                </button>
              ) : null)}
          </li>
        ))}
      </ul>
    </section>
  );
}

// ============================================================================
// 2. Unified Editorial Calendar (Monthly 7-Col Grid + .ics export)
// ============================================================================

export function UnifiedEditorialCalendar() {
  const { t, locale } = useLocale();
  const [initialNow] = useState(() => new Date());
  const [year, setYear] = useState(() => initialNow.getUTCFullYear());
  const [monthIndex, setMonthIndex] = useState(() => initialNow.getUTCMonth());
  const [kindFilter, setKindFilter] = useState<"ALL" | EditorialCalendarItemKind>("ALL");

  const calResource = useResource<{ items: EditorialCalendarItem[] }>("/creator/calendar");

  const filteredItems = useMemo(() => {
    const raw = calResource.data?.items ?? [];
    if (kindFilter === "ALL") return raw;
    return raw.filter((item) => item.kind === kindFilter);
  }, [calResource.data, kindFilter]);

  const monthData = useMemo(
    () => buildEditorialCalendarMonth({ year, monthIndex, items: filteredItems }),
    [year, monthIndex, filteredItems],
  );

  const todayKey = useMemo(() => {
    const y = initialNow.getUTCFullYear();
    const m = String(initialNow.getUTCMonth() + 1).padStart(2, "0");
    const d = String(initialNow.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }, [initialNow]);

  const monthLabel = useMemo(
    () =>
      new Date(Date.UTC(year, monthIndex, 1)).toLocaleDateString(
        locale === "fr" ? "fr-FR" : "en-US",
        { month: "long", year: "numeric", timeZone: "UTC" },
      ),
    [year, monthIndex, locale],
  );

  const weekdays =
    locale === "fr"
      ? ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"]
      : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

  function shiftMonth(delta: number) {
    const next = new Date(Date.UTC(year, monthIndex + delta, 1));
    setYear(next.getUTCFullYear());
    setMonthIndex(next.getUTCMonth());
  }

  function jumpToday() {
    setYear(initialNow.getUTCFullYear());
    setMonthIndex(initialNow.getUTCMonth());
  }

  const totalThisMonth =
    monthData.countsByKind.POST_PLAN +
    monthData.countsByKind.CRM_FOLLOWUP +
    monthData.countsByKind.EVENT_DEADLINE;

  return (
    <section className="panel editorial-cal-panel" data-testid="unified-editorial-calendar">
      <div className="editorial-cal-toolbar">
        <div>
          <Eyebrow>{t("p16CalendarEyebrow")}</Eyebrow>
          <h3 style={{ margin: "4px 0" }}>
            <Calendar size={16} style={{ display: "inline", marginRight: 6 }} />
            {t("p16CalendarTitle")}
          </h3>
          <p className="muted-copy" style={{ margin: 0, fontSize: "0.84rem" }}>
            {t("p16CalendarDesc")}
          </p>
        </div>

        <div className="button-row">
          <button
            type="button"
            className="button button-secondary button-small"
            onClick={() => shiftMonth(-1)}
            aria-label={t("p16CalendarPrevMonth")}
            data-testid="calendar-prev-month"
          >
            <ChevronLeft size={14} />
          </button>
          <button
            type="button"
            className="button button-secondary button-small"
            onClick={jumpToday}
            data-testid="calendar-today-btn"
          >
            {t("p16CalendarToday")}
          </button>
          <button
            type="button"
            className="button button-secondary button-small"
            onClick={() => shiftMonth(1)}
            aria-label={t("p16CalendarNextMonth")}
            data-testid="calendar-next-month"
          >
            <ChevronRight size={14} />
          </button>
          <a
            href="/api/creator/calendar/ics"
            download
            className="button button-secondary button-small"
            data-testid="calendar-export-ics"
          >
            <Download size={14} /> {t("p16CalendarExportIcs")}
          </a>
        </div>
      </div>

      <div className="editorial-cal-toolbar" style={{ marginBottom: 10 }}>
        <strong style={{ textTransform: "capitalize", fontSize: "0.98rem" }}>{monthLabel}</strong>
        <div className="studio-focus-bar" style={{ marginBottom: 0 }}>
          {(
            [
              { id: "ALL", label: t("p16CalendarFilterAll") },
              {
                id: "POST_PLAN",
                label: `${t("p16CalendarKindPost")} (${monthData.countsByKind.POST_PLAN})`,
              },
              {
                id: "CRM_FOLLOWUP",
                label: `${t("p16CalendarKindCrm")} (${monthData.countsByKind.CRM_FOLLOWUP})`,
              },
              {
                id: "EVENT_DEADLINE",
                label: `${t("p16CalendarKindEvent")} (${monthData.countsByKind.EVENT_DEADLINE})`,
              },
            ] as const
          ).map((pill) => (
            <button
              key={pill.id}
              type="button"
              className={`pill-btn ${kindFilter === pill.id ? "is-active" : ""}`}
              onClick={() => setKindFilter(pill.id)}
              data-testid={`calendar-filter-${pill.id.toLowerCase()}`}
            >
              {pill.label}
            </button>
          ))}
        </div>
      </div>

      <div className="editorial-cal-weekdays">
        {weekdays.map((day) => (
          <div key={day}>{day}</div>
        ))}
      </div>

      <div className="editorial-cal-grid">
        {monthData.cells.map((cell) => (
          <div
            key={cell.dateKey}
            className={`editorial-cal-cell ${cell.inCurrentMonth ? "" : "is-outside"} ${cell.dateKey === todayKey ? "is-today" : ""}`}
          >
            <span className="editorial-cal-daynum">{cell.dayOfMonth}</span>
            {cell.items.slice(0, 3).map((item) => {
              const kindCls =
                item.kind === "POST_PLAN"
                  ? "kind-post"
                  : item.kind === "CRM_FOLLOWUP"
                    ? "kind-crm"
                    : "kind-event";
              return (
                <Link
                  key={`${item.kind}-${item.id}`}
                  href={item.href || "/app/promote?tab=audience"}
                  className={`editorial-cal-chip ${kindCls}`}
                  title={item.subtitle ? `${item.title} — ${item.subtitle}` : item.title}
                >
                  {item.title}
                </Link>
              );
            })}
            {cell.items.length > 3 && (
              <span className="muted-copy" style={{ fontSize: "0.66rem" }}>
                +{cell.items.length - 3}
              </span>
            )}
          </div>
        ))}
      </div>

      {!calResource.loading && totalThisMonth === 0 && (
        <p className="field-hint" style={{ marginTop: 10 }}>
          {t("p16CalendarEmptyMonth")}
        </p>
      )}
    </section>
  );
}

// ============================================================================
// 3. Legal Disclosure Assistant (#ad / FR Loi Influenceurs n° 2023-451 / FTC)
// ============================================================================

export function LegalDisclosureAssistant({
  caption,
  country,
  channel,
  onInsert,
}: {
  caption?: string;
  country?: string | null;
  channel?: string | null;
  onInsert?: (updatedCaption: string) => void;
}) {
  const { t, locale } = useLocale();
  const { showToast } = useToast();

  const spec = useMemo(
    () => buildLegalDisclosure({ country, locale, channel }),
    [country, locale, channel],
  );
  const detected = caption !== undefined ? hasLegalDisclosure(caption) : false;

  async function copyPhrase() {
    try {
      await navigator.clipboard.writeText(spec.phrase);
      showToast(t("copied"), "success");
    } catch {
      // Ignore clipboard failures in restricted environments
    }
  }

  return (
    <div className="disclosure-assistant-box" data-testid="legal-disclosure-assistant">
      <div className="disclosure-assistant-head">
        <strong>
          <Scale size={14} /> {t("p16DisclosureTitle")} ({spec.region})
        </strong>
        {caption !== undefined && (
          <span
            className={`pill-tag ${detected ? "disclosure-badge-ok" : "disclosure-badge-warn"}`}
            data-testid="disclosure-status-badge"
          >
            {detected ? <CheckCircle2 size={12} /> : <AlertTriangle size={12} />}
            {detected ? t("p16DisclosureStatusOk") : t("p16DisclosureStatusMissing")}
          </span>
        )}
      </div>

      <p className="muted-copy" style={{ margin: 0, fontSize: "0.8rem" }}>
        {t(spec.guidanceKey)}
      </p>

      <div className="button-row" style={{ alignItems: "center" }}>
        <code style={{ fontSize: "0.8rem", color: "#edbd89" }}>{spec.phrase}</code>
        {onInsert && caption !== undefined && !detected && (
          <button
            type="button"
            className="button button-secondary button-small"
            onClick={() => onInsert(ensureCaptionWithDisclosure(caption, spec.phrase))}
            data-testid="disclosure-insert-btn"
          >
            <Sparkles size={13} /> {t("p16DisclosureInsertBtn")}
          </button>
        )}
        <button
          type="button"
          className="button button-secondary button-small"
          onClick={() => void copyPhrase()}
          data-testid="disclosure-copy-btn"
        >
          <Copy size={13} /> {t("p16DisclosureCopyBtn")}
        </button>
      </div>

      <p className="field-hint" style={{ margin: 0, fontSize: "0.74rem" }}>
        {t("p16DisclosureDisclaimer")}
      </p>
    </div>
  );
}

// ============================================================================
// 4. 3-Scenario "What-If" Advertiser Budget Comparator (exact BigInt)
// ============================================================================

export function WhatIfBudgetScenariosCard({
  baseBudgetMinor,
  unitCostMinor,
  durationDays = 14,
  onApply,
}: {
  baseBudgetMinor: bigint;
  unitCostMinor: bigint;
  durationDays?: number;
  onApply?: (scenario: WhatIfScenarioRow) => void;
}) {
  const { t, locale } = useLocale();
  const { showToast } = useToast();

  const scenarios = useMemo(
    () =>
      computeWhatIfScenarios({
        baseBudgetMinor,
        unitCostMinor,
        durationDays,
      }),
    [baseBudgetMinor, unitCostMinor, durationDays],
  );

  const labels: Record<WhatIfScenarioRow["key"], string> = {
    CONSERVATIVE: t("p16WhatIfConservative"),
    BALANCED: t("p16WhatIfBalanced"),
    ACCELERATED: t("p16WhatIfAccelerated"),
  };

  return (
    <div className="panel" style={{ marginTop: 18 }} data-testid="whatif-budget-comparator">
      <Eyebrow>{t("p16WhatIfEyebrow")}</Eyebrow>
      <h3 style={{ margin: "4px 0 6px" }}>{t("p16WhatIfTitle")}</h3>
      <p className="muted-copy" style={{ margin: 0, fontSize: "0.84rem" }}>
        {t("p16WhatIfDesc")}
      </p>

      <div className="whatif-scenarios-grid">
        {scenarios.map((row) => (
          <article
            key={row.key}
            className={`whatif-scenario-card ${row.key === "BALANCED" ? "is-recommended" : ""}`}
            data-testid={`whatif-card-${row.key.toLowerCase()}`}
          >
            <strong>{labels[row.key]}</strong>
            <div className="whatif-scenario-metrics">
              <div>
                <span className="muted-copy">{t("p16WhatIfTotalBudget")}</span>
                <strong>{minorMoney(row.budgetMinor, locale)}</strong>
              </div>
              <div>
                <span className="muted-copy">{t("p16WhatIfDailyCap")}</span>
                <span>{minorMoney(row.dailyBudgetMinor, locale)}</span>
              </div>
              <div>
                <span className="muted-copy">{t("p16WhatIfMaxActions")}</span>
                <strong>
                  {row.maxFundedActions.toLocaleString(locale === "fr" ? "fr-FR" : "en-US")}
                </strong>
              </div>
            </div>
            {onApply && (
              <button
                type="button"
                className="button button-secondary button-small"
                style={{ marginTop: "auto" }}
                onClick={() => {
                  onApply(row);
                  showToast(t("p16WhatIfAppliedToast"), "success");
                }}
                data-testid={`whatif-apply-${row.key.toLowerCase()}`}
              >
                {t("p16WhatIfApplyBtn")}
              </button>
            )}
          </article>
        ))}
      </div>
    </div>
  );
}

// ============================================================================
// 5. Economy Trust Center V2: 4-Step Visual Campaign Lifecycle Flow
// ============================================================================

export function EconomyLifecycleFlowCard() {
  const { t } = useLocale();
  const [activeStep, setActiveStep] = useState(0);

  const steps = [
    {
      title: t("p16LifecycleStep1Title"),
      desc: t("p16LifecycleStep1Desc"),
      badge: "0 EUR / 0 RU",
    },
    {
      title: t("p16LifecycleStep2Title"),
      desc: t("p16LifecycleStep2Desc"),
      badge: "/go/ 1st-touch",
    },
    {
      title: t("p16LifecycleStep3Title"),
      desc: t("p16LifecycleStep3Desc"),
      badge: "RU / XP / EP",
    },
    {
      title: t("p16LifecycleStep4Title"),
      desc: t("p16LifecycleStep4Desc"),
      badge: "SUM = 0",
    },
  ];

  return (
    <section className="wrap" style={{ marginBottom: 28 }} data-testid="economy-lifecycle-flow">
      <div className="panel">
        <div className="panel-header" style={{ flexWrap: "wrap", gap: 10 }}>
          <div>
            <Eyebrow>{t("p16LifecycleEyebrow")}</Eyebrow>
            <h2 style={{ margin: "4px 0 4px" }}>{t("p16LifecycleTitle")}</h2>
            <p className="muted-copy" style={{ margin: 0 }}>
              {t("p16LifecycleSubtitle")}
            </p>
          </div>
          <button
            type="button"
            className="button button-secondary button-small no-print"
            onClick={() => window.print()}
            data-testid="economy-print-btn"
          >
            <Printer size={14} /> {t("p16LifecyclePrintBtn")}
          </button>
        </div>

        <div className="economy-lifecycle-grid">
          {steps.map((step, idx) => (
            <button
              key={step.title}
              type="button"
              className={`economy-lifecycle-step ${activeStep === idx ? "is-active" : ""}`}
              onClick={() => setActiveStep(idx)}
              aria-pressed={activeStep === idx}
              data-testid={`economy-lifecycle-step-${idx + 1}`}
            >
              <span className="pill-tag">
                <ShieldCheck size={12} /> {step.badge}
              </span>
              <h4>{step.title}</h4>
              <p>{step.desc}</p>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
