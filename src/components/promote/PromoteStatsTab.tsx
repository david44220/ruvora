"use client";

import { useMemo, useState, type FormEvent } from "react";
import {
  Archive,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Layers3,
  Link2,
  Search,
  Tag,
} from "lucide-react";
import { useLocale } from "@/i18n/provider";
import { api, ruNumber } from "@/lib/api";
import { useAction } from "@/lib/hooks";
import { PROMOTABLE_CHANNELS, channelLabel, type SocialChannel } from "@/lib/social-channels";
import { Empty, Eyebrow, Notice } from "../ui";
import { useToast } from "../toast";
import type { PromoteHubData } from "./types";

export interface PromoteStatsTabProps {
  hub: PromoteHubData;
  onReload: () => void;
}

export default function PromoteStatsTab({ hub, onReload }: PromoteStatsTabProps) {
  const { t, locale } = useLocale();
  const { showToast } = useToast();
  const subIdAction = useAction();
  const batchAction = useAction();

  const [campaignId, setCampaignId] = useState<string>(hub.campaigns[0]?.id ?? "");
  const [socialChannel, setSocialChannel] = useState<SocialChannel>("TIKTOK");
  const [subIdInput, setSubIdInput] = useState("");
  const [batchTagsInput, setBatchTagsInput] = useState("");
  const [latestTaggedUrl, setLatestTaggedUrl] = useState<string | null>(null);
  const [batchCreated, setBatchCreated] = useState<{ subId: string; url: string }[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [filterText, setFilterText] = useState("");
  const [sortBy, setSortBy] = useState<"clicks" | "conv" | "recent">("clicks");
  const [archivingId, setArchivingId] = useState<string | null>(null);
  const [subIdMode, setSubIdMode] = useState<"all" | "single" | "batch">("all");
  const [subIdPage, setSubIdPage] = useState(1);

  const maxChannelVisits = Math.max(1, ...hub.channelAnalytics.map((c) => c.visits));
  const subIdAnalytics = useMemo(() => hub.subIdAnalytics ?? [], [hub.subIdAnalytics]);

  const filteredSubIds = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    const list = subIdAnalytics.filter((row) => {
      if (!q) return true;
      return (
        row.subId.toLowerCase().includes(q) ||
        (row.campaignName ?? "").toLowerCase().includes(q) ||
        row.socialChannel.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      if (sortBy === "conv")
        return b.conversionRatePct - a.conversionRatePct || b.clicks - a.clicks;
      if (sortBy === "recent")
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      return b.clicks - a.clicks || b.validatedActions - a.validatedActions;
    });
  }, [subIdAnalytics, filterText, sortBy]);

  const subIdPageSize = 10;
  const subIdTotalPages = Math.max(1, Math.ceil(filteredSubIds.length / subIdPageSize));
  const safeSubIdPage = Math.max(1, Math.min(subIdTotalPages, subIdPage));
  const pagedSubIds = filteredSubIds.slice(
    (safeSubIdPage - 1) * subIdPageSize,
    safeSubIdPage * subIdPageSize,
  );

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
      showToast(t("p11SubIdCreated"), "success");
      onReload();
    }
  }

  async function createBatchLinks(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const tags = batchTagsInput
      .split(/[,;\n]+/)
      .map((s) =>
        s
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9_-]+/g, "-")
          .replace(/^[-_]+|[-_]+$/g, ""),
      )
      .filter((s) => s.length >= 2)
      .slice(0, 5);
    if (tags.length === 0) return;

    const payload = {
      surface: campaignId ? "CAMPAIGN" : "PROFILE",
      ...(campaignId ? { targetId: campaignId } : {}),
      socialChannel,
      subIds: tags,
    };
    const res = await batchAction.run(
      () => api<{ items: { id: string; subId: string; url: string }[] }>("/shares/batch", payload),
      t("p12SubIdBatchCreated"),
    );
    if (res?.items) {
      setBatchCreated(res.items.map((i) => ({ subId: i.subId, url: i.url })));
      setBatchTagsInput("");
      showToast(t("p12SubIdBatchCreated"), "success");
      onReload();
    }
  }

  async function archiveLink(id: string) {
    setArchivingId(id);
    try {
      await api(`/shares/${encodeURIComponent(id)}/archive`, {});
      showToast(t("p12LinkArchived"), "info");
      onReload();
    } finally {
      setArchivingId(null);
    }
  }

  async function copyRowUrl(relUrl: string, id: string) {
    const abs =
      typeof window !== "undefined" ? new URL(relUrl, window.location.origin).href : relUrl;
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      await navigator.clipboard.writeText(abs);
      setCopiedId(id);
      showToast(t("p12ToastCopied"), "success");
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
      {/* Post-Tag (subId) Tracked Link Builder + Batch Generator + Filter/Sort + CSV */}
      <section className="panel subid-builder-panel" data-testid="subid-v2-panel">
        <div className="panel-header">
          <div>
            <Eyebrow>{t("p11SubIdEyebrow")}</Eyebrow>
            <h2>{t("p11SubIdTitle")}</h2>
            <p className="panel-description">{t("p11SubIdSubtitle")}</p>
          </div>
          <a
            href="/api/promote/subid-export"
            className="button button-small button-secondary"
            download
            data-testid="export-subid-csv"
          >
            <Download size={14} />
            {t("p12SubIdExportCsv")}
          </a>
        </div>

        <div className="studio-focus-bar" data-testid="subid-mode-bar">
          {(
            [
              { id: "all", label: t("p17SubIdShowAll") },
              { id: "single", label: t("p17SubIdModeSingle") },
              { id: "batch", label: t("p17SubIdModeBatch") },
            ] as const
          ).map((pill) => (
            <button
              key={pill.id}
              type="button"
              className={`pill-btn ${subIdMode === pill.id ? "is-active" : ""}`}
              onClick={() => setSubIdMode(pill.id)}
              data-testid={`subid-mode-${pill.id}`}
            >
              {pill.label}
            </button>
          ))}
        </div>

        <form
          className={`form-stack ${subIdMode === "batch" ? "studio-focus-pane is-hidden-focus" : ""}`}
          onSubmit={(e) => void createTaggedLink(e)}
        >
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

        {/* Batch Post-Tag Generator (1-Click Multi-Post) */}
        <form
          className={`batch-subid-box ${subIdMode === "single" ? "studio-focus-pane is-hidden-focus" : ""}`}
          onSubmit={(e) => void createBatchLinks(e)}
          data-testid="batch-subid-form"
        >
          <div className="section-head-inline">
            <div>
              <h3>
                <Layers3 size={15} /> {t("p12SubIdBatchTitle")}
              </h3>
              <p className="field-hint">{t("p12SubIdBatchHint")}</p>
            </div>
          </div>
          <div className="batch-subid-row">
            <input
              value={batchTagsInput}
              onChange={(e) => setBatchTagsInput(e.target.value)}
              placeholder={t("p12SubIdBatchPlaceholder")}
              aria-label={t("p12SubIdBatchTitle")}
            />
            <button
              type="submit"
              className="button button-small button-secondary"
              disabled={batchAction.busy || batchTagsInput.trim().length < 2}
            >
              <Tag size={14} />
              {t("p12SubIdBatchBtn")}
            </button>
          </div>
          {batchAction.notice && <Notice message={batchAction.notice} error={batchAction.failed} />}
          {batchCreated.length > 0 && (
            <div className="batch-created-list">
              {batchCreated.map((item) => (
                <button
                  key={item.subId}
                  type="button"
                  className="promo-inline-pill"
                  onClick={() => void copyRowUrl(item.url, `batch:${item.subId}`)}
                >
                  <span className="tag tag-verified">{item.subId}</span>
                  <code>{item.url}</code>
                  {copiedId === `batch:${item.subId}` ? <Check size={13} /> : <Copy size={13} />}
                </button>
              ))}
            </div>
          )}
        </form>

        <div className="subid-toolbar">
          <h3>{t("p11SubIdTableTitle")}</h3>
          <div className="subid-toolbar-controls">
            <label className="search-input-wrap">
              <Search size={14} />
              <input
                type="search"
                value={filterText}
                onChange={(e) => {
                  setFilterText(e.target.value);
                  setSubIdPage(1);
                }}
                placeholder={t("p12SubIdFilterPlaceholder")}
                aria-label={t("p12SubIdFilterPlaceholder")}
              />
            </label>
            <select
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value as "clicks" | "conv" | "recent");
                setSubIdPage(1);
              }}
              aria-label={t("p12SubIdSortClicks")}
            >
              <option value="clicks">{t("p12SubIdSortClicks")}</option>
              <option value="conv">{t("p12SubIdSortConv")}</option>
              <option value="recent">{t("p12SubIdSortRecent")}</option>
            </select>
          </div>
        </div>

        {filteredSubIds.length === 0 ? (
          <Empty>{t("p11SubIdTableEmpty")}</Empty>
        ) : (
          <>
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
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {pagedSubIds.map((row) => (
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
                      <td>
                        <button
                          type="button"
                          className="button button-small button-secondary"
                          disabled={archivingId === row.id}
                          onClick={() => void archiveLink(row.id)}
                        >
                          <Archive size={12} />
                          {t("p12LinkArchiveBtn")}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {subIdTotalPages > 1 && (
              <div className="table-pagination-bar" data-testid="subid-table-pagination">
                <span>
                  {t("p16PaginationPageOf")} {safeSubIdPage} / {subIdTotalPages} (
                  {filteredSubIds.length})
                </span>
                <div className="button-row">
                  <button
                    type="button"
                    className="button button-small button-secondary"
                    disabled={safeSubIdPage <= 1}
                    onClick={() => setSubIdPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft size={14} /> {t("p16PaginationPrev")}
                  </button>
                  <button
                    type="button"
                    className="button button-small button-secondary"
                    disabled={safeSubIdPage >= subIdTotalPages}
                    onClick={() => setSubIdPage((p) => Math.min(subIdTotalPages, p + 1))}
                  >
                    {t("p16PaginationNext")} <ChevronRight size={14} />
                  </button>
                </div>
              </div>
            )}
          </>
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
                  <th />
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
                      <td>
                        <button
                          type="button"
                          className="button button-small button-secondary"
                          disabled={archivingId === lnk.id}
                          onClick={() => void archiveLink(lnk.id)}
                          data-testid={`archive-share-${lnk.id}`}
                        >
                          <Archive size={12} />
                          {t("p12LinkArchiveBtn")}
                        </button>
                      </td>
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
