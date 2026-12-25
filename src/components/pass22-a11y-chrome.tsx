"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Contrast, Type } from "lucide-react";
import { useLocale } from "@/i18n/provider";
import {
  getA11yPrefsSnapshot,
  SERVER_A11Y_PREFS_SNAPSHOT,
  subscribeA11yPrefs,
  toggleHighContrastPref,
  toggleLargeFontPref,
} from "@/lib/pass22";

/**
 * #11 Top Reading Progress Bar (#ruv-scroll-progress, 2px Champagne Gold, zero-CLS, respects reduced motion)
 */
export function ReadingProgressBar() {
  const { t } = useLocale();
  const [ratio, setRatio] = useState(0);

  useEffect(() => {
    function update() {
      const doc = document.documentElement;
      const scrollable = Math.max(1, doc.scrollHeight - window.innerHeight);
      const next = Math.max(0, Math.min(1, window.scrollY / scrollable));
      setRatio(next);
    }
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update, { passive: true });
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  return (
    <div
      id="ruv-scroll-progress"
      className="no-print"
      role="progressbar"
      aria-label={t("p22ReadingProgressLabel")}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(ratio * 100)}
      data-testid="reading-progress-bar"
    >
      <span style={{ transform: `scaleX(${ratio})` }} />
    </div>
  );
}

/**
 * #12 Persistent Accessibility Controls: WCAG AAA High-Contrast & Large Typography (+12%)
 */
export function AccessibilityToggles({ compact = false }: { compact?: boolean }) {
  const { t } = useLocale();
  const prefs = useSyncExternalStore(
    subscribeA11yPrefs,
    getA11yPrefsSnapshot,
    () => SERVER_A11Y_PREFS_SNAPSHOT,
  );

  return (
    <div className="p22-a11y-toggles no-print" data-testid="a11y-toggles">
      <button
        type="button"
        className={`p22-a11y-btn ${prefs.highContrast ? "is-active" : ""}`}
        onClick={() => toggleHighContrastPref()}
        aria-pressed={prefs.highContrast}
        aria-label={t(prefs.highContrast ? "p22A11yContrastOn" : "p22A11yContrastOff")}
        title={t("p22A11yContrastBtn")}
        data-testid="a11y-contrast-toggle"
      >
        <Contrast size={13} aria-hidden="true" />
        {!compact && <span className="p22-a11y-btn-label">{t("p22A11yContrastBtn")}</span>}
      </button>
      <button
        type="button"
        className={`p22-a11y-btn ${prefs.largeFont ? "is-active" : ""}`}
        onClick={() => toggleLargeFontPref()}
        aria-pressed={prefs.largeFont}
        aria-label={t(prefs.largeFont ? "p22A11yFontLargeOn" : "p22A11yFontLargeOff")}
        title={t("p22A11yFontScaleBtn")}
        data-testid="a11y-font-scale-toggle"
      >
        <Type size={13} aria-hidden="true" />
        {!compact && <span className="p22-a11y-btn-label">{t("p22A11yFontScaleBtn")}</span>}
      </button>
    </div>
  );
}

/**
 * #15 Archival @media print Verification Cartouche (visible only when printing)
 */
export function ArchivalPrintCartouche({
  documentTitle,
  sha256,
  keyId,
}: {
  documentTitle: string;
  sha256?: string | null;
  keyId?: string | null;
}) {
  const { t } = useLocale();
  const [printedAt, setPrintedAt] = useState<string>("");

  useEffect(() => {
    const refresh = () => setPrintedAt(new Date().toISOString());
    refresh();
    window.addEventListener("beforeprint", refresh);
    return () => window.removeEventListener("beforeprint", refresh);
  }, []);

  return (
    <div className="p22-print-cartouche" data-testid="archival-print-cartouche">
      <strong>
        {t("p22PrintHeaderTitle")} · {documentTitle}
      </strong>
      <div>
        {t("p22PrintGeneratedAt")}: <code suppressHydrationWarning>{printedAt || "UTC"}</code> ·{" "}
        {t("p22PrintVerifyAt")}
      </div>
      {keyId && (
        <div>
          {t("p22PrintKeyIdLabel")}: <code>{keyId}</code>
        </div>
      )}
      {sha256 && (
        <div>
          {t("p22PrintDigestLabel")}: <code>{sha256}</code>
        </div>
      )}
    </div>
  );
}
