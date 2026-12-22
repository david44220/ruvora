"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import { useLocale } from "@/i18n/provider";
import type { MessageKey } from "@/i18n/messages";
import { ruNumber } from "@/lib/api";
import {
  computeCampaignAbCapacity,
  evaluateOfferEligibilityAndEstimate,
  resolveDisputeTimelineStep,
} from "@/lib/pass19";
import { Eyebrow } from "./ui";

const SIM_PLATFORMS = [
  "YouTube",
  "TikTok",
  "Instagram",
  "X",
  "Twitch",
  "LinkedIn",
  "Newsletter",
  "Blog",
] as const;

const REASON_LABEL_MAP: Record<
  | "FOLLOWERS_TOO_LOW"
  | "FOLLOWERS_TOO_HIGH"
  | "COUNTRY_NOT_ALLOWED"
  | "PLATFORM_NOT_ALLOWED"
  | "VERIFIED_AUDIENCE_REQUIRED",
  MessageKey
> = {
  FOLLOWERS_TOO_LOW: "p19OfferSimReasonFollowersLow",
  FOLLOWERS_TOO_HIGH: "p19OfferSimReasonFollowersHigh",
  COUNTRY_NOT_ALLOWED: "p19OfferSimReasonCountry",
  PLATFORM_NOT_ALLOWED: "p19OfferSimReasonPlatform",
  VERIFIED_AUDIENCE_REQUIRED: "p19OfferSimReasonVerified",
};

/**
 * #8: Interactive Offer Eligibility Checker & Pedagogical RU/XP Estimator on /offers/[id].
 * Strictly non-contractual & 0 EUR / 0 RU — never implies any fixed EUR/RU exchange rate.
 */
export function OfferEligibilityAndEstimatorCard({
  offer,
}: {
  offer: {
    minimumCreatorFollowers: number;
    maximumCreatorFollowers: number | null;
    requireVerifiedAudience: boolean;
    allowedCountries: ReadonlyArray<string>;
    allowedPlatforms: ReadonlyArray<string>;
    policy: { creatorRuMicros: string; xp: number };
  };
}) {
  const { locale, t } = useLocale();
  const [followers, setFollowers] = useState<number>(
    Math.max(1000, offer.minimumCreatorFollowers || 1000),
  );
  const [country, setCountry] = useState<string>(offer.allowedCountries[0] ?? "FR");
  const [platform, setPlatform] = useState<string>(offer.allowedPlatforms[0] ?? "YouTube");
  const [audienceVerified, setAudienceVerified] = useState<boolean>(offer.requireVerifiedAudience);
  const [simulatedActivities, setSimulatedActivities] = useState<number>(10);

  const result = useMemo(
    () =>
      evaluateOfferEligibilityAndEstimate({
        followers,
        country,
        platform,
        audienceVerified,
        simulatedActivities,
        offer: {
          minimumCreatorFollowers: offer.minimumCreatorFollowers,
          maximumCreatorFollowers: offer.maximumCreatorFollowers,
          requireVerifiedAudience: offer.requireVerifiedAudience,
          allowedCountries: offer.allowedCountries,
          allowedPlatforms: offer.allowedPlatforms,
          creatorRuMicros: offer.policy.creatorRuMicros,
          xp: offer.policy.xp,
        },
      }),
    [followers, country, platform, audienceVerified, simulatedActivities, offer],
  );

  return (
    <section
      className="panel p19-offer-sim-card no-print"
      data-testid="offer-eligibility-estimator"
    >
      <div className="panel-header">
        <div>
          <Eyebrow>{t("p19OfferSimEyebrow")}</Eyebrow>
          <h2>
            <Calculator
              size={16}
              aria-hidden="true"
              style={{ display: "inline", verticalAlign: "-2px", marginRight: 6 }}
            />
            {t("p19OfferSimTitle")}
          </h2>
          <p className="panel-description">{t("p19OfferSimSubtitle")}</p>
        </div>
        <span
          className={`tag ${result.eligible ? "tag-verified" : "p19-tag-warn"}`}
          data-testid="offer-eligibility-verdict"
        >
          {result.eligible ? (
            <ShieldCheck size={13} aria-hidden="true" />
          ) : (
            <ShieldAlert size={13} aria-hidden="true" />
          )}
          {t(result.eligible ? "p19OfferSimEligibleOk" : "p19OfferSimEligibleNo")}
        </span>
      </div>

      <div className="p19-offer-sim-inputs">
        <label className="field">
          <span>{t("p19OfferSimFollowersLabel")}</span>
          <input
            type="number"
            min={0}
            max={100000000}
            step={500}
            value={followers}
            onChange={(e) => setFollowers(Math.max(0, Number(e.target.value) || 0))}
            data-testid="offer-sim-followers"
          />
        </label>
        <label className="field">
          <span>{t("p19OfferSimCountryLabel")}</span>
          <input
            type="text"
            maxLength={2}
            value={country}
            onChange={(e) => setCountry(e.target.value.toUpperCase().slice(0, 2))}
            placeholder="FR"
            data-testid="offer-sim-country"
          />
        </label>
        <label className="field">
          <span>{t("p19OfferSimPlatformLabel")}</span>
          <select
            value={platform}
            onChange={(e) => setPlatform(e.target.value)}
            data-testid="offer-sim-platform"
          >
            {SIM_PLATFORMS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>
            {t("p19OfferSimActivitiesLabel")}:{" "}
            <strong className="number">{simulatedActivities}</strong>
          </span>
          <input
            type="range"
            min={1}
            max={200}
            value={simulatedActivities}
            onChange={(e) => setSimulatedActivities(Math.max(1, Number(e.target.value) || 1))}
            data-testid="offer-sim-activities-range"
          />
        </label>
      </div>

      <label className="p19-checkbox-inline">
        <input
          type="checkbox"
          checked={audienceVerified}
          onChange={(e) => setAudienceVerified(e.target.checked)}
          data-testid="offer-sim-verified"
        />
        <span>{t("p19OfferSimVerifiedLabel")}</span>
      </label>

      {result.reasons.length > 0 ? (
        <div className="p19-reason-list" data-testid="offer-sim-reasons">
          {result.reasons.map((code) => (
            <span key={code} className="tag p19-tag-warn">
              <AlertTriangle size={12} aria-hidden="true" />
              {t(REASON_LABEL_MAP[code])}
            </span>
          ))}
        </div>
      ) : null}

      <div className="p19-sim-results-grid">
        <div className="p19-sim-metric-card">
          <span className="field-hint">
            <Sparkles
              size={13}
              aria-hidden="true"
              style={{ display: "inline", verticalAlign: "-2px", marginRight: 4 }}
            />
            {t("p19OfferSimRuLabel")}
          </span>
          <strong className="number p19-sim-metric-val" data-testid="offer-sim-ru-output">
            +{ruNumber(result.simulatedCreatorRuMicros, locale)} {t("ruUnit")}
          </strong>
        </div>
        <div className="p19-sim-metric-card">
          <span className="field-hint">
            <Zap
              size={13}
              aria-hidden="true"
              style={{ display: "inline", verticalAlign: "-2px", marginRight: 4 }}
            />
            {t("p19OfferSimXpLabel")}
          </span>
          <strong className="number p19-sim-metric-val" data-testid="offer-sim-xp-output">
            +{result.simulatedXp.toLocaleString(locale)} {t("xpUnit")}
          </strong>
        </div>
      </div>

      <p className="field-hint" style={{ marginTop: 10 }}>
        {t("p19OfferSimDisclaimer")}
      </p>
    </section>
  );
}

/**
 * #9: Advertiser Pre-Launch Exact BigInt A/B Capacity & Budget Runway Calculator.
 */
export function CampaignAbCapacityCalculatorCard({
  budgetMinorRaw,
  dailyBudgetMinorRaw,
  unitCostMinorRaw,
  hasVariantA,
  hasVariantB,
  weightA,
  weightB,
}: {
  budgetMinorRaw: string;
  dailyBudgetMinorRaw: string;
  unitCostMinorRaw: string;
  hasVariantA: boolean;
  hasVariantB: boolean;
  weightA: string;
  weightB: string;
}) {
  const { locale, t } = useLocale();
  const cap = useMemo(
    () =>
      computeCampaignAbCapacity({
        budgetMinorRaw,
        dailyBudgetMinorRaw,
        unitCostMinorRaw,
        hasVariantA,
        hasVariantB,
        weightARaw: weightA,
        weightBRaw: weightB,
      }),
    [
      budgetMinorRaw,
      dailyBudgetMinorRaw,
      unitCostMinorRaw,
      hasVariantA,
      hasVariantB,
      weightA,
      weightB,
    ],
  );

  if (!cap.valid) return null;

  return (
    <div className="p19-ab-calc-card" data-testid="campaign-ab-capacity-calculator">
      <div className="p19-ab-calc-head">
        <Eyebrow>{t("p19AbCalcEyebrow")}</Eyebrow>
        <strong>{t("p19AbCalcTitle")}</strong>
      </div>
      <div className="p19-ab-calc-grid">
        <div className="p19-ab-metric">
          <span className="field-hint">{t("p19AbCalcTotalMax")}</span>
          <strong className="number" data-testid="ab-calc-total-max">
            {cap.totalMaxActivities.toLocaleString(locale)}
          </strong>
        </div>
        <div className="p19-ab-metric">
          <span className="field-hint">{t("p19AbCalcDailyMax")}</span>
          <strong className="number">{cap.dailyMaxActivities.toLocaleString(locale)}</strong>
        </div>
        <div className="p19-ab-metric">
          <span className="field-hint">{t("p19AbCalcRunwayDays")}</span>
          <strong className="number">
            {cap.estimatedRunwayDays !== null
              ? `${cap.estimatedRunwayDays.toLocaleString(locale)} ${t("p19AbCalcDaysUnit")}`
              : "—"}
          </strong>
        </div>
      </div>

      {cap.abActive ? (
        <div className="p19-ab-split-box" data-testid="ab-calc-split-box">
          <div className="p19-ab-split-row">
            <span className="field-hint">{t("p19AbCalcSplitLabel")}</span>
            <span className="number">
              A ({cap.splitAPct}%):{" "}
              <strong>{cap.variantAMaxActivities.toLocaleString(locale)}</strong> · B (
              {cap.splitBPct}%): <strong>{cap.variantBMaxActivities.toLocaleString(locale)}</strong>
            </span>
          </div>
          <div className="p19-ab-split-bar" aria-hidden="true">
            <span className="p19-ab-split-a" style={{ width: `${cap.splitAPct}%` }} />
            <span className="p19-ab-split-b" style={{ width: `${cap.splitBPct}%` }} />
          </div>
          {cap.lowSampleWarning ? (
            <p className="p19-ab-warn" data-testid="ab-calc-low-sample-warn">
              <AlertTriangle size={13} aria-hidden="true" />
              <span>{t("p19AbCalcLowSampleWarn")}</span>
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/**
 * #13: 3-Step Visual Four-Eyes Dispute Governance Timeline.
 */
export function DisputeFourEyesTimeline({ state }: { state: string }) {
  const { t } = useLocale();
  const step = resolveDisputeTimelineStep(state);
  const steps = [
    { idx: 1, label: t("p19DisputeStep1") },
    { idx: 2, label: t("p19DisputeStep2") },
    { idx: 3, label: t("p19DisputeStep3") },
  ] as const;

  return (
    <div
      className="p19-dispute-timeline"
      role="list"
      aria-label="Four-Eyes dispute progress"
      data-testid="dispute-four-eyes-timeline"
    >
      {steps.map((s) => {
        const done = step >= s.idx;
        const current = step === s.idx;
        return (
          <span
            key={s.idx}
            role="listitem"
            className={`p19-dispute-step ${done ? "is-done" : ""} ${current ? "is-current" : ""}`}
          >
            {done ? <CheckCircle2 size={12} aria-hidden="true" /> : null}
            <span>{s.label}</span>
          </span>
        );
      })}
    </div>
  );
}
