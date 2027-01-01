"use client";

import Link from "next/link";
import { useMemo, useState, type FormEvent } from "react";
import {
  ArrowUpRight,
  BadgeCheck,
  Check,
  CheckCircle2,
  CircleDollarSign,
  Copy,
  Download,
  Eye,
  Filter,
  FlaskConical,
  Layers3,
  Link2,
  Package,
  Scale,
  Search,
  Share2,
  ShieldCheck,
  Sparkles,
  Trophy,
  Users,
  X,
  Zap,
} from "lucide-react";
import { useLocale } from "@/i18n/provider";
import { api, minorMoney } from "@/lib/api";
import { compareCreatorsHighlights, simulatePedagogicalPoolDemo } from "@/lib/pass15";
import { buildCreatorCompareCsv, serializeCompareHandlesParam } from "@/lib/pass16";
import { serializeDirectoryQuery } from "@/lib/pass17";
import type { PublicPacksDirectoryData, PublicTrustMetrics } from "@/server/pass15";
import { AvatarBadge, ButtonLink, Empty, Eyebrow, Footer, Orb, PublicNav } from "./ui";
import { EconomyLifecycleFlowCard } from "./pass16-clarity";
import {
  FourSystemsSeparationExplorerCard,
  OfflineSha256VerifierCard,
} from "./pass18-clarity-crypto";
import { PublicGovernanceChangelogCard } from "./pass21-security-trust-ux";
import { ReadingProgressBar } from "./pass22-a11y-chrome";
import {
  IndicativeCurrencySelector,
  LedgerMerkleCheckpointCard,
} from "./pass22-security-merkle-ux";
import { ProofOfLiabilitiesCard } from "./pass23-security-pol-ux";
import { FloatingBackToTopButton, ZenModeToggle } from "./pass24-clarity-chrome";
import { UnifiedTransparencyBundleButton } from "./pass24-security-audit-ux";
import { PublicCampaignBudgetSplitSimulator } from "./pass27-ambient-gallery-ux";
import { PublicAmbientStage } from "./pass28-public-bento-ux";
import { formatIndicativeCurrencyFromEurMinor, type DisplayCurrencyCode } from "@/lib/pass22";
import { useToast } from "./toast";

// ============================================================================
// 1. Public SEO Trust Center & Economic Transparency Page (/economy)
// ============================================================================

export function PublicEconomyTrustCenter({ metrics }: { metrics: PublicTrustMetrics }) {
  const { t, locale } = useLocale();
  const [poolEur, setPoolEur] = useState("1000");
  const [reservePct, setReservePct] = useState(20);
  const [displayCurrency, setDisplayCurrency] = useState<DisplayCurrencyCode>("EUR");

  const demo = useMemo(() => {
    const parsedEur = Number(poolEur.replace(",", "."));
    const grossMinor = BigInt(
      Math.max(
        100,
        Math.min(100_000_000, Math.round((Number.isFinite(parsedEur) ? parsedEur : 1000) * 100)),
      ),
    );
    return simulatePedagogicalPoolDemo({
      grossPoolMinor: grossMinor,
      reserveBps: reservePct * 100,
      participantWeights: [
        {
          id: locale === "fr" ? "Créatrice A (50 % RU)" : "Creator A (50% RU)",
          ruWeight: 5_000_000n,
        },
        {
          id: locale === "fr" ? "Participant B (33,3 % RU)" : "Participant B (33.3% RU)",
          ruWeight: 3_333_333n,
        },
        {
          id: locale === "fr" ? "Annonceur C (16,7 % RU)" : "Advertiser C (16.7% RU)",
          ruWeight: 1_666_667n,
        },
      ],
    });
  }, [poolEur, reservePct, locale]);

  const faqs = [
    { q: t("p15EconomyFaq1Q"), a: t("p15EconomyFaq1A") },
    { q: t("p15EconomyFaq2Q"), a: t("p15EconomyFaq2A") },
    { q: t("p15EconomyFaq3Q"), a: t("p15EconomyFaq3A") },
  ];

  return (
    <div className="p28-public-glass-shell">
      <PublicAmbientStage variant="heroBg" />
      <div className="p28-public-glass-content">
        <ReadingProgressBar />
        <PublicNav />
        <main id="main" className="public-page economy-page" data-testid="economy-trust-page">
          <section className="wrap explore-hero">
            <div className="explore-hero-copy">
              <Eyebrow>{t("p15EconomyEyebrow")}</Eyebrow>
              <h1>{t("p15EconomyTitle")}</h1>
              <p className="lead">{t("p15EconomySubtitle")}</p>
              <div className="button-row" style={{ marginTop: 18 }}>
                <span
                  className={`pill-tag ${metrics.ledgerBalanced ? "report-status-active" : "report-status-revoked"}`}
                  data-testid="economy-ledger-badge"
                >
                  <ShieldCheck size={14} />
                  {metrics.ledgerBalanced
                    ? t("p15EconomyLedgerBalanced")
                    : t("p15EconomyLedgerUnbalanced")}
                </span>
                {metrics.isDevelopment && (
                  <span className="dev-banner compact">
                    <FlaskConical size={14} />
                    {t("development")}
                  </span>
                )}
                <a
                  href="/api/public/economy/solvency-proof?download=1"
                  className="button button-small button-secondary"
                  download
                  data-testid="economy-solvency-proof-btn"
                >
                  <Download size={14} aria-hidden="true" />
                  {t("p20SolvencyProofBtn")}
                </a>
                <ZenModeToggle />
                <Link href="/status" className="text-link">
                  {t("p20StatusNavLabel")} <ArrowUpRight size={14} aria-hidden="true" />
                </Link>
              </div>
              <div style={{ marginTop: 12 }}>
                <UnifiedTransparencyBundleButton />
              </div>
            </div>
            <Orb className="explore-hero-orb" size={210} priority />
          </section>

          {/* Live zero-PII public integrity metrics */}
          <section className="wrap" style={{ marginBottom: 28 }}>
            <div className="panel">
              <div className="panel-header" style={{ marginBottom: 14 }}>
                <h2>{t("p15EconomyLiveTitle")}</h2>
                <span className="tag">
                  {new Date(metrics.checkedAt).toLocaleDateString(
                    locale === "fr" ? "fr-FR" : "en-US",
                  )}
                </span>
              </div>
              <div className="economy-metrics-grid" data-testid="economy-live-metrics">
                <div className="estimator-kpi">
                  <span>
                    <Users size={14} /> {t("p15EconomyMetricCreators")}
                  </span>
                  <strong>{metrics.publicCreatorsCount.toLocaleString(locale)}</strong>
                  <small>
                    {metrics.verifiedCreatorsCount.toLocaleString(locale)}{" "}
                    {t("p15EconomyMetricVerified")}
                  </small>
                </div>
                <div className="estimator-kpi">
                  <span>
                    <CheckCircle2 size={14} /> {t("p15EconomyMetricCampaigns")}
                  </span>
                  <strong>{metrics.reviewedCampaignsCount.toLocaleString(locale)}</strong>
                  <small>
                    {t("p15EconomyMetricEvents")}: {metrics.eventsCount.toLocaleString(locale)}
                  </small>
                </div>
                <div className="estimator-kpi">
                  <span>
                    <Package size={14} /> {t("p15EconomyMetricPacks")}
                  </span>
                  <strong>{metrics.publicPacksCount.toLocaleString(locale)}</strong>
                  <small>/packs</small>
                </div>
                <div className="estimator-kpi">
                  <span>
                    <ShieldCheck size={14} /> {t("p15EconomyMetricLedgerTx")}
                  </span>
                  <strong>{metrics.ledgerTransactionsCount.toLocaleString(locale)}</strong>
                  <small>SUM(entries) = 0</small>
                </div>
              </div>
            </div>
          </section>

          {/* Interactive 4-Step Visual Campaign Lifecycle Flow (Pass 16) */}
          <EconomyLifecycleFlowCard />

          {/* 4 permanently separated value systems */}
          <section className="wrap" style={{ marginBottom: 28 }}>
            <Eyebrow>{t("p15EconomySystemsEyebrow")}</Eyebrow>
            <h2 style={{ marginBottom: 16 }}>{t("p15EconomySystemsTitle")}</h2>
            <div className="economy-systems-grid">
              <article className="panel economy-system-card">
                <CircleDollarSign size={22} className="accent-icon" />
                <h3>{t("p15EconomySysMoneyTitle")}</h3>
                <p className="muted-copy">{t("p15EconomySysMoneyDesc")}</p>
              </article>
              <article className="panel economy-system-card">
                <Layers3 size={22} className="accent-icon" />
                <h3>{t("p15EconomySysRuTitle")}</h3>
                <p className="muted-copy">{t("p15EconomySysRuDesc")}</p>
              </article>
              <article className="panel economy-system-card">
                <Zap size={22} className="accent-icon" />
                <h3>{t("p15EconomySysXpTitle")}</h3>
                <p className="muted-copy">{t("p15EconomySysXpDesc")}</p>
              </article>
              <article className="panel economy-system-card">
                <Trophy size={22} className="accent-icon" />
                <h3>{t("p15EconomySysEventTitle")}</h3>
                <p className="muted-copy">{t("p15EconomySysEventDesc")}</p>
              </article>
            </div>
          </section>

          {/* Interactive Pedagogical Margin Governor & Largest-Remainder Demo */}
          <section className="wrap" style={{ marginBottom: 28 }}>
            <div className="panel" data-testid="economy-pedagogical-simulator">
              <Eyebrow>{t("p15EconomySimEyebrow")}</Eyebrow>
              <h2>{t("p15EconomySimTitle")}</h2>
              <p className="muted-copy" style={{ marginBottom: 16 }}>
                {t("p15EconomySimDesc")}
              </p>
              <IndicativeCurrencySelector
                value={displayCurrency}
                onChange={setDisplayCurrency}
                testId="economy-currency-selector"
              />
              <div className="economy-sim-controls">
                <label className="field">
                  <span>{t("p15EconomySimPoolLabel")}</span>
                  <input
                    type="number"
                    min={1}
                    max={1000000}
                    step="1"
                    value={poolEur}
                    onChange={(e) => setPoolEur(e.target.value)}
                    data-testid="economy-sim-pool-input"
                  />
                </label>
                <label className="field">
                  <span>
                    {t("p15EconomySimReserveLabel")}: <strong>{reservePct}%</strong>
                  </span>
                  <input
                    type="range"
                    min={5}
                    max={50}
                    step={5}
                    value={reservePct}
                    onChange={(e) => setReservePct(Number(e.target.value))}
                    data-testid="economy-sim-reserve-slider"
                  />
                </label>
              </div>

              <div className="reach-estimator-results" style={{ marginBottom: 14 }}>
                <div className="estimator-kpi">
                  <span>{t("p15EconomySimReserveOut")}</span>
                  <strong data-testid="economy-sim-reserve-out">
                    {formatIndicativeCurrencyFromEurMinor(
                      demo.reserveMinor,
                      displayCurrency,
                      locale,
                    )}
                  </strong>
                  {displayCurrency !== "EUR" && (
                    <small>EUR: {minorMoney(demo.reserveMinor, locale)}</small>
                  )}
                </div>
                <div className="estimator-kpi">
                  <span>{t("p15EconomySimDistributable")}</span>
                  <strong data-testid="economy-sim-distributable-out">
                    {formatIndicativeCurrencyFromEurMinor(
                      demo.distributableMinor,
                      displayCurrency,
                      locale,
                    )}
                  </strong>
                  {displayCurrency !== "EUR" && (
                    <small>EUR: {minorMoney(demo.distributableMinor, locale)}</small>
                  )}
                </div>
              </div>

              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>{t("p15EconomySimParticipant")}</th>
                      <th className="number">{t("p15EconomySimExactShare")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {demo.allocations.map((row) => (
                      <tr key={row.id}>
                        <td>{row.id}</td>
                        <td className="number">
                          <strong>
                            {formatIndicativeCurrencyFromEurMinor(
                              row.shareMinor,
                              displayCurrency,
                              locale,
                            )}
                          </strong>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="field-hint" style={{ marginTop: 10 }}>
                <Check size={13} style={{ display: "inline", verticalAlign: "middle" }} />{" "}
                {t("p15EconomySimZeroDust")} ({minorMoney(demo.sumAllocatedMinor, locale)} /{" "}
                {minorMoney(demo.distributableMinor, locale)})
              </p>
            </div>
          </section>

          {/* Transparent Campaign Budget & Multi-Creator Split Simulator (Pass 27) */}
          <PublicCampaignBudgetSplitSimulator />

          {/* Interactive 4-System Separation Explorer (Pass 18) */}
          <FourSystemsSeparationExplorerCard />

          {/* Versioned Public Economic Governance Changelog (Pass 21) */}
          <section className="wrap" style={{ marginBottom: 28 }}>
            <PublicGovernanceChangelogCard />
          </section>

          {/* RFC-6962 Chained Ledger Merkle Checkpoint (Pass 22) */}
          <LedgerMerkleCheckpointCard />

          {/* Privacy-Preserving Proof of Liabilities Merkle-Sum Tree (Pass 23) */}
          <section className="wrap" style={{ marginBottom: 28 }}>
            <ProofOfLiabilitiesCard mode="public" />
          </section>

          {/* Browser-Only WebCrypto Offline SHA-256 + Ed25519 Receipt & Archive Verifier */}
          <OfflineSha256VerifierCard />

          {/* Structured FAQ */}
          <section className="wrap" style={{ marginBottom: 40 }}>
            <Eyebrow>{t("p15EconomyFaqEyebrow")}</Eyebrow>
            <h2 style={{ marginBottom: 14 }}>{t("p15EconomyFaqTitle")}</h2>
            <div className="economy-faq-list">
              {faqs.map((f) => (
                <details key={f.q} className="panel economy-faq-item" open>
                  <summary>{f.q}</summary>
                  <p className="muted-copy">{f.a}</p>
                </details>
              ))}
            </div>
          </section>
        </main>
        <FloatingBackToTopButton />
        <Footer />
      </div>
    </div>
  );
}

// ============================================================================
// 2. Public SEO Multi-Offer Creator Packs Directory (/packs)
// ============================================================================

export function PublicPacksDirectory({
  initialData,
  initialCreator = "",
  initialFilters,
}: {
  initialData: PublicPacksDirectoryData;
  initialCreator?: string;
  initialFilters?: {
    q?: string;
    category?: string;
    creator?: string;
    verified?: boolean;
    sort?: "featured" | "offers" | "recent";
  };
}) {
  const { t, locale } = useLocale();
  const { showToast } = useToast();
  const [data, setData] = useState<PublicPacksDirectoryData>(initialData);
  const [q, setQ] = useState(initialFilters?.q ?? "");
  const [category, setCategory] = useState(initialFilters?.category ?? "");
  const [creator, setCreator] = useState(initialFilters?.creator ?? initialCreator);
  const [verifiedOnly, setVerifiedOnly] = useState(Boolean(initialFilters?.verified));
  const [sort, setSort] = useState<"featured" | "offers" | "recent">(
    initialFilters?.sort ?? "featured",
  );
  const [loading, setLoading] = useState(false);

  function syncPacksUrl(next: {
    q: string;
    category: string;
    creator: string;
    verified: boolean;
    sort: "featured" | "offers" | "recent";
  }) {
    if (typeof window === "undefined") return;
    const qs = serializeDirectoryQuery(
      {
        q: next.q,
        category: next.category,
        creator: next.creator,
        verified: next.verified,
        sort: next.sort,
      },
      { sort: "featured" },
    );
    window.history.replaceState(null, "", qs ? `/packs?${qs}` : "/packs");
  }

  async function copySearchLink() {
    if (typeof window === "undefined") return;
    syncPacksUrl({ q, category, creator, verified: verifiedOnly, sort });
    try {
      await navigator.clipboard.writeText(window.location.href);
      showToast(t("p17DirSearchCopiedToast"), "success");
    } catch {
      showToast(t("p17DirSearchCopiedToast"), "info");
    }
  }

  async function runQuery(overrides?: {
    q?: string;
    category?: string;
    creator?: string;
    verified?: boolean;
    sort?: "featured" | "offers" | "recent";
  }) {
    const nextQ = overrides?.q ?? q;
    const nextCat = overrides?.category ?? category;
    const nextCreator = overrides?.creator ?? creator;
    const nextVer = overrides?.verified ?? verifiedOnly;
    const nextSort = overrides?.sort ?? sort;
    syncPacksUrl({
      q: nextQ,
      category: nextCat,
      creator: nextCreator,
      verified: nextVer,
      sort: nextSort,
    });
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      if (nextQ.trim()) sp.set("q", nextQ.trim());
      if (nextCat) sp.set("category", nextCat);
      if (nextCreator.trim()) sp.set("creator", nextCreator.trim());
      if (nextVer) sp.set("verified", "1");
      if (nextSort !== "featured") sp.set("sort", nextSort);
      const res = await api<PublicPacksDirectoryData>(`/public/packs?${sp.toString()}`);
      setData(res);
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void runQuery();
  }

  function resetAll() {
    setQ("");
    setCategory("");
    setCreator("");
    setVerifiedOnly(false);
    setSort("featured");
    void runQuery({ q: "", category: "", creator: "", verified: false, sort: "featured" });
  }

  return (
    <div className="p28-public-glass-shell">
      <PublicAmbientStage variant="heroCard" />
      <div className="p28-public-glass-content">
        <PublicNav />
        <main id="main" className="public-page" data-testid="packs-directory">
          <section className="wrap explore-hero">
            <div className="explore-hero-copy">
              <Eyebrow>{t("p15PacksEyebrow")}</Eyebrow>
              <h1>{t("p15PacksTitle")}</h1>
              <p className="lead">{t("p15PacksSubtitle")}</p>
              <div className="button-row" style={{ marginTop: 16 }}>
                <ButtonLink href="/creators" secondary small>
                  {t("p14NavCreatorsDir")}
                </ButtonLink>
                <ButtonLink href="/deals" secondary small>
                  {t("p12NavDeals")}
                </ButtonLink>
              </div>
            </div>
            <Orb className="explore-hero-orb" size={200} priority />
          </section>

          <section className="wrap" style={{ paddingBottom: 56 }}>
            <form className="panel creators-filter-panel" onSubmit={handleSubmit}>
              <div className="packs-filter-row">
                <div className="search-input-wrap">
                  <Search size={15} />
                  <input
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder={t("p15PacksSearchPlaceholder")}
                    aria-label={t("p15PacksSearchPlaceholder")}
                    data-testid="packs-search-input"
                  />
                </div>
                <select
                  value={category}
                  onChange={(e) => {
                    setCategory(e.target.value);
                    void runQuery({ category: e.target.value });
                  }}
                  aria-label={t("p14CreatorsFilterAllCategories")}
                >
                  <option value="">{t("p14CreatorsFilterAllCategories")}</option>
                  {data.categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
                <select
                  value={sort}
                  onChange={(e) => {
                    const s = e.target.value as "featured" | "offers" | "recent";
                    setSort(s);
                    void runQuery({ sort: s });
                  }}
                  aria-label={t("p14OppSortLabel")}
                >
                  <option value="featured">{t("p15PacksSortFeatured")}</option>
                  <option value="offers">{t("p15PacksSortOffers")}</option>
                  <option value="recent">{t("p15PacksSortRecent")}</option>
                </select>
              </div>
              <div className="creators-toggle-row">
                <div className="creators-toggle-pills">
                  <button
                    type="button"
                    className={`pill-btn ${verifiedOnly ? "is-active" : ""}`}
                    onClick={() => {
                      const next = !verifiedOnly;
                      setVerifiedOnly(next);
                      void runQuery({ verified: next });
                    }}
                    data-testid="packs-filter-verified"
                  >
                    <BadgeCheck size={14} />
                    {t("p15PacksVerifiedOnly")}
                  </button>
                  {creator && (
                    <span className="pill-tag">
                      @{creator}
                      <button
                        type="button"
                        className="icon-clear-mini"
                        onClick={() => {
                          setCreator("");
                          void runQuery({ creator: "" });
                        }}
                        aria-label={t("close")}
                      >
                        <X size={12} />
                      </button>
                    </span>
                  )}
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
                    data-testid="packs-copy-search-btn"
                  >
                    <Link2 size={14} />
                    {t("p17DirCopySearchBtn")}
                  </button>
                </div>
              </div>
            </form>

            <p className="field-hint" style={{ margin: "16px 0 12px" }}>
              <strong>{data.totalMatching}</strong> {t("p15PacksCountLabel")}
            </p>

            {data.packs.length === 0 ? (
              <Empty>{t("p15PacksEmpty")}</Empty>
            ) : (
              <div className="creators-dir-grid">
                {data.packs.map((pack) => (
                  <article
                    key={pack.id}
                    className="panel creator-dir-card"
                    data-testid={`pack-card-${pack.slug}`}
                  >
                    <div className="creator-dir-head">
                      <AvatarBadge
                        avatarUrl={pack.creator.avatarUrl}
                        name={pack.creator.displayName}
                        size={46}
                      />
                      <div className="creator-dir-identity">
                        <h3>{pack.title}</h3>
                        <span className="handle">
                          {pack.creator.displayName} · @{pack.creator.handle}
                        </span>
                        <div className="profile-badge-row" style={{ justifyContent: "flex-start" }}>
                          <span className="tag">{pack.creator.category}</span>
                          {pack.creator.audienceStatus === "VERIFIED" && (
                            <span className="tag tag-verified">
                              <BadgeCheck size={12} />
                              {t("p4AudienceVerifiedBadge")}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    {pack.description && <p className="creator-dir-bio">{pack.description}</p>}
                    <div className="creator-dir-metrics">
                      <span>
                        <Package size={14} />
                        <strong>{pack.offersCount}</strong> {t("p15PacksOffersCount")}
                      </span>
                      <span>
                        <Eye size={14} />
                        <strong>{pack.viewsCount.toLocaleString(locale)}</strong>{" "}
                        {t("p15PacksViewsCount")}
                      </span>
                    </div>
                    {pack.offersPreview.length > 0 && (
                      <div className="creator-dir-offers">
                        {pack.offersPreview.map((o) => (
                          <div key={o.id} className="creator-dir-offer-pill">
                            <span>{o.name}</span>
                            <strong>{o.objective}</strong>
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="button-row creator-dir-actions">
                      <Link
                        href={`/c/${encodeURIComponent(pack.creator.handle)}/${encodeURIComponent(pack.slug)}`}
                        className="button button-small"
                      >
                        {t("p15PacksOpenPack")}
                        <ArrowUpRight size={14} />
                      </Link>
                      <Link
                        href={`/media-kit/${encodeURIComponent(pack.creator.handle)}`}
                        className="button button-small button-secondary"
                      >
                        {t("p15CompareOpenKit")}
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </main>
        <Footer />
      </div>
    </div>
  );
}

// ============================================================================
// 3. Multi-Creator Side-by-Side Comparator (up to 3 creators — Public & Agency)
// ============================================================================

export interface ComparableCreatorItem {
  id?: string;
  handle: string;
  displayName: string;
  avatarUrl?: string | null;
  category: string;
  country?: string | null;
  followers: number;
  audienceStatus: "VERIFIED" | "DECLARED" | string;
  platforms: string[];
  brandInquiriesEnabled?: boolean;
  serviceOffers?: Array<{ title: string; platform?: string; priceLabel: string }>;
}

export function CreatorCompareBarAndModal({
  selected,
  onRemove,
  onClear,
  extraAction,
}: {
  selected: ComparableCreatorItem[];
  onRemove: (handle: string) => void;
  onClear: () => void;
  extraAction?: (creator: ComparableCreatorItem) => React.ReactNode;
}) {
  const { t, locale } = useLocale();
  const { showToast } = useToast();
  const [open, setOpen] = useState(false);

  const highlights = useMemo(
    () =>
      compareCreatorsHighlights(
        selected.map((c) => ({
          handle: c.handle,
          followers: c.followers,
          offersCount: c.serviceOffers?.length ?? 0,
          audienceStatus: c.audienceStatus,
        })),
      ),
    [selected],
  );

  async function copyShareLink() {
    const param = serializeCompareHandlesParam(selected.map((c) => c.handle));
    const url =
      typeof window !== "undefined"
        ? `${window.location.origin}/creators?compare=${encodeURIComponent(param)}`
        : `/creators?compare=${encodeURIComponent(param)}`;
    try {
      await navigator.clipboard.writeText(url);
      showToast(t("p16CompareLinkCopied"), "success");
    } catch {
      showToast(url, "info");
    }
  }

  function exportCsv() {
    const csv = buildCreatorCompareCsv(
      selected.map((c) => ({
        handle: c.handle,
        displayName: c.displayName,
        category: c.category,
        country: c.country ?? null,
        followers: c.followers,
        audienceStatus: c.audienceStatus,
        platforms: c.platforms,
        brandInquiriesEnabled: c.brandInquiriesEnabled !== false,
        serviceOffers: (c.serviceOffers ?? []).map((o) => ({
          title: o.title,
          indicativePriceLabel: o.priceLabel,
        })),
      })),
    );
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "ruvora-creators-compare.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  if (selected.length === 0) return null;

  return (
    <>
      <div className="creator-compare-tray no-print" data-testid="creator-compare-tray">
        <div className="creator-compare-tray-left">
          <Scale size={16} className="accent-icon" />
          <strong>
            {t("p15CompareTrayLabel")} ({selected.length}/3)
          </strong>
          <div className="creator-compare-chips">
            {selected.map((c) => (
              <span key={c.handle} className="pill-tag">
                @{c.handle}
                <button
                  type="button"
                  className="icon-clear-mini"
                  onClick={() => onRemove(c.handle)}
                  aria-label={`${t("remove")} ${c.displayName}`}
                >
                  <X size={12} />
                </button>
              </span>
            ))}
          </div>
        </div>
        <div className="button-row">
          <button
            type="button"
            className="button button-small"
            disabled={selected.length < 2}
            onClick={() => setOpen(true)}
            data-testid="open-creator-compare-modal"
          >
            <Scale size={14} />
            {t("p15CompareOpenBtn")}
          </button>
          <button
            type="button"
            className="button button-small button-secondary"
            onClick={() => {
              setOpen(false);
              onClear();
            }}
          >
            {t("p15CompareClearBtn")}
          </button>
        </div>
      </div>

      {open && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={t("p15CompareModalTitle")}
          onClick={() => setOpen(false)}
          data-testid="creator-compare-modal"
        >
          <div className="panel creator-compare-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="panel-header" style={{ marginBottom: 8, flexWrap: "wrap", gap: 10 }}>
              <div>
                <Eyebrow>{t("p15CompareTrayLabel")}</Eyebrow>
                <h2>{t("p15CompareModalTitle")}</h2>
                <p className="muted-copy">{t("p15CompareModalSubtitle")}</p>
              </div>
              <div className="button-row">
                <button
                  type="button"
                  className="button button-small button-secondary"
                  onClick={() => void copyShareLink()}
                  data-testid="compare-copy-link-btn"
                >
                  <Copy size={14} /> {t("p16CompareCopyLink")}
                </button>
                <button
                  type="button"
                  className="button button-small button-secondary"
                  onClick={exportCsv}
                  data-testid="compare-export-csv-btn"
                >
                  <Download size={14} /> {t("p16CompareExportCsv")}
                </button>
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => setOpen(false)}
                  aria-label={t("close")}
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="table-scroll">
              <table className="creator-compare-table">
                <thead>
                  <tr>
                    <th />
                    {selected.map((c) => (
                      <th key={c.handle}>
                        <div className="compare-col-head">
                          <AvatarBadge avatarUrl={c.avatarUrl} name={c.displayName} size={36} />
                          <div>
                            <strong>{c.displayName}</strong>
                            <small>@{c.handle}</small>
                          </div>
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th>{t("p15CompareRowAudience")}</th>
                    {selected.map((c) => (
                      <td key={c.handle}>
                        <strong>{c.followers.toLocaleString(locale)}</strong>
                        {highlights.topFollowersHandle === c.handle && selected.length > 1 && (
                          <span className="pill-tag" style={{ marginLeft: 6 }}>
                            <Sparkles size={11} /> {t("p15CompareBestReach")}
                          </span>
                        )}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th>{t("p15CompareRowStatus")}</th>
                    {selected.map((c) => (
                      <td key={c.handle}>
                        {c.audienceStatus === "VERIFIED" ? (
                          <span className="tag tag-verified">
                            <BadgeCheck size={12} /> {t("p4AudienceVerifiedBadge")}
                          </span>
                        ) : (
                          <span className="tag">{t("p4AudienceSelfDeclaredBadge")}</span>
                        )}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th>{t("p15CompareRowNiche")}</th>
                    {selected.map((c) => (
                      <td key={c.handle}>
                        {c.category}
                        {c.country ? ` · ${c.country}` : ""}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th>{t("p15CompareRowPlatforms")}</th>
                    {selected.map((c) => (
                      <td key={c.handle}>
                        {c.platforms.length > 0 ? c.platforms.join(", ") : "—"}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th>{t("p15CompareRowOpenBrands")}</th>
                    {selected.map((c) => (
                      <td key={c.handle}>
                        {c.brandInquiriesEnabled === false ? "—" : t("p14CreatorsOpenBrandsTag")}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th>{t("p15CompareRowRateCard")}</th>
                    {selected.map((c) => (
                      <td key={c.handle}>
                        {c.serviceOffers && c.serviceOffers.length > 0 ? (
                          <div className="compare-offers-stack">
                            {c.serviceOffers.slice(0, 3).map((o, idx) => (
                              <span key={idx} className="tag">
                                {o.title} · <strong>{o.priceLabel}</strong>
                              </span>
                            ))}
                          </div>
                        ) : (
                          "—"
                        )}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th />
                    {selected.map((c) => (
                      <td key={c.handle}>
                        <div className="button-row">
                          <Link
                            href={`/media-kit/${encodeURIComponent(c.handle)}`}
                            className="button button-small"
                          >
                            {t("p15CompareOpenKit")}
                            <ArrowUpRight size={13} />
                          </Link>
                          {extraAction?.(c)}
                        </div>
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// ============================================================================
// 4. Public Profile V3 — Native Web Share Button (fallback clipboard copy)
// ============================================================================

export function PublicNativeShareButton({
  title,
  text,
  path,
}: {
  title: string;
  text?: string;
  path: string;
}) {
  const { t } = useLocale();
  const { showToast } = useToast();

  async function handleShare() {
    const url = typeof window !== "undefined" ? `${window.location.origin}${path}` : path;
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({ title, text: text || title, url });
        return;
      } catch {
        // User dismissed or unsupported platform — fall through cleanly to clipboard copy
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      showToast(t("p15NativeShareCopied"), "success");
    } catch {
      showToast(url, "info");
    }
  }

  return (
    <button
      type="button"
      className="button button-small button-secondary"
      onClick={() => void handleShare()}
      data-testid="public-native-share-btn"
    >
      <Share2 size={14} />
      {t("p15NativeShareBtn")}
    </button>
  );
}
