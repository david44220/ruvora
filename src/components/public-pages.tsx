"use client";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Award,
  BadgeCheck,
  Contact,
  Copy,
  FileText,
  Flame,
  Handshake,
  Layers3,
  Link2,
  Package,
  Pin,
  Printer,
  Search,
  ShieldCheck,
  Trophy,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { useLocale } from "@/i18n/provider";
import { api, minorMoney } from "@/lib/api";
import { useResource, useAction } from "@/lib/hooks";
import { type RuvoraEvent, type EventDetail } from "@/lib/types";
import { PublicNav, Footer, Orb, Brand, Eyebrow, Notice, Loading, Empty, ButtonLink } from "./ui";
import { TrackedShare } from "./growth";
import { defaultProfileModules } from "./profile-modules";
import type { ProfileModule } from "@/lib/types";
import type { MessageKey } from "@/i18n/messages";
import { EventCard } from "./workspace-ui";
import { PublicAudienceCaptureCard } from "./pass09-collections";
import { PublicBrandInquiryBox, ShareQrModalButton } from "./pass12-visibility";
import { PublicRateCardSection, PublicSpotlightBanner } from "./pass13-creator";
import { EventCountdownBar, EventTop3Podium } from "./pass13-wallet-events";
import { EventMilestoneProgressCard, EventsFilterStrip } from "./pass14-public";
import { PublicNativeShareButton } from "./pass15-public";
import { XpLevelAvatarRing } from "./pass17-visual-ux";
import { PartnershipAvailabilityPill } from "./pass18-clarity-crypto";
import { EnrichedLegalDocumentPage } from "./pass21-security-trust-ux";
import { PublicEventPrizeSimulatorCard, SequentialEntityNav } from "./pass23-security-pol-ux";
import { CreatorBentoStoreAndSupport, PublicAmbientStage } from "./pass28-public-bento-ux";
import { CreatorProBadge } from "./pass29-pricing-and-public-ux";
import {
  CreatorBookingCalendarPublicCard,
  CreatorClubPublicCard,
  FloatingContextualDock,
} from "./pass30-glass-drawers-dock-depth";
import {
  classifyEventLifecycle,
  filterEventsByLifecycle,
  type EventLifecycleFilter,
} from "@/lib/pass14";
import type { CreatorServiceOffer, SpotlightBanner } from "@/lib/pass13";
import type { PartnershipAvailability } from "@/lib/pass18";
import { matchesProfileSearch, shouldShowPublicProfileFilter } from "@/lib/pass19";
import { buildEventCompareCsv } from "@/lib/pass20";
import { useToast } from "./toast";
export interface PublicProfileData {
  entry?: { slug: string; url: string } | null;
  referralEntry?: { slug: string; url: string } | null;
  opportunities?: {
    id: string;
    name: string;
    description: string;
    objective: string;
    isDemo: boolean;
    url: string;
    promoCode?: string | null;
    discountLabel?: string | null;
  }[];
  showcase?: {
    id: string;
    campaignId: string;
    collectionName: string;
    creatorNote: string;
    name: string;
    description: string;
    objective: string;
    disclosureNote: string;
    isDemo: boolean;
    url: string;
    promoCode?: string | null;
    discountLabel?: string | null;
  }[];
  collections?: {
    id: string;
    slug: string;
    title: string;
    description: string;
    theme: string;
    itemCount: number;
    url: string;
  }[];
  trackedEvents?: Record<string, string>;
  profile: {
    profileModules?: ProfileModule[];
    displayName: string;
    handle: string;
    bio: string;
    category: string;
    city?: string | null;
    profileTheme?: string | null;
    avatarUrl?: string | null;
    brandInquiriesEnabled?: boolean;
    spotlightBanner?: SpotlightBanner | null;
    serviceOffers?: CreatorServiceOffer[];
    partnershipAvailability?: PartnershipAvailability | null;
    audienceStatus?: string;
    audienceVerifiedPlatform?: string | null;
    audienceCaptureEnabled?: boolean;
    audienceCapturePrompt?: string;
    followers: number;
    socialLinks: { platform: string; url: string; followers: number }[];
    customLinks: { id?: string; title: string; url: string; pinned?: boolean }[];
    isDemo: boolean;
    level: number;
    xp: number;
    streakWeeks?: number;
    badges?: { code: string; labelKey: MessageKey }[];
    creatorPro?: boolean;
    mediaKitTheme?: string;
    hideRuvoraFooter?: boolean;
  };
  events: RuvoraEvent[];
}
export function PublicProfile({
  data,
  canonicalUrl,
}: {
  data: PublicProfileData;
  canonicalUrl: string;
}) {
  const { t, locale } = useLocale();
  const { showToast } = useToast();
  const p = data.profile;
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"all" | "links" | "offers" | "packs" | "events">(
    "all",
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [inquiryPrefill, setInquiryPrefill] = useState<{
    network: string;
    message: string;
    nonce: number;
  } | null>(null);
  const inquiryAnchorRef = useRef<HTMLDivElement | null>(null);
  const tracked = useRef(false);
  useEffect(() => {
    if (tracked.current || !data.entry) return;
    tracked.current = true;
    void api("/attribution/start", { slug: data.entry.slug }).catch(() => {});
  }, [data.entry]);

  function trackCustomLinkClick(linkId: string) {
    const endpoint = `/api/profiles/${encodeURIComponent(p.handle)}/link-click`;
    const body = JSON.stringify({ linkId });
    try {
      void fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
        keepalive: true,
      }).catch(() => {});
    } catch {
      // Telemetry is strictly best-effort and never blocks navigation.
    }
  }

  const modules = p.profileModules?.length === 5 ? p.profileModules : defaultProfileModules;
  const isVerified = p.audienceStatus === "VERIFIED";
  const theme = p.profileTheme || "obsidian";
  const showcaseItems = data.showcase ?? [];
  const showcasedCampaignIds = new Set(showcaseItems.map((item) => item.campaignId));
  const extraOpportunities = (data.opportunities ?? []).filter(
    (c) => !showcasedCampaignIds.has(c.id),
  );
  const showProfileSearch = shouldShowPublicProfileFilter({
    links: p.customLinks.length,
    showcase: showcaseItems.length,
    opportunities: extraOpportunities.length,
    collections: data.collections?.length ?? 0,
    events: data.events.length,
  });
  const visibleLinks = p.customLinks.filter((l) =>
    matchesProfileSearch([l.title, l.url], searchQuery),
  );
  const visibleShowcaseItems = showcaseItems.filter((item) =>
    matchesProfileSearch(
      [item.name, item.collectionName, item.description, item.creatorNote, item.promoCode],
      searchQuery,
    ),
  );
  const visibleExtraOpportunities = extraOpportunities.filter((c) =>
    matchesProfileSearch([c.name, c.description, c.promoCode], searchQuery),
  );
  const visibleEvents = data.events.filter((ev) =>
    matchesProfileSearch(
      [ev.title, ev.localizedContent?.[locale]?.title, ev.description],
      searchQuery,
    ),
  );
  const visibleCollections = (data.collections ?? []).filter((col) =>
    matchesProfileSearch([col.title, col.description], searchQuery),
  );
  const showcaseGroups = new Map<string, typeof visibleShowcaseItems>();
  for (const item of visibleShowcaseItems) {
    const bucket = showcaseGroups.get(item.collectionName) ?? [];
    bucket.push(item);
    showcaseGroups.set(item.collectionName, bucket);
  }
  const filteredModules = modules.filter((module) => {
    if (!module.visible) return false;
    if (activeTab === "all") return true;
    if (activeTab === "links") return module.type === "LINKS" || module.type === "SOCIALS";
    if (activeTab === "offers") return module.type === "OPPORTUNITY";
    if (activeTab === "events") return module.type === "EVENT";
    return false;
  });
  return (
    <>
      <PublicNav />
      <main className="public-page" id="main">
        <div className="public-profile-shell">
          <Orb
            className="public-profile-backdrop"
            size={850}
            loading="eager"
            sizes="(max-width: 760px) 750px, 950px"
          />
          <article className="public-profile" data-theme={theme}>
            <div className="public-profile-cover">
              <Orb size={340} priority sizes="(max-width: 760px) 370px, 400px" />
              <span className="tag">{t("linkBrand")}</span>
            </div>
            <div className="public-profile-content">
              <div style={{ display: "flex", justifyContent: "center", marginBottom: 10 }}>
                <XpLevelAvatarRing
                  avatarUrl={p.avatarUrl}
                  name={p.displayName}
                  xp={p.xp}
                  size={84}
                />
              </div>
              <h1>{p.displayName}</h1>
              <p className="handle">@{p.handle}</p>
              <p className="profile-bio">{p.bio}</p>
              <div className="profile-badge-row">
                {p.creatorPro && <CreatorProBadge />}
                <span className="tag">{p.category}</span>
                {p.city && <span className="tag">{p.city}</span>}
                <span className="tag">
                  {p.followers.toLocaleString(locale)} · {t("followers")}
                </span>
                {isVerified && (
                  <span className="tag tag-verified">
                    <BadgeCheck size={13} />
                    {t("p4AudienceVerifiedBadge")}
                  </span>
                )}
                {typeof p.streakWeeks === "number" && p.streakWeeks > 0 && (
                  <span className="tag tag-verified">
                    <Flame size={13} />
                    {p.streakWeeks} {t("p8StreakWeekUnit")}
                  </span>
                )}
                {p.brandInquiriesEnabled && (
                  <PartnershipAvailabilityPill availability={p.partnershipAvailability} showNote />
                )}
              </div>
              {p.badges && p.badges.length > 0 && (
                <div className="profile-badge-row" aria-label={t("p8BadgesHeading")}>
                  {p.badges.map((badge) => (
                    <span key={badge.code} className="tag">
                      <Award size={12} />
                      {t(badge.labelKey)}
                    </span>
                  ))}
                </div>
              )}
              <div className="profile-mediakit-bar">
                {p.brandInquiriesEnabled !== false && (
                  <button
                    type="button"
                    className="button button-small"
                    onClick={() => inquiryAnchorRef.current?.scrollIntoView({ behavior: "smooth" })}
                    data-testid="profile-quick-collaborate-btn"
                  >
                    <Handshake size={14} aria-hidden="true" />
                    {t("p19ProfileQuickCollabBtn")}
                  </button>
                )}
                <Link
                  className="text-link"
                  href={`/media-kit/${encodeURIComponent(p.handle)}`}
                  data-testid="profile-web-mediakit-link"
                >
                  <FileText size={14} />
                  {t("p14CreatorsOpenMediaKit")}
                  <ArrowUpRight size={13} />
                </Link>
                <a className="text-link" href={`/api/media-kit/${encodeURIComponent(p.handle)}`}>
                  <FileText size={14} />
                  {t("p7MediaKitBtn")}
                  <ArrowUpRight size={13} />
                </a>
                <a
                  className="text-link"
                  href={`/api/public/profiles/${encodeURIComponent(p.handle)}/vcard`}
                  download
                  title={t("p16VcardHint")}
                  data-testid="profile-vcard-btn"
                >
                  <Contact size={14} />
                  {t("p16VcardDownloadBtn")}
                </a>
                <ShareQrModalButton path={`/@${p.handle}`} title={p.displayName} compact />
                <PublicNativeShareButton
                  path={`/@${p.handle}`}
                  title={`${p.displayName} · Ruvora`}
                  text={p.bio || p.displayName}
                />
                {data.collections && data.collections.length > 0 && (
                  <Link
                    className="text-link"
                    href={`/packs?creator=${encodeURIComponent(p.handle)}`}
                    data-testid="profile-creator-packs-link"
                  >
                    <Layers3 size={14} />
                    {t("p15PacksSeeAllByCreator")}
                    <ArrowUpRight size={13} />
                  </Link>
                )}
              </div>
              <p className="field-hint">
                {isVerified
                  ? `${t("p4AudienceVerifiedBadge")}${p.audienceVerifiedPlatform ? ` · ${p.audienceVerifiedPlatform}` : ""}`
                  : t("selfDeclared")}
              </p>
              <PublicSpotlightBanner banner={p.spotlightBanner ?? null} />
              <div
                className="profile-filter-tabs"
                role="tablist"
                aria-label={p.displayName}
                data-testid="public-profile-tabs"
              >
                {(
                  [
                    { id: "all", key: "p12ProfileTabAll" },
                    { id: "links", key: "p12ProfileTabLinks" },
                    { id: "offers", key: "p12ProfileTabOffers" },
                    { id: "packs", key: "p12ProfileTabPacks" },
                    { id: "events", key: "p12ProfileTabEvents" },
                  ] as const
                ).map((tabItem) => (
                  <button
                    key={tabItem.id}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === tabItem.id}
                    className={`pill-btn ${activeTab === tabItem.id ? "is-active" : ""}`}
                    onClick={() => setActiveTab(tabItem.id)}
                  >
                    {t(tabItem.key)}
                  </button>
                ))}
              </div>
              {showProfileSearch && (
                <div className="p19-profile-search-bar" data-testid="public-profile-search-bar">
                  <div className="p19-profile-search-input-wrap">
                    <Search size={15} aria-hidden="true" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={t("p19ProfileSearchPlaceholder")}
                      aria-label={t("p19ProfileSearchPlaceholder")}
                      data-testid="public-profile-search-input"
                    />
                  </div>
                  {searchQuery && (
                    <button
                      type="button"
                      className="button button-small button-secondary"
                      onClick={() => setSearchQuery("")}
                    >
                      <X size={13} aria-hidden="true" />
                      {t("p19ProfileSearchClear")}
                    </button>
                  )}
                </div>
              )}
              {filteredModules.map((module) => (
                <section
                  key={module.type}
                  className={"public-module public-module-" + module.type.toLowerCase()}
                >
                  {module.type === "SOCIALS" && (
                    <div className="social-icons">
                      {p.socialLinks.map((social, i) => (
                        <a
                          key={i}
                          href={social.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={social.platform}
                          className="text-link"
                        >
                          {social.platform}
                          <ArrowUpRight size={13} />
                        </a>
                      ))}
                    </div>
                  )}
                  {module.type === "LINKS" &&
                    (visibleLinks.length ? (
                      visibleLinks.map((link, i) => {
                        const linkId = link.id || `legacy_${i}`;
                        return (
                          <a
                            className={`profile-link ${link.pinned ? "profile-link-pinned" : ""}`}
                            key={linkId}
                            href={link.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => trackCustomLinkClick(linkId)}
                          >
                            <span>
                              <span className="link-icon">
                                {link.pinned ? <Pin size={18} /> : <Link2 size={19} />}
                              </span>
                              {link.title}
                              {link.pinned && (
                                <small className="tag">{t("p7LinkPinnedBadge")}</small>
                              )}
                            </span>
                            <ArrowUpRight size={19} />
                          </a>
                        );
                      })
                    ) : (
                      <p className="panel-description">{t("noLinks")}</p>
                    ))}
                  {module.type === "OPPORTUNITY" && data.entry && (
                    <div className="featured-opportunities">
                      {visibleShowcaseItems.length > 0 && (
                        <div className="public-showcase-wrap">
                          <Eyebrow>{t("p6PublicShowcaseEyebrow")}</Eyebrow>
                          {[...showcaseGroups.entries()].map(([collection, items]) => (
                            <div key={collection} className="public-showcase-group">
                              <h3 className="public-showcase-heading">{collection}</h3>
                              {items.map((item) => (
                                <article className="profile-opportunity" key={item.id}>
                                  <div className="profile-badge-row">
                                    <span className="tag">{t("p6PublicPartnerTag")}</span>
                                    <span className="tag">
                                      {t(("objective" + item.objective) as MessageKey)}
                                    </span>
                                  </div>
                                  <h3>{item.name}</h3>
                                  {item.creatorNote ? (
                                    <p className="public-creator-note">
                                      <strong>{t("p6PublicCreatorNoteLabel")}:</strong>{" "}
                                      {item.creatorNote}
                                    </p>
                                  ) : (
                                    <p>{item.description || t("p2OpportunityIntro")}</p>
                                  )}
                                  {item.promoCode && (
                                    <button
                                      type="button"
                                      className="promo-inline-pill"
                                      onClick={() => {
                                        void navigator.clipboard.writeText(item.promoCode!);
                                        setCopiedCode(item.promoCode!);
                                        showToast(
                                          `${t("p12DealsCodeCopied")}: ${item.promoCode!}`,
                                          "success",
                                        );
                                      }}
                                    >
                                      <span>
                                        {t("p4PromoCodeLabel")}: <strong>{item.promoCode}</strong>
                                      </span>
                                      <Copy size={13} />
                                      {copiedCode === item.promoCode && (
                                        <small>{t("p4PromoCopied")}</small>
                                      )}
                                    </button>
                                  )}
                                  <Link href={item.url} className="button button-small">
                                    {t("p2ExploreOpportunity")}
                                    <ArrowUpRight size={16} />
                                  </Link>
                                  {item.disclosureNote && <small>{item.disclosureNote}</small>}
                                  {item.isDemo && <small>{t("development")}</small>}
                                </article>
                              ))}
                            </div>
                          ))}
                        </div>
                      )}
                      {visibleExtraOpportunities.length > 0 && (
                        <>
                          <Eyebrow>{t("p2Opportunity")}</Eyebrow>
                          {visibleExtraOpportunities.map((c) => (
                            <article className="profile-opportunity" key={c.id}>
                              <div className="profile-badge-row">
                                <span className="tag">{t("p6PublicPartnerTag")}</span>
                                <span className="tag">
                                  {t(("objective" + c.objective) as MessageKey)}
                                </span>
                              </div>
                              <h3>{c.name}</h3>
                              <p>{c.description || t("p2OpportunityIntro")}</p>
                              {c.promoCode && (
                                <button
                                  type="button"
                                  className="promo-inline-pill"
                                  onClick={() => {
                                    void navigator.clipboard.writeText(c.promoCode!);
                                    setCopiedCode(c.promoCode!);
                                    showToast(
                                      `${t("p12DealsCodeCopied")}: ${c.promoCode!}`,
                                      "success",
                                    );
                                  }}
                                >
                                  <span>
                                    {t("p4PromoCodeLabel")}: <strong>{c.promoCode}</strong>
                                  </span>
                                  <Copy size={13} />
                                  {copiedCode === c.promoCode && (
                                    <small>{t("p4PromoCopied")}</small>
                                  )}
                                </button>
                              )}
                              <Link href={c.url} className="button button-small">
                                {t("p2ExploreOpportunity")}
                                <ArrowUpRight size={16} />
                              </Link>
                              {c.isDemo && <small>{t("development")}</small>}
                            </article>
                          ))}
                        </>
                      )}
                      {visibleShowcaseItems.length === 0 &&
                        visibleExtraOpportunities.length === 0 && (
                          <>
                            <Eyebrow>{t("p2Opportunity")}</Eyebrow>
                            <p className="panel-description">{t("p2NoFeatured")}</p>
                          </>
                        )}
                    </div>
                  )}
                  {module.type === "EVENT" &&
                    visibleEvents.map((event) => (
                      <Link
                        className="profile-event-mini"
                        key={event.id}
                        href={data.trackedEvents?.[event.id] ?? "/events/" + event.slug}
                      >
                        <Trophy size={27} />
                        <div>
                          <small>{t("eventTag")}</small>
                          <strong>{event.localizedContent?.[locale]?.title || event.title}</strong>
                        </div>
                        <ArrowUpRight size={18} />
                      </Link>
                    ))}
                  {module.type === "REFERRAL" && data.referralEntry && (
                    <div className="public-viral-cta">
                      <h3>{t("p6PublicViralTitle")}</h3>
                      <p>{t("p6PublicViralDesc")}</p>
                      <ButtonLink href={data.referralEntry.url}>{t("p6PublicViralCta")}</ButtonLink>
                      <p className="field-hint">{t("p2DirectOnly")}</p>
                    </div>
                  )}
                </section>
              ))}
              {(activeTab === "all" || activeTab === "packs") && visibleCollections.length > 0 && (
                <section className="public-module public-collections-strip">
                  <Eyebrow>{t("p9CollectionsEyebrow")}</Eyebrow>
                  <div className="public-collections-grid">
                    {visibleCollections.map((col) => (
                      <Link key={col.id} href={col.url} className="profile-link">
                        <span>
                          <span className="link-icon">
                            <Layers3 size={18} />
                          </span>
                          <span>
                            <strong>{col.title}</strong>
                            <small style={{ display: "block", opacity: 0.72 }}>
                              {col.itemCount} {t("p9CollectionOffersCount")}
                            </small>
                          </span>
                        </span>
                        <ArrowUpRight size={18} />
                      </Link>
                    ))}
                  </div>
                </section>
              )}
              <div className="public-module" style={{ textAlign: "left" }}>
                <CreatorBentoStoreAndSupport handle={p.handle} />
                <CreatorClubPublicCard handle={p.handle} />
                <CreatorBookingCalendarPublicCard handle={p.handle} />
              </div>
              {p.serviceOffers && p.serviceOffers.length > 0 && (
                <div className="public-module" style={{ textAlign: "left" }}>
                  <PublicRateCardSection
                    offers={p.serviceOffers}
                    onRequestFormat={(offer) => {
                      const msg =
                        locale === "fr"
                          ? `Bonjour ${p.displayName}, nous sommes intéressés par votre format « ${offer.title} » (${offer.indicativePriceLabel}, délai ${offer.turnaroundDays}j).`
                          : `Hi ${p.displayName}, we are interested in your "${offer.title}" format (${offer.indicativePriceLabel}, ${offer.turnaroundDays}d turnaround).`;
                      setInquiryPrefill({
                        network: offer.platform,
                        message: msg,
                        nonce: Date.now(),
                      });
                      inquiryAnchorRef.current?.scrollIntoView({ behavior: "smooth" });
                    }}
                  />
                </div>
              )}
              {p.audienceCaptureEnabled !== false && (
                <div className="public-module" style={{ textAlign: "left" }}>
                  <PublicAudienceCaptureCard
                    handle={p.handle}
                    prompt={p.audienceCapturePrompt}
                    sourceSlug="profile"
                  />
                </div>
              )}
              {p.brandInquiriesEnabled !== false && (
                <div ref={inquiryAnchorRef} className="public-module" style={{ textAlign: "left" }}>
                  <PublicBrandInquiryBox
                    handle={p.handle}
                    displayName={p.displayName}
                    prefill={inquiryPrefill}
                  />
                </div>
              )}
              <p className="profile-disclaimer">{t("noGuarantee")}</p>
              {p.isDemo && <p className="profile-disclaimer">{t("profileDemo")}</p>}
              {!p.hideRuvoraFooter && (
                <div className="profile-powered">
                  <Brand />
                </div>
              )}
            </div>
          </article>
          <TrackedShare
            surface="PROFILE"
            entryUrl={data.entry?.url ?? canonicalUrl}
            cardUrl={"/share-card/profile/" + p.handle}
          />
        </div>
      </main>
      <FloatingContextualDock
        testId="profile-floating-dock"
        items={[
          { id: "top", href: "#main", label: t("floatingDockOverview") },
          { id: "store", href: "#creator-storefront", label: t("floatingDockStore") },
          { id: "club", href: "#creator-private-club", label: t("floatingDockClub") },
          { id: "booking", href: "#creator-booking-calendar", label: t("floatingDockBooking") },
          { id: "support", href: "#creator-support", label: t("floatingDockSupport") },
        ]}
      />
      <Footer />
    </>
  );
}
export function EventsPage({
  initialCompareSlugs = [],
}: {
  initialCompareSlugs?: string[];
} = {}) {
  const { t, locale } = useLocale();
  const { showToast } = useToast();
  const result = useResource<{ events: RuvoraEvent[] }>("/events");
  const [filter, setFilter] = useState<EventLifecycleFilter>("ALL");
  const [query, setQuery] = useState("");
  const [compareSlugs, setCompareSlugs] = useState<string[]>(initialCompareSlugs);
  const allEvents = result.data?.events ?? [];
  const counts: Record<EventLifecycleFilter, number> = {
    ALL: allEvents.length,
    ACTIVE: allEvents.filter((ev) => classifyEventLifecycle(ev) === "ACTIVE").length,
    UPCOMING: allEvents.filter((ev) => classifyEventLifecycle(ev) === "UPCOMING").length,
    ENDED: allEvents.filter((ev) => classifyEventLifecycle(ev) === "ENDED").length,
  };
  const visible = filterEventsByLifecycle(allEvents, filter, query);
  const comparedEvents = allEvents.filter((ev) => compareSlugs.includes(ev.slug));

  function syncCompareUrl(next: string[]) {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (next.length > 0) url.searchParams.set("compare", next.join(","));
    else url.searchParams.delete("compare");
    window.history.replaceState(null, "", url.pathname + url.search);
  }

  function toggleCompare(slug: string) {
    const next = compareSlugs.includes(slug)
      ? compareSlugs.filter((s) => s !== slug)
      : compareSlugs.length >= 3
        ? compareSlugs
        : [...compareSlugs, slug];
    setCompareSlugs(next);
    syncCompareUrl(next);
  }

  function clearCompare() {
    setCompareSlugs([]);
    syncCompareUrl([]);
  }

  async function copyCompareLink() {
    if (typeof window === "undefined" || compareSlugs.length === 0) return;
    const url = new URL(window.location.href);
    url.searchParams.set("compare", compareSlugs.join(","));
    try {
      await navigator.clipboard.writeText(url.toString());
      showToast(t("p20EventCompareLinkCopied"), "success");
    } catch {
      // Clipboard fallback
    }
  }

  function exportCompareCsv() {
    if (comparedEvents.length === 0) return;
    const csv = buildEventCompareCsv(comparedEvents, locale === "fr" ? "fr" : "en");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ruvora-events-compare-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="p28-public-glass-shell">
      <PublicAmbientStage variant="eventBanner" />
      <div className="p28-public-glass-content">
        <PublicNav />
        <main className="public-page" id="main">
          <section className="wrap events-page">
            <Eyebrow>{t("eventEyebrow")}</Eyebrow>
            <h1>{t("navEvents")}</h1>
            <p className="section-copy">{t("eventDescription")}</p>
            {!result.loading && !result.error && (
              <EventsFilterStrip
                filter={filter}
                onFilterChange={setFilter}
                query={query}
                onQueryChange={setQuery}
                counts={counts}
              />
            )}
            {comparedEvents.length > 0 && (
              <section
                className="panel events-comparator-panel"
                data-testid="events-comparator-panel"
              >
                <div className="panel-header" style={{ flexWrap: "wrap", gap: 10 }}>
                  <h3>
                    {t("p20EventCompareTitle")} ({comparedEvents.length}/3)
                  </h3>
                  <div className="button-row">
                    <button
                      type="button"
                      className="button button-small button-secondary"
                      onClick={() => void copyCompareLink()}
                      data-testid="events-compare-copy-link"
                    >
                      <Copy size={13} aria-hidden="true" /> {t("p20EventCompareCopyLink")}
                    </button>
                    <button
                      type="button"
                      className="button button-small button-secondary"
                      onClick={exportCompareCsv}
                      data-testid="events-compare-export-csv"
                    >
                      <FileText size={13} aria-hidden="true" /> {t("p20EventCompareExportCsv")}
                    </button>
                    <button
                      type="button"
                      className="button button-small button-secondary"
                      onClick={clearCompare}
                      data-testid="events-compare-clear"
                    >
                      <X size={13} aria-hidden="true" /> {t("p20EventCompareClear")}
                    </button>
                  </div>
                </div>
                <div className="table-scroll" style={{ marginTop: 12 }}>
                  <table>
                    <thead>
                      <tr>
                        <th>{t("navEvents")}</th>
                        <th>{t("p20EventCompareColStatus")}</th>
                        <th>{t("p20EventCompareColPrize")}</th>
                        <th>{t("p20EventCompareColParticipants")}</th>
                        <th>{t("p20EventCompareColTiers")}</th>
                        <th>{t("p20EventCompareColEnds")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {comparedEvents.map((ev) => {
                        const title = ev.localizedContent?.[locale]?.title || ev.title;
                        const tiers = (ev.configuration?.rewardTiers ?? [])
                          .map(
                            (tier) =>
                              `#${tier.fromRank}-${tier.toRank}: ${(tier.shareBps / 100).toFixed(0)}%`,
                          )
                          .join(" · ");
                        return (
                          <tr key={ev.id} data-testid={`events-compare-row-${ev.slug}`}>
                            <td>
                              <Link className="text-link" href={`/events/${ev.slug}`}>
                                <strong>{title}</strong>
                              </Link>
                            </td>
                            <td>
                              <span className="tag">{ev.state}</span>
                            </td>
                            <td className="number">
                              {minorMoney(ev.prizeBudgetMinor || "0", locale)}
                            </td>
                            <td className="number">{ev._count?.memberships ?? 0}</td>
                            <td>{tiers || "—"}</td>
                            <td>{new Date(ev.endAt).toLocaleDateString(locale)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
            {result.loading ? (
              <Loading />
            ) : result.error ? (
              <Notice error message={t("unavailable")} />
            ) : visible.length ? (
              <div className="events-grid">
                {visible.map((e, idx) => {
                  const selected = compareSlugs.includes(e.slug);
                  return (
                    <div key={e.id} className="event-card-compare-wrap">
                      <EventCard event={e} priority={idx === 0} />
                      <div className="event-compare-toggle-row">
                        <button
                          type="button"
                          className={`pill-btn ${selected ? "is-active" : ""}`}
                          onClick={() => toggleCompare(e.slug)}
                          disabled={!selected && compareSlugs.length >= 3}
                          data-testid={`event-compare-toggle-${e.slug}`}
                        >
                          {t(selected ? "p20EventCompareSelected" : "p20EventCompareAdd")}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <Empty>{t("noEvents")}</Empty>
            )}
            <PublicEventPrizeSimulatorCard />
          </section>
        </main>
        <Footer />
      </div>
    </div>
  );
}
export function EventPage({
  slug,
  entryUrl,
  adjacent,
}: {
  slug: string;
  entryUrl?: string;
  adjacent?: {
    prev: { slug: string; title: string } | null;
    next: { slug: string; title: string } | null;
  };
}) {
  const { t, locale } = useLocale();
  const result = useResource<EventDetail>(`/events/${encodeURIComponent(slug)}`);
  const action = useAction();
  async function join() {
    if (!result.data) return;
    const joined = await action.run(
      () => api(`/events/${result.data!.event.id}/join`, {}),
      t("joined"),
    );
    if (joined) await result.reload();
  }
  const e = result.data?.event;
  return (
    <div className="p28-public-glass-shell p29-public-glass-page">
      <PublicAmbientStage variant="eventBanner" />
      <div className="p28-public-glass-content">
        <PublicNav />
        <main className="public-page event-detail-page" id="main">
          <section className="wrap events-page">
            {result.loading ? (
              <Loading />
            ) : result.error ? (
              <>
                <Notice error message={t("unavailable")} />
                <ButtonLink href="/events">{t("eventLink")}</ButtonLink>
              </>
            ) : (
              e && (
                <>
                  <div className="event-detail-hero">
                    <Image
                      src="/assets/events/ruvora-event.webp"
                      alt=""
                      fill
                      priority
                      sizes="90vw"
                    />
                    <div>
                      <span className="pill">
                        <Trophy size={14} />
                        {t("eventTag")}
                      </span>
                      <h1>{e.localizedContent?.[locale]?.title || e.title}</h1>
                      <p>{e.localizedContent?.[locale]?.description || e.description}</p>
                      {e.sponsor && (
                        <span className="event-sponsor">
                          {t("p2Sponsor")} {e.sponsor}
                        </span>
                      )}
                      <div className="form-actions no-print" style={{ marginTop: 14 }}>
                        <button
                          className="button"
                          onClick={join}
                          disabled={action.busy || result.data?.joined || e.state !== "ACTIVE"}
                        >
                          {t(
                            action.busy ? "working" : result.data?.joined ? "joined" : "joinEvent",
                          )}
                          <ArrowUpRight size={16} />
                        </button>
                        <a
                          href={`/api/events/${encodeURIComponent(e.slug)}/event-kit-zip?lang=${locale}`}
                          className="button button-secondary"
                          title={t("p19EventKitZipHint")}
                          download
                          data-testid="public-event-kit-zip-btn"
                        >
                          <Package size={15} aria-hidden="true" />
                          {t("p19EventKitZipBtn")}
                        </a>
                        {e.settlement && (
                          <a
                            href={`/api/events/${encodeURIComponent(e.slug)}/settlement-proof`}
                            className="button button-secondary"
                            title={t("p19EventSettlementProofHint")}
                            download
                            data-testid="public-event-settlement-proof-btn"
                          >
                            <ShieldCheck size={15} aria-hidden="true" />
                            {t("p19EventSettlementProofBtn")}
                          </a>
                        )}
                        <button
                          type="button"
                          className="button button-secondary"
                          onClick={() => window.print()}
                          data-testid="public-event-print-btn"
                        >
                          <Printer size={15} aria-hidden="true" />
                          {t("p19EventPrintBtn")}
                        </button>
                      </div>
                      {action.notice && <Notice message={action.notice} error={action.failed} />}
                    </div>
                  </div>
                  {e.isDemo && <p className="profile-disclaimer">{t("development")}</p>}
                  {e.coHosts && e.coHosts.length > 0 && (
                    <section
                      className="panel"
                      style={{ marginBottom: 16 }}
                      data-testid="event-official-cohosts"
                    >
                      <div
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          alignItems: "center",
                          gap: 10,
                        }}
                      >
                        <strong style={{ fontSize: "0.86rem" }}>
                          {t("p29CoHostPublicSectionTitle")}:
                        </strong>
                        <div className="p29-cohost-strip">
                          {e.coHosts.map((ch) =>
                            ch.handle ? (
                              <Link
                                key={ch.id}
                                href={`/@${encodeURIComponent(ch.handle)}`}
                                className="p29-cohost-chip"
                                data-testid={`event-cohost-chip-${ch.handle}`}
                              >
                                <BadgeCheck size={13} aria-hidden="true" />
                                <span>{ch.displayName}</span>
                                <small style={{ opacity: 0.72 }}>@{ch.handle}</small>
                              </Link>
                            ) : (
                              <span key={ch.id} className="p29-cohost-chip">
                                <BadgeCheck size={13} aria-hidden="true" />
                                <span>{ch.displayName}</span>
                              </span>
                            ),
                          )}
                        </div>
                      </div>
                    </section>
                  )}
                  <EventCountdownBar slug={e.slug} startAt={e.startAt} endAt={e.endAt} />
                  {(e.configuration?.milestones?.length || result.data?.personal) && (
                    <EventMilestoneProgressCard
                      points={result.data?.personal?.points || 0}
                      milestones={
                        e.configuration?.milestones && e.configuration.milestones.length > 0
                          ? e.configuration.milestones
                          : [
                              { points: 20, title: { en: "Starter", fr: "Départ" } },
                              { points: 60, title: { en: "Momentum", fr: "Élan" } },
                              { points: 150, title: { en: "Champion", fr: "Champion" } },
                            ]
                      }
                    />
                  )}
                  <TrackedShare
                    surface="EVENT"
                    targetId={e.id}
                    entryUrl={entryUrl}
                    cardUrl={"/share-card/event/" + e.slug}
                  />
                  {result.data && result.data.leaderboard.length > 0 && (
                    <EventTop3Podium leaderboard={result.data.leaderboard} />
                  )}
                  <div className="event-detail-stats">
                    <div>
                      <small>{t("p2PrizePool")}</small>
                      <strong>{minorMoney(e.fundedMinor ?? "0", locale)}</strong>
                    </div>
                    <div>
                      <small>{t("p2YourRank")}</small>
                      <strong>{result.data?.personal?.rank ?? "—"}</strong>
                    </div>
                    <div>
                      <small>{t("p2YourPrize")}</small>
                      <strong>{minorMoney(result.data?.personalPrizeMinor ?? "0", locale)}</strong>
                    </div>
                    <div>
                      <small>{t("participantsCount")}</small>
                      <strong>{e.participantCount || 0}</strong>
                    </div>
                    <div>
                      <small>{t("ends")}</small>
                      <strong>{new Date(e.endAt).toLocaleDateString(locale)}</strong>
                    </div>
                    <div>
                      <small>{t("eventPoints")}</small>
                      <strong>{result.data?.personal?.points || 0}</strong>
                    </div>
                  </div>
                  <div className="event-detail-body">
                    <section className="panel">
                      <div className="panel-header">
                        <h3>{t(e.settlement ? "p2FrozenRanking" : "leaderboard")}</h3>
                        <Users size={19} />
                      </div>
                      {!result.data?.leaderboard.length ? (
                        <Empty>{t("noRanking")}</Empty>
                      ) : (
                        <div className="table-scroll">
                          <table>
                            <thead>
                              <tr>
                                <th>#</th>
                                <th>{t("participants")}</th>
                                <th>{t("eventPoints")}</th>
                              </tr>
                            </thead>
                            <tbody>
                              {result.data.leaderboard.map((row) => (
                                <tr key={row.userId}>
                                  <td>{row.rank}</td>
                                  <td>
                                    <Link href={`/@${row.handle}`}>
                                      <strong>{row.displayName}</strong>
                                      <small>@{row.handle}</small>
                                    </Link>
                                  </td>
                                  <td className="number">{row.points.toLocaleString(locale)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </section>
                    <section className="panel">
                      <h3>{t("rules")}</h3>
                      <p>
                        {e.localizedContent?.[locale]?.rules ||
                          (typeof e.rules === "string"
                            ? e.rules
                            : e.rules?.[locale] || e.rules?.en || t("eventRuleText"))}
                      </p>
                      <p className="field-hint">
                        {t("p2RulesVersion")}: {e.configVersion}
                      </p>
                      <p>
                        {t(
                          BigInt(e.prizeBudgetMinor ?? "0") > 0n
                            ? "p2FundedPrizeNote"
                            : "p2NoPrize",
                        )}
                      </p>
                      {e.configuration?.milestones?.map((m) => (
                        <div className="event-milestone" key={m.points}>
                          <Sparkles size={17} />
                          <span>{m.title[locale]}</span>
                          <strong>
                            {m.points} {t("eventPoints")}
                          </strong>
                        </div>
                      ))}
                      {e.configuration?.rewardTiers?.map((tier) => (
                        <div className="event-milestone" key={tier.fromRank}>
                          <span>
                            #{tier.fromRank}
                            {tier.toRank > tier.fromRank ? "–" + tier.toRank : ""}
                          </span>
                          <strong>{(tier.shareBps / 100).toLocaleString(locale)}%</strong>
                        </div>
                      ))}
                      {e.settlement && <p className="field-hint">{t("p2SettlementNote")}</p>}
                      <div className="form-actions">
                        <ButtonLink href="/app/opportunities" secondary small>
                          {t("opportunities")}
                        </ButtonLink>
                      </div>
                    </section>
                  </div>
                  {adjacent && (
                    <SequentialEntityNav
                      kind="event"
                      prev={
                        adjacent.prev
                          ? { href: `/events/${adjacent.prev.slug}`, title: adjacent.prev.title }
                          : null
                      }
                      next={
                        adjacent.next
                          ? { href: `/events/${adjacent.next.slug}`, title: adjacent.next.title }
                          : null
                      }
                    />
                  )}
                </>
              )
            )}
          </section>
        </main>
        <Footer />
      </div>
    </div>
  );
}
export function LegalPage({ kind }: { kind: "privacy" | "terms" }) {
  return <EnrichedLegalDocumentPage kind={kind} />;
}
export function NotFoundPage() {
  const { t } = useLocale();
  return (
    <>
      <PublicNav />
      <main className="public-page" id="main">
        <div className="error-page">
          <h1>{t("notFound")}</h1>
          <p>{t("notFoundDescription")}</p>
          <ButtonLink href="/">{t("backHome")}</ButtonLink>
        </div>
      </main>
      <Footer />
    </>
  );
}
