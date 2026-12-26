"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { useLocale } from "@/i18n/provider";
import type { MessageKey } from "@/i18n/messages";
import { getZenModeSnapshot, SERVER_ZEN_MODE, subscribeZenMode, toggleZenMode } from "@/lib/pass24";

/**
 * #13 Progressive Disclosure Accessible `?` Glossary HelpTip
 * Keeps interfaces concise (1-line subtitle) while giving instant on-demand context.
 */
export function HelpTip({
  textKey,
  align = "center",
}: {
  textKey: MessageKey;
  align?: "left" | "center" | "right";
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const popId = useId();
  const rootRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") setOpen(false);
    };
    const onPointer = (ev: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(ev.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onPointer);
    };
  }, [open]);

  return (
    <span className="p24-helptip" ref={rootRef}>
      <button
        type="button"
        className="p24-helptip-btn"
        aria-label={t("p24HelpBtnAria")}
        aria-expanded={open}
        aria-controls={open ? popId : undefined}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
      >
        ?
      </button>
      {open ? (
        <span id={popId} role="tooltip" className="p24-helptip-popover" data-align={align}>
          {t(textKey)}
        </span>
      ) : null}
    </span>
  );
}

/**
 * #14 Zen Reading Mode Toggle (`[data-zen="true"]`)
 * Clean distraction-free reading on long pages (`/guide`, `/economy`, `/privacy`, `/terms`).
 */
export function ZenModeToggle() {
  const { t } = useLocale();
  const active = useSyncExternalStore(subscribeZenMode, getZenModeSnapshot, () => SERVER_ZEN_MODE);

  return (
    <button
      type="button"
      className={`p24-zen-btn${active ? " p24-zen-floating-exit" : ""}`}
      data-zen-toggle="true"
      aria-pressed={active}
      onClick={() => toggleZenMode()}
    >
      <span aria-hidden="true">{active ? "✕" : "◎"}</span>
      <span>{active ? t("p24ZenExitBtn") : t("p24ZenEnterBtn")}</span>
    </button>
  );
}

function subscribeScrollPastThreshold(cb: () => void) {
  if (typeof window === "undefined") return () => {};
  let raf = 0;
  const onScroll = () => {
    if (raf) return;
    raf = window.requestAnimationFrame(() => {
      raf = 0;
      cb();
    });
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  return () => {
    window.removeEventListener("scroll", onScroll);
    if (raf) window.cancelAnimationFrame(raf);
  };
}

function getScrollPastThresholdSnapshot() {
  if (typeof window === "undefined") return false;
  return window.scrollY > 240;
}

/**
 * #14 Floating Back-to-Top Button (`#ruv-back-top`)
 * Zero CLS (`position: fixed`), appears smoothly after `400px` scroll,
 * respects `prefers-reduced-motion: reduce`.
 */
export function FloatingBackToTopButton() {
  const { t } = useLocale();
  const visible = useSyncExternalStore(
    subscribeScrollPastThreshold,
    getScrollPastThresholdSnapshot,
    () => false,
  );

  if (!visible) return null;

  return (
    <button
      id="ruv-back-top"
      type="button"
      aria-label={t("p24BackToTopAria")}
      title={t("p24BackToTopAria")}
      onClick={() => {
        const reduced =
          typeof window !== "undefined" &&
          window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
        window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
      }}
    >
      ↑
    </button>
  );
}
