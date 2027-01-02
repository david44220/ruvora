"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowUpRight, Check, Copy, Link2, Search, Sparkles, Tag } from "lucide-react";
import { useLocale } from "@/i18n/provider";
import { serializeDirectoryQuery } from "@/lib/pass17";
import type { PublicDealsData } from "@/server/explore";
import { useToast } from "./toast";
import { AvatarBadge, Empty, Eyebrow, Footer, PublicNav } from "./ui";
import { PublicAmbientStage } from "./pass28-public-bento-ux";
import { VerifiedBrandSeal } from "./pass29-pricing-and-public-ux";

export function DealsDirectoryView({
  initial,
  initialFilters,
}: {
  initial: PublicDealsData;
  initialFilters?: { q?: string; category?: string; platform?: string };
}) {
  const { t, locale } = useLocale();
  const { showToast } = useToast();
  const [query, setQuery] = useState(initialFilters?.q ?? "");
  const [category, setCategory] = useState(initialFilters?.category ?? "");
  const [platform, setPlatform] = useState(initialFilters?.platform ?? "");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  function syncDealsUrl(next: { q: string; category: string; platform: string }) {
    if (typeof window === "undefined") return;
    const qs = serializeDirectoryQuery(next);
    window.history.replaceState(null, "", qs ? `/deals?${qs}` : "/deals");
  }

  async function copySearchLink() {
    if (typeof window === "undefined") return;
    syncDealsUrl({ q: query, category, platform });
    try {
      await navigator.clipboard.writeText(window.location.href);
      showToast(t("p17DirSearchCopiedToast"), "success");
    } catch {
      showToast(t("p17DirSearchCopiedToast"), "info");
    }
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return initial.deals.filter((deal) => {
      if (category && deal.category !== category) return false;
      if (platform && !deal.platforms.includes(platform)) return false;
      if (!q) return true;
      return (
        deal.code.toLowerCase().includes(q) ||
        deal.campaignName.toLowerCase().includes(q) ||
        deal.advertiserName.toLowerCase().includes(q) ||
        deal.creatorName.toLowerCase().includes(q) ||
        deal.creatorHandle.toLowerCase().includes(q) ||
        deal.discountLabel.toLowerCase().includes(q)
      );
    });
  }, [initial.deals, query, category, platform]);

  async function copyCode(id: string, code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedId(id);
      showToast(`${t("p12DealsCodeCopied")}: ${code}`, "success");
      window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 2000);
    } catch {
      showToast(code, "info");
    }
  }

  return (
    <div className="public-shell p28-public-glass-shell">
      <PublicAmbientStage variant="heroCard" />
      <div className="p28-public-glass-content">
        <PublicNav />
        <main id="main" className="wrap public-page-stack deals-directory">
          <header className="explore-hero panel">
            <div className="explore-hero-copy">
              <Eyebrow>{t("p12DealsEyebrow")}</Eyebrow>
              <h1>{t("p12DealsTitle")}</h1>
              <p className="muted-copy">{t("p12DealsSubtitle")}</p>
              {initial.development && <span className="dev-badge">{t("development")}</span>}
            </div>
            <div className="deals-hero-stats">
              <div className="metric-pill">
                <Tag size={16} />
                <strong>{filtered.length}</strong>
                <span>{t("p12LandingStatDeals")}</span>
              </div>
              <Link href="/explore" className="button button-small button-secondary">
                {t("p7NavExplore")}
                <ArrowUpRight size={15} />
              </Link>
            </div>
          </header>

          <section className="panel deals-filters" aria-label={t("p12DealsTitle")}>
            <div className="deals-filter-row">
              <label className="search-input-wrap">
                <Search size={16} />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => {
                    const nextQ = e.target.value;
                    setQuery(nextQ);
                    syncDealsUrl({ q: nextQ, category, platform });
                  }}
                  placeholder={t("p12DealsSearchPlaceholder")}
                  aria-label={t("p12DealsSearchPlaceholder")}
                  data-testid="deals-search-input"
                />
              </label>
              <select
                value={category}
                onChange={(e) => {
                  const nextCat = e.target.value;
                  setCategory(nextCat);
                  syncDealsUrl({ q: query, category: nextCat, platform });
                }}
                aria-label={t("p12DealsAllCategories")}
              >
                <option value="">{t("p12DealsAllCategories")}</option>
                {initial.categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              <select
                value={platform}
                onChange={(e) => {
                  const nextPlat = e.target.value;
                  setPlatform(nextPlat);
                  syncDealsUrl({ q: query, category, platform: nextPlat });
                }}
                aria-label={t("p12DealsAllNetworks")}
              >
                <option value="">{t("p12DealsAllNetworks")}</option>
                {initial.platforms.map((net) => (
                  <option key={net} value={net}>
                    {net}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="button button-small button-secondary"
                onClick={() => void copySearchLink()}
                data-testid="deals-copy-search-btn"
              >
                <Link2 size={14} />
                {t("p17DirCopySearchBtn")}
              </button>
            </div>
          </section>

          {filtered.length === 0 ? (
            <Empty>{t("p12DealsEmpty")}</Empty>
          ) : (
            <section className="deals-grid" data-testid="deals-grid">
              {filtered.map((deal) => (
                <article key={deal.id} className="panel deal-card">
                  <div className="deal-card-top">
                    <div className="deal-creator-chip">
                      <AvatarBadge
                        avatarUrl={deal.creatorAvatarUrl}
                        name={deal.creatorName}
                        size={36}
                      />
                      <div>
                        <Link href={`/@${deal.creatorHandle}`} className="deal-creator-link">
                          {deal.creatorName}
                        </Link>
                        <span className="deal-brand-meta">
                          @{deal.creatorHandle} · {deal.advertiserName}
                        </span>
                      </div>
                    </div>
                    <div
                      style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}
                    >
                      {deal.verifiedBrand && <VerifiedBrandSeal compact />}
                      {deal.featured && (
                        <span
                          className="p28-featured-badge"
                          data-testid={`p28-deal-featured-${deal.campaignId}`}
                        >
                          <Sparkles size={11} aria-hidden="true" />
                          <span>{t("p28FeaturedBadge")}</span>
                        </span>
                      )}
                      <span className="pill-tag">{deal.category}</span>
                    </div>
                  </div>

                  <h2 className="deal-title">{deal.campaignName}</h2>
                  {deal.discountLabel && (
                    <p className="deal-discount-highlight">
                      <Sparkles size={14} />
                      {deal.discountLabel}
                    </p>
                  )}
                  <p className="muted-copy deal-desc">{deal.campaignDescription}</p>

                  <div className="deal-code-bar">
                    <code className="deal-code-value">{deal.code}</code>
                    <button
                      type="button"
                      className="button button-small"
                      onClick={() => copyCode(deal.id, deal.code)}
                      data-testid={`copy-deal-code-${deal.code}`}
                    >
                      {copiedId === deal.id ? <Check size={14} /> : <Copy size={14} />}
                      {copiedId === deal.id ? t("p12DealsCodeCopied") : t("p12DealsCopyCode")}
                    </button>
                  </div>

                  <div className="deal-meta-row">
                    <span>
                      {deal.usesCount} {t("p12DealsUsesLabel")}
                      {deal.maxUses ? ` / ${deal.maxUses}` : ""}
                    </span>
                    {deal.expiresAt && (
                      <span>
                        {t("p12DealsExpiresLabel")}{" "}
                        {new Date(deal.expiresAt).toLocaleDateString(
                          locale === "fr" ? "fr-FR" : "en-US",
                        )}
                      </span>
                    )}
                  </div>

                  <div className="deal-card-foot">
                    <span className="deal-disclosure">{t("p12DealsDisclosure")}</span>
                    <Link href={deal.trackedUrl} className="button button-small button-secondary">
                      {t("p12DealsOpenOffer")}
                      <ArrowUpRight size={14} />
                    </Link>
                  </div>
                </article>
              ))}
            </section>
          )}

          <section className="panel deals-cta-banner">
            <div>
              <h3>{t("p12DealsPromoCta")}</h3>
              <p className="muted-copy">{t("p12LandingDualCreatorDesc")}</p>
            </div>
            <Link href="/register" className="button button-small">
              {t("p12LandingDualCreatorCta")}
              <ArrowUpRight size={15} />
            </Link>
          </section>
        </main>
        <Footer />
      </div>
    </div>
  );
}
