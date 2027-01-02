"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  ArrowUpRight,
  Calculator,
  CheckCircle2,
  ChevronDown,
  Download,
  EyeOff,
  FileCheck2,
  Keyboard,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useLocale } from "@/i18n/provider";
import { minorMoney } from "@/lib/api";
import { togglePrivacyEyeStore } from "@/lib/pass17";
import {
  AMBIENT_BACKGROUND_MODES,
  getAmbientModeServerSnapshot,
  getAmbientModeSnapshot,
  getGalleryFocusServerSnapshot,
  getGalleryFocusSnapshot,
  resolveAmbientArtwork,
  setAmbientModeStore,
  simulateCampaignBudgetSplit,
  subscribeAmbientMode,
  subscribeGalleryFocus,
  toggleGalleryFocusStore,
  type AmbientBackgroundMode,
} from "@/lib/pass27";
import { usePrivacyEye } from "./pass17-visual-ux";
import { GlassFrostSelector } from "./pass28-public-bento-ux";
import {
  AmbientDepthSelector,
  BackgroundPeekGlobalHandler,
} from "./pass30-glass-drawers-dock-depth";
import { Eyebrow } from "./ui";

export function useAmbientMode(): AmbientBackgroundMode {
  const mode = useSyncExternalStore(
    subscribeAmbientMode,
    getAmbientModeSnapshot,
    getAmbientModeServerSnapshot,
  );

  useEffect(() => {
    document.documentElement.setAttribute("data-ambience", mode);
  }, [mode]);

  return mode;
}

export function useGalleryFocus(): boolean {
  const active = useSyncExternalStore(
    subscribeGalleryFocus,
    getGalleryFocusSnapshot,
    getGalleryFocusServerSnapshot,
  );

  useEffect(() => {
    document.documentElement.setAttribute("data-gallery-focus", active ? "true" : "false");
  }, [active]);

  return active;
}

/**
 * #1 Persistent Canonical Ambient Background Stage behind the authenticated workspace.
 * Strictly reuses ONLY the 3 canonical WebP artworks from VISUAL_ASSET_MANIFEST.md.
 */
export function WorkspaceAmbientStage() {
  const pathname = usePathname();
  const mode = useAmbientMode();
  const galleryFocus = useGalleryFocus();
  const artwork = resolveAmbientArtwork(pathname);

  return (
    <>
      <div
        className="p27-ambient-stage no-print"
        aria-hidden="true"
        data-testid="workspace-ambient-stage"
        data-ambience={mode}
        data-gallery-focus={galleryFocus ? "true" : "false"}
        data-artwork={artwork.variant}
      >
        <Image
          src={artwork.src}
          alt=""
          width={artwork.variant === "orb" ? 960 : 1280}
          height={artwork.variant === "orb" ? 960 : 720}
          priority={false}
          className={`p27-ambient-artwork is-${artwork.variant}`}
        />
        <div className="p27-ambient-veil" />
      </div>
      <BackgroundPeekGlobalHandler />
    </>
  );
}

/**
 * #2 & #3 Auto-closing "Display & Ambience ▾" topbar popover controlling background
 * ambience (Gallery / Balanced / Minimal), Gallery Focus (Alt+B), Safe Screen Share V2
 * (Alt+P) and Keyboard Shortcuts (?).
 */
export function DisplayAmbiencePopover({ onOpenShortcuts }: { onOpenShortcuts: () => void }) {
  const { t } = useLocale();
  const ambience = useAmbientMode();
  const galleryFocus = useGalleryFocus();
  const privacyHidden = usePrivacyEye();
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

  const modeLabels: Record<AmbientBackgroundMode, string> = {
    gallery: t("p27AmbienceGallery"),
    balanced: t("p27AmbienceBalanced"),
    minimal: t("p27AmbienceMinimal"),
  };

  return (
    <div ref={wrapRef} className="p27-display-wrap no-print" data-testid="p27-display-menu">
      <button
        type="button"
        className="p27-display-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t("p27DisplayMenuAria")}
        title={t("p27DisplayMenuBtn")}
        onClick={() => setOpen((v) => !v)}
        data-testid="p27-display-menu-trigger"
      >
        <Sparkles size={13} aria-hidden="true" />
        <span className="p27-display-trigger-label">{t("p27DisplayMenuBtn")}</span>
        <ChevronDown size={13} aria-hidden="true" />
      </button>

      {open && (
        <div role="menu" className="p27-display-popover" data-testid="p27-display-menu-popover">
          <div>
            <p className="p27-display-section-title">{t("p27AmbienceHeading")}</p>
            <div className="p27-ambience-pills" role="group" aria-label={t("p27AmbienceHeading")}>
              {AMBIENT_BACKGROUND_MODES.map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`p27-ambience-pill ${ambience === m ? "is-active" : ""}`}
                  aria-pressed={ambience === m}
                  onClick={() => setAmbientModeStore(m)}
                  data-testid={`p27-ambience-${m}`}
                >
                  {modeLabels[m]}
                </button>
              ))}
            </div>
            <GlassFrostSelector />
            <AmbientDepthSelector />
          </div>

          <button
            type="button"
            className="p27-display-toggle-row"
            aria-pressed={galleryFocus}
            onClick={() => toggleGalleryFocusStore()}
            data-testid="p27-gallery-focus-toggle"
          >
            <span>
              <strong>{t("p27GalleryFocusLabel")}</strong>
              <small>{t("p27GalleryFocusHint")}</small>
            </span>
            <span className={`p27-display-pill-state ${galleryFocus ? "is-on" : ""}`}>
              {galleryFocus ? "ON" : "OFF"}
            </span>
          </button>

          <button
            type="button"
            className="p27-display-toggle-row"
            aria-pressed={privacyHidden}
            onClick={() => togglePrivacyEyeStore()}
            data-testid="p27-safe-share-toggle"
          >
            <span>
              <strong style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                <EyeOff size={12} aria-hidden="true" /> {t("p27SafeScreenShareLabel")}
              </strong>
              <small>{t("p27SafeScreenShareHint")}</small>
            </span>
            <span className={`p27-display-pill-state ${privacyHidden ? "is-on" : ""}`}>
              {privacyHidden ? "ON" : "OFF"}
            </span>
          </button>

          <button
            type="button"
            className="p27-display-toggle-row"
            onClick={() => {
              setOpen(false);
              onOpenShortcuts();
            }}
            data-testid="p27-display-shortcuts-item"
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Keyboard size={13} aria-hidden="true" />
              <strong>{t("p27ShortcutsMenuLabel")}</strong>
            </span>
            <span className="p27-display-pill-state">?</span>
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * #8 Signed Weekly Executive Brief Card (19th verifiable cryptographic schema)
 * Mounted in the refined 2-column /app Overview Gallery.
 */
export function WeeklyExecutiveBriefCard() {
  const { t } = useLocale();

  return (
    <section
      className="panel p27-weekly-brief-card"
      data-testid="p27-weekly-brief-card"
      id="weekly-executive-brief"
    >
      <div className="p27-weekly-brief-head">
        <div>
          <h3>
            <FileCheck2 size={16} aria-hidden="true" />
            <span>{t("p27WeeklyBriefTitle")}</span>
          </h3>
          <p className="field-hint" style={{ marginTop: 4 }}>
            {t("p27WeeklyBriefSubtitle")}
          </p>
        </div>
        <span className="tag">Ed25519</span>
      </div>

      <div className="button-row">
        <a
          href="/api/dashboard/weekly-brief.pdf"
          download
          className="button button-small"
          data-testid="p27-weekly-brief-pdf-btn"
        >
          <Download size={14} aria-hidden="true" />
          <span>{t("p27WeeklyBriefPdfBtn")}</span>
        </a>
        <a
          href="/api/dashboard/weekly-brief.json?download=1"
          download
          className="button button-small button-secondary"
          data-testid="p27-weekly-brief-json-btn"
        >
          <ShieldCheck size={14} aria-hidden="true" />
          <span>{t("p27WeeklyBriefJsonBtn")}</span>
        </a>
      </div>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          flexWrap: "wrap",
        }}
      >
        <small className="field-hint">{t("p27WeeklyBriefSchemaNote")}</small>
        <Link href="/verify-receipt" className="text-link">
          /verify-receipt <ArrowUpRight size={13} aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}

/**
 * #9 Public Transparent Campaign Budget & Multi-Creator Split Simulator (/economy)
 * Strictly client-side exact BigInt math, zero DB writes, zero guaranteed earnings.
 */
export function PublicCampaignBudgetSplitSimulator() {
  const { t, locale } = useLocale();
  const [budgetEur, setBudgetEur] = useState("1000");
  const [unitCostEur, setUnitCostEur] = useState("2.50");
  const [expectedValidations, setExpectedValidations] = useState("300");
  const [marginPct, setMarginPct] = useState(20);
  const [creatorsCount, setCreatorsCount] = useState("5");

  const result = useMemo(() => {
    const parseMinor = (raw: string, fallbackMinor: bigint) => {
      const n = Number(raw.replace(",", "."));
      if (!Number.isFinite(n) || n <= 0) return fallbackMinor;
      return BigInt(Math.max(1, Math.min(100_000_000, Math.round(n * 100))));
    };
    const budgetMinor = parseMinor(budgetEur, 100_000n);
    const unitMinor = parseMinor(unitCostEur, 250n);
    const validations = Math.max(
      0,
      Math.min(1_000_000, Math.trunc(Number(expectedValidations) || 0)),
    );
    const creators = Math.max(1, Math.min(1000, Math.trunc(Number(creatorsCount) || 1)));

    return simulateCampaignBudgetSplit({
      budgetEurMinor: budgetMinor,
      unitPayoutMinor: unitMinor,
      expectedValidations: validations,
      marginGovernorBps: marginPct * 100,
      participatingCreators: creators,
    });
  }, [budgetEur, unitCostEur, expectedValidations, marginPct, creatorsCount]);

  return (
    <section
      className="wrap"
      id="budget-split-simulator"
      style={{ marginBottom: 28 }}
      data-testid="p27-budget-split-simulator"
    >
      <div className="panel">
        <div className="panel-header" style={{ marginBottom: 14 }}>
          <div>
            <Eyebrow>{t("p27BudgetSimEyebrow")}</Eyebrow>
            <h2 style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              <Calculator size={18} className="accent-icon" aria-hidden="true" />
              <span>{t("p27BudgetSimTitle")}</span>
            </h2>
            <p className="muted-copy" style={{ marginTop: 6 }}>
              {t("p27BudgetSimSubtitle")}
            </p>
          </div>
          <span className="pill-tag report-status-active">{t("p27BudgetSimZeroWriteBadge")}</span>
        </div>

        <div className="p27-budget-sim-grid">
          <label className="field">
            <span>{t("p27BudgetSimBudgetLabel")}</span>
            <input
              type="number"
              min={1}
              max={1000000}
              step="10"
              value={budgetEur}
              onChange={(e) => setBudgetEur(e.target.value)}
              data-testid="p27-sim-budget-input"
            />
          </label>
          <label className="field">
            <span>{t("p27BudgetSimUnitCostLabel")}</span>
            <input
              type="number"
              min={0.05}
              max={1000}
              step="0.10"
              value={unitCostEur}
              onChange={(e) => setUnitCostEur(e.target.value)}
              data-testid="p27-sim-unit-input"
            />
          </label>
          <label className="field">
            <span>{t("p27BudgetSimValidationsLabel")}</span>
            <input
              type="number"
              min={0}
              max={1000000}
              step="10"
              value={expectedValidations}
              onChange={(e) => setExpectedValidations(e.target.value)}
              data-testid="p27-sim-validations-input"
            />
          </label>
          <label className="field">
            <span>
              {t("p27BudgetSimMarginLabel")}: <strong>{marginPct}%</strong>
            </span>
            <input
              type="range"
              min={0}
              max={50}
              step={1}
              value={marginPct}
              onChange={(e) => setMarginPct(Number(e.target.value))}
              data-testid="p27-sim-margin-slider"
            />
          </label>
          <label className="field">
            <span>{t("p27BudgetSimCreatorsLabel")}</span>
            <input
              type="number"
              min={1}
              max={1000}
              step="1"
              value={creatorsCount}
              onChange={(e) => setCreatorsCount(e.target.value)}
              data-testid="p27-sim-creators-input"
            />
          </label>
        </div>

        <div className="p27-budget-sim-results">
          <div className="estimator-kpi">
            <span>{t("p27BudgetSimResEscrow")}</span>
            <strong data-testid="p27-sim-out-escrow">
              {minorMoney(result.escrowedBudgetMinor, locale)}
            </strong>
            <small>
              {t("p27BudgetSimResMaxVal")}: {result.maxFundedValidations.toLocaleString(locale)}
            </small>
          </div>
          <div className="estimator-kpi">
            <span>{t("p27BudgetSimResGrossSpent")}</span>
            <strong data-testid="p27-sim-out-spent">
              {minorMoney(result.grossSpentMinor, locale)}
            </strong>
            <small>
              {result.simulatedValidations.toLocaleString(locale)} · {result.utilizationPct}%
            </small>
          </div>
          <div className="estimator-kpi">
            <span>{t("p27BudgetSimResCreatorPool")}</span>
            <strong data-testid="p27-sim-out-creator-pool">
              {minorMoney(result.creatorPoolMinor, locale)}
            </strong>
            <small>
              {t("p27BudgetSimResPerCreator")}:{" "}
              <span data-testid="p27-sim-out-per-creator">
                {minorMoney(result.perCreatorIndicativeMinor, locale)}
              </span>
            </small>
          </div>
          <div className="estimator-kpi">
            <span>{t("p27BudgetSimResRefund")}</span>
            <strong data-testid="p27-sim-out-refund">
              {minorMoney(result.unspentRefundMinor, locale)}
            </strong>
            <small>
              {t("p27BudgetSimResMargin")}: {minorMoney(result.platformMarginMinor, locale)}
            </small>
          </div>
        </div>

        <div className="button-row" style={{ justifyContent: "space-between", marginTop: 10 }}>
          <span className="pill-tag report-status-active" data-testid="p27-sim-conservation-badge">
            <CheckCircle2 size={13} aria-hidden="true" />
            <span>{t("p27BudgetSimConservationOk")}</span>
          </span>
          <small className="field-hint">{t("p27BudgetSimZeroGuarantee")}</small>
        </div>
      </div>
    </section>
  );
}
