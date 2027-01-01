"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  ArrowUpRight,
  BarChart3,
  CalendarDays,
  Check,
  Copy,
  Download,
  Layers,
  Megaphone,
  Rocket,
  Sparkles,
} from "lucide-react";
import { useLocale } from "@/i18n/provider";
import { api, ruNumber } from "@/lib/api";
import { useAction, useResource } from "@/lib/hooks";
import {
  PROMOTABLE_CHANNELS,
  buildSocialPostTemplate,
  channelLabel,
  type SocialChannel,
} from "@/lib/social-channels";
import { Empty, Eyebrow, Loading, Notice, Skeleton } from "./ui";
import { PageTitle, Stat } from "./workspace-ui";
import { StickyContextMiniBar } from "./pass21-security-trust-ux";
import type { PromoteHubData, PromoteTab, ReferralFunnelData } from "./promote/types";

export type { ReferralFunnelData };

const PromoteStudioTab = dynamic(() => import("./promote/PromoteStudioTab"), {
  loading: () => <Skeleton rows={3} />,
});
const PromotePacksTab = dynamic(() => import("./promote/PromotePacksTab"), {
  loading: () => <Skeleton rows={3} />,
});
const PromoteAudienceTab = dynamic(() => import("./promote/PromoteAudienceTab"), {
  loading: () => <Skeleton rows={3} />,
});
const PromoteStatsTab = dynamic(() => import("./promote/PromoteStatsTab"), {
  loading: () => <Skeleton rows={3} />,
});

function parsePromoteTab(raw: string | null): PromoteTab | null {
  if (raw === "studio" || raw === "packs" || raw === "audience" || raw === "stats") {
    return raw;
  }
  return null;
}

const PLATFORMS = [
  "Instagram",
  "TikTok",
  "YouTube",
  "X",
  "Snapchat",
  "WhatsApp",
  "Discord",
  "Threads",
  "LinkedIn",
] as const;

export function PromoteHubScreen({ onProfileUpdated }: { onProfileUpdated?: () => void }) {
  const { t, locale } = useLocale();
  const hubRes = useResource<PromoteHubData>("/promote/hub");
  const quickAction = useAction();
  const linkAction = useAction();
  const shareAction = useAction();

  const [activeTab, setActiveTab] = useState<PromoteTab>("studio");
  const [showWizard, setShowWizard] = useState<boolean | null>(null);
  const [selectedCampaignIds, setSelectedCampaignIds] = useState<string[]>([]);
  const [target, setTarget] = useState<string>("PROFILE");
  const [channel, setChannel] = useState<SocialChannel>("INSTAGRAM_STORY");
  const [cardFormat, setCardFormat] = useState<"story" | "square" | "banner">("story");
  const [generatedUrls, setGeneratedUrls] = useState<Record<string, string>>({});
  const [copiedFlag, setCopiedFlag] = useState<string | null>(null);

  const hub = hubRes.data;
  const deepLinkApplied = useRef(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const syncFromUrl = () => {
      const sp = new URLSearchParams(window.location.search);
      const tabParam = parsePromoteTab(sp.get("tab"));
      if (tabParam) queueMicrotask(() => setActiveTab(tabParam));
    };
    const onTabEvent = (event: Event) => {
      const detail = (event as CustomEvent<{ tab?: string | null; camp?: string | null }>).detail;
      const tabParam = parsePromoteTab(detail?.tab ?? null);
      if (tabParam) setActiveTab(tabParam);
      if (detail?.camp) setTarget(`CAMPAIGN:${detail.camp}`);
    };
    syncFromUrl();
    window.addEventListener("popstate", syncFromUrl);
    window.addEventListener("ruvora:promote-tab", onTabEvent);
    return () => {
      window.removeEventListener("popstate", syncFromUrl);
      window.removeEventListener("ruvora:promote-tab", onTabEvent);
    };
  }, []);

  useEffect(() => {
    if (deepLinkApplied.current || !hub || typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const requested = sp.get("campaign");
    if (requested && hub.campaigns.some((c) => c.id === requested)) {
      deepLinkApplied.current = true;
      queueMicrotask(() => {
        setTarget(`CAMPAIGN:${requested}`);
        if (!parsePromoteTab(sp.get("tab"))) {
          setActiveTab("studio");
        }
      });
    }
  }, [hub]);

  function selectTab(next: PromoteTab) {
    setActiveTab(next);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", next);
      window.history.replaceState(null, "", url.toString());
    }
  }

  const wizardOpen = useMemo(() => {
    if (showWizard !== null) return showWizard;
    if (!hub) return false;
    return !hub.isCreatorEligible || !hub.user.handle;
  }, [showWizard, hub]);

  const activeCampaign = useMemo(() => {
    if (!hub || !target.startsWith("CAMPAIGN:")) return null;
    const id = target.slice("CAMPAIGN:".length);
    return hub.campaigns.find((c) => c.id === id) ?? null;
  }, [hub, target]);

  const activeLinkKey = `${target}::${channel}`;

  const activeShareLinkObj = useMemo(() => {
    if (!hub) return null;
    if (target === "PROFILE") {
      return (
        hub.shareLinks.find((l) => l.source === "CREATOR_PROFILE" && l.socialChannel === channel) ??
        hub.shareLinks.find((l) => l.source === "CREATOR_PROFILE") ??
        null
      );
    }
    if (target === "REFERRAL") {
      return (
        hub.shareLinks.find((l) => l.source === "REFERRAL" && l.socialChannel === channel) ??
        hub.shareLinks.find((l) => l.source === "REFERRAL") ??
        null
      );
    }
    if (activeCampaign) {
      return (
        hub.shareLinks.find(
          (l) => l.campaignId === activeCampaign.id && l.socialChannel === channel,
        ) ??
        hub.shareLinks.find((l) => l.campaignId === activeCampaign.id) ??
        null
      );
    }
    return null;
  }, [hub, target, channel, activeCampaign]);

  const resolvedRelativeUrl = useMemo(() => {
    if (generatedUrls[activeLinkKey]) return generatedUrls[activeLinkKey]!;
    if (!hub) return "";
    if (activeShareLinkObj) {
      return activeShareLinkObj.customUrl || activeShareLinkObj.url;
    }
    if (target === "PROFILE") {
      return hub.profileEntry?.url ?? (hub.user.handle ? `/@${hub.user.handle}` : "");
    }
    if (target === "REFERRAL") {
      return hub.referralEntry?.url ?? "";
    }
    return "";
  }, [generatedUrls, activeLinkKey, hub, target, activeShareLinkObj]);

  const absoluteShareUrl = useMemo(() => {
    if (!resolvedRelativeUrl) return "";
    if (typeof window === "undefined") return resolvedRelativeUrl;
    return new URL(resolvedRelativeUrl, window.location.origin).href;
  }, [resolvedRelativeUrl]);

  const cardPreviewUrl = useMemo(() => {
    if (!hub?.user.handle) return null;
    const h = encodeURIComponent(hub.user.handle);
    if (target === "REFERRAL") {
      return `/share-card/referral/${h}?format=${cardFormat}&lang=${locale}`;
    }
    if (activeCampaign) {
      return `/share-card/promo/${h}?campaign=${encodeURIComponent(activeCampaign.id)}&format=${cardFormat}&lang=${locale}`;
    }
    return `/share-card/profile/${h}?format=${cardFormat}&lang=${locale}`;
  }, [hub, target, activeCampaign, cardFormat, locale]);

  if (hubRes.loading) return <Loading />;
  if (hubRes.error || !hub) {
    return (
      <>
        <Notice error message={t("unavailable")} />
        <button type="button" className="button button-small" onClick={hubRes.reload}>
          {t("retry")}
        </button>
      </>
    );
  }

  function flashCopy(key: string) {
    setCopiedFlag(key);
    setTimeout(() => setCopiedFlag((cur) => (cur === key ? null : cur)), 2000);
  }

  function toggleQuickCampaign(id: string) {
    setSelectedCampaignIds((cur) =>
      cur.includes(id) ? cur.filter((x) => x !== id) : cur.length < 3 ? [...cur, id] : cur,
    );
  }

  async function submitQuickStart(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const out = await quickAction.run(
      () =>
        api("/promote/quickstart", {
          handle: String(f.get("handle") || "")
            .trim()
            .toLowerCase(),
          displayName: String(f.get("displayName") || "").trim(),
          bio: String(f.get("bio") || "").trim(),
          category: String(f.get("category") || "Creator").trim(),
          country: String(f.get("country") || "FR")
            .trim()
            .toUpperCase(),
          city: String(f.get("city") || "").trim() || undefined,
          primaryPlatform: String(f.get("primaryPlatform") || "Instagram"),
          primarySocialUrl: String(f.get("primarySocialUrl") || "").trim(),
          followers: Number(f.get("followers") || 0),
          campaignIds: selectedCampaignIds,
          collectionName: String(
            f.get("collectionName") || (locale === "fr" ? "Mes Bons Plans" : "My Picks"),
          ).trim(),
          ageEligible: true,
          termsAccepted: true,
        }),
      t("p6QuickStartDone"),
    );
    if (out) {
      setShowWizard(false);
      await hubRes.reload();
      onProfileUpdated?.();
    }
  }

  async function ensureChannelLink() {
    const payload =
      target === "PROFILE"
        ? { surface: "PROFILE", socialChannel: channel }
        : target === "REFERRAL"
          ? { surface: "REFERRAL", socialChannel: channel }
          : {
              surface: "CAMPAIGN",
              targetId: activeCampaign?.id,
              socialChannel: channel,
            };
    const res = await linkAction.run(
      () => api<{ url: string; slug: string; socialChannel: string }>("/shares", payload),
      t("p6LinkReady"),
    );
    if (res?.url) {
      setGeneratedUrls((prev) => ({ ...prev, [activeLinkKey]: res.url }));
      await hubRes.reload();
    }
    return res?.url ?? resolvedRelativeUrl;
  }

  async function recordTelemetry() {
    const surface =
      target === "PROFILE" ? "PROFILE" : target === "REFERRAL" ? "REFERRAL" : "CAMPAIGN";
    await shareAction.run(
      () =>
        api("/promote/track-share", {
          socialChannel: channel,
          surface,
          ...(activeCampaign ? { campaignId: activeCampaign.id } : {}),
        }),
      t("p6ShareRecorded"),
    );
    await hubRes.reload();
  }

  async function handleCopyPost(caption: string) {
    await navigator.clipboard.writeText(caption);
    flashCopy("post");
    await recordTelemetry();
  }

  async function handleCopyLink() {
    const rel = resolvedRelativeUrl || (await ensureChannelLink());
    if (!rel) return;
    const abs = new URL(rel, window.location.origin).href;
    await navigator.clipboard.writeText(abs);
    flashCopy("link");
    await recordTelemetry();
  }

  async function handleNativeShare(caption: string) {
    const rel = resolvedRelativeUrl || (await ensureChannelLink());
    if (!rel) return;
    const abs = new URL(rel, window.location.origin).href;
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({
          title: activeCampaign?.name ?? hub?.user.displayName ?? "Ruvora",
          text: caption,
          url: abs,
        });
        await recordTelemetry();
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          await navigator.clipboard.writeText(`${caption}\n${abs}`);
          flashCopy("post");
        }
      }
    } else {
      await navigator.clipboard.writeText(caption);
      flashCopy("post");
      await recordTelemetry();
    }
  }

  return (
    <div className="promote-stack">
      <StickyContextMiniBar title={t("p6PromoteTitle")} subtitle={activeTab} />
      <PageTitle title={t("p6PromoteTitle")} description={t("p6PromoteIntro")}>
        <div className="form-actions">
          <button
            type="button"
            className="button button-small button-secondary"
            onClick={() => setShowWizard(!wizardOpen)}
          >
            <Rocket size={15} />
            {t(wizardOpen ? "p6QuickStartHideWizard" : "p6QuickStartOpenWizard")}
          </button>
          {hub.user.handle && (
            <Link href={`/@${hub.user.handle}`} className="button button-small">
              {t("openProfile")}
              <ArrowUpRight size={15} />
            </Link>
          )}
        </div>
      </PageTitle>

      {quickAction.notice && !wizardOpen && (
        <Notice message={quickAction.notice} error={quickAction.failed} />
      )}

      {/* 1. 60-Second Express Promoter Wizard */}
      {wizardOpen && (
        <section className="panel promote-quickstart">
          <div className="panel-header">
            <div>
              <Eyebrow>{t("p6QuickStartEyebrow")}</Eyebrow>
              <h2>{t("p6QuickStartTitle")}</h2>
              <p className="panel-description">{t("p6QuickStartSubtitle")}</p>
            </div>
          </div>
          <form onSubmit={submitQuickStart} className="form-stack">
            <p className="field-section-title">{t("p6QuickStartStep1")}</p>
            <div className="form-grid">
              <label className="field">
                {t("handle")}
                <input
                  name="handle"
                  defaultValue={hub.user.handle ?? ""}
                  pattern="[a-z0-9_]{3,24}"
                  placeholder="mon_pseudo"
                  required
                />
              </label>
              <label className="field">
                {t("name")}
                <input
                  name="displayName"
                  defaultValue={hub.user.displayName}
                  minLength={2}
                  maxLength={60}
                  required
                />
              </label>
              <label className="field">
                {t("category")}
                <input
                  name="category"
                  defaultValue={hub.user.category ?? "Lifestyle"}
                  minLength={2}
                  maxLength={40}
                  required
                />
              </label>
              <label className="field">
                {t("country")}
                <input
                  name="country"
                  defaultValue={hub.user.country ?? "FR"}
                  pattern="[A-Z]{2}"
                  maxLength={2}
                  required
                />
              </label>
              <label className="field">
                {t("p4CityLabel")}
                <input name="city" defaultValue={hub.user.city ?? ""} maxLength={60} />
              </label>
              <label className="field">
                {t("p6QuickStartPrimaryPlatform")}
                <select
                  name="primaryPlatform"
                  defaultValue={hub.user.socialLinks?.[0]?.platform ?? "Instagram"}
                >
                  {PLATFORMS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                {t("p6QuickStartProfileUrl")}
                <input
                  name="primarySocialUrl"
                  type="url"
                  pattern="https://.*"
                  defaultValue={hub.user.socialLinks?.[0]?.url ?? "https://instagram.com/"}
                  required
                />
              </label>
              <label className="field">
                {t("p6QuickStartFollowers")}
                <input
                  name="followers"
                  type="number"
                  min={0}
                  max={1000000000}
                  defaultValue={Math.max(hub.user.followers || 0, 10)}
                  required
                />
              </label>
              <label className="field full-width">
                {t("bio")}
                <input name="bio" defaultValue={hub.user.bio ?? ""} maxLength={300} />
              </label>
            </div>

            <p className="field-section-title">{t("p6QuickStartStep2")}</p>
            {hub.campaigns.length ? (
              <div className="promote-campaign-picks">
                {hub.campaigns.slice(0, 6).map((c) => {
                  const picked = selectedCampaignIds.includes(c.id);
                  return (
                    <button
                      type="button"
                      key={c.id}
                      onClick={() => toggleQuickCampaign(c.id)}
                      className={`chip-toggle ${picked ? "chip-active" : ""}`}
                      aria-pressed={picked}
                    >
                      {picked ? <Check size={14} /> : <Sparkles size={14} />}
                      {c.name}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="field-hint">{t("p6QuickStartNoCampaigns")}</p>
            )}

            <label className="field">
              {t("p6ShowcaseCollection")}
              <input
                name="collectionName"
                defaultValue={locale === "fr" ? "Mes Bons Plans" : "My Picks"}
                maxLength={50}
              />
            </label>

            <label className="checkbox-row">
              <input type="checkbox" defaultChecked required />
              <span>{t("p6QuickStartAgeTerms")}</span>
            </label>

            <div className="form-actions">
              <button type="submit" className="button button-small" disabled={quickAction.busy}>
                <Rocket size={15} />
                {t(quickAction.busy ? "working" : "p6QuickStartSubmit")}
              </button>
            </div>
            {quickAction.notice && (
              <Notice message={quickAction.notice} error={quickAction.failed} />
            )}
          </form>
        </section>
      )}

      {/* 4-Tab Segmented Navigation (Code-Split Dynamic Lazy Panels) */}
      <nav className="promote-tabs-bar" role="tablist" aria-label={t("p10TabsAriaLabel")}>
        <button
          type="button"
          role="tab"
          id="promote-tab-studio"
          aria-selected={activeTab === "studio"}
          aria-controls="promote-panel-studio"
          className="promote-tab-btn"
          onClick={() => selectTab("studio")}
        >
          <Megaphone size={15} aria-hidden="true" />
          <span>{t("p10TabStudio")}</span>
        </button>
        <button
          type="button"
          role="tab"
          id="promote-tab-packs"
          aria-selected={activeTab === "packs"}
          aria-controls="promote-panel-packs"
          className="promote-tab-btn"
          onClick={() => selectTab("packs")}
        >
          <Layers size={15} aria-hidden="true" />
          <span>{t("p10TabPacks")}</span>
          {(hub.collections?.length ?? 0) + hub.showcase.length > 0 && (
            <span className="promote-tab-count">
              {(hub.collections?.length ?? 0) + hub.showcase.length}
            </span>
          )}
        </button>
        <button
          type="button"
          role="tab"
          id="promote-tab-audience"
          aria-selected={activeTab === "audience"}
          aria-controls="promote-panel-audience"
          className="promote-tab-btn"
          onClick={() => selectTab("audience")}
        >
          <CalendarDays size={15} aria-hidden="true" />
          <span>{t("p10TabAudience")}</span>
          {(hub.postPlans?.length ?? 0) + (hub.audience?.confirmedCount ?? 0) > 0 && (
            <span className="promote-tab-count">
              {(hub.postPlans?.length ?? 0) + (hub.audience?.confirmedCount ?? 0)}
            </span>
          )}
        </button>
        <button
          type="button"
          role="tab"
          id="promote-tab-stats"
          aria-selected={activeTab === "stats"}
          aria-controls="promote-panel-stats"
          className="promote-tab-btn"
          onClick={() => selectTab("stats")}
        >
          <BarChart3 size={15} aria-hidden="true" />
          <span>{t("p10TabStats")}</span>
          {hub.shareLinks.length > 0 && (
            <span className="promote-tab-count">{hub.shareLinks.length}</span>
          )}
        </button>
      </nav>

      {activeTab === "studio" && (
        <PromoteStudioTab
          hub={hub}
          target={target}
          setTarget={setTarget}
          channel={channel}
          setChannel={setChannel}
          cardFormat={cardFormat}
          setCardFormat={setCardFormat}
          activeCampaign={activeCampaign}
          absoluteShareUrl={absoluteShareUrl}
          cardPreviewUrl={cardPreviewUrl}
          copiedFlag={copiedFlag}
          linkAction={linkAction}
          shareAction={shareAction}
          onGenerateLink={ensureChannelLink}
          onCopyLink={handleCopyLink}
          onCopyPost={handleCopyPost}
          onNativeShare={handleNativeShare}
          onRecordTelemetry={recordTelemetry}
        />
      )}

      {activeTab === "packs" && (
        <PromotePacksTab
          hub={hub}
          activeShareLinkObj={activeShareLinkObj}
          onReload={() => void hubRes.reload()}
        />
      )}

      {activeTab === "audience" && (
        <PromoteAudienceTab
          hub={hub}
          activeCampaign={activeCampaign}
          channel={channel}
          onReload={() => void hubRes.reload()}
        />
      )}

      {activeTab === "stats" && <PromoteStatsTab hub={hub} onReload={() => void hubRes.reload()} />}
    </div>
  );
}

/**
 * Upgraded viral direct-referral kit + transparent funnel + channel-tracked links rendered inside /app/referrals.
 */
export function ReferralViralKitPanel({
  handle,
  funnelData,
}: {
  handle: string | null;
  funnelData?: ReferralFunnelData | null;
}) {
  const { t, locale } = useLocale();
  const funnelRes = useResource<ReferralFunnelData>(
    funnelData !== undefined ? null : "/referrals/funnel",
  );
  const shareAction = useAction();
  const [copied, setCopied] = useState(false);
  const [refChannel, setRefChannel] = useState<SocialChannel>("TIKTOK");
  const [channelCopied, setChannelCopied] = useState(false);

  const f = funnelData !== undefined ? funnelData : funnelRes.data;
  const referralUrl =
    typeof window !== "undefined" && handle
      ? `${window.location.origin}/r/${handle}`
      : handle
        ? `/r/${handle}`
        : "";
  const channelReferralUrl = referralUrl
    ? `${referralUrl}?channel=${encodeURIComponent(refChannel.toLowerCase())}`
    : "";

  const storyUrl = handle
    ? `/share-card/referral/${encodeURIComponent(handle)}?format=story&lang=${locale}`
    : null;

  const inviteTemplate = buildSocialPostTemplate({
    kind: "REFERRAL",
    locale,
    channel: refChannel,
    url: channelReferralUrl || referralUrl || "https://ruvora.app",
    creatorHandle: handle,
  });

  async function copyInviteMessage() {
    await navigator.clipboard.writeText(inviteTemplate.caption);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    await shareAction.run(() =>
      api("/promote/track-share", { socialChannel: refChannel, surface: "REFERRAL" }),
    );
  }

  async function copyChannelLink() {
    if (!channelReferralUrl) return;
    await navigator.clipboard.writeText(channelReferralUrl);
    setChannelCopied(true);
    setTimeout(() => setChannelCopied(false), 2000);
    await shareAction.run(() =>
      api("/promote/track-share", { socialChannel: refChannel, surface: "REFERRAL" }),
    );
  }

  return (
    <div className="promote-stack" style={{ marginTop: 20 }}>
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2>{t("p6ReferralFunnelTitle")}</h2>
            <p className="panel-description">{t("p6ReferralFunnelNote")}</p>
          </div>
          <Link href="/app/promote" className="button button-small button-secondary">
            <Megaphone size={14} />
            {t("p6NavPromote")}
          </Link>
        </div>
        {funnelRes.loading ? (
          <Loading />
        ) : f ? (
          <div className="stats-grid">
            <Stat label={t("p6FunnelInvited")} value={f.invitedCount} />
            <Stat label={t("p6FunnelProfiles")} value={f.publishedProfiles} />
            <Stat label={t("p6FunnelActive")} value={f.activeReferees} />
            <Stat label={t("p6FunnelCredits")} value={f.validatedCreditsCount} />
          </div>
        ) : null}
      </section>

      {handle && (
        <section className="panel">
          <div className="panel-header">
            <div>
              <h2>{t("p9ReferralChannelTitle")}</h2>
              <p className="panel-description">{t("p9ReferralChannelSubtitle")}</p>
            </div>
          </div>
          <div className="promote-channel-strip" role="group">
            {PROMOTABLE_CHANNELS.map((ch) => (
              <button
                key={ch}
                type="button"
                className={`chip-toggle ${refChannel === ch ? "chip-active" : ""}`}
                aria-pressed={refChannel === ch}
                onClick={() => setRefChannel(ch)}
              >
                {channelLabel(ch, locale)}
              </button>
            ))}
          </div>
          <div className="promote-link-bar" style={{ marginTop: 12 }}>
            <div className="promote-link-display">
              <small>
                {t("p9ReferralChannelLinkLabel")} ·{" "}
                <strong>{channelLabel(refChannel, locale)}</strong>
              </small>
              <code>{channelReferralUrl}</code>
            </div>
            <div className="form-actions">
              <button
                type="button"
                className="button button-small"
                onClick={() => void copyChannelLink()}
              >
                {channelCopied ? <Check size={14} /> : <Copy size={14} />}
                {t(channelCopied ? "p9ReferralChannelCopied" : "p9ReferralCopyChannelBtn")}
              </button>
            </div>
          </div>

          <h3 style={{ marginTop: 18, marginBottom: 8 }}>{t("p9ReferralSourcesHeading")}</h3>
          {f?.byChannel && f.byChannel.length > 0 ? (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>{t("p9ReferralColChannel")}</th>
                    <th>{t("p9ReferralColVisits")}</th>
                    <th>{t("p9ReferralColSignups")}</th>
                    <th>{t("p9ReferralColQualified")}</th>
                    <th>{t("p9ReferralColRu")}</th>
                  </tr>
                </thead>
                <tbody>
                  {f.byChannel.map((row) => (
                    <tr key={row.channel}>
                      <td>
                        <strong>{channelLabel(row.channel, locale)}</strong>
                      </td>
                      <td className="number">{row.visits}</td>
                      <td className="number">{row.registrations}</td>
                      <td className="number">{row.qualifiedReferees}</td>
                      <td className="number">
                        {ruNumber(row.referralRuMicros, locale)} {t("ruUnit")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty>{t("p9ReferralNoSources")}</Empty>
          )}
        </section>
      )}

      {storyUrl && (
        <section className="panel">
          <div className="panel-header">
            <div>
              <h2>{t("p6ReferralStoryTitle")}</h2>
              <p className="panel-description">{t("p6ReferralStoryDesc")}</p>
            </div>
          </div>
          <div className="promote-kit-grid">
            <div className="promote-caption-col">
              <textarea
                readOnly
                rows={5}
                value={inviteTemplate.caption}
                className="promote-caption-textarea"
                aria-label={t("p6ReferralStoryTitle")}
              />
              <div className="form-actions">
                <button
                  type="button"
                  className="button button-small"
                  onClick={() => void copyInviteMessage()}
                >
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                  {t(copied ? "p6PostCopied" : "p6CopyPostBtn")}
                </button>
                <a
                  href={`${storyUrl}&download=1`}
                  download
                  className="button button-small button-secondary"
                >
                  <Download size={14} />
                  {t("p6DownloadPng")} (9:16)
                </a>
              </div>
            </div>
            <div className="promote-qr-col">
              {/* eslint-disable-next-line @next/next/no-img-element -- Live referral story PNG */}
              <img
                src={storyUrl}
                alt={t("p6ReferralStoryTitle")}
                className="promote-card-img promote-card-img-story"
              />
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
