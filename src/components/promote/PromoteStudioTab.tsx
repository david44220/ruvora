"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  ArrowUpRight,
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Megaphone,
  Package,
  QrCode,
  Share2,
  Sparkles,
  Trophy,
} from "lucide-react";
import { useLocale } from "@/i18n/provider";
import {
  PROMOTABLE_CHANNELS,
  SOCIAL_CHANNEL_META,
  buildEventSocialTemplate,
  buildExternalShareIntents,
  buildSocialPostTemplate,
  channelLabel,
  type ScriptAngle,
  type SocialChannel,
} from "@/lib/social-channels";
import { Empty, Eyebrow, Notice } from "../ui";
import { PromoQrBox } from "../pass04-creator";
import { VideoScriptAndCarouselPanel } from "../pass09-studio";
import { SocialOgPreviewCard } from "../pass12-visibility";
import { LegalDisclosureAssistant } from "../pass16-clarity";
import { InteractiveProfileEmbedConfigurator } from "../pass18-clarity-crypto";
import { LiveThreeInOneCreativeVisualizer } from "../pass22-security-merkle-ux";
import { useToast } from "../toast";
import { MATCH_REASON_LABELS, type PromoteCampaignItem, type PromoteHubData } from "./types";

export interface PromoteStudioTabProps {
  hub: PromoteHubData;
  target: string;
  setTarget: (next: string) => void;
  channel: SocialChannel;
  setChannel: (next: SocialChannel) => void;
  cardFormat: "story" | "square" | "banner";
  setCardFormat: (next: "story" | "square" | "banner") => void;
  activeCampaign: PromoteCampaignItem | null;
  absoluteShareUrl: string;
  cardPreviewUrl: string | null;
  copiedFlag: string | null;
  linkAction: { busy: boolean; notice: string | null; failed: boolean };
  shareAction: { busy: boolean; notice: string | null; failed: boolean };
  onGenerateLink: () => Promise<string>;
  onCopyLink: () => Promise<void>;
  onCopyPost: (caption: string) => Promise<void>;
  onNativeShare: (caption: string) => Promise<void>;
  onRecordTelemetry: () => Promise<void>;
}

export default function PromoteStudioTab({
  hub,
  target,
  setTarget,
  channel,
  setChannel,
  cardFormat,
  setCardFormat,
  activeCampaign,
  absoluteShareUrl,
  cardPreviewUrl,
  copiedFlag,
  linkAction,
  shareAction,
  onGenerateLink,
  onCopyLink,
  onCopyPost,
  onNativeShare,
  onRecordTelemetry,
}: PromoteStudioTabProps) {
  const { t, locale } = useLocale();
  const { showToast } = useToast();
  const [focusMode, setFocusMode] = useState<"all" | "essential" | "visuals" | "kits">("all");
  const [captionEdit, setCaptionEdit] = useState<{ base: string; text: string } | null>(null);
  const [embedCopied, setEmbedCopied] = useState(false);
  const [showOfferEmbedPreview, setShowOfferEmbedPreview] = useState(false);
  const [embedStyle, setEmbedStyle] = useState<"obsidian" | "champagne" | "compact">("obsidian");
  const [scriptAngle, setScriptAngle] = useState<ScriptAngle>("STORYTELLING");
  const [selectedEventId, setSelectedEventId] = useState<string>(hub.events?.[0]?.id ?? "");
  const [eventFormat, setEventFormat] = useState<"story" | "square" | "banner">("story");
  const [eventCopyFlag, setEventCopyFlag] = useState<"link" | "script" | null>(null);

  const template = useMemo(() => {
    const fallbackUrl =
      absoluteShareUrl ||
      (hub.user.handle && typeof window !== "undefined"
        ? `${window.location.origin}/@${hub.user.handle}`
        : "https://ruvora.app");
    if (target === "REFERRAL") {
      return buildSocialPostTemplate({
        kind: "REFERRAL",
        locale,
        channel,
        angle: scriptAngle,
        url: fallbackUrl,
        creatorHandle: hub.user.handle,
      });
    }
    if (activeCampaign) {
      return buildSocialPostTemplate({
        kind: "CAMPAIGN",
        locale,
        channel,
        angle: scriptAngle,
        url: fallbackUrl,
        creatorHandle: hub.user.handle,
        campaignName: activeCampaign.name,
        campaignDescription: activeCampaign.description,
        headline: activeCampaign.creativeBrief?.headline,
        talkingPoints: activeCampaign.creativeBrief?.talkingPoints,
        hashtags: activeCampaign.creativeBrief?.hashtags,
        cta: activeCampaign.creativeBrief?.cta,
        disclosureNote: activeCampaign.creativeBrief?.disclosureNote,
        suggestedHooks: activeCampaign.creativeBrief?.suggestedHooks,
        promoCode: activeCampaign.promoCode?.code ?? null,
        discountLabel: activeCampaign.promoCode?.discountLabel ?? null,
      });
    }
    return buildSocialPostTemplate({
      kind: "PROFILE",
      locale,
      channel,
      angle: scriptAngle,
      url: fallbackUrl,
      creatorHandle: hub.user.handle,
    });
  }, [absoluteShareUrl, hub.user.handle, target, activeCampaign, locale, channel, scriptAngle]);

  const intents = buildExternalShareIntents(
    absoluteShareUrl ||
      (typeof window !== "undefined" ? window.location.origin : "https://ruvora.app"),
    template.hook,
  );

  const events = hub.events ?? [];
  const activeEvent = events.find((e) => e.id === selectedEventId) ?? events[0] ?? null;
  const activeEventTitle = activeEvent
    ? activeEvent.localizedContent?.[locale]?.title || activeEvent.title
    : "";
  const activeEventDesc = activeEvent
    ? activeEvent.localizedContent?.[locale]?.description || activeEvent.description
    : "";
  const activeEventAbsUrl =
    activeEvent && typeof window !== "undefined"
      ? new URL(activeEvent.shareUrl, window.location.origin).href
      : (activeEvent?.shareUrl ?? "");
  const eventTemplate = activeEvent
    ? buildEventSocialTemplate({
        locale,
        title: activeEventTitle,
        description: activeEventDesc,
        url: activeEventAbsUrl,
        startAt: activeEvent.startAt,
        endAt: activeEvent.endAt,
      })
    : null;
  const eventCardUrl = activeEvent
    ? `/share-card/event/${encodeURIComponent(activeEvent.slug)}?format=${eventFormat}&lang=${locale}${
        hub.user.handle ? `&creator=${encodeURIComponent(hub.user.handle)}` : ""
      }`
    : null;

  async function copyOfferEmbed() {
    if (!hub.user.handle || !activeCampaign) return;
    const origin = typeof window !== "undefined" ? window.location.origin : "https://ruvora.app";
    const snippet = `<iframe src="${origin}/embed/offer/${encodeURIComponent(hub.user.handle)}/${encodeURIComponent(activeCampaign.id)}?theme=${embedStyle}" width="100%" height="${embedStyle === "compact" ? 240 : 290}" style="border:0;border-radius:16px;overflow:hidden" loading="lazy" title="${activeCampaign.name.replace(/"/g, "")}"></iframe>`;
    await navigator.clipboard.writeText(snippet);
    setEmbedCopied(true);
    showToast(t("p11EmbedOfferCopied"), "success");
    setTimeout(() => setEmbedCopied(false), 2000);
  }

  async function copyEventText(kind: "link" | "script", value: string) {
    if (!value) return;
    await navigator.clipboard.writeText(value);
    setEventCopyFlag(kind);
    showToast(t("p12ToastCopied"), "success");
    setTimeout(() => setEventCopyFlag((cur) => (cur === kind ? null : cur)), 2000);
  }

  const effectiveCaption =
    captionEdit?.base === template.caption ? captionEdit.text : template.caption;

  return (
    <div
      id="promote-panel-studio"
      role="tabpanel"
      aria-labelledby="promote-tab-studio"
      className="promote-stack"
    >
      <div
        className="studio-focus-bar"
        role="tablist"
        aria-label={t("p6StudioTitle")}
        data-testid="studio-focus-bar"
      >
        {(
          [
            { id: "all" as const, label: t("p16StudioFocusAll") },
            { id: "essential" as const, label: t("p16StudioFocusEssential") },
            { id: "visuals" as const, label: t("p16StudioFocusVisuals") },
            { id: "kits" as const, label: t("p16StudioFocusKits") },
          ] as const
        ).map((pill) => (
          <button
            key={pill.id}
            type="button"
            role="tab"
            aria-selected={focusMode === pill.id}
            className={`pill-btn ${focusMode === pill.id ? "is-active" : ""}`}
            onClick={() => setFocusMode(pill.id)}
            data-testid={`studio-focus-${pill.id}`}
          >
            {pill.label}
          </button>
        ))}
      </div>

      {/* #14 Live 3-in-1 Creative Visualizer (Story 9:16 + Post 1:1 + Social OG 16:9) */}
      {(focusMode === "all" || focusMode === "visuals") && (
        <LiveThreeInOneCreativeVisualizer
          handle={hub.user.handle}
          offerTitle={
            activeCampaign?.name ??
            (target === "REFERRAL" ? t("p6TargetReferral") : t("p6TargetProfile"))
          }
          hook={template.hook}
          angleLabel={scriptAngle}
          ctaUrl={
            absoluteShareUrl ||
            (hub.user.handle ? `https://ruvora.app/@${hub.user.handle}` : "https://ruvora.app")
          }
          promoCode={activeCampaign?.promoCode?.code ?? null}
          cardBaseUrl={cardPreviewUrl}
        />
      )}

      {/* Social Kit & Multi-Network Link Studio */}
      <section
        className={`panel promote-studio studio-focus-pane ${focusMode === "all" || focusMode === "essential" ? "" : "is-hidden-focus"}`}
      >
        <div className="panel-header">
          <div>
            <Eyebrow>{t("p6NavPromote")}</Eyebrow>
            <h2>{t("p6StudioTitle")}</h2>
            <p className="panel-description">{t("p6StudioSubtitle")}</p>
          </div>
          <span className="tag">
            <Megaphone size={13} /> {channelLabel(channel, locale)}
          </span>
        </div>

        <div className="form-grid">
          <label className="field full-width">
            {t("p6TargetLabel")}
            <select
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              aria-label={t("p6TargetLabel")}
            >
              {hub.user.handle && <option value="PROFILE">{t("p6TargetProfile")}</option>}
              <option value="REFERRAL">{t("p6TargetReferral")}</option>
              {hub.campaigns.map((c) => (
                <option key={c.id} value={`CAMPAIGN:${c.id}`}>
                  {t("p6TargetCampaignPrefix")}: {c.name}
                  {typeof c.relevanceScore === "number" ? ` · ${c.relevanceScore}%` : ""}
                  {c.promoCode ? ` (${c.promoCode.code})` : ""}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Smart Match Affinity Callout when a campaign is active */}
        {activeCampaign && typeof activeCampaign.relevanceScore === "number" && (
          <div className="smart-match-strip">
            <span className="tag tag-verified">
              <Sparkles size={12} />
              {t("p11SmartMatchLabel")} {activeCampaign.relevanceScore}%
            </span>
            {(activeCampaign.matchReasons ?? []).map((reason) => {
              const key = MATCH_REASON_LABELS[reason];
              return key ? (
                <span key={reason} className="tag">
                  {t(key)}
                </span>
              ) : null;
            })}
          </div>
        )}

        <div className="promote-channel-strip" role="group" aria-label={t("p6ChannelLabel")}>
          {PROMOTABLE_CHANNELS.map((ch) => (
            <button
              key={ch}
              type="button"
              onClick={() => {
                setChannel(ch);
                setCardFormat(SOCIAL_CHANNEL_META[ch].recommendedFormat);
              }}
              className={`chip-toggle ${channel === ch ? "chip-active" : ""}`}
              aria-pressed={channel === ch}
            >
              {channelLabel(ch, locale)}
            </button>
          ))}
        </div>

        <div className="promote-link-bar">
          <div className="promote-link-display">
            <small>
              {t("p6ActiveChannelLink")} <strong>{channelLabel(channel, locale)}</strong>
            </small>
            <code>{absoluteShareUrl || t("p6GenerateLinkBtn")}</code>
          </div>
          <div className="form-actions">
            <button
              type="button"
              className="button button-small"
              disabled={linkAction.busy}
              onClick={() => void onGenerateLink()}
            >
              {t(linkAction.busy ? "working" : "p6GenerateLinkBtn")}
            </button>
            <button
              type="button"
              className="button button-small button-secondary"
              onClick={() => void onCopyLink()}
            >
              {copiedFlag === "link" ? <Check size={14} /> : <Copy size={14} />}
              {t(copiedFlag === "link" ? "p6LinkCopied" : "p6CopyLinkBtn")}
            </button>
          </div>
        </div>
        {linkAction.notice && <Notice message={linkAction.notice} error={linkAction.failed} />}

        {/* Advertiser Media Kit + 1-Click ZIP + Offer Embed */}
        {activeCampaign && (
          <div className="promote-mediakit-box">
            <strong>{t("p6MediaKitTitle")}</strong>
            {activeCampaign.creativeBrief?.headline && (
              <p>{activeCampaign.creativeBrief.headline}</p>
            )}
            {activeCampaign.creativeBrief?.suggestedHooks &&
              activeCampaign.creativeBrief.suggestedHooks.length > 0 && (
                <div>
                  <small>{t("p6MediaKitHooks")}:</small>
                  <ul>
                    {activeCampaign.creativeBrief.suggestedHooks.map((h, i) => (
                      <li key={i}>{h}</li>
                    ))}
                  </ul>
                </div>
              )}
            {activeCampaign.creativeBrief?.disclosureNote && (
              <p className="field-hint">
                {t("p6MediaKitDisclosure")}:{" "}
                <code>{activeCampaign.creativeBrief.disclosureNote}</code>
              </p>
            )}
            <div className="form-actions" style={{ marginTop: 10 }}>
              {hub.user.handle && (
                <a
                  href={`/api/promote/media-kit-zip?campaignId=${encodeURIComponent(activeCampaign.id)}&lang=${locale}`}
                  className="button button-small"
                  download
                >
                  <Package size={14} />
                  {t("p11MediaZipBtn")}
                </a>
              )}
              <a
                href={`/api/campaigns/${encodeURIComponent(activeCampaign.id)}/brief-pdf?lang=${locale}`}
                className="button button-small button-secondary"
                download
              >
                <Download size={14} />
                {t("p8OfferDownloadBriefPdf")}
              </a>
              {hub.user.handle && (
                <>
                  <button
                    type="button"
                    className="button button-small button-secondary"
                    onClick={() => setShowOfferEmbedPreview((v) => !v)}
                    data-testid="toggle-offer-embed-preview"
                  >
                    <Eye size={14} />
                    {t("p12EmbedPreviewBtn")}
                  </button>
                  <button
                    type="button"
                    className="button button-small button-secondary"
                    onClick={() => void copyOfferEmbed()}
                  >
                    {embedCopied ? <Check size={14} /> : <Code2 size={14} />}
                    {t(embedCopied ? "p11EmbedOfferCopied" : "p11EmbedOfferCopy")}
                  </button>
                </>
              )}
              <Link
                href={`/offers/${encodeURIComponent(activeCampaign.id)}`}
                className="button button-small button-secondary"
              >
                {t("p8OfferViewDetails")}
                <ArrowUpRight size={14} />
              </Link>
            </div>
            {hub.user.handle && showOfferEmbedPreview && (
              <div className="embed-live-preview-box" data-testid="offer-embed-live-preview">
                <div className="section-head-inline">
                  <strong>{t("p12EmbedPreviewTitle")}</strong>
                  <div className="pill-row">
                    {(
                      [
                        { id: "obsidian", key: "p12EmbedThemeObsidian" },
                        { id: "champagne", key: "p12EmbedThemeChampagne" },
                        { id: "compact", key: "p12EmbedThemeCompact" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        className={`pill-btn ${embedStyle === opt.id ? "is-active" : ""}`}
                        onClick={() => setEmbedStyle(opt.id)}
                      >
                        {t(opt.key)}
                      </button>
                    ))}
                  </div>
                </div>
                <iframe
                  src={`/embed/offer/${encodeURIComponent(hub.user.handle)}/${encodeURIComponent(activeCampaign.id)}?theme=${embedStyle}`}
                  title={activeCampaign.name}
                  className="embed-live-iframe"
                  style={{ height: embedStyle === "compact" ? 250 : 300 }}
                  loading="lazy"
                />
              </div>
            )}
            {hub.user.handle && (
              <p className="field-hint" style={{ marginTop: 8 }}>
                {t("p11MediaZipHint")}
              </p>
            )}
          </div>
        )}

        {/* Ready-to-post copy & 1-click social shortcuts */}
        <div className="promote-kit-grid">
          <div className="promote-caption-col">
            <div className="promote-caption-header">
              <label htmlFor="promote-caption-text">{t("p6PostPreviewLabel")}</label>
              <span className="tag">{t("p6DisclosureBadge")}</span>
            </div>
            <div
              className="script-angle-bar"
              role="group"
              aria-label={t("p12AngleLabel")}
              data-testid="script-angle-pills"
            >
              {(
                [
                  { id: "STORYTELLING", key: "p12AngleStorytelling" },
                  { id: "PROOF", key: "p12AngleProof" },
                  { id: "QUICK_DEAL", key: "p12AngleQuickDeal" },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={scriptAngle === item.id}
                  className={`pill-btn ${scriptAngle === item.id ? "is-active" : ""}`}
                  onClick={() => setScriptAngle(item.id)}
                  data-testid={`angle-${item.id.toLowerCase()}`}
                >
                  {t(item.key)}
                </button>
              ))}
            </div>
            <textarea
              id="promote-caption-text"
              rows={7}
              value={effectiveCaption}
              onChange={(e) => setCaptionEdit({ base: template.caption, text: e.target.value })}
              className="promote-caption-textarea"
            />
            <LegalDisclosureAssistant
              caption={effectiveCaption}
              country={hub.user.country}
              channel={channel}
              onInsert={(updated) => setCaptionEdit({ base: template.caption, text: updated })}
            />
            <div className="form-actions">
              <button
                type="button"
                className="button button-small"
                onClick={() => void onCopyPost(effectiveCaption)}
              >
                {copiedFlag === "post" ? <Check size={14} /> : <Copy size={14} />}
                {t(copiedFlag === "post" ? "p6PostCopied" : "p6CopyPostBtn")}
              </button>
              <button
                type="button"
                className="button button-small button-secondary"
                onClick={() => void onNativeShare(effectiveCaption)}
              >
                <Share2 size={14} />
                {t("p6NativeShareBtn")}
              </button>
            </div>
            <div className="promote-intents">
              <small>{t("p6QuickShareTitle")}:</small>
              <div className="form-actions">
                <a
                  className="text-link"
                  href={intents.whatsapp}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => void onRecordTelemetry()}
                >
                  WhatsApp <ExternalLink size={12} />
                </a>
                <a
                  className="text-link"
                  href={intents.x}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => void onRecordTelemetry()}
                >
                  X <ExternalLink size={12} />
                </a>
                <a
                  className="text-link"
                  href={intents.telegram}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => void onRecordTelemetry()}
                >
                  Telegram <ExternalLink size={12} />
                </a>
                <a
                  className="text-link"
                  href={intents.linkedin}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => void onRecordTelemetry()}
                >
                  LinkedIn <ExternalLink size={12} />
                </a>
                <a
                  className="text-link"
                  href={intents.email}
                  onClick={() => void onRecordTelemetry()}
                >
                  Email <ExternalLink size={12} />
                </a>
              </div>
            </div>
            {shareAction.notice && (
              <Notice message={shareAction.notice} error={shareAction.failed} />
            )}
          </div>

          <div className="promote-qr-col">
            <div className="promote-qr-header">
              <QrCode size={15} />
              <strong>{t("p6QrQuickLabel")}</strong>
            </div>
            {absoluteShareUrl ? (
              <PromoQrBox url={absoluteShareUrl} label={channelLabel(channel, locale)} />
            ) : (
              <p className="field-hint">{t("p6GenerateLinkBtn")}</p>
            )}
          </div>
        </div>
      </section>

      {/* Live Social Link Open Graph Preview (X / WhatsApp / LinkedIn / Instagram Story) */}
      <div
        className={`promote-stack studio-focus-pane ${focusMode === "all" || focusMode === "visuals" ? "" : "is-hidden-focus"}`}
      >
        {cardPreviewUrl && (
          <SocialOgPreviewCard
            url={
              absoluteShareUrl ||
              (hub.user.handle ? `https://ruvora.app/@${hub.user.handle}` : "https://ruvora.app")
            }
            title={
              activeCampaign
                ? `${activeCampaign.name} · @${hub.user.handle || "ruvora"}`
                : `${hub.user.displayName} (@${hub.user.handle || "ruvora"}) · Ruvora`
            }
            description={
              activeCampaign
                ? activeCampaign.creativeBrief?.headline || activeCampaign.description
                : hub.user.bio || t("p2SiteDescription")
            }
            imageUrl={cardPreviewUrl.replace(/format=(story|square|banner)/, "format=banner")}
            storyImageUrl={cardPreviewUrl.replace(/format=(story|square|banner)/, "format=story")}
          />
        )}

        {/* Downloadable Multi-Format Visual Cards (9:16 / 1:1 / 16:9) */}
        {cardPreviewUrl && (
          <section className="panel promote-visuals">
            <div className="panel-header">
              <div>
                <h2>{t("p6VisualsTitle")}</h2>
                <p className="panel-description">{t("p6VisualsSubtitle")}</p>
              </div>
              <div className="form-actions">
                {(
                  [
                    ["story", "p6FormatStory"],
                    ["square", "p6FormatSquare"],
                    ["banner", "p6FormatBanner"],
                  ] as const
                ).map(([fmt, labelKey]) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setCardFormat(fmt)}
                    className={`chip-toggle ${cardFormat === fmt ? "chip-active" : ""}`}
                    aria-pressed={cardFormat === fmt}
                  >
                    {t(labelKey)}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ marginBottom: 14 }}>
              <p className="field-section-title" style={{ marginBottom: 6 }}>
                {t("p18VisualStripTitle")}
              </p>
              <p className="field-hint" style={{ marginBottom: 10 }}>
                {t("p18VisualStripHint")}
              </p>
              <div className="visual-format-mini-strip" data-testid="visual-format-mini-strip">
                {(
                  [
                    ["story", "p6FormatStory"],
                    ["square", "p6FormatSquare"],
                    ["banner", "p6FormatBanner"],
                  ] as const
                ).map(([fmt, labelKey]) => {
                  const thumbUrl = cardPreviewUrl.replace(
                    /format=(story|square|banner)/,
                    `format=${fmt}`,
                  );
                  return (
                    <button
                      key={fmt}
                      type="button"
                      className={`visual-format-thumb-btn ${cardFormat === fmt ? "is-active" : ""}`}
                      onClick={() => setCardFormat(fmt)}
                      data-testid={`visual-thumb-${fmt}`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element -- Dynamic server PNG card thumbnail */}
                      <img
                        src={thumbUrl}
                        alt={t(labelKey)}
                        className="visual-format-thumb-img"
                        loading="lazy"
                      />
                      <small>{t(labelKey)}</small>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="promote-card-preview-wrap">
              {/* eslint-disable-next-line @next/next/no-img-element -- Live dynamic server-rendered PNG card */}
              <img
                src={cardPreviewUrl}
                alt={t("p6VisualsTitle")}
                className={`promote-card-img promote-card-img-${cardFormat}`}
              />
              <div className="form-actions">
                <a
                  href={`${cardPreviewUrl}&download=1`}
                  download
                  className="button button-small"
                  onClick={() => void onRecordTelemetry()}
                >
                  <Download size={15} />
                  {t("p6DownloadPng")}
                </a>
                <a
                  href={cardPreviewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="button button-small button-secondary"
                >
                  {t("p6OpenCardTab")}
                  <ArrowUpRight size={15} />
                </a>
              </div>
            </div>
          </section>
        )}

        {/* Short-Form Video Scripts (15-30s) & 3-Slide Carousel PNG Kit */}
        <VideoScriptAndCarouselPanel
          handle={hub.user.handle}
          campaign={activeCampaign}
          shareUrl={absoluteShareUrl || null}
        />

        {/* Interactive Profile Embed Widget Configurator (/embed/[handle]) */}
        <InteractiveProfileEmbedConfigurator handle={hub.user.handle} />
      </div>

      {/* Sponsored Event Social Promotion Kit */}
      <section
        className={`panel promote-event-kit studio-focus-pane ${focusMode === "all" || focusMode === "kits" ? "" : "is-hidden-focus"}`}
      >
        <div className="panel-header">
          <div>
            <Eyebrow>{t("p11EventPromoEyebrow")}</Eyebrow>
            <h2>{t("p11EventPromoTitle")}</h2>
            <p className="panel-description">{t("p11EventPromoSubtitle")}</p>
          </div>
          <Trophy size={20} className="accent-icon" />
        </div>

        {!activeEvent || !eventTemplate ? (
          <Empty>{t("p11EventPromoEmpty")}</Empty>
        ) : (
          <>
            <div className="form-grid" style={{ marginBottom: 14 }}>
              <label className="field full-width">
                {t("p11EventPromoSelect")}
                <select value={activeEvent.id} onChange={(e) => setSelectedEventId(e.target.value)}>
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.localizedContent?.[locale]?.title || ev.title} ({ev.state})
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="promote-kit-grid">
              <div className="promote-caption-col">
                <textarea
                  readOnly
                  rows={6}
                  value={eventTemplate.caption}
                  className="promote-caption-textarea"
                  aria-label={t("p11EventPromoTitle")}
                />
                <div className="form-actions">
                  <button
                    type="button"
                    className="button button-small"
                    onClick={() => void copyEventText("script", eventTemplate.caption)}
                  >
                    {eventCopyFlag === "script" ? <Check size={14} /> : <Copy size={14} />}
                    {t(
                      eventCopyFlag === "script"
                        ? "p11EventPromoScriptCopied"
                        : "p11EventPromoCopyScript",
                    )}
                  </button>
                  <button
                    type="button"
                    className="button button-small button-secondary"
                    onClick={() => void copyEventText("link", activeEventAbsUrl)}
                  >
                    {eventCopyFlag === "link" ? <Check size={14} /> : <Copy size={14} />}
                    {t(
                      eventCopyFlag === "link"
                        ? "p11EventPromoLinkCopied"
                        : "p11EventPromoCopyLink",
                    )}
                  </button>
                  <Link
                    href={`/events/${encodeURIComponent(activeEvent.slug)}`}
                    className="button button-small button-secondary"
                  >
                    {t("p11EventPromoOpenPublic")}
                    <ArrowUpRight size={14} />
                  </Link>
                </div>
              </div>

              {eventCardUrl && (
                <div className="promote-qr-col">
                  <div className="form-actions" style={{ marginBottom: 10 }}>
                    {(
                      [
                        ["story", "p11EventPromoStoryBtn"],
                        ["square", "p11EventPromoSquareBtn"],
                        ["banner", "p11EventPromoBannerBtn"],
                      ] as const
                    ).map(([fmt, key]) => (
                      <button
                        key={fmt}
                        type="button"
                        className={`chip-toggle ${eventFormat === fmt ? "chip-active" : ""}`}
                        onClick={() => setEventFormat(fmt)}
                      >
                        {t(key)}
                      </button>
                    ))}
                  </div>
                  {/* eslint-disable-next-line @next/next/no-img-element -- Live event PNG card with QR */}
                  <img
                    src={eventCardUrl}
                    alt={activeEventTitle}
                    className={`promote-card-img promote-card-img-${eventFormat}`}
                  />
                  <div className="form-actions" style={{ marginTop: 10 }}>
                    <a href={`${eventCardUrl}&download=1`} download className="button button-small">
                      <Download size={14} />
                      {t("p6DownloadPng")}
                    </a>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
