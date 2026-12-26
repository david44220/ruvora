"use client";

import { useEffect, useSyncExternalStore } from "react";
import { AlertCircle, CheckCircle2, Clock, Columns2, RotateCcw } from "lucide-react";
import { useLocale } from "../i18n/provider";
import {
  classifySlaAging,
  getTableCompactSnapshot,
  SERVER_TABLE_COMPACT,
  subscribeTableCompact,
  toggleTableCompact,
} from "../lib/pass25";

// ============================================================================
// #12 Sticky Table Compact / Full Column Toggle (Zero Hydration Drift)
// ============================================================================

export function useTableCompactMode(): { compact: boolean; toggle: () => void } {
  const compact = useSyncExternalStore(
    subscribeTableCompact,
    getTableCompactSnapshot,
    () => SERVER_TABLE_COMPACT,
  );
  return { compact, toggle: () => toggleTableCompact() };
}

export function TableCompactToggle({ testId = "table-compact-toggle" }: { testId?: string }) {
  const { t } = useLocale();
  const { compact, toggle } = useTableCompactMode();
  return (
    <button
      type="button"
      className="p25-compact-toggle"
      aria-pressed={compact}
      data-table-compact-toggle="true"
      data-testid={testId}
      onClick={toggle}
    >
      <Columns2 size={14} aria-hidden="true" />
      <span>{compact ? t("p25TableCompactLabel") : t("p25TableFullLabel")}</span>
    </button>
  );
}

// ============================================================================
// #13 Contextual Reset Filters (N) Chip & Discreet Unsaved Changes Guard
// ============================================================================

export function FilterResetChip({
  count,
  onReset,
  testId = "filter-reset-chip",
}: {
  count: number;
  onReset: () => void;
  testId?: string;
}) {
  const { t } = useLocale();
  if (count <= 0) return null;
  return (
    <button type="button" className="filter-reset-chip" onClick={onReset} data-testid={testId}>
      <RotateCcw size={13} aria-hidden="true" />
      <span>
        {t("p25FilterResetLabel")} ({count})
      </span>
    </button>
  );
}

export function useUnsavedChangesWarning(dirty: boolean) {
  useEffect(() => {
    if (!dirty || typeof window === "undefined") return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);
}

export function UnsavedChangesPill({
  dirty,
  testId = "unsaved-changes-pill",
}: {
  dirty: boolean;
  testId?: string;
}) {
  const { t } = useLocale();
  useUnsavedChangesWarning(dirty);
  if (!dirty) return null;
  return (
    <span className="unsaved-pill" role="status" data-warn-unsaved="true" data-testid={testId}>
      <AlertCircle size={13} aria-hidden="true" />
      <span>{t("p25UnsavedPillLabel")}</span>
    </span>
  );
}

// ============================================================================
// #14 Double-Encoded Admin Queue SLA Aging Badge & Safe J/K Keyboard Nav
// ============================================================================

export function SlaAgingBadge({
  createdAt,
  testId,
}: {
  createdAt: string | Date;
  testId?: string;
}) {
  const { t } = useLocale();
  const info = classifySlaAging(createdAt);
  const cls =
    info.bucket === "FRESH"
      ? "p25-sla-badge p25-sla-fresh"
      : info.bucket === "AGING"
        ? "p25-sla-badge p25-sla-aging"
        : "p25-sla-badge p25-sla-overdue";
  const label =
    info.bucket === "FRESH"
      ? t("p25SlaFresh")
      : info.bucket === "AGING"
        ? t("p25SlaAging")
        : t("p25SlaOverdue");
  const Icon =
    info.bucket === "FRESH" ? CheckCircle2 : info.bucket === "AGING" ? Clock : AlertCircle;

  return (
    <span className={cls} data-sla-bucket={info.bucket} data-testid={testId}>
      <Icon size={12} aria-hidden="true" />
      <span>
        {label} · {info.compactAge}
      </span>
    </span>
  );
}

export function useQueueKeyboardNav(
  itemCount: number,
  activeIndex: number,
  setActiveIndex: (next: number) => void,
) {
  useEffect(() => {
    if (itemCount <= 0 || typeof window === "undefined") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.key === "j" || event.key === "J") {
        event.preventDefault();
        setActiveIndex(Math.min(itemCount - 1, activeIndex < 0 ? 0 : activeIndex + 1));
      } else if (event.key === "k" || event.key === "K") {
        event.preventDefault();
        setActiveIndex(Math.max(0, activeIndex <= 0 ? 0 : activeIndex - 1));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [itemCount, activeIndex, setActiveIndex]);
}
