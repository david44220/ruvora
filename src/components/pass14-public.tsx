"use client";

import Link from "next/link";
import { useMemo, useRef, useState, type FormEvent } from "react";
import {
  ArrowUpRight,
  Award,
  BadgeCheck,
  BarChart3,
  CheckCircle2,
  Contact,
  Copy,
  Crown,
  FileText,
  Filter,
  Flame,
  FlaskConical,
  Layers3,
  Link2,
  Printer,
  QrCode,
  Scale,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Trophy,
  Users,
} from "lucide-react";
import { useLocale } from "@/i18n/provider";
import type { MessageKey } from "@/i18n/messages";
import { api, minorMoney } from "@/lib/api";
import { encodeQr } from "@/lib/qr";
import {
  computeEventMilestoneProgress,
  type EventLifecycleFilter,
  type EventMilestoneDef,
} from "@/lib/pass14";
import { parseCompareHandlesParam, serializeCompareHandlesParam } from "@/lib/pass16";
import { serializeDirectoryQuery } from "@/lib/pass17";
import type { PublicCreatorsDirectoryData } from "@/server/explore";
import type { PublicCampaignReportData } from "@/server/campaign-reports";
import type { PublicProfileData } from "./public-pages";
import { AvatarBadge, Empty, Eyebrow, Footer, Orb, PublicNav, Status } from "./ui";
import { PublicBrandInquiryBox } from "./pass12-visibility";
import { PublicRateCardSection, PublicSpotlightBanner } from "./pass13-creator";
import { CreatorCompareBarAndModal, type ComparableCreatorItem } from "./pass15-public";
import { ArchivalPrintCartouche, ReadingProgressBar } from "./pass22-a11y-chrome";
import { XpLevelAvatarRing } from "./pass17-visual-ux";
import { PartnershipAvailabilityPill } from "./pass18-clarity-crypto";
import { PitchModeToggle, PublicAmbientStage } from "./pass28-public-bento-ux";
import {
  CreatorProBadge,
  SponsoredCreatorBadge,
  VerifiedBrandSeal,
} from "./pass29-pricing-and-public-ux";
import {
  CreatorBookingCalendarPublicCard,
  MediaKitConfidentialPinGate,
} from "./pass30-glass-drawers-dock-depth";
import { useToast } from "./toast";

function toComparableCreator(
  c: PublicCreatorsDirectoryData["creators"][number],
): ComparableCreatorItem {
  return {
    handle: c.handle,
    displayName: c.displayName,
    avatarUrl: c.avatarUrl,
    category: c.category,
    country: c.country,
    followers: c.followers,
    audienceStatus: c.audienceStatus,
    platforms: c.socialPlatforms,
    brandInquiriesEnabled: c.brandInquiriesEnabled,
    serviceOffers: c.serviceOffersPreview.map((o) => ({
      title: o.title,
      priceLabel: o.indicativePriceLabel,
    })),
  };
}

export interface CreatorsDirectoryInitialFilters {
  q?: string;
  category?: string;
  country?: string;
  platform?: string;
  availability?: string;
  verified?: boolean;
  openToBrands?: boolean;
  hasRateCard?: boolean;
  pro?: boolean;
  store?: boolean;
  sponsored?: boolean;
  sort?: "trust" | "followers" | "recent";
}

/**
 * Public SEO Verified Creators Directory (/creators).
 */
export function PublicCreatorsDirectory({
  initial,
  initialCompare,
  initialFilters,
}: {
  initial: PublicCreatorsDirectoryData;
  initialCompare?: string;
  initialFilters?: CreatorsDirectoryInitialFilters;
}) {
  const { t, locale } = useLocale();
  const { showToast } = useToast();
  const [data, setData] = useState<PublicCreatorsDirectoryData>(initial);
  const [q, setQ] = useState(initialFilters?.q ?? "");
  const [category, setCategory] = useState(initialFilters?.category ?? "");
  const [country, setCountry] = useState(initialFilters?.country ?? "");
  const [platform, setPlatform] = useState(initialFilters?.platform ?? "");
  const [availability, setAvailability] = useState(initialFilters?.availability ?? "");
  const [verified, setVerified] = useState(Boolean(initialFilters?.verified));
  const [openToBrands, setOpenToBrands] = useState(Boolean(initialFilters?.openToBrands));
  const [hasRateCard, setHasRateCard] = useState(Boolean(initialFilters?.hasRateCard));
  const [proOnly, setProOnly] = useState(Boolean(initialFilters?.pro));
  const [storeOnly, setStoreOnly] = useState(Boolean(initialFilters?.store));
  const [sponsoredOnly, setSponsoredOnly] = useState(Boolean(initialFilters?.sponsored));
  const [sort, setSort] = useState<"trust" | "followers" | "recent">(
    initialFilters?.sort ?? "trust",
  );
  const [loading, setLoading] = useState(false);
  const [compareItems, setCompareItems] = useState<ComparableCreatorItem[]>(() => {
    const handles = parseCompareHandlesParam(initialCompare);
    if (!handles.length) return [];
    return handles
      .map((h) => initial.creators.find((c) => c.handle.toLowerCase() === h))
      .filter((c): c is PublicCreatorsDirectoryData["creators"][number] => Boolean(c))
      .map(toComparableCreator);
  });

  function syncCreatorsUrl(
    filters: {
      q: string;
      category: string;
      country: string;
      platform: string;
      availability: string;
      verified: boolean;
      openToBrands: boolean;
      hasRateCard: boolean;
      pro: boolean;
      store: boolean;
      sponsored: boolean;
      sort: "trust" | "followers" | "recent";
    },
    items: ComparableCreatorItem[],
  ) {
    if (typeof window === "undefined") return;
    const compareParam = serializeCompareHandlesParam(items.map((i) => i.handle));
    const qs = serializeDirectoryQuery(
      {
        q: filters.q,
        category: filters.category,
        country: filters.country,
        platform: filters.platform,
        availability: filters.availability,
        verified: filters.verified,
        openToBrands: filters.openToBrands,
        hasRateCard: filters.hasRateCard,
        pro: filters.pro,
        store: filters.store,
        sponsored: filters.sponsored,
        sort: filters.sort,
        compare: compareParam || undefined,
      },
      { sort: "trust" },
    );
    window.history.replaceState(null, "", qs ? `/creators?${qs}` : "/creators");
  }

  function syncCompareUrl(items: ComparableCreatorItem[]) {
    syncCreatorsUrl(
      {
        q,
        category,
        country,
        platform,
        availability,
        verified,
        openToBrands,
        hasRateCard,
        pro: proOnly,
        store: storeOnly,
        sponsored: sponsoredOnly,
        sort,
      },
      items,
    );
  }

  async function copySearchLink() {
    if (typeof window === "undefined") return;
    syncCreatorsUrl(
      {
        q,
        category,
        country,
        platform,
        availability,
        verified,
        openToBrands,
        hasRateCard,
        pro: proOnly,
        store: storeOnly,
        sponsored: sponsoredOnly,
        sort,
      },
      compareItems,
    );
    try {
      await navigator.clipboard.writeText(window.location.href);
      showToast(t("p17DirSearchCopiedToast"), "success");
    } catch {
      showToast(t("p17DirSearchCopiedToast"), "info");
    }
  }

  function toggleCompare(c: PublicCreatorsDirectoryData["creators"][number]) {
    if (compareItems.some((p) => p.handle === c.handle)) {
      const next = compareItems.filter((p) => p.handle !== c.handle);
      setCompareItems(next);
      syncCompareUrl(next);
      return;
    }
    if (compareItems.length >= 3) {
      showToast(t("p15CompareLimitReached"), "info");
      return;
    }
    const next = [...compareItems, toComparableCreator(c)];
    setCompareItems(next);
    syncCompareUrl(next);
  }

  async function runQuery(overrides?: {
    q?: string;
    category?: string;
    country?: string;
    platform?: string;
    availability?: string;
    verified?: boolean;
    openToBrands?: boolean;
    hasRateCard?: boolean;
    pro?: boolean;
    store?: boolean;
    sponsored?: boolean;
    sort?: "trust" | "followers" | "recent";
  }) {
    const next = {
      q: overrides?.q ?? q,
      category: overrides?.category ?? category,
      country: overrides?.country ?? country,
      platform: overrides?.platform ?? platform,
      availability: overrides?.availability ?? availability,
      verified: overrides?.verified ?? verified,
      openToBrands: overrides?.openToBrands ?? openToBrands,
      hasRateCard: overrides?.hasRateCard ?? hasRateCard,
      pro: overrides?.pro ?? proOnly,
      store: overrides?.store ?? storeOnly,
      sponsored: overrides?.sponsored ?? sponsoredOnly,
      sort: overrides?.sort ?? sort,
    };
    syncCreatorsUrl(next, compareItems);
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      if (next.q.trim()) sp.set("q", next.q.trim());
      if (next.category) sp.set("category", next.category);
      if (next.country) sp.set("country", next.country);
      if (next.platform) sp.set("platform", next.platform);
      if (next.availability) sp.set("availability", next.availability);
      if (next.verified) sp.set("verified", "1");
      if (next.openToBrands) sp.set("openToBrands", "1");
      if (next.hasRateCard) sp.set("hasRateCard", "1");
      if (next.pro) sp.set("pro", "1");
      if (next.store) sp.set("store", "1");
      if (next.sponsored) sp.set("sponsored", "1");
      if (next.sort !== "trust") sp.set("sort", next.sort);
      const qs = sp.toString();
      const fresh = await api<PublicCreatorsDirectoryData>(`/creators${qs ? `?${qs}` : ""}`);
      setData(fresh);
    } finally {
      setLoading(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void runQuery();
  }

  function resetAll() {
    setQ("");
    setCategory("");
    setCountry("");
    setPlatform("");
    setAvailability("");
    setVerified(false);
    setOpenToBrands(false);
    setHasRateCard(false);
    setProOnly(false);
    setStoreOnly(false);
    setSponsoredOnly(false);
    setSort("trust");
    void runQuery({
      q: "",
      category: "",
      country: "",
      platform: "",
      availability: "",
      verified: false,
      openToBrands: false,
      hasRateCard: false,
      pro: false,
      store: false,
      sponsored: false,
      sort: "trust",
    });
  }

  return (
    <div className="p28-public-glass-shell">
      <PublicAmbientStage variant="heroCard" />
      <div className="p28-public-glass-content">
        <PublicNav />
        <main id="main" className="explore-page creators-dir-page" data-testid="creators-directory">
          <section className="explore-hero wrap">
            <div className="explore-hero-copy">
              <Eyebrow>{t("p14CreatorsEyebrow")}</Eyebrow>
              <h1>{t("p14CreatorsTitle")}</h1>
              <p className="section-copy">{t("p14CreatorsSubtitle")}</p>
              <div className="button-row" style={{ marginTop: 14 }}>
                <Link href="/explore" className="button button-small button-secondary">
                  {t("p7NavExplore")}
                  <ArrowUpRight size={15} />
                </Link>
                <Link href="/deals" className="button button-small button-secondary">
                  {t("p12NavDeals")}
                  <ArrowUpRight size={15} />
                </Link>
                {data.development && (
                  <span className="dev-banner">
                    <FlaskConical size={14} />
                    {t("development")}
                  </span>
                )}
              </div>
            </div>
            <div className="explore-hero-orb" aria-hidden="true">
              <Orb size={240} priority sizes="240px" />
            </div>
          </section>

          <section className="wrap">
            <form className="panel creators-filter-panel" onSubmit={onSubmit}>
              <div className="creators-filter-row">
                <label className="field">
                  <span className="sr-only">{t("p14CreatorsSearchPlaceholder")}</span>
                  <div className="input-with-icon">
                    <Search size={16} />
                    <input
                      value={q}
                      onChange={(e) => setQ(e.target.value)}
                      placeholder={t("p14CreatorsSearchPlaceholder")}
                      maxLength={80}
                      data-testid="creators-search-input"
                    />
                  </div>
                </label>
                <label className="field">
                  <span className="sr-only">{t("category")}</span>
                  <select value={category} onChange={(e) => setCategory(e.target.value)}>
                    <option value="">{t("p14CreatorsFilterAllCategories")}</option>
                    {data.categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span className="sr-only">{t("country")}</span>
                  <select value={country} onChange={(e) => setCountry(e.target.value)}>
                    <option value="">{t("p14CreatorsFilterAllCountries")}</option>
                    {data.countries.map((ctry) => (
                      <option key={ctry} value={ctry}>
                        {ctry}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span className="sr-only">{t("p4AllowedPlatforms")}</span>
                  <select value={platform} onChange={(e) => setPlatform(e.target.value)}>
                    <option value="">{t("p14CreatorsFilterAllPlatforms")}</option>
                    {data.platforms.map((pl) => (
                      <option key={pl} value={pl}>
                        {pl}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span className="sr-only">{t("p18AvailSectionTitle")}</span>
                  <select
                    value={availability}
                    onChange={(e) => {
                      const nextAvail = e.target.value;
                      setAvailability(nextAvail);
                      void runQuery({ availability: nextAvail });
                    }}
                    data-testid="creators-filter-availability"
                  >
                    <option value="">{t("p18AvailFilterAll")}</option>
                    <option value="OPEN">{t("p18AvailStatusOPEN")}</option>
                    <option value="LIMITED">{t("p18AvailStatusLIMITED")}</option>
                    <option value="BOOKED">{t("p18AvailStatusBOOKED")}</option>
                  </select>
                </label>
                <label className="field">
                  <span className="sr-only">{t("p14OppSortLabel")}</span>
                  <select
                    value={sort}
                    onChange={(e) => {
                      const nextSort = e.target.value as "trust" | "followers" | "recent";
                      setSort(nextSort);
                      void runQuery({ sort: nextSort });
                    }}
                  >
                    <option value="trust">{t("p14CreatorsSortTrust")}</option>
                    <option value="followers">{t("p14CreatorsSortFollowers")}</option>
                    <option value="recent">{t("p14CreatorsSortRecent")}</option>
                  </select>
                </label>
              </div>

              <div className="creators-toggle-row">
                <div className="creators-toggle-pills">
                  <button
                    type="button"
                    className={`pill-btn ${verified ? "is-active" : ""}`}
                    onClick={() => {
                      const next = !verified;
                      setVerified(next);
                      void runQuery({ verified: next });
                    }}
                    data-testid="creators-filter-verified"
                  >
                    <BadgeCheck size={14} />
                    {t("p14CreatorsFilterVerifiedOnly")}
                  </button>
                  <button
                    type="button"
                    className={`pill-btn ${openToBrands ? "is-active" : ""}`}
                    onClick={() => {
                      const next = !openToBrands;
                      setOpenToBrands(next);
                      void runQuery({ openToBrands: next });
                    }}
                    data-testid="creators-filter-open-brands"
                  >
                    <Sparkles size={14} />
                    {t("p14CreatorsFilterOpenToBrands")}
                  </button>
                  <button
                    type="button"
                    className={`pill-btn ${hasRateCard ? "is-active" : ""}`}
                    onClick={() => {
                      const next = !hasRateCard;
                      setHasRateCard(next);
                      void runQuery({ hasRateCard: next });
                    }}
                    data-testid="creators-filter-rate-card"
                  >
                    <FileText size={14} />
                    {t("p14CreatorsFilterHasRateCard")}
                  </button>
                  <button
                    type="button"
                    className={`pill-btn ${proOnly ? "is-active" : ""}`}
                    onClick={() => {
                      const next = !proOnly;
                      setProOnly(next);
                      void runQuery({ pro: next });
                    }}
                    data-testid="creators-filter-pro"
                  >
                    <Crown size={14} />
                    {t("p29CreatorsFilterPro")}
                  </button>
                  <button
                    type="button"
                    className={`pill-btn ${storeOnly ? "is-active" : ""}`}
                    onClick={() => {
                      const next = !storeOnly;
                      setStoreOnly(next);
                      void runQuery({ store: next });
                    }}
                    data-testid="creators-filter-store"
                  >
                    <ShoppingBag size={14} />
                    {t("p29CreatorsFilterStore")}
                  </button>
                  <button
                    type="button"
                    className={`pill-btn ${sponsoredOnly ? "is-active" : ""}`}
                    onClick={() => {
                      const next = !sponsoredOnly;
                      setSponsoredOnly(next);
                      void runQuery({ sponsored: next });
                    }}
                    data-testid="creators-filter-sponsored"
                  >
                    <Sparkles size={14} />
                    {t("p29CreatorsFilterSponsored")}
                  </button>
                </div>
                <div className="button-row">
                  <button type="submit" className="button button-small" disabled={loading}>
                    <Filter size={14} />
                    {t("p7ExploreApplyFilters")}
                  </button>
                  <button
                    type="button"
                    className="button button-small button-secondary"
                    disabled={loading}
                    onClick={resetAll}
                  >
                    {t("p7ExploreResetFilters")}
                  </button>
                  <button
                    type="button"
                    className="button button-small button-secondary"
                    onClick={() => void copySearchLink()}
                    data-testid="creators-copy-search-btn"
                  >
                    <Link2 size={14} />
                    {t("p17DirCopySearchBtn")}
                  </button>
                </div>
              </div>
            </form>

            <p className="field-hint" style={{ margin: "16px 0 12px" }}>
              <strong>{data.totalMatching}</strong> {t("p14CreatorsCountLabel")}
            </p>

            {data.creators.length === 0 ? (
              <Empty>{t("p14CreatorsEmpty")}</Empty>
            ) : (
              <div className="creators-dir-grid">
                {data.creators.map((c) => (
                  <article
                    key={c.handle}
                    className="panel creator-dir-card"
                    data-testid={`creator-card-${c.handle}`}
                  >
                    <div className="creator-dir-head">
                      <AvatarBadge avatarUrl={c.avatarUrl} name={c.displayName} size={52} />
                      <div className="creator-dir-identity">
                        <h3>{c.displayName}</h3>
                        <span className="handle">@{c.handle}</span>
                        <div className="profile-badge-row" style={{ justifyContent: "flex-start" }}>
                          {c.isSponsored && <SponsoredCreatorBadge />}
                          {c.creatorPro && <CreatorProBadge />}
                          <span className="tag">{c.category}</span>
                          {c.country && <span className="tag">{c.country}</span>}
                          {c.audienceStatus === "VERIFIED" && (
                            <span className="tag tag-verified">
                              <BadgeCheck size={12} />
                              {t("p4AudienceVerifiedBadge")}
                            </span>
                          )}
                          {(c.storeProductsCount ?? 0) > 0 && (
                            <span className="tag">
                              <ShoppingBag size={12} />
                              {c.storeProductsCount}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    {c.bio && <p className="creator-dir-bio">{c.bio}</p>}
                    <div className="creator-dir-metrics">
                      <span>
                        <Users size={14} />
                        <strong>{c.followers.toLocaleString(locale)}</strong> {t("followers")}
                      </span>
                      {c.brandInquiriesEnabled && (
                        <>
                          <span className="tag tag-verified">{t("p14CreatorsOpenBrandsTag")}</span>
                          <PartnershipAvailabilityPill
                            availability={c.partnershipAvailability}
                            compact
                          />
                        </>
                      )}
                      {c.serviceOffersCount > 0 && (
                        <span className="tag">
                          {c.serviceOffersCount} {t("p14CreatorsRateCardTag")}
                        </span>
                      )}
                    </div>
                    {c.socialPlatforms.length > 0 && (
                      <div className="profile-badge-row" style={{ justifyContent: "flex-start" }}>
                        {c.socialPlatforms.slice(0, 5).map((pl) => (
                          <span key={pl} className="pill-tag">
                            {pl}
                          </span>
                        ))}
                      </div>
                    )}
                    {c.serviceOffersPreview.length > 0 && (
                      <div className="creator-dir-offers">
                        {c.serviceOffersPreview.map((offer, idx) => (
                          <div key={idx} className="creator-dir-offer-pill">
                            <span>{offer.title}</span>
                            <strong>{offer.indicativePriceLabel}</strong>
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="button-row creator-dir-actions">
                      <Link
                        href={`/@${encodeURIComponent(c.handle)}`}
                        className="button button-small"
                      >
                        {t("p14CreatorsOpenProfile")}
                        <ArrowUpRight size={14} />
                      </Link>
                      <Link
                        href={`/media-kit/${encodeURIComponent(c.handle)}`}
                        className="button button-small button-secondary"
                        data-testid={`open-mediakit-${c.handle}`}
                      >
                        <FileText size={14} />
                        {t("p14CreatorsOpenMediaKit")}
                      </Link>
                      <button
                        type="button"
                        className={`pill-btn ${compareItems.some((item) => item.handle === c.handle) ? "is-active" : ""}`}
                        onClick={() => toggleCompare(c)}
                        data-testid={`compare-creator-${c.handle}`}
                      >
                        <Scale size={13} />
                        {compareItems.some((item) => item.handle === c.handle)
                          ? t("p15CompareAdded")
                          : t("p15CompareAdd")}
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
          <CreatorCompareBarAndModal
            selected={compareItems}
            onRemove={(h) => {
              const next = compareItems.filter((item) => item.handle !== h);
              setCompareItems(next);
              syncCompareUrl(next);
            }}
            onClear={() => {
              setCompareItems([]);
              syncCompareUrl([]);
            }}
          />
        </main>
        <Footer />
      </div>
    </div>
  );
}

/**
 * Public Interactive Web Media Kit (/media-kit/[handle]).
 * Printable, mobile-friendly brand presentation page with QR code, Rate Card & inline Brand Inquiry.
 */
export function PublicWebMediaKit({
  data,
  canonicalProfileUrl,
  mediaKitUrl,
  accessToken,
}: {
  data: PublicProfileData;
  canonicalProfileUrl: string;
  mediaKitUrl: string;
  accessToken?: string;
}) {
  const { t, locale } = useLocale();
  const { showToast } = useToast();
  const p = data.profile;
  const isVerified = p.audienceStatus === "VERIFIED";
  const inquiryRef = useRef<HTMLDivElement | null>(null);
  const [inquiryPrefill, setInquiryPrefill] = useState<{
    network: string;
    message: string;
    nonce: number;
  } | null>(null);
  const qr = useMemo(() => encodeQr(canonicalProfileUrl), [canonicalProfileUrl]);

  async function copyKitUrl() {
    try {
      await navigator.clipboard.writeText(mediaKitUrl);
      showToast(t("p14MediaKitLinkCopied"), "success");
    } catch {
      showToast(t("p14MediaKitLinkCopied"), "info");
    }
  }

  return (
    <div data-wl-theme={p.mediaKitTheme || "obsidian_gold"}>
      <ReadingProgressBar />
      <div className="no-print">
        <PublicNav />
      </div>
      <main id="main" className="public-page web-mediakit-page" data-testid="web-mediakit-page">
        <article className="wrap web-mediakit-shell mediakit-shell">
          <ArchivalPrintCartouche documentTitle={`${p.displayName} (@${p.handle}) · Media Kit`} />
          <header className="panel web-mediakit-hero">
            <div className="web-mediakit-identity">
              <XpLevelAvatarRing avatarUrl={p.avatarUrl} name={p.displayName} xp={p.xp} size={84} />
              <div>
                <Eyebrow>{t("p14MediaKitEyebrow")}</Eyebrow>
                <h1>{p.displayName}</h1>
                <p className="handle">
                  @{p.handle} · {p.category}
                  {p.city ? ` · ${p.city}` : ""}
                </p>
                {p.bio && <p className="profile-bio">{p.bio}</p>}
                <div className="profile-badge-row" style={{ justifyContent: "flex-start" }}>
                  {p.creatorPro && <CreatorProBadge />}
                  {isVerified && (
                    <span className="tag tag-verified">
                      <BadgeCheck size={13} />
                      {t("p4AudienceVerifiedBadge")}
                      {p.audienceVerifiedPlatform ? ` · ${p.audienceVerifiedPlatform}` : ""}
                    </span>
                  )}
                  <span className="tag">
                    <Users size={13} />
                    {p.followers.toLocaleString(locale)} {t("followers")}
                  </span>
                  {typeof p.streakWeeks === "number" && p.streakWeeks > 0 && (
                    <span className="tag">
                      <Flame size={13} />
                      {p.streakWeeks} {t("p8StreakWeekUnit")}
                    </span>
                  )}
                  {p.brandInquiriesEnabled && (
                    <PartnershipAvailabilityPill
                      availability={p.partnershipAvailability}
                      showNote
                    />
                  )}
                </div>
              </div>
            </div>

            <div className="web-mediakit-actions no-print">
              <PitchModeToggle />
              <a
                href={`/api/media-kit/${encodeURIComponent(p.handle)}`}
                className="button button-small"
                download
                data-testid="mediakit-pdf-download"
              >
                <FileText size={14} />
                {t("p14MediaKitDownloadPdf")}
              </a>
              <a
                href={`/api/public/profiles/${encodeURIComponent(p.handle)}/vcard`}
                className="button button-small button-secondary"
                download
                title={t("p16VcardHint")}
                data-testid="mediakit-vcard-btn"
              >
                <Contact size={14} />
                {t("p16VcardDownloadBtn")}
              </a>
              <button
                type="button"
                className="button button-small button-secondary"
                onClick={() => window.print()}
                data-testid="mediakit-print-btn"
              >
                <Printer size={14} />
                {t("p14MediaKitPrintBtn")}
              </button>
              <button
                type="button"
                className="button button-small button-secondary"
                onClick={() => void copyKitUrl()}
              >
                <Copy size={14} />
                {t("p14MediaKitCopyLink")}
              </button>
              <Link
                href={`/@${encodeURIComponent(p.handle)}`}
                className="button button-small button-secondary"
              >
                {t("p14CreatorsOpenProfile")}
                <ArrowUpRight size={14} />
              </Link>
            </div>
          </header>

          <MediaKitConfidentialPinGate handle={p.handle} accessToken={accessToken} />

          {p.spotlightBanner && (
            <div style={{ marginTop: 18 }}>
              <PublicSpotlightBanner banner={p.spotlightBanner} />
            </div>
          )}

          <div className="web-mediakit-grid">
            <section className="panel">
              <Eyebrow>{t("p14MediaKitAudienceTitle")}</Eyebrow>
              <h3>{t("p14MediaKitSocialChannelsTitle")}</h3>
              {p.socialLinks.length === 0 ? (
                <Empty>{t("noLinks")}</Empty>
              ) : (
                <div className="mediakit-channels-list">
                  {p.socialLinks.map((s, idx) => (
                    <a
                      key={idx}
                      href={s.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mediakit-channel-row"
                    >
                      <div>
                        <strong>{s.platform}</strong>
                        <small>{s.url.replace(/^https?:\/\//, "").slice(0, 40)}</small>
                      </div>
                      <span className="pill-tag">
                        {s.followers.toLocaleString(locale)} {t("followers")}
                        <ArrowUpRight size={13} />
                      </span>
                    </a>
                  ))}
                </div>
              )}

              {p.badges && p.badges.length > 0 && (
                <div
                  className="profile-badge-row"
                  style={{ justifyContent: "flex-start", marginTop: 16 }}
                >
                  {p.badges.map((badge) => (
                    <span key={badge.code} className="tag">
                      <Award size={12} />
                      {t(badge.labelKey)}
                    </span>
                  ))}
                </div>
              )}
            </section>

            <section className="panel web-mediakit-qr-card">
              <Eyebrow>
                <QrCode size={12} /> {t("linkBrand")}
              </Eyebrow>
              <h3>{t("p14MediaKitQrTitle")}</h3>
              <div className="mediakit-qr-box">
                <svg
                  viewBox={qr.viewBox}
                  role="img"
                  aria-label={`QR @${p.handle}`}
                  width={168}
                  height={168}
                  shapeRendering="crispEdges"
                >
                  <rect width="100%" height="100%" fill="#ffffff" />
                  <path d={qr.svgPath} fill="#11100e" />
                </svg>
              </div>
              <small className="field-hint">{canonicalProfileUrl}</small>
            </section>
          </div>

          {p.serviceOffers && p.serviceOffers.length > 0 && (
            <section className="panel" style={{ marginTop: 20 }}>
              <PublicRateCardSection
                offers={p.serviceOffers}
                onRequestFormat={(offer) => {
                  const msg =
                    locale === "fr"
                      ? `Bonjour ${p.displayName}, nous souhaitons collaborer sur le format « ${offer.title} » (${offer.indicativePriceLabel}, délai ${offer.turnaroundDays}j).`
                      : `Hi ${p.displayName}, we would like to collaborate on your "${offer.title}" format (${offer.indicativePriceLabel}, ${offer.turnaroundDays}d turnaround).`;
                  setInquiryPrefill({ network: offer.platform, message: msg, nonce: Date.now() });
                  inquiryRef.current?.scrollIntoView({ behavior: "smooth" });
                }}
              />
            </section>
          )}

          <div className="no-print">
            <CreatorBookingCalendarPublicCard handle={p.handle} />
          </div>

          {((data.collections && data.collections.length > 0) ||
            (data.showcase && data.showcase.length > 0)) && (
            <section className="panel" style={{ marginTop: 20 }}>
              <Eyebrow>{t("p9CollectionsEyebrow")}</Eyebrow>
              <h3>{t("p14MediaKitPacksTitle")}</h3>
              <div className="mediakit-picks-grid">
                {(data.collections ?? []).map((col) => (
                  <Link key={col.id} href={col.url} className="profile-link">
                    <span>
                      <span className="link-icon">
                        <Layers3 size={17} />
                      </span>
                      <span>
                        <strong>{col.title}</strong>
                        <small style={{ display: "block", opacity: 0.72 }}>
                          {col.itemCount} {t("p9CollectionOffersCount")}
                        </small>
                      </span>
                    </span>
                    <ArrowUpRight size={17} />
                  </Link>
                ))}
                {(data.showcase ?? []).slice(0, 4).map((item) => (
                  <Link key={item.id} href={item.url} className="profile-link">
                    <span>
                      <span className="link-icon">
                        <Sparkles size={17} />
                      </span>
                      <span>
                        <strong>{item.name}</strong>
                        <small style={{ display: "block", opacity: 0.72 }}>
                          {item.collectionName}
                          {item.promoCode ? ` · ${item.promoCode}` : ""}
                        </small>
                      </span>
                    </span>
                    <ArrowUpRight size={17} />
                  </Link>
                ))}
              </div>
            </section>
          )}

          {p.brandInquiriesEnabled !== false && (
            <div ref={inquiryRef} className="no-print" style={{ marginTop: 20 }}>
              <PublicBrandInquiryBox
                handle={p.handle}
                displayName={p.displayName}
                prefill={inquiryPrefill}
              />
            </div>
          )}

          <p className="field-hint" style={{ marginTop: 20, textAlign: "center" }}>
            {t("p14MediaKitDisclaimer")}
          </p>
        </article>
      </main>
      {!p.hideRuvoraFooter && (
        <div className="no-print">
          <Footer />
        </div>
      )}
    </div>
  );
}

/**
 * Public Read-Only Revocable Agency Client Campaign Share Report (/reports/[token]).
 * Zero private PII, zero ledger internal IDs.
 */
export function PublicCampaignShareReportView({
  report,
}: {
  report: PublicCampaignReportData | null;
}) {
  const { t, locale } = useLocale();
  if (!report) {
    return (
      <>
        <PublicNav />
        <main id="main" className="public-page" data-testid="public-report-not-found">
          <div className="error-page">
            <h1>{t("p14PublicReportNotFoundTitle")}</h1>
            <p>{t("p14PublicReportNotFoundDesc")}</p>
            <Link href="/" className="button button-small">
              {t("backHome")}
            </Link>
          </div>
        </main>
        <Footer />
      </>
    );
  }

  const maxDaily = Math.max(1, ...report.daily.map((d) => d.validated));

  return (
    <div data-wl-theme={report.whiteLabel?.theme || "obsidian_gold"}>
      <div className="no-print">
        <PublicNav />
      </div>
      <main id="main" className="public-page public-report-page" data-testid="public-report-page">
        <article className="wrap public-report-shell client-report-shell">
          <header className="panel public-report-header">
            <div>
              {report.whiteLabel?.brandLabel && (
                <div
                  className="p28-whitelabel-banner"
                  style={
                    report.whiteLabel.brandAccentHex
                      ? { borderColor: report.whiteLabel.brandAccentHex }
                      : undefined
                  }
                  data-testid="p28-report-whitelabel"
                >
                  <span>
                    {t("p28WhiteLabelPresentedBy")} {report.whiteLabel.brandLabel}
                  </span>
                </div>
              )}
              <Eyebrow>{t("p14PublicReportEyebrow")}</Eyebrow>
              <h1>{report.label}</h1>
              <p className="panel-description">
                {report.campaign.name} · {report.campaign.advertiserName} ·{" "}
                {t(`objective${report.campaign.objective}` as MessageKey)}
              </p>
              <div className="profile-badge-row" style={{ justifyContent: "flex-start" }}>
                {report.verifiedBrand && <VerifiedBrandSeal compact />}
                <Status value={report.campaign.state} />
                <span className="tag">
                  {new Date(report.campaign.startAt).toLocaleDateString(locale)} –{" "}
                  {new Date(report.campaign.endAt).toLocaleDateString(locale)}
                </span>
                {report.campaign.isDemo && (
                  <span className="tag">
                    <FlaskConical size={12} /> {t("development")}
                  </span>
                )}
              </div>
            </div>
            <div
              style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}
              className="no-print"
            >
              <PitchModeToggle />
              <button
                type="button"
                className="button button-small button-secondary no-print"
                onClick={() => window.print()}
                data-testid="public-report-print-btn"
              >
                <Printer size={14} />
                {t("p18ReportPrintBtn")}
              </button>
            </div>
          </header>

          <div className="stats-grid" style={{ marginTop: 20 }}>
            <article className="stat-card">
              <CheckCircle2 />
              <span className="stat-label">{t("p14PublicReportTotalValidated")}</span>
              <strong className="stat-value">
                {report.kpis.validatedActions.toLocaleString(locale)}
              </strong>
            </article>
            <article className="stat-card">
              <BarChart3 />
              <span className="stat-label">{t("p14PublicReportConversions")}</span>
              <strong className="stat-value">
                {report.kpis.conversions.toLocaleString(locale)}
              </strong>
            </article>
            <article className="stat-card">
              <Users />
              <span className="stat-label">{t("p14PublicReportCreatorsActive")}</span>
              <strong className="stat-value">
                {report.kpis.activeCreators.toLocaleString(locale)}
              </strong>
            </article>
            <article className="stat-card">
              <ShieldCheck />
              <span className="stat-label">{t("p14PublicReportTotalPending")}</span>
              <strong className="stat-value">
                {report.kpis.pendingActions.toLocaleString(locale)}
              </strong>
            </article>
          </div>

          {report.budget && (
            <section className="panel" style={{ marginTop: 20 }} data-testid="public-report-budget">
              <div className="section-head-inline">
                <div>
                  <Eyebrow>{t("p13PacingEyebrow")}</Eyebrow>
                  <h3>{t("p14PublicReportBudgetTitle")}</h3>
                </div>
                <span className="pill-tag">{report.budget.utilizationPct}%</span>
              </div>
              <div className="goal-track" style={{ margin: "12px 0" }} aria-hidden="true">
                <div
                  className="goal-fill"
                  style={{ width: `${Math.min(100, Math.max(2, report.budget.utilizationPct))}%` }}
                />
              </div>
              <div className="pacing-metrics">
                <div>
                  <span>{t("totalBudget")}</span>
                  <strong>{minorMoney(report.budget.budgetMinor, locale)}</strong>
                </div>
                <div>
                  <span>{t("p13PacingRemaining")}</span>
                  <strong>{minorMoney(report.budget.remainingMinor, locale)}</strong>
                </div>
                <div>
                  <span>{t("p13PacingDailyBurn")}</span>
                  <strong>{minorMoney(report.budget.dailyBurnMinor, locale)}</strong>
                </div>
              </div>
            </section>
          )}

          <div className="analytics-story-grid" style={{ marginTop: 20 }}>
            <section className="panel">
              <h3>{t("p14PublicReportDailyTitle")}</h3>
              <div className="visits-chart" role="img" aria-label={t("p14PublicReportDailyTitle")}>
                {report.daily.map((day) => (
                  <div
                    key={day.date}
                    className="visits-bar"
                    title={`${day.date}: ${day.validated}`}
                  >
                    <span style={{ height: `${Math.max(4, (day.validated / maxDaily) * 100)}%` }} />
                    <small>{new Date(day.date).getUTCDate()}</small>
                  </div>
                ))}
              </div>
            </section>

            <section className="panel">
              <h3>{t("p14PublicReportTopCreatorsTitle")}</h3>
              {report.topCreators.length === 0 ? (
                <Empty>{t("noRecords")}</Empty>
              ) : (
                <div className="compact-list">
                  {report.topCreators.map((c, idx) => (
                    <div key={`${c.handle || idx}`}>
                      <span>
                        <strong>{c.displayName}</strong>
                        {c.handle ? ` (@${c.handle})` : ""}
                      </span>
                      <strong>
                        {c.validatedActions} {t("p2Validated")}
                      </strong>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          <p className="field-hint" style={{ marginTop: 22, textAlign: "center" }}>
            {t("p14PublicReportDisclaimer")}
          </p>
        </article>
      </main>
      {!report.whiteLabel?.hideRuvoraFooter && (
        <div className="no-print">
          <Footer />
        </div>
      )}
    </div>
  );
}

/**
 * Reusable Events V3 lifecycle filter tabs + live search bar (used on /events and /app/events).
 */
export function EventsFilterStrip({
  filter,
  onFilterChange,
  query,
  onQueryChange,
  counts,
}: {
  filter: EventLifecycleFilter;
  onFilterChange: (next: EventLifecycleFilter) => void;
  query: string;
  onQueryChange: (next: string) => void;
  counts: Record<EventLifecycleFilter, number>;
}) {
  const { t } = useLocale();
  const tabs: { id: EventLifecycleFilter; labelKey: MessageKey }[] = [
    { id: "ALL", labelKey: "p14EventsFilterAll" },
    { id: "ACTIVE", labelKey: "p14EventsFilterActive" },
    { id: "UPCOMING", labelKey: "p14EventsFilterUpcoming" },
    { id: "ENDED", labelKey: "p14EventsFilterEnded" },
  ];
  return (
    <div className="events-filter-strip" data-testid="events-filter-strip">
      <div className="pill-row" role="tablist" aria-label={t("navEvents")}>
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={filter === tab.id}
            className={`pill-btn ${filter === tab.id ? "is-active" : ""}`}
            onClick={() => onFilterChange(tab.id)}
            data-testid={`events-filter-${tab.id.toLowerCase()}`}
          >
            {t(tab.labelKey)} ({counts[tab.id]})
          </button>
        ))}
      </div>
      <div className="input-with-icon events-search-box">
        <Search size={15} />
        <input
          type="search"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder={t("p14EventsSearchPlaceholder")}
          aria-label={t("p14EventsSearchPlaceholder")}
          data-testid="events-search-input"
        />
      </div>
    </div>
  );
}

/**
 * Personal visual Milestone Progress Bar on /events/[slug] (strictly Event Points).
 */
export function EventMilestoneProgressCard({
  points,
  milestones,
}: {
  points: number;
  milestones: readonly EventMilestoneDef[];
}) {
  const { t, locale } = useLocale();
  const progress = computeEventMilestoneProgress(points, milestones);
  if (progress.totalMilestones === 0) return null;

  return (
    <section className="panel event-milestone-progress" data-testid="event-milestone-progress">
      <div className="section-head-inline">
        <div>
          <Eyebrow>{t("p14EventMilestoneEyebrow")}</Eyebrow>
          <h3>
            <Trophy size={16} /> {t("p14EventMilestoneTitle")}
          </h3>
        </div>
        <span className="verified-badge">
          {progress.reachedCount}/{progress.totalMilestones} · {progress.progressPct}%
        </span>
      </div>

      <div className="goal-track" style={{ margin: "12px 0" }} aria-hidden="true">
        <div
          className="goal-fill"
          style={{ width: `${Math.min(100, Math.max(2, progress.progressPct))}%` }}
        />
      </div>

      <p className="field-hint">
        {progress.allCompleted ? (
          <strong>{t("p14EventMilestoneAllDone")}</strong>
        ) : progress.nextMilestone ? (
          <>
            {t("p14EventMilestoneNext")}: <strong>{progress.nextMilestone.title[locale]}</strong> —{" "}
            {progress.pointsToNext} {t("p14EventMilestoneRemaining")}
          </>
        ) : null}
      </p>

      <div className="milestone-steps-row">
        {progress.sortedMilestones.map((m) => (
          <div key={m.points} className={`milestone-step-pill ${m.reached ? "is-reached" : ""}`}>
            <Sparkles size={13} />
            <span>{m.title[locale]}</span>
            <strong>
              {m.points} {t("eventPoints")}
            </strong>
          </div>
        ))}
      </div>
      <small className="field-hint">{t("p14EventMilestoneNote")}</small>
    </section>
  );
}
