"use client";

import Link from "next/link";
import { useState } from "react";
import {
  ArrowUpRight,
  BadgeCheck,
  Calculator,
  Check,
  Crown,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useLocale } from "@/i18n/provider";
import { minorMoney } from "@/lib/api";
import { computeCreatorProRoiBreakEven, type BillingCycle } from "@/lib/pass29";
import { PublicAmbientStage } from "./pass28-public-bento-ux";
import { FloatingContextualDock } from "./pass30-glass-drawers-dock-depth";
import { Eyebrow, Footer, PublicNav } from "./ui";

export interface PublicPricingData {
  currency: "EUR";
  development: boolean;
  annualDiscountPct: number;
  creatorPlans: {
    code: "FREE" | "CREATOR_PRO";
    monthlyFeeMinor: string;
    annualFeeMinor: string;
    commerceFeeBps: number;
    maxStoreProducts: number;
    maxAlertRules: number;
    whiteLabelMediaKit: boolean;
  }[];
  workspacePlans: {
    code: "FREE" | "PRO" | "AGENCY";
    monthlyFeeMinor: string;
    annualFeeMinor: string;
    maxWorkspaceSeats: number;
    maxAlertRules: number;
    maxShortlists: number;
    whiteLabelEnabled: boolean;
  }[];
  addOns: {
    dealEscrowFeeBps: number;
    priorityReviewFeeMinor: string;
    kybVerificationFeeMinor: string;
    featuredPlacementPackages: { durationDays: number; feeMinor: string }[];
    creatorSpotlightPackages: { durationDays: number; feeMinor: string }[];
  };
  availability: {
    featuredSlotsUsed: number;
    featuredSlotsMax: number;
    spotlightSlotsUsed: number;
    spotlightSlotsMax: number;
  };
}

export function VerifiedBrandSeal({ compact = false }: { compact?: boolean }) {
  const { t } = useLocale();
  return (
    <span className="p29-kyb-seal" data-testid="verified-brand-seal" title={t("p29KybBadgeLabel")}>
      <BadgeCheck size={compact ? 12 : 13} aria-hidden="true" />
      <span>{t("p29KybBadgeLabel")}</span>
    </span>
  );
}

export function CreatorProBadge() {
  const { t } = useLocale();
  return (
    <span className="p29-pro-badge" data-testid="creator-pro-badge">
      <Crown size={12} aria-hidden="true" />
      <span>{t("p29CreatorProBadge")}</span>
    </span>
  );
}

export function SponsoredCreatorBadge() {
  const { t } = useLocale();
  return (
    <span className="p29-sponsored-badge" data-testid="sponsored-creator-badge">
      <Sparkles size={12} aria-hidden="true" />
      <span>{t("p29SponsoredCreatorBadge")}</span>
    </span>
  );
}

export function PricingPageScreen({ data }: { data: PublicPricingData }) {
  const { t, locale } = useLocale();
  const [audienceTab, setAudienceTab] = useState<"creators" | "brands">("creators");
  const [billingCycle, setBillingCycle] = useState<BillingCycle>("MONTHLY");
  const [monthlyGrossEur, setMonthlyGrossEur] = useState<number>(1500);

  const safeGrossMinor = BigInt(Math.max(0, Math.min(500_000, Math.round(monthlyGrossEur))) * 100);
  const roi = computeCreatorProRoiBreakEven(safeGrossMinor, billingCycle);

  return (
    <div className="p29-pricing-page" data-testid="pricing-page">
      <PublicAmbientStage variant="heroBg" />
      <PublicNav />
      <main id="main" className="wrap p29-pricing-main">
        <section id="pricing-top" className="p29-pricing-hero">
          <Eyebrow>{t("p29PricingEyebrow")}</Eyebrow>
          <h1 className="page-title" style={{ marginTop: 8 }}>
            {t("p29PricingTitle")}
          </h1>
          <p className="lead" style={{ maxWidth: "68ch", marginTop: 10 }}>
            {t("p29PricingSubtitle")}
          </p>

          <div className="p29-pricing-controls">
            <div className="p29-seg-group" role="tablist" aria-label={t("p29PricingTitle")}>
              <button
                type="button"
                role="tab"
                aria-selected={audienceTab === "creators"}
                className={`p29-seg-btn ${audienceTab === "creators" ? "is-active" : ""}`}
                onClick={() => setAudienceTab("creators")}
                data-testid="pricing-tab-creators"
              >
                {t("p29PricingTabCreators")}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={audienceTab === "brands"}
                className={`p29-seg-btn ${audienceTab === "brands" ? "is-active" : ""}`}
                onClick={() => setAudienceTab("brands")}
                data-testid="pricing-tab-brands"
              >
                {t("p29PricingTabBrands")}
              </button>
            </div>

            <div className="p29-seg-group" role="group" aria-label={t("p29AnnualCycleLabel")}>
              <button
                type="button"
                aria-pressed={billingCycle === "MONTHLY"}
                className={`p29-seg-btn ${billingCycle === "MONTHLY" ? "is-active" : ""}`}
                onClick={() => setBillingCycle("MONTHLY")}
                data-testid="pricing-cycle-monthly"
              >
                {t("p29PricingCycleMonthly")}
              </button>
              <button
                type="button"
                aria-pressed={billingCycle === "ANNUAL"}
                className={`p29-seg-btn ${billingCycle === "ANNUAL" ? "is-active" : ""}`}
                onClick={() => setBillingCycle("ANNUAL")}
                data-testid="pricing-cycle-annual"
              >
                {t("p29PricingCycleAnnual")}
              </button>
            </div>
          </div>
        </section>

        <div className="p29-zero-ru-strip" role="note" data-testid="pricing-zero-ru-strip">
          <ShieldCheck size={18} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
          <span>{t("p29PricingZeroRuStrip")}</span>
        </div>

        {audienceTab === "creators" ? (
          <>
            <section
              id="pricing-plans"
              className="p29-plans-grid"
              data-testid="pricing-creator-plans"
            >
              {data.creatorPlans.map((plan) => {
                const isPro = plan.code === "CREATOR_PRO";
                const feeMinor =
                  billingCycle === "ANNUAL" ? plan.annualFeeMinor : plan.monthlyFeeMinor;
                return (
                  <article
                    key={plan.code}
                    className={`p29-plan-card ${isPro ? "is-featured" : ""}`}
                    data-testid={`pricing-creator-plan-${plan.code.toLowerCase()}`}
                  >
                    <div>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 8,
                        }}
                      >
                        <h2 style={{ margin: 0, fontSize: "1.25rem" }}>
                          {isPro ? t("p29PricingCreatorProName") : t("p29PricingCreatorFreeName")}
                        </h2>
                        {isPro && billingCycle === "ANNUAL" && (
                          <span className="p29-pro-badge">{t("p29PricingAnnualBadge")}</span>
                        )}
                      </div>
                      <p className="muted" style={{ marginTop: 6, fontSize: "0.88rem" }}>
                        {isPro
                          ? t("p29PricingCreatorProTagline")
                          : t("p29PricingCreatorFreeTagline")}
                      </p>
                      <div className="p29-plan-price">
                        <strong>{minorMoney(feeMinor, locale)}</strong>
                        <span className="muted">
                          {BigInt(feeMinor) === 0n
                            ? ""
                            : billingCycle === "ANNUAL"
                              ? t("p29PricingPerYear")
                              : t("p29PricingPerMonth")}
                        </span>
                      </div>
                      <ul className="p29-plan-list">
                        <li>
                          <Check size={15} aria-hidden="true" />
                          <span>
                            {t("p29CreatorProCommissionLabel")}:{" "}
                            <strong>{(plan.commerceFeeBps / 100).toFixed(0)}%</strong> (
                            {((10000 - plan.commerceFeeBps) / 100).toFixed(0)}%{" "}
                            {t("p29PricingCreatorShareLabel")})
                          </span>
                        </li>
                        <li>
                          <Check size={15} aria-hidden="true" />
                          <span>
                            {t("p29CreatorProProductsLimitLabel")}:{" "}
                            <strong>{plan.maxStoreProducts}</strong>
                          </span>
                        </li>
                        <li>
                          <Check size={15} aria-hidden="true" />
                          <span>
                            {t("p29CreatorProAlertsLimitLabel")}:{" "}
                            <strong>{plan.maxAlertRules}</strong>
                          </span>
                        </li>
                        <li>
                          <Check size={15} aria-hidden="true" />
                          <span>
                            {t("p29CreatorProThemeLabel")}:{" "}
                            <strong>
                              {plan.whiteLabelMediaKit
                                ? `${t("p29ThemeObsidianGold")} / ${t("p29ThemeIvoryGallery")} / ${t("p29ThemeNocturneBronze")}`
                                : t("p29ThemeObsidianGold")}
                            </strong>
                          </span>
                        </li>
                      </ul>
                    </div>
                    <div>
                      <Link
                        href="/app/creator"
                        className={`button ${isPro ? "" : "button-secondary"}`}
                        style={{ width: "100%", justifyContent: "center" }}
                      >
                        {t("p29PricingOpenCreatorStudio")}
                        <ArrowUpRight size={15} aria-hidden="true" />
                      </Link>
                    </div>
                  </article>
                );
              })}
            </section>

            <section id="pricing-roi" className="p29-roi-card" data-testid="pricing-roi-calculator">
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Calculator size={18} aria-hidden="true" />
                <h2 style={{ margin: 0, fontSize: "1.12rem" }}>{t("p29PricingRoiTitle")}</h2>
              </div>
              <p className="muted" style={{ marginTop: 6, fontSize: "0.88rem" }}>
                {t("p29PricingRoiSubtitle")}
              </p>

              <div style={{ marginTop: 14, display: "grid", gap: 8, maxWidth: 480 }}>
                <label htmlFor="p29-roi-volume" style={{ fontSize: "0.84rem", fontWeight: 500 }}>
                  {t("p29PricingRoiVolumeLabel")}:{" "}
                  <strong>{minorMoney(safeGrossMinor.toString(), locale)}</strong>
                </label>
                <input
                  id="p29-roi-volume"
                  type="range"
                  min={100}
                  max={10000}
                  step={50}
                  value={monthlyGrossEur}
                  onChange={(e) => setMonthlyGrossEur(Number(e.target.value))}
                  data-testid="pricing-roi-slider"
                />
              </div>

              <div className="p29-roi-kpis">
                <div className="p29-roi-kpi">
                  <span>{t("p29PricingRoiStandardFee")}</span>
                  <strong data-testid="pricing-roi-standard">
                    {minorMoney(roi.standardFeeMinor.toString(), locale)}
                  </strong>
                </div>
                <div className="p29-roi-kpi">
                  <span>{t("p29PricingRoiProTotal")}</span>
                  <strong data-testid="pricing-roi-pro">
                    {minorMoney(roi.totalProCostMinor.toString(), locale)}
                  </strong>
                </div>
                <div className={`p29-roi-kpi ${roi.profitable ? "is-positive" : ""}`}>
                  <span>{t("p29PricingRoiNetDelta")}</span>
                  <strong data-testid="pricing-roi-delta">
                    {roi.netMonthlyDeltaMinor >= 0n ? "+" : ""}
                    {minorMoney(roi.netMonthlyDeltaMinor.toString(), locale)}
                  </strong>
                </div>
                <div className="p29-roi-kpi">
                  <span>{t("p29PricingRoiBreakEven")}</span>
                  <strong data-testid="pricing-roi-breakeven">
                    {minorMoney(roi.breakEvenMonthlyGrossMinor.toString(), locale)}
                  </strong>
                </div>
              </div>

              <p className="muted" style={{ marginTop: 12, fontSize: "0.84rem" }}>
                {roi.profitable ? t("p29PricingRoiProfitable") : t("p29PricingRoiNotYet")}
              </p>
            </section>
          </>
        ) : (
          <section id="pricing-plans" className="p29-plans-grid" data-testid="pricing-brand-plans">
            {data.workspacePlans.map((plan) => {
              const isFeatured = plan.code === "AGENCY" || plan.code === "PRO";
              const feeMinor =
                billingCycle === "ANNUAL" ? plan.annualFeeMinor : plan.monthlyFeeMinor;
              return (
                <article
                  key={plan.code}
                  className={`p29-plan-card ${plan.code === "AGENCY" ? "is-featured" : ""}`}
                  data-testid={`pricing-brand-plan-${plan.code.toLowerCase()}`}
                >
                  <div>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                      }}
                    >
                      <h2 style={{ margin: 0, fontSize: "1.25rem" }}>
                        {plan.code === "AGENCY"
                          ? t("p29PricingBrandAgencyName")
                          : plan.code === "PRO"
                            ? t("p29PricingBrandProName")
                            : t("p29PricingBrandFreeName")}
                      </h2>
                      {isFeatured && billingCycle === "ANNUAL" && (
                        <span className="p29-pro-badge">{t("p29PricingAnnualBadge")}</span>
                      )}
                    </div>
                    <div className="p29-plan-price">
                      <strong>{minorMoney(feeMinor, locale)}</strong>
                      <span className="muted">
                        {BigInt(feeMinor) === 0n
                          ? ""
                          : billingCycle === "ANNUAL"
                            ? t("p29PricingPerYear")
                            : t("p29PricingPerMonth")}
                      </span>
                    </div>
                    <ul className="p29-plan-list">
                      <li>
                        <Check size={15} aria-hidden="true" />
                        <span>
                          {t("p28SaasSeatsLabel")}: <strong>{plan.maxWorkspaceSeats}</strong>
                        </span>
                      </li>
                      <li>
                        <Check size={15} aria-hidden="true" />
                        <span>
                          {t("p28SaasAlertsLabel")}: <strong>{plan.maxAlertRules}</strong>
                        </span>
                      </li>
                      <li>
                        <Check size={15} aria-hidden="true" />
                        <span>
                          {t("p28SaasShortlistsLabel")}: <strong>{plan.maxShortlists}</strong>
                        </span>
                      </li>
                      <li>
                        <Check size={15} aria-hidden="true" />
                        <span>
                          {t("p28SaasWhiteLabelLabel")}:{" "}
                          <strong>
                            {plan.whiteLabelEnabled ? t("p29PricingWhiteLabelAllThemes") : "—"}
                          </strong>
                        </span>
                      </li>
                    </ul>
                  </div>
                  <div>
                    <Link
                      href="/app/advertiser?tab=ops"
                      className={`button ${plan.code === "AGENCY" ? "" : "button-secondary"}`}
                      style={{ width: "100%", justifyContent: "center" }}
                    >
                      {t("p29PricingOpenAdvertiserOps")}
                      <ArrowUpRight size={15} aria-hidden="true" />
                    </Link>
                  </div>
                </article>
              );
            })}
          </section>
        )}

        <section id="pricing-addons" style={{ marginTop: 12 }} data-testid="pricing-addons-section">
          <h2 style={{ fontSize: "1.15rem", marginBottom: 14 }}>{t("p29PricingAddonsTitle")}</h2>
          <div className="p29-addons-grid">
            <div className="p29-addon-item">{t("p29PricingAddonEscrow")}</div>
            <div className="p29-addon-item">
              {t("p29PricingAddonSpotlight")} ({data.availability.spotlightSlotsUsed}/
              {data.availability.spotlightSlotsMax})
            </div>
            <div className="p29-addon-item">
              {t("p29PricingAddonBoost")} ({data.availability.featuredSlotsUsed}/
              {data.availability.featuredSlotsMax})
            </div>
            <div className="p29-addon-item">{t("p29PricingAddonKyb")}</div>
            <div className="p29-addon-item">{t("p29PricingAddonPriority")}</div>
          </div>
        </section>
      </main>
      <FloatingContextualDock
        testId="pricing-floating-dock"
        items={[
          { id: "top", href: "#pricing-top", label: t("floatingDockOverview") },
          { id: "plans", href: "#pricing-plans", label: t("floatingDockCreators") },
          { id: "roi", href: "#pricing-roi", label: t("floatingDockRoi") },
          { id: "addons", href: "#pricing-addons", label: t("floatingDockBrands") },
        ]}
      />
      <Footer />
    </div>
  );
}
