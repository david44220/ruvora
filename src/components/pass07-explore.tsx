"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  ArrowUpRight,
  Award,
  BadgeCheck,
  Bookmark,
  Check,
  Compass,
  Download,
  Filter,
  Flame,
  FlaskConical,
  Link2,
  Megaphone,
  Scale,
  Search,
  Smartphone,
  Sparkles,
  Trophy,
  Users,
  X,
  Zap,
} from "lucide-react";
import { useLocale } from "@/i18n/provider";
import type { MessageKey } from "@/i18n/messages";
import { api, ruNumber } from "@/lib/api";
import { serializeDirectoryQuery } from "@/lib/pass17";
import { buildExploreCompareCsv } from "@/lib/pass19";
import type { ExploreMarketplaceData } from "@/server/explore";
import { AvatarBadge, Empty, Eyebrow, Footer, Notice, Orb, PublicNav } from "./ui";
import { ReachBudgetEstimator } from "./pass14-workspace";
import { WhatIfBudgetScenariosCard } from "./pass16-clarity";
import { IndicativeCurrencySelector } from "./pass22-security-merkle-ux";
import { FloatingBackToTopButton } from "./pass24-clarity-chrome";
import { FilterResetChip } from "./pass25-clarity-ux";
import { PublicAmbientStage } from "./pass28-public-bento-ux";
import { VerifiedBrandSeal } from "./pass29-pricing-and-public-ux";
import { formatIndicativeCurrencyFromEurMinor, type DisplayCurrencyCode } from "@/lib/pass22";
import { useToast } from "./toast";

const PLATFORMS = ["Instagram", "TikTok", "YouTube", "Twitch", "X", "Discord"] as const;
const OBJECTIVES = ["CLICK", "QUALIFIED_VIEW", "CONVERSION", "SPONSORED_MISSION"] as const;

export function ExploreMarketplace({
  initialData,
  initialSignedIn = false,
  initialFilters,
  initialCompareIds = [],
}: {
  initialData: ExploreMarketplaceData;
  initialSignedIn?: boolean;
  initialFilters?: { q?: string; objective?: string; platform?: string; country?: string };
  initialCompareIds?: string[];
}) {
  const { t, locale } = useLocale();
  const { showToast } = useToast();
  const [quickFilter, setQuickFilter] = useState<"all" | "smart" | "brief">("all");
  const [data, setData] = useState<ExploreMarketplaceData>(initialData);
  const [tab, setTab] = useState<"campaigns" | "creators">("campaigns");
  const [displayCurrency, setDisplayCurrency] = useState<DisplayCurrencyCode>("EUR");
  const [q, setQ] = useState(initialFilters?.q ?? "");
  const [objective, setObjective] = useState(initialFilters?.objective ?? "");
  const [platform, setPlatform] = useState(initialFilters?.platform ?? "");
  const [country, setCountry] = useState(initialFilters?.country ?? "");
  const [loading, setLoading] = useState(false);

  // Pass 09 + Pass 19: Saved offers watchlist (when signed in) + URL-synced Side-by-Side Offer Comparator (up to 3)
  const [savedIds, setSavedIds] = useState<string[] | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>(initialCompareIds);
  const [exploreNotice, setExploreNotice] = useState<string | null>(null);

  function syncExploreUrl(next: {
    q: string;
    objective: string;
    platform: string;
    country: string;
    compare?: string[];
  }) {
    if (typeof window === "undefined") return;
    const qs = serializeDirectoryQuery({
      q: next.q,
      objective: next.objective,
      platform: next.platform,
      country: next.country.trim().toUpperCase(),
      compare: (next.compare ?? compareIds).join(","),
    });
    window.history.replaceState(null, "", qs ? `/explore?${qs}` : "/explore");
  }

  async function copySearchLink() {
    if (typeof window === "undefined") return;
    syncExploreUrl({ q, objective, platform, country });
    try {
      await navigator.clipboard.writeText(window.location.href);
      showToast(t("p17DirSearchCopiedToast"), "success");
    } catch {
      showToast(t("p17DirSearchCopiedToast"), "info");
    }
  }

  async function copyCompareLink() {
    if (typeof window === "undefined") return;
    syncExploreUrl({ q, objective, platform, country, compare: compareIds });
    try {
      await navigator.clipboard.writeText(window.location.href);
      showToast(t("p19ExploreCompareCopiedToast"), "success");
    } catch {
      showToast(t("p19ExploreCompareCopiedToast"), "info");
    }
  }

  useEffect(() => {
    if (!initialSignedIn) return;
    let active = true;
    void api<{ savedIds: string[] }>("/saved-campaigns")
      .then((res) => {
        if (active) setSavedIds(res.savedIds);
      })
      .catch(() => {
        if (active) setSavedIds(null);
      });
    return () => {
      active = false;
    };
  }, [initialSignedIn]);

  async function toggleSaved(campaignId: string) {
    try {
      const res = await api<{ saved: boolean }>("/saved-campaigns/toggle", { campaignId });
      setSavedIds((prev) => {
        const cur = prev ?? [];
        return res.saved
          ? [...new Set([...cur, campaignId])]
          : cur.filter((id) => id !== campaignId);
      });
      setExploreNotice(t(res.saved ? "p9SavedToast" : "p9UnsavedToast"));
    } catch {
      // Unauthenticated users won't see the button, ignore errors cleanly.
    }
  }

  function toggleCompare(campaignId: string) {
    setCompareIds((prev) => {
      let next: string[];
      if (prev.includes(campaignId)) {
        next = prev.filter((id) => id !== campaignId);
      } else if (prev.length >= 3) {
        setExploreNotice(t("p9CompareLimitHint"));
        return prev;
      } else {
        next = [...prev, campaignId];
      }
      syncExploreUrl({ q, objective, platform, country, compare: next });
      return next;
    });
  }

  function clearCompare() {
    setCompareIds([]);
    syncExploreUrl({ q, objective, platform, country, compare: [] });
  }

  const comparedCampaigns = useMemo(
    () =>
      compareIds
        .map((id) => data.campaigns.find((c) => c.id === id))
        .filter((c): c is ExploreMarketplaceData["campaigns"][number] => Boolean(c)),
    [compareIds, data.campaigns],
  );

  function exportCompareCsv() {
    if (comparedCampaigns.length === 0) return;
    const csv = buildExploreCompareCsv(comparedCampaigns);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "ruvora-offer-comparison.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  // Pedagogical simulator state
  const [simObjective, setSimObjective] = useState<string>("CONVERSION");
  const [simActions, setSimActions] = useState<number>(25);
  const [simFollowers, setSimFollowers] = useState<number>(350);

  async function applyFilters(e?: FormEvent) {
    if (e) e.preventDefault();
    syncExploreUrl({ q, objective, platform, country });
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      if (q.trim()) sp.set("q", q.trim());
      if (objective) sp.set("objective", objective);
      if (platform) sp.set("platform", platform);
      if (country.trim()) sp.set("country", country.trim().toUpperCase());
      const query = sp.toString();
      const fresh = await api<ExploreMarketplaceData>(`/explore${query ? `?${query}` : ""}`);
      setData(fresh);
    } finally {
      setLoading(false);
    }
  }

  async function resetFilters() {
    setQ("");
    setObjective("");
    setPlatform("");
    setCountry("");
    syncExploreUrl({ q: "", objective: "", platform: "", country: "", compare: compareIds });
    setLoading(true);
    try {
      const fresh = await api<ExploreMarketplaceData>("/explore");
      setData(fresh);
    } finally {
      setLoading(false);
    }
  }

  const simMetrics = useMemo(() => {
    const rate = data.policy.rates[simObjective] ??
      data.policy.rates.CLICK ??
      Object.values(data.policy.rates)[0] ?? {
        creatorRuMicros: "100000",
        userRuMicros: "50000",
        xp: 10,
      };
    const perActionCreatorMicros = BigInt(rate.creatorRuMicros);
    const totalCreatorRuMicros = perActionCreatorMicros * BigInt(simActions);
    const totalXp = rate.xp * simActions;
    const creatorEligible = simFollowers >= data.policy.followerThreshold;
    return {
      totalCreatorRuMicros: totalCreatorRuMicros.toString(),
      totalXp,
      creatorEligible,
    };
  }, [data.policy, simObjective, simActions, simFollowers]);

  return (
    <div className="p28-public-glass-shell">
      <PublicAmbientStage variant="heroBg" />
      <div className="p28-public-glass-content">
        <PublicNav />
        <main id="main" className="explore-page">
          <section className="explore-hero wrap">
            <div className="explore-hero-copy">
              <Eyebrow>{t("p7ExploreEyebrow")}</Eyebrow>
              <h1>{t("p7ExploreTitle")}</h1>
              <p className="section-copy">{t("p7ExploreSubtitle")}</p>
              <div className="button-row" style={{ marginTop: 14 }}>
                <Link href="/deals" className="button button-small button-secondary">
                  {t("p12LandingBrowseDeals")}
                  <ArrowUpRight size={15} />
                </Link>
                {data.development && (
                  <div className="dev-banner">
                    <FlaskConical size={14} />
                    {t("development")}
                  </div>
                )}
              </div>
            </div>
            <div className="explore-hero-orb" aria-hidden="true">
              <Orb size={240} priority sizes="240px" />
            </div>
          </section>

          <section className="wrap explore-controls">
            <form className="panel explore-filter-bar" onSubmit={(e) => void applyFilters(e)}>
              <label className="field">
                <span className="sr-only">{t("p7ExploreSearchPlaceholder")}</span>
                <div className="input-with-icon">
                  <Search size={16} />
                  <input
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder={t("p7ExploreSearchPlaceholder")}
                    maxLength={80}
                  />
                </div>
              </label>
              <label className="field">
                <span className="sr-only">{t("objective")}</span>
                <select value={objective} onChange={(e) => setObjective(e.target.value)}>
                  <option value="">{t("p7ExploreFilterAllObjectives")}</option>
                  {OBJECTIVES.map((obj) => (
                    <option key={obj} value={obj}>
                      {t(`objective${obj}` as MessageKey)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="sr-only">{t("p4AllowedPlatforms")}</span>
                <select value={platform} onChange={(e) => setPlatform(e.target.value)}>
                  <option value="">{t("p7ExploreFilterAllPlatforms")}</option>
                  {PLATFORMS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="sr-only">{t("country")}</span>
                <input
                  value={country}
                  onChange={(e) => setCountry(e.target.value.toUpperCase())}
                  placeholder={t("p7ExploreFilterCountryPlaceholder")}
                  maxLength={2}
                />
              </label>
              <div className="explore-filter-actions">
                <button type="submit" className="button button-small" disabled={loading}>
                  <Filter size={14} />
                  {t("p7ExploreApplyFilters")}
                </button>
                <FilterResetChip
                  count={
                    (q.trim() ? 1 : 0) +
                    (objective ? 1 : 0) +
                    (platform ? 1 : 0) +
                    (country.trim() ? 1 : 0) +
                    (quickFilter !== "all" ? 1 : 0)
                  }
                  onReset={() => {
                    setQuickFilter("all");
                    void resetFilters();
                  }}
                  testId="explore-filter-reset-chip"
                />
                <button
                  type="button"
                  className="button button-small button-secondary"
                  disabled={loading}
                  onClick={() => void resetFilters()}
                >
                  {t("p7ExploreResetFilters")}
                </button>
                <button
                  type="button"
                  className="button button-small button-secondary"
                  onClick={() => void copySearchLink()}
                  data-testid="explore-copy-search-btn"
                >
                  <Link2 size={14} />
                  {t("p17DirCopySearchBtn")}
                </button>
              </div>
            </form>

            <div className="snippet-tabs" role="tablist" style={{ marginTop: 20 }}>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "campaigns"}
                className={`tab-chip ${tab === "campaigns" ? "active" : ""}`}
                onClick={() => setTab("campaigns")}
              >
                <Compass size={14} />
                {t("p7ExploreTabCampaigns")} ({data.campaigns.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "creators"}
                className={`tab-chip ${tab === "creators" ? "active" : ""}`}
                onClick={() => setTab("creators")}
              >
                <Users size={14} />
                {t("p7ExploreTabCreators")} ({data.creators.length})
              </button>
            </div>
            {exploreNotice && (
              <div style={{ marginTop: 12 }}>
                <Notice message={exploreNotice} />
              </div>
            )}
          </section>

          {comparedCampaigns.length > 0 && (
            <section className="wrap" style={{ marginTop: 18 }}>
              <div className="panel offer-comparator-panel" data-testid="explore-offer-comparator">
                <div className="panel-header">
                  <div>
                    <Eyebrow>
                      <Scale size={12} style={{ marginRight: 6 }} />
                      {t("p9CompareBarTitle")} ({comparedCampaigns.length}/3)
                    </Eyebrow>
                    <h2>{t("p9CompareBarTitle")}</h2>
                    <p className="panel-description">{t("p9CompareBarSubtitle")}</p>
                  </div>
                  <div className="button-row">
                    <button
                      type="button"
                      className="button button-small button-secondary"
                      onClick={() => void copyCompareLink()}
                      data-testid="explore-copy-compare-btn"
                    >
                      <Link2 size={14} aria-hidden="true" />
                      {t("p19ExploreCopyCompareBtn")}
                    </button>
                    <button
                      type="button"
                      className="button button-small button-secondary"
                      onClick={exportCompareCsv}
                      data-testid="explore-compare-export-csv"
                    >
                      <Download size={14} aria-hidden="true" />
                      {t("p19ExploreCompareExportCsv")}
                    </button>
                    <button
                      type="button"
                      className="button button-small button-secondary"
                      onClick={clearCompare}
                    >
                      <X size={14} />
                      {t("p9CompareClearBtn")}
                    </button>
                  </div>
                </div>
                <div className="table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th />
                        {comparedCampaigns.map((camp) => (
                          <th key={camp.id}>
                            <Link
                              href={`/offers/${encodeURIComponent(camp.id)}`}
                              className="text-link"
                            >
                              {camp.name}
                            </Link>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td>{t("p9CompareMetricObjective")}</td>
                        {comparedCampaigns.map((camp) => (
                          <td key={camp.id}>{t(`objective${camp.objective}` as MessageKey)}</td>
                        ))}
                      </tr>
                      <tr>
                        <td>{t("p9CompareMetricRate")}</td>
                        {comparedCampaigns.map((camp) => {
                          const rate = data.policy.rates[camp.objective] ?? data.policy.rates.CLICK;
                          return (
                            <td key={camp.id} className="number">
                              {rate
                                ? `+${ruNumber(rate.creatorRuMicros, locale)} ${t("ruUnit")} · +${rate.xp} ${t("xpUnit")}`
                                : "—"}
                            </td>
                          );
                        })}
                      </tr>
                      <tr>
                        <td>{t("p9CompareMetricCapacity")}</td>
                        {comparedCampaigns.map((camp) => (
                          <td key={camp.id} className="number">
                            {camp.budgetRemainingPct}%
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td>{t("p9CompareMetricFollowers")}</td>
                        {comparedCampaigns.map((camp) => (
                          <td key={camp.id} className="number">
                            &ge; {camp.minimumCreatorFollowers.toLocaleString(locale)}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td>{t("p9CompareMetricPlatforms")}</td>
                        {comparedCampaigns.map((camp) => (
                          <td key={camp.id}>
                            {camp.allowedPlatforms.length
                              ? camp.allowedPlatforms.join(", ")
                              : t("p9CompareAllPlatforms")}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td>{t("p9CompareMetricRouting")}</td>
                        {comparedCampaigns.map((camp) => (
                          <td key={camp.id}>
                            {t(camp.hasSmartRouting ? "p9CompareYes" : "p9CompareNo")}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td>{t("p9CompareMetricBrief")}</td>
                        {comparedCampaigns.map((camp) => (
                          <td key={camp.id}>{t(camp.hasBrief ? "p9CompareYes" : "p9CompareNo")}</td>
                        ))}
                      </tr>
                      <tr>
                        <td />
                        {comparedCampaigns.map((camp) => (
                          <td key={camp.id}>
                            <Link
                              href={`/app/promote?campaign=${encodeURIComponent(camp.id)}`}
                              className="button button-small"
                            >
                              {t("p7ExplorePromoteBtn")}
                            </Link>
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>
                <p className="field-hint" style={{ marginTop: 10 }}>
                  {t("p7SimDisclaimer")}
                </p>
              </div>
            </section>
          )}

          <section className="wrap explore-results">
            {tab === "campaigns" ? (
              (() => {
                const visibleCampaigns = data.campaigns.filter((camp) => {
                  if (quickFilter === "smart") return camp.hasSmartRouting;
                  if (quickFilter === "brief") return camp.hasBrief;
                  return true;
                });
                return (
                  <>
                    <div
                      className="p24-quick-pills"
                      style={{ marginBottom: 14 }}
                      data-testid="explore-quick-filter-pills"
                    >
                      <button
                        type="button"
                        className="p24-pill-btn"
                        aria-pressed={quickFilter === "all"}
                        onClick={() => setQuickFilter("all")}
                      >
                        {t("p24QuickFilterAll")}
                      </button>
                      <button
                        type="button"
                        className="p24-pill-btn"
                        aria-pressed={quickFilter === "smart"}
                        onClick={() => setQuickFilter("smart")}
                      >
                        <Smartphone size={12} /> {t("p7ExploreSmartRoutingBadge")}
                      </button>
                      <button
                        type="button"
                        className="p24-pill-btn"
                        aria-pressed={quickFilter === "brief"}
                        onClick={() => setQuickFilter("brief")}
                      >
                        <Sparkles size={12} /> {t("p7ExploreBriefBadge")}
                      </button>
                      <span className="p24-count-chip">
                        {visibleCampaigns.length} {t("p24OfferCountSuffix")}
                      </span>
                    </div>
                    {visibleCampaigns.length === 0 ? (
                      <Empty>{t("p7ExploreNoCampaigns")}</Empty>
                    ) : (
                      <div className="campaign-grid">
                        {visibleCampaigns.map((camp) => {
                          const isSaved = savedIds?.includes(camp.id) ?? false;
                          const isCompared = compareIds.includes(camp.id);
                          return (
                            <article key={camp.id} className="campaign-card explore-card">
                              <div
                                className="profile-badge-row"
                                style={{ justifyContent: "flex-start" }}
                              >
                                {camp.featured && (
                                  <span
                                    className="p28-featured-badge"
                                    data-testid={`p28-explore-featured-${camp.id}`}
                                  >
                                    <Sparkles size={11} aria-hidden="true" />
                                    <span>{t("p28FeaturedBadge")}</span>
                                  </span>
                                )}
                                {camp.verifiedBrand && <VerifiedBrandSeal compact />}
                                <span className="tag">
                                  <Check size={12} />
                                  {t("verified")}
                                </span>
                                <span className="tag">
                                  {t(`objective${camp.objective}` as MessageKey)}
                                </span>
                                {camp.hasSmartRouting && (
                                  <span className="tag tag-verified">
                                    <Smartphone size={12} />
                                    {t("p7ExploreSmartRoutingBadge")}
                                  </span>
                                )}
                                {camp.hasBrief && (
                                  <span className="tag">
                                    <Sparkles size={12} />
                                    {t("p7ExploreBriefBadge")}
                                  </span>
                                )}
                              </div>
                              <h3>{camp.name}</h3>
                              <p className="field-hint" style={{ margin: "0 0 8px" }}>
                                {camp.advertiserName}
                                {camp.allowedCountries.length > 0
                                  ? ` · ${camp.allowedCountries.slice(0, 4).join(", ")}`
                                  : ""}
                              </p>
                              <p className="panel-description">{camp.description}</p>
                              <div className="budget-meter">
                                <div className="budget-meter-label">
                                  <small>{t("p4BudgetRemaining")}</small>
                                  <small className="number">{camp.budgetRemainingPct}%</small>
                                </div>
                                <div className="progress-track">
                                  <span style={{ width: `${camp.budgetRemainingPct}%` }} />
                                </div>
                              </div>
                              <div
                                className="profile-badge-row"
                                style={{ justifyContent: "flex-start" }}
                              >
                                <span className="tag">
                                  {t("p7ExploreMinFollowers")}:{" "}
                                  {camp.minimumCreatorFollowers.toLocaleString(locale)}
                                </span>
                                {camp.allowedPlatforms.slice(0, 3).map((p) => (
                                  <span key={p} className="tag">
                                    {p}
                                  </span>
                                ))}
                              </div>
                              <div className="explore-card-footer">
                                <Link
                                  href={`/app/promote?campaign=${encodeURIComponent(camp.id)}`}
                                  className="button button-small"
                                >
                                  <Megaphone size={14} />
                                  {t("p7ExplorePromoteBtn")}
                                  <ArrowUpRight size={15} />
                                </Link>
                                <Link
                                  href={`/offers/${encodeURIComponent(camp.id)}`}
                                  className="button button-small button-secondary"
                                >
                                  {t("p8OfferViewDetails")}
                                </Link>
                                <button
                                  type="button"
                                  className={`button button-small button-secondary ${isCompared ? "button-saved-active" : ""}`}
                                  aria-pressed={isCompared}
                                  onClick={() => toggleCompare(camp.id)}
                                >
                                  <Scale size={13} />
                                  {t(isCompared ? "p9CompareAddedBtn" : "p9CompareAddBtn")}
                                </button>
                                {savedIds !== null && (
                                  <button
                                    type="button"
                                    className={`button button-small button-secondary ${isSaved ? "button-saved-active" : ""}`}
                                    aria-pressed={isSaved}
                                    onClick={() => void toggleSaved(camp.id)}
                                  >
                                    <Bookmark size={13} />
                                    {t(isSaved ? "p9SavedBtn" : "p9SaveBtn")}
                                  </button>
                                )}
                                {camp.isDemo && (
                                  <small className="field-hint">{t("development")}</small>
                                )}
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    )}
                  </>
                );
              })()
            ) : data.creators.length === 0 ? (
              <Empty>{t("p7ExploreNoCreators")}</Empty>
            ) : (
              <div className="campaign-grid">
                {data.creators.map((creator) => (
                  <article key={creator.handle} className="campaign-card explore-card">
                    <div className="quick-profile-top">
                      <AvatarBadge
                        avatarUrl={creator.avatarUrl}
                        name={creator.displayName}
                        size={44}
                      />
                      <div>
                        <h3>{creator.displayName}</h3>
                        <p className="handle">@{creator.handle}</p>
                      </div>
                    </div>
                    <div className="profile-badge-row" style={{ justifyContent: "flex-start" }}>
                      <span className="tag">{creator.category}</span>
                      {creator.city && <span className="tag">{creator.city}</span>}
                      <span className="tag number">
                        {creator.followers.toLocaleString(locale)} · {t("followers")}
                      </span>
                      {creator.audienceStatus === "VERIFIED" && (
                        <span className="tag tag-verified">
                          <BadgeCheck size={12} />
                          {t("p4AudienceVerifiedBadge")}
                        </span>
                      )}
                    </div>
                    {creator.bio && <p className="panel-description">{creator.bio}</p>}
                    <div className="profile-badge-row" style={{ justifyContent: "flex-start" }}>
                      {creator.socialPlatforms.slice(0, 4).map((p) => (
                        <span key={p} className="tag">
                          {p}
                        </span>
                      ))}
                      {creator.showcaseCount > 0 && (
                        <span className="tag">
                          {creator.showcaseCount} {t("p7ExploreShowcaseCount")}
                        </span>
                      )}
                    </div>
                    <div className="explore-card-footer">
                      <Link
                        href={`/@${encodeURIComponent(creator.handle)}`}
                        className="button button-small button-secondary"
                      >
                        {t("p7ExploreViewShowcase")}
                        <ArrowUpRight size={15} />
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="wrap section-space">
            <div className="panel explore-simulator">
              <div className="panel-header">
                <div>
                  <Eyebrow>{t("p7SimEyebrow")}</Eyebrow>
                  <h2>{t("p7SimTitle")}</h2>
                  <p className="panel-description">{t("p7SimDesc")}</p>
                </div>
                <span className="tag">
                  {t("p7SimRuleVersionLabel")}: {data.policy.ruleVersion}
                </span>
              </div>

              <IndicativeCurrencySelector
                value={displayCurrency}
                onChange={setDisplayCurrency}
                testId="explore-currency-selector"
              />

              <div className="explore-sim-grid">
                <div className="form-stack">
                  <label className="field">
                    {t("p7SimObjectiveLabel")}
                    <select value={simObjective} onChange={(e) => setSimObjective(e.target.value)}>
                      {OBJECTIVES.map((obj) => (
                        <option key={obj} value={obj}>
                          {t(`objective${obj}` as MessageKey)}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="field">
                    <span>
                      {t("p7SimActionsLabel")}: <strong className="number">{simActions}</strong>
                    </span>
                    <input
                      type="range"
                      min={1}
                      max={250}
                      step={1}
                      value={simActions}
                      onChange={(e) => setSimActions(Number(e.target.value))}
                    />
                  </label>

                  <label className="field">
                    <span>
                      {t("p7SimAudienceLabel")}:{" "}
                      <strong className="number">{simFollowers.toLocaleString(locale)}</strong>
                    </span>
                    <input
                      type="range"
                      min={10}
                      max={50000}
                      step={10}
                      value={simFollowers}
                      onChange={(e) => setSimFollowers(Number(e.target.value))}
                    />
                  </label>
                </div>

                <div className="explore-sim-output">
                  <div className="explore-sim-kpi">
                    <span>{t("p7SimEstimatedRu")}</span>
                    <strong className="number">
                      {ruNumber(simMetrics.totalCreatorRuMicros, locale)} {t("ruUnit")}
                    </strong>
                    <small>
                      {t("noCashValue")} · {t("totalBudget")}:{" "}
                      <span data-testid="explore-sim-indicative-budget">
                        {formatIndicativeCurrencyFromEurMinor(
                          BigInt(simActions) * 120n,
                          displayCurrency,
                          locale,
                        )}
                      </span>
                    </small>
                  </div>
                  <div className="explore-sim-kpi">
                    <span>{t("p7SimEstimatedXp")}</span>
                    <strong className="number">
                      <Zap size={16} style={{ display: "inline", verticalAlign: "-2px" }} /> +
                      {simMetrics.totalXp.toLocaleString(locale)} {t("xpUnit")}
                    </strong>
                    <small>
                      {simMetrics.creatorEligible
                        ? `${t("eligible")} (>= ${data.policy.followerThreshold} ${t("followers")})`
                        : t("notEligible")}
                    </small>
                  </div>
                  <Link href="/register" className="button button-small">
                    {t("getLink")}
                    <ArrowUpRight size={15} />
                  </Link>
                </div>
              </div>

              <p className="field-hint" style={{ marginTop: 18 }}>
                {t("p7SimDisclaimer")}
              </p>
            </div>
          </section>

          <section className="wrap section-space">
            <div className="panel explore-leaderboard">
              <div className="panel-header">
                <div>
                  <Eyebrow>
                    <Trophy
                      size={13}
                      style={{ display: "inline", verticalAlign: "-2px", marginRight: 5 }}
                    />
                    XP OPT-IN
                  </Eyebrow>
                  <h2>{t("p8LeaderboardTitle")}</h2>
                  <p className="panel-description">{t("p8LeaderboardSubtitle")}</p>
                </div>
                <span className="tag">{t("noCashValue")}</span>
              </div>

              {!data.leaderboard || data.leaderboard.length === 0 ? (
                <Empty>{t("p8LeaderboardEmpty")}</Empty>
              ) : (
                <div className="leaderboard-list">
                  {data.leaderboard.map((entry) => (
                    <article key={entry.handle} className="leaderboard-row">
                      <div className="leaderboard-rank number">#{entry.rank}</div>
                      <div className="leaderboard-identity">
                        <Link
                          href={`/@${encodeURIComponent(entry.handle)}`}
                          className="leaderboard-name"
                        >
                          <strong>{entry.displayName}</strong>
                          <span className="field-hint">@{entry.handle}</span>
                        </Link>
                        <div className="profile-badge-row" style={{ justifyContent: "flex-start" }}>
                          <span className="tag">{entry.category}</span>
                          {entry.audienceStatus === "VERIFIED" && (
                            <span className="tag tag-verified">
                              <BadgeCheck size={12} /> {t("p4AudienceVerifiedBadge")}
                            </span>
                          )}
                          {entry.streakWeeks > 0 && (
                            <span className="tag">
                              <Flame size={12} /> {entry.streakWeeks} {t("p8StreakWeekUnit")}
                            </span>
                          )}
                          {entry.badges.slice(0, 2).map((b) => (
                            <span key={b.code} className="tag">
                              <Award size={12} /> {t(b.labelKey as MessageKey)}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div className="leaderboard-score number">
                        <strong>
                          {entry.totalXp.toLocaleString(locale)} {t("xpUnit")}
                        </strong>
                        <small className="field-hint">
                          {t("p8LeaderboardLevel")} {entry.level} · {entry.reliabilityTier}
                        </small>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </section>

          <section className="wrap" style={{ marginTop: 28 }}>
            <ReachBudgetEstimator />
            <WhatIfBudgetScenariosCard
              baseBudgetMinor={10_000n}
              unitCostMinor={100n}
              durationDays={14}
            />
          </section>
        </main>
        <FloatingBackToTopButton />
        <Footer />
      </div>
    </div>
  );
}
