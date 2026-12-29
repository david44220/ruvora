"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, Download, ShieldAlert } from "lucide-react";
import { useLocale } from "@/i18n/provider";
import { signalGlyph, type OperationalSafetyBannerState, type SignalSeverity } from "@/lib/pass26";

// ============================================================================
// #15 Double-Encoded WCAG AAA Signal Glyph (.sig-glyph)
// ============================================================================

export function SignalGlyph({
  severity,
  label,
  testId,
}: {
  severity: SignalSeverity;
  label: string;
  testId?: string;
}) {
  return (
    <span className={`sig-glyph sig-glyph--${severity}`} data-testid={testId}>
      <span className="sig-glyph-mark" aria-hidden="true">
        {signalGlyph(severity)}
      </span>
      <span>{label}</span>
    </span>
  );
}

// ============================================================================
// #13 Calm Single-Row Auto-Closing "Exports & Tools ▾" Popover Menu
// ============================================================================

export interface ExportsMenuAction {
  id: string;
  label: string;
  href?: string;
  download?: boolean;
  onClick?: () => void;
  badge?: string;
}

export function ExportsToolsMenu({
  actions,
  label,
  testId = "p26-exports-menu",
}: {
  actions: readonly ExportsMenuAction[];
  label?: string;
  testId?: string;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onPointerDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, [open]);

  if (actions.length === 0) return null;

  return (
    <div ref={wrapRef} className="p26-menu-wrap" data-testid={testId}>
      <button
        type="button"
        className="button button-secondary button-small"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        data-testid={`${testId}-trigger`}
      >
        <Download size={14} aria-hidden="true" />
        <span>{label ?? t("p26ExportsMenuLabel")}</span>
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      {open && (
        <div role="menu" className="p26-menu-popover" data-testid={`${testId}-popover`}>
          {actions.map((item) =>
            item.href ? (
              item.download ? (
                <a
                  key={item.id}
                  role="menuitem"
                  href={item.href}
                  download
                  className="p26-menu-item"
                  onClick={() => setOpen(false)}
                  data-testid={`${testId}-item-${item.id}`}
                >
                  <span>{item.label}</span>
                  {item.badge && <span className="badge">{item.badge}</span>}
                </a>
              ) : (
                <Link
                  key={item.id}
                  role="menuitem"
                  href={item.href}
                  className="p26-menu-item"
                  onClick={() => setOpen(false)}
                  data-testid={`${testId}-item-${item.id}`}
                >
                  <span>{item.label}</span>
                  {item.badge && <span className="badge">{item.badge}</span>}
                </Link>
              )
            ) : (
              <button
                key={item.id}
                type="button"
                role="menuitem"
                className="p26-menu-item"
                onClick={() => {
                  setOpen(false);
                  item.onClick?.();
                }}
                data-testid={`${testId}-item-${item.id}`}
              >
                <span>{item.label}</span>
                {item.badge && <span className="badge">{item.badge}</span>}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// #12 Progressive Compact Security Accordion (<details> with Live Status Badge)
// ============================================================================

export function SecurityAccordion({
  id,
  title,
  badgeLabel,
  badgeSeverity = "info",
  open,
  onToggle,
  children,
}: {
  id: string;
  title: string;
  badgeLabel: string;
  badgeSeverity?: SignalSeverity;
  open: boolean;
  onToggle: (nextOpen: boolean) => void;
  children: ReactNode;
}) {
  return (
    <details
      id={id}
      className="p26-accordion"
      open={open}
      onToggle={(e) => onToggle((e.currentTarget as HTMLDetailsElement).open)}
      data-testid={`sec-accordion-${id}`}
    >
      <summary>
        <span className="p26-accordion-title">
          <ChevronDown size={15} className="p26-accordion-chevron" aria-hidden="true" />
          <span>{title}</span>
        </span>
        <SignalGlyph severity={badgeSeverity} label={badgeLabel} />
      </summary>
      <div className="p26-accordion-body">{children}</div>
    </details>
  );
}

// ============================================================================
// #14 Contextual Operational Safety Banner inside AppShell (Zero-CLS)
// ============================================================================

export function OperationalSafetyBanner({
  state,
}: {
  state?: OperationalSafetyBannerState | null;
}) {
  const { locale, t } = useLocale();
  if (!state || !state.active || state.items.length === 0) return null;

  const hasBlocked = state.items.some((i) => i.severity === "blocked");

  const labelForKind = (kind: OperationalSafetyBannerState["items"][number]["kind"]) => {
    switch (kind) {
      case "CIRCUIT_BREAKER":
        return t("p26SafetyBannerBreaker");
      case "TRAVEL_LOCK":
        return t("p26SafetyBannerTravel");
      case "GUARD_RATCHET_PENDING":
        return t("p26SafetyBannerRatchet");
      default:
        return t("p25MemberIpTitle");
    }
  };

  return (
    <aside
      id="ruv-operational-safety-banner"
      role="status"
      className={`p26-safety-banner ${hasBlocked ? "p26-safety-banner--blocked" : ""}`}
      data-testid="operational-safety-banner"
    >
      <div className="p26-safety-banner-items">
        <ShieldAlert size={16} aria-hidden="true" />
        {state.items.map((item) => (
          <span key={item.kind} className="p26-safety-banner-item">
            <SignalGlyph severity={item.severity} label={labelForKind(item.kind)} />
            {item.untilIso && (
              <span className="field-hint">({new Date(item.untilIso).toLocaleString(locale)})</span>
            )}
            <Link href={item.href} className="text-link">
              {t("p26SafetyBannerManage")}
            </Link>
          </span>
        ))}
      </div>
    </aside>
  );
}
