"use client";

import { useState } from "react";
import {
  ArrowUpRight,
  Briefcase,
  Clock,
  ExternalLink,
  Megaphone,
  Monitor,
  Smartphone,
  Sparkles,
} from "lucide-react";
import { useLocale } from "@/i18n/provider";
import type { ProfileTheme } from "@/lib/types";
import type { CreatorServiceOffer, SpotlightBanner } from "@/lib/pass13";
import { AvatarBadge, Eyebrow } from "./ui";

export interface LiveProfilePreviewProps {
  displayName: string;
  handle: string;
  bio: string;
  category: string;
  theme: ProfileTheme;
  avatarUrl: string | null;
  spotlightBanner: SpotlightBanner | null;
  serviceOffers: CreatorServiceOffer[];
  socials: { platform: string; url: string; followers: string }[];
  links: { title: string; url: string; pinned: boolean }[];
}

/**
 * Sticky real-time preview of /@handle displayed beside ProfileForm on /app/settings.
 * Strictly client-side preview with zero network requests and instant theme/content updates.
 */
export function LiveProfilePreview(props: LiveProfilePreviewProps) {
  const { t } = useLocale();
  const [mode, setMode] = useState<"mobile" | "og" | "desktop">("mobile");
  const activeLinks = props.links.filter((l) => l.title.trim() && l.url.trim());
  const activeSocials = props.socials.filter((s) => s.platform.trim());
  const cleanHandle = props.handle.trim().replace(/^@/, "") || "handle";

  return (
    <aside
      className="panel live-preview-shell"
      data-testid="live-profile-preview"
      aria-label={t("p13LivePreviewTitle")}
    >
      <div className="section-head-inline">
        <div>
          <Eyebrow>{t("p13LivePreviewEyebrow")}</Eyebrow>
          <h3>{t("p13LivePreviewTitle")}</h3>
        </div>
        <div className="pill-row" role="group" aria-label={t("p13LivePreviewTitle")}>
          <button
            type="button"
            className={`pill-btn ${mode === "mobile" ? "is-active" : ""}`}
            onClick={() => setMode("mobile")}
            data-testid="preview-mode-mobile"
          >
            <Smartphone size={14} /> {t("p13PreviewModeMobile")}
          </button>
          <button
            type="button"
            className={`pill-btn ${mode === "og" ? "is-active" : ""}`}
            onClick={() => setMode("og")}
            data-testid="preview-mode-og"
          >
            <Sparkles size={14} /> {t("p17PreviewModeOg")}
          </button>
          <button
            type="button"
            className={`pill-btn ${mode === "desktop" ? "is-active" : ""}`}
            onClick={() => setMode("desktop")}
            data-testid="preview-mode-desktop"
          >
            <Monitor size={14} /> {t("p13PreviewModeDesktop")}
          </button>
        </div>
      </div>
      <p className="muted-copy">{t("p13LivePreviewHint")}</p>

      {mode === "og" ? (
        <div className="live-preview-og-card" data-testid="preview-og-card-frame">
          <div className="live-preview-og-banner">
            <span className="pill-tag" style={{ width: "fit-content" }}>
              RUVORA LINK · @{cleanHandle}
            </span>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <AvatarBadge
                avatarUrl={props.avatarUrl}
                name={props.displayName || cleanHandle}
                size={52}
              />
              <div>
                <strong style={{ display: "block", fontSize: "1.08rem", color: "#f4f0e8" }}>
                  {props.displayName.trim() || `@${cleanHandle}`}
                </strong>
                <small style={{ color: "#edbd89" }}>
                  {props.category.trim() || "Creator"} · {activeLinks.length}{" "}
                  {t("p17LandingTabLinks")}
                </small>
              </div>
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
            <small style={{ color: "#edbd89", fontFamily: "ui-monospace, monospace" }}>
              ruvora.app/@{cleanHandle}
            </small>
            <strong style={{ color: "#f4f0e8" }}>
              {props.displayName.trim() || `@${cleanHandle}`} · Ruvora
            </strong>
            <p className="muted-copy" style={{ margin: 0, fontSize: "0.82rem" }}>
              {props.bio.trim() || t("p2SiteDescription")}
            </p>
          </div>
        </div>
      ) : (
        <div
          className={`live-preview-device theme-${props.theme} ${mode === "desktop" ? "is-desktop" : "is-mobile"}`}
        >
          <div className="live-preview-notch" aria-hidden="true">
            <span>ruvora.app/@{cleanHandle}</span>
          </div>

          <div className="live-preview-inner">
            {props.spotlightBanner && props.spotlightBanner.title.trim().length > 0 && (
              <div className="live-preview-spotlight" data-testid="preview-spotlight-banner">
                <span className="pill-tag">
                  <Megaphone size={12} /> {t("p13SpotlightActiveBadge")}
                </span>
                <strong>{props.spotlightBanner.title}</strong>
                {props.spotlightBanner.ctaLabel && (
                  <span className="live-preview-spotlight-cta">
                    {props.spotlightBanner.ctaLabel} <ArrowUpRight size={13} />
                  </span>
                )}
              </div>
            )}

            <div className="live-preview-identity">
              <AvatarBadge
                avatarUrl={props.avatarUrl}
                name={props.displayName || cleanHandle}
                size={64}
              />
              <strong>{props.displayName.trim() || `@${cleanHandle}`}</strong>
              <span className="live-preview-handle">
                @{cleanHandle} · {props.category.trim() || "Creator"}
              </span>
              {props.bio.trim() && <p className="live-preview-bio">{props.bio.trim()}</p>}
            </div>

            {activeSocials.length > 0 && (
              <div className="live-preview-socials">
                {activeSocials.slice(0, 4).map((social, idx) => (
                  <span key={`${social.platform}-${idx}`} className="live-preview-chip">
                    {social.platform}
                  </span>
                ))}
              </div>
            )}

            {props.serviceOffers.length > 0 && (
              <div className="live-preview-ratecard" data-testid="preview-rate-card">
                <span className="live-preview-subhead">
                  <Briefcase size={13} /> {t("p13RateCardPublicEyebrow")}
                </span>
                {props.serviceOffers.slice(0, 3).map((offer) => (
                  <div key={offer.id} className="live-preview-rate-row">
                    <span>{offer.title}</span>
                    <strong>{offer.indicativePriceLabel}</strong>
                  </div>
                ))}
              </div>
            )}

            {activeLinks.length > 0 && (
              <div className="live-preview-links">
                {activeLinks.slice(0, 5).map((link, idx) => (
                  <div key={`${link.title}-${idx}`} className="live-preview-link-pill">
                    <span>
                      {link.pinned && <Sparkles size={12} />} {link.title}
                    </span>
                    <ExternalLink size={13} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </aside>
  );
}

/** Pinned temporary announcement banner rendered at the top of public /@handle. */
export function PublicSpotlightBanner({ banner }: { banner: SpotlightBanner | null }) {
  const { t } = useLocale();
  if (!banner || !banner.title.trim()) return null;

  return (
    <div className="public-spotlight-banner" data-testid="public-spotlight-banner" role="region">
      <div className="public-spotlight-copy">
        <span className="pill-tag">
          <Megaphone size={13} /> {t("p13SpotlightActiveBadge")}
        </span>
        <strong>{banner.title}</strong>
      </div>
      {banner.ctaUrl && (
        <a
          href={banner.ctaUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="button button-small"
        >
          {banner.ctaLabel?.trim() || t("visitDestination")}
          <ArrowUpRight size={14} />
        </a>
      )}
    </div>
  );
}

/**
 * Public indicative Creator Rate Card rendered on /@handle.
 * Strictly declarative (0 EUR / 0 RU); clicking "Request this format" pre-fills the Brand Inquiry form.
 */
export function PublicRateCardSection({
  offers,
  onRequestFormat,
}: {
  offers: CreatorServiceOffer[];
  onRequestFormat?: (offer: CreatorServiceOffer) => void;
}) {
  const { t } = useLocale();
  if (!offers || offers.length === 0) return null;

  return (
    <section className="panel public-rate-card" data-testid="public-rate-card">
      <div className="section-head-inline">
        <div>
          <Eyebrow>{t("p13RateCardPublicEyebrow")}</Eyebrow>
          <h3>
            <Briefcase size={16} /> {t("p13RateCardPublicTitle")}
          </h3>
        </div>
      </div>
      <p className="muted-copy">{t("p13RateCardPublicDisclaimer")}</p>
      <div className="rate-card-grid">
        {offers.map((offer) => (
          <article key={offer.id} className="rate-card-item">
            <div className="rate-card-head">
              <span className="pill-tag">{offer.platform}</span>
              <strong className="rate-card-price">{offer.indicativePriceLabel}</strong>
            </div>
            <h4>{offer.title}</h4>
            {offer.description && <p className="muted-copy">{offer.description}</p>}
            <div className="rate-card-foot">
              <span className="rate-card-turnaround">
                <Clock size={13} /> {offer.turnaroundDays}
                {t("p13RateCardDaysSuffix")}
              </span>
              {onRequestFormat && (
                <button
                  type="button"
                  className="button button-small button-secondary"
                  onClick={() => onRequestFormat(offer)}
                  data-testid={`request-rate-card-${offer.id}`}
                >
                  {t("p13RateCardRequestCta")}
                  <ArrowUpRight size={14} />
                </button>
              )}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
