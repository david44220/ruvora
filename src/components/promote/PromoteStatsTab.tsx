"use client";

import { useState, type FormEvent } from "react";
import { Check, Copy, Link2, Tag } from "lucide-react";
import { useLocale } from "@/i18n/provider";
import { api, ruNumber } from "@/lib/api";
import { useAction } from "@/lib/hooks";
import { PROMOTABLE_CHANNELS, channelLabel, type SocialChannel } from "@/lib/social-channels";
import { Empty, Eyebrow, Notice } from "../ui";
import type { PromoteHubData } from "./types";

export interface PromoteStatsTabProps {
  hub: PromoteHubData;
  onReload: () => void;
}

export default function PromoteStatsTab({ hub, onReload }: PromoteStatsTabProps) {
  const { t, locale } = useLocale();
  const subIdAction = useAction();

  const [campaignId, setCampaignId] = useState<string>(hub.campaigns[0]?.id ?? "");
  const [socialChannel, setSocialChannel] = useState<SocialChannel>("TIKTOK");
  const [subIdInput, setSubIdInput] = useState("");
  const [latestTaggedUrl, setLatestTaggedUrl] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const maxChannelVisits = Math.max(1, ...hub.channelAnalytics.map((c) => c.visits));
  const subIdAnalytics = hub.subIdAnalytics ?? [];

  async function createTaggedLink(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const cleaned = subIdInput
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/^[-_]+|[-_]+$/g, "");
    const payload = campaignId
      ? { surface: "CAMPAIGN", targetId: campaignId, socialChannel, subId: cleaned }
      : { surface: "PROFILE", socialChannel, subId: cleaned };
    const res = await subIdAction.run(
      () => api<{ url: string; slug: string; subId: string | null }>("/shares", payload),
      t("p11SubIdCreated"),
    );
    if (res?.url) {
      const abs =
        typeof window !== "undefined" ? new URL(res.url, window.location.origin).href : res.url;
      setLatestTaggedUrl(abs);
      setSubIdInput("");
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(abs).catch(() => {});
      }
      onReload();
    }
  }

  async function copyRowUrl(relUrl: string, id: string) {
    const abs =
      typeof window !== "undefined" ? new URL(relUrl, window.location.origin).href : relUrl;
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      await navigator.clipboard.writeText(abs);
      setCopiedId(id);
      setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 2000);
    }
  }

  return (
    <div
      id="promote-panel-stats"
      role="tabpanel"
      aria-labelledby="promote-tab-stats"
      className="promote-stack"
    >
      {/* Post-Tag (subId) Tracked Link Builder & Post-by-Post Performance */}
      <section className="panel subid-builder-panel">
        <div className="panel-header">
          <div>
            <Eyebrow>{t("p11SubIdEyebrow")}</Eyebrow>
            <h2>{t("p11SubIdTitle")}</h2>
            <p className="panel-description">{t("p11SubIdSubtitle")}</p>
          </div>
          <Tag size={20} className="accent-icon" />
        </div>

        <form className="form-stack" onSubmit={(e) => void createTaggedLink(e)}>
          <div className="form-grid">
            <label className="field">
              {t("p10StatsColTarget")}
              <select value={campaignId} onChange={(e) => setCampaignId(e.target.value)}>
                {hub.campaigns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
                {hub.user.handle && <option value="">{t("p6TargetProfile")}</option>}
              </select>
            </label>
            <label className="field">
              {t("p6ChannelLabel")}
              <select
                value={socialChannel}
                onChange={(e) => setSocialChannel(e.target.value as SocialChannel)}
              >
                {PROMOTABLE_CHANNELS.map((ch) => (
                  <option key={ch} value={ch}>
                    {channelLabel(ch, locale)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field full-width">
              {t("p11SubIdTagLabel")}
              <input
                value={subIdInput}
                onChange={(e) => setSubIdInput(e.target.value.toLowerCase())}
                placeholder={t("p11SubIdTagPlaceholder")}
                pattern="[a-z0-9][a-z0-9_\-]{1,39}"
                minLength={2}
                maxLength={40}
                required
              />
            </label>
          </div>
          <div className="form-actions">
            <button
              type="submit"
              className="button button-small"
              disabled={subIdAction.busy || subIdInput.trim().length < 2}
            >
              <Link2 size={14} />
              {t(subIdAction.busy ? "p11SubIdCreating" : "p11SubIdCreateBtn")}
            </button>
          </div>
          {subIdAction.notice && <Notice message={subIdAction.notice} error={subIdAction.failed} />}
          {latestTaggedUrl && (
            <div className="promote-link-bar">
              <div className="promote-link-display">
                <code>{latestTaggedUrl}</code>
              </div>
              <button
                type="button"
                className="button button-small button-secondary"
                onClick={() => void copyRowUrl(latestTaggedUrl, "latest")}
              >
                {copiedId === "latest" ? <Check size={14} /> : <Copy size={14} />}
                {t(copiedId === "latest" ? "p6LinkCopied" : "p6CopyLinkBtn")}
              </button>
            </div>
          )}
        </form>

        <h3 style={{ marginTop: 20, marginBottom: 10 }}>{t("p11SubIdTableTitle")}</h3>
        {subIdAnalytics.length === 0 ? (
          <Empty>{t("p11SubIdTableEmpty")}</Empty>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>{t("p11SubIdColTag")}</th>
                  <th>{t("p11SubIdColChannel")}</th>
                  <th>{t("p11SubIdColOffer")}</th>
                  <th>{t("p10StatsColUrl")}</th>
                  <th>{t("p11SubIdColClicks")}</th>
                  <th>{t("p11SubIdColValidated")}</th>
                  <th>{t("p11SubIdColConv")}</th>
                  <th>{t("p6ColCreatorRu")}</th>
                </tr>
              </thead>
              <tbody>
                {subIdAnalytics.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <span className="tag tag-verified">{row.subId}</span>
                    </td>
                    <td>{channelLabel(row.socialChannel, locale)}</td>
                    <td>
                      <strong>{row.campaignName || row.source}</strong>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="text-link"
                        onClick={() => void copyRowUrl(row.url, row.id)}
                      >
                        <code>{row.url}</code>
                        {copiedId === row.id ? <Check size={12} /> : <Copy size={12} />}
                      </button>
                    </td>
                    <td className="number">{row.clicks}</td>
                    <td className="number">{row.validatedActions}</td>
                    <td className="number">{row.conversionRatePct}%</td>
                    <td className="number">
                      {ruNumber(row.creatorRuMicros, locale)} {t("ruUnit")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Performance by Social Network */}
      <section className="panel promote-channel-analytics">
        <div className="panel-header">
          <div>
            <h2>{t("p6ChannelAnalyticsTitle")}</h2>
            <p className="panel-description">{t("p6ChannelAnalyticsSubtitle")}</p>
          </div>
        </div>
        {hub.channelAnalytics.length === 0 ? (
          <Empty>{t("p6NoChannelData")}</Empty>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>{t("p6ColChannel")}</th>
                  <th>{t("p6ColClicks")}</th>
                  <th>{t("p6ColSessions")}</th>
                  <th>{t("p6ColSignups")}</th>
                  <th>{t("p6ColValidated")}</th>
                  <th>{t("p6ColConv")}</th>
                  <th>{t("p6ColCreatorRu")}</th>
                </tr>
              </thead>
              <tbody>
                {hub.channelAnalytics.map((row) => (
                  <tr key={row.channel}>
                    <td>
                      <strong>{channelLabel(row.channel, locale)}</strong>
                      <div className="channel-mini-bar">
                        <span
                          style={{
                            width: `${Math.max(6, Math.round((row.visits / maxChannelVisits) * 100))}%`,
                          }}
                        />
                      </div>
                    </td>
                    <td className="number">{row.visits}</td>
                    <td className="number">{row.sessions}</td>
                    <td className="number">{row.registrations}</td>
                    <td className="number">{row.validatedActions}</td>
                    <td className="number">{row.conversionRatePct}%</td>
                    <td className="number">
                      {ruNumber(row.creatorRuMicros, locale)} {t("ruUnit")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Tracked Promotion Links Overview */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2>{t("p10StatsLinksTitle")}</h2>
            <p className="panel-description">{t("p10StatsLinksSubtitle")}</p>
          </div>
        </div>
        {hub.shareLinks.length === 0 ? (
          <Empty>{t("p10StatsLinksEmpty")}</Empty>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>{t("p10StatsColTarget")}</th>
                  <th>{t("p6ColChannel")}</th>
                  <th>{t("p11SubIdColTag")}</th>
                  <th>{t("p10StatsColUrl")}</th>
                  <th>{t("p10StatsColBridge")}</th>
                  <th>{t("p10StatsColEvents")}</th>
                </tr>
              </thead>
              <tbody>
                {hub.shareLinks.map((lnk) => {
                  const displayUrl = lnk.customUrl || lnk.url;
                  return (
                    <tr key={lnk.id}>
                      <td>
                        <strong>{lnk.campaignName || lnk.source}</strong>
                      </td>
                      <td>
                        <span className="tag">{channelLabel(lnk.socialChannel, locale)}</span>
                      </td>
                      <td>
                        {lnk.subId ? <span className="tag tag-verified">{lnk.subId}</span> : "—"}
                      </td>
                      <td>
                        <code>{displayUrl}</code>
                      </td>
                      <td>{lnk.bridgeEnabled ? "✓" : "—"}</td>
                      <td className="number">{lnk.eventsCount}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
