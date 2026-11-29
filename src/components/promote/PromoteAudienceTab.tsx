"use client";

import { useState, type FormEvent } from "react";
import { Eye, Mail, Send } from "lucide-react";
import { useLocale } from "@/i18n/provider";
import { api } from "@/lib/api";
import { useAction } from "@/lib/hooks";
import type { SocialChannel } from "@/lib/social-channels";
import { Empty, Eyebrow, Notice } from "../ui";
import { SocialPostPlannerPanel, StreakBadgesMilestonePanel } from "../pass08-retention";
import { AudienceSubscribersPanel } from "../pass09-collections";
import type { PromoteCampaignItem, PromoteHubData } from "./types";

export interface PromoteAudienceTabProps {
  hub: PromoteHubData;
  activeCampaign: PromoteCampaignItem | null;
  channel: SocialChannel;
  onReload: () => void;
}

interface BroadcastPreviewResult {
  preview: true;
  recipientCount: number;
  targetTitle: string;
  targetUrl: string;
  promoCode: string | null;
  subject: string;
  message: string;
  disclosure: string;
  locale: string;
}

export default function PromoteAudienceTab({
  hub,
  activeCampaign,
  channel,
  onReload,
}: PromoteAudienceTabProps) {
  const { t, locale } = useLocale();
  const broadcastAction = useAction();

  const publishedCollections = (hub.collections ?? []).filter((c) => c.published);
  const [targetMode, setTargetMode] = useState<"campaign" | "collection">("campaign");
  const [campaignId, setCampaignId] = useState<string>(
    activeCampaign?.id ?? hub.campaigns[0]?.id ?? "",
  );
  const [collectionId, setCollectionId] = useState<string>(publishedCollections[0]?.id ?? "");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [previewData, setPreviewData] = useState<BroadcastPreviewResult | null>(null);

  const broadcasts = hub.broadcasts?.broadcasts ?? [];
  const nextAllowedAt = hub.broadcasts?.nextAllowedAt ?? null;
  const confirmedCount = hub.audience?.confirmedCount ?? 0;

  function buildPayload(preview: boolean) {
    return {
      ...(targetMode === "campaign" ? { campaignId } : { collectionId }),
      subject: subject.trim(),
      message: message.trim(),
      locale,
      preview,
    };
  }

  async function handlePreview() {
    const res = await broadcastAction.run(() =>
      api<BroadcastPreviewResult>("/promote/audience/broadcasts", buildPayload(true)),
    );
    if (res && "preview" in res && res.preview) {
      setPreviewData(res);
    }
  }

  async function handleSend(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const res = await broadcastAction.run(
      () => api("/promote/audience/broadcasts", buildPayload(false)),
      t("p11BroadcastSentSuccess"),
    );
    if (res) {
      setSubject("");
      setMessage("");
      setPreviewData(null);
      onReload();
    }
  }

  const targetReady = targetMode === "campaign" ? Boolean(campaignId) : Boolean(collectionId);

  return (
    <div
      id="promote-panel-audience"
      role="tabpanel"
      aria-labelledby="promote-tab-audience"
      className="promote-stack"
    >
      {/* Double Opt-In Audience Capture & Subscribers CSV */}
      {hub.audience && <AudienceSubscribersPanel audience={hub.audience} onChanged={onReload} />}

      {/* Audience Drops / Broadcast Composer (Confirmed Double Opt-In Only) */}
      <section className="panel audience-broadcast-panel">
        <div className="panel-header">
          <div>
            <Eyebrow>{t("p11BroadcastEyebrow")}</Eyebrow>
            <h2>{t("p11BroadcastTitle")}</h2>
            <p className="panel-description">{t("p11BroadcastSubtitle")}</p>
          </div>
          <Mail size={20} className="accent-icon" />
        </div>

        {nextAllowedAt && (
          <Notice
            message={`${t("p11BroadcastCooldownActive")} ${new Date(nextAllowedAt).toLocaleString(locale)}`}
          />
        )}

        <form className="form-stack" onSubmit={(e) => void handleSend(e)}>
          <div className="form-grid">
            <label className="field">
              {t("p11BroadcastTargetType")}
              <select
                value={targetMode}
                onChange={(e) => {
                  const mode = e.target.value === "collection" ? "collection" : "campaign";
                  setTargetMode(mode);
                  setPreviewData(null);
                }}
              >
                <option value="campaign">{t("p11BroadcastTargetCampaign")}</option>
                <option value="collection" disabled={publishedCollections.length === 0}>
                  {t("p11BroadcastTargetCollection")}
                </option>
              </select>
            </label>

            {targetMode === "campaign" ? (
              <label className="field">
                {t("p11BroadcastSelectCampaign")}
                <select
                  value={campaignId}
                  onChange={(e) => {
                    setCampaignId(e.target.value);
                    setPreviewData(null);
                  }}
                >
                  {hub.campaigns.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <label className="field">
                {t("p11BroadcastSelectCollection")}
                <select
                  value={collectionId}
                  onChange={(e) => {
                    setCollectionId(e.target.value);
                    setPreviewData(null);
                  }}
                >
                  {publishedCollections.map((col) => (
                    <option key={col.id} value={col.id}>
                      {col.title}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label className="field full-width">
              {t("p11BroadcastSubject")}
              <input
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder={t("p11BroadcastSubjectPlaceholder")}
                minLength={4}
                maxLength={120}
                required
              />
            </label>

            <label className="field full-width">
              {t("p11BroadcastMessage")}
              <textarea
                rows={4}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder={t("p11BroadcastMessagePlaceholder")}
                minLength={10}
                maxLength={800}
                required
              />
            </label>
          </div>

          <div className="form-actions">
            <button
              type="button"
              className="button button-small button-secondary"
              disabled={
                broadcastAction.busy ||
                !targetReady ||
                subject.trim().length < 4 ||
                message.trim().length < 10
              }
              onClick={() => void handlePreview()}
            >
              <Eye size={14} />
              {t("p11BroadcastPreviewBtn")}
            </button>
            <button
              type="submit"
              className="button button-small"
              disabled={
                broadcastAction.busy ||
                !targetReady ||
                confirmedCount === 0 ||
                Boolean(nextAllowedAt) ||
                subject.trim().length < 4 ||
                message.trim().length < 10
              }
            >
              <Send size={14} />
              {t(broadcastAction.busy ? "p11BroadcastSending" : "p11BroadcastSendBtn")}
            </button>
          </div>
          {confirmedCount === 0 && <p className="field-hint">{t("p11BroadcastNoSubscribers")}</p>}
          {broadcastAction.notice && (
            <Notice message={broadcastAction.notice} error={broadcastAction.failed} />
          )}
        </form>

        {previewData && (
          <div className="broadcast-preview-box">
            <div className="broadcast-preview-head">
              <strong>{t("p11BroadcastPreviewTitle")}</strong>
              <span className="tag tag-verified">
                {t("p11BroadcastRecipientsLabel")}: {previewData.recipientCount}
              </span>
            </div>
            <p>
              <strong>{previewData.subject}</strong>
            </p>
            <p className="panel-description">{previewData.message}</p>
            <p className="field-hint">
              <code>{previewData.targetUrl}</code>
              {previewData.promoCode ? (
                <>
                  {" "}
                  · <code>{previewData.promoCode}</code>
                </>
              ) : null}
            </p>
            <p className="field-hint">{previewData.disclosure}</p>
            <p className="field-hint">{t("p11BroadcastDisclosureNote")}</p>
          </div>
        )}

        <h3 style={{ marginTop: 20, marginBottom: 10 }}>{t("p11BroadcastHistoryTitle")}</h3>
        {broadcasts.length === 0 ? (
          <Empty>{t("p11BroadcastHistoryEmpty")}</Empty>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>{t("p11BroadcastSubject")}</th>
                  <th>{t("p10StatsColTarget")}</th>
                  <th>{t("p11BroadcastRecipientsLabel")}</th>
                  <th>{t("date")}</th>
                </tr>
              </thead>
              <tbody>
                {broadcasts.map((b) => (
                  <tr key={b.id}>
                    <td>
                      <strong>{b.subject}</strong>
                    </td>
                    <td>{b.campaignName || b.collectionTitle || "—"}</td>
                    <td className="number">
                      {b.queuedCount} / {b.recipientCount} {t("p11BroadcastQueuedBadge")}
                    </td>
                    <td>{new Date(b.createdAt).toLocaleString(locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Social Content Planner & .ics Calendar Export */}
      <SocialPostPlannerPanel
        plans={hub.postPlans ?? []}
        campaigns={hub.campaigns.map((c) => ({ id: c.id, name: c.name }))}
        defaultCampaignId={activeCampaign?.id ?? ""}
        defaultChannel={channel}
        onChanged={onReload}
      />

      {/* Weekly Streak, Badges & Milestone PNG Cards (XP-Only) */}
      <StreakBadgesMilestonePanel retention={hub.retention} handle={hub.user.handle} />
    </div>
  );
}
