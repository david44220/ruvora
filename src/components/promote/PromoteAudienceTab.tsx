"use client";

import { useState, type FormEvent } from "react";
import { CalendarClock, Eye, Mail, Send, TestTube2, XCircle } from "lucide-react";
import { useLocale } from "@/i18n/provider";
import { api } from "@/lib/api";
import { useAction } from "@/lib/hooks";
import type { SocialChannel } from "@/lib/social-channels";
import { Empty, Eyebrow, Notice } from "../ui";
import { SocialPostPlannerPanel, StreakBadgesMilestonePanel } from "../pass08-retention";
import { AudienceSubscribersPanel } from "../pass09-collections";
import { CreatorGoalsCard } from "../pass12-cockpit";
import { UnifiedEditorialCalendar } from "../pass16-clarity";
import { useToast } from "../toast";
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
  const { showToast } = useToast();
  const broadcastAction = useAction();

  const publishedCollections = (hub.collections ?? []).filter((c) => c.published);
  const [targetMode, setTargetMode] = useState<"campaign" | "collection">("campaign");
  const [campaignId, setCampaignId] = useState<string>(
    activeCampaign?.id ?? hub.campaigns[0]?.id ?? "",
  );
  const [collectionId, setCollectionId] = useState<string>(publishedCollections[0]?.id ?? "");
  const [sourceFilter, setSourceFilter] = useState<"ALL" | "PROFILE" | "COLLECTION">("ALL");
  const [scheduledFor, setScheduledFor] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [previewData, setPreviewData] = useState<BroadcastPreviewResult | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const broadcasts = hub.broadcasts?.broadcasts ?? [];
  const nextAllowedAt = hub.broadcasts?.nextAllowedAt ?? null;
  const confirmedCount = hub.audience?.confirmedCount ?? 0;

  function buildPayload(opts: { preview?: boolean; sendTestToSelf?: boolean }) {
    const scheduledIso =
      !opts.preview && !opts.sendTestToSelf && scheduledFor.trim()
        ? new Date(scheduledFor).toISOString()
        : undefined;
    return {
      ...(targetMode === "campaign" ? { campaignId } : { collectionId }),
      subject: subject.trim(),
      message: message.trim(),
      locale,
      sourceFilter,
      ...(opts.preview ? { preview: true } : {}),
      ...(opts.sendTestToSelf ? { sendTestToSelf: true } : {}),
      ...(scheduledIso ? { scheduledFor: scheduledIso } : {}),
    };
  }

  async function handlePreview() {
    const res = await broadcastAction.run(() =>
      api<BroadcastPreviewResult>("/promote/audience/broadcasts", buildPayload({ preview: true })),
    );
    if (res && "preview" in res && res.preview) {
      setPreviewData(res);
    }
  }

  async function handleSendTestSelf() {
    const res = await broadcastAction.run(
      () => api("/promote/audience/broadcasts", buildPayload({ sendTestToSelf: true })),
      t("p12BroadcastTestSent"),
    );
    if (res) {
      showToast(t("p12BroadcastTestSent"), "success");
    }
  }

  async function handleSend(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const isScheduled = Boolean(scheduledFor.trim());
    const successMsg = isScheduled
      ? t("p12BroadcastScheduledNotice")
      : t("p11BroadcastSentSuccess");
    const res = await broadcastAction.run(
      () => api("/promote/audience/broadcasts", buildPayload({})),
      successMsg,
    );
    if (res) {
      setSubject("");
      setMessage("");
      setScheduledFor("");
      setPreviewData(null);
      showToast(successMsg, "success");
      onReload();
    }
  }

  async function handleCancelBroadcast(id: string) {
    setCancellingId(id);
    try {
      const res = await broadcastAction.run(
        () => api(`/promote/audience/broadcasts/${encodeURIComponent(id)}/cancel`, {}),
        t("p12BroadcastCancelled"),
      );
      if (res) {
        showToast(t("p12BroadcastCancelled"), "info");
        onReload();
      }
    } finally {
      setCancellingId(null);
    }
  }

  const targetReady = targetMode === "campaign" ? Boolean(campaignId) : Boolean(collectionId);
  const contentReady = targetReady && subject.trim().length >= 4 && message.trim().length >= 10;

  const statusBadge = (status?: string) => {
    if (status === "SCHEDULED") return t("p12BroadcastStatusScheduled");
    if (status === "CANCELLED") return t("p12BroadcastStatusCancelled");
    return t("p12BroadcastStatusSent");
  };

  return (
    <div
      id="promote-panel-audience"
      role="tabpanel"
      aria-labelledby="promote-tab-audience"
      className="promote-stack"
    >
      {/* Monthly Creator Goals (XP-Only) */}
      <CreatorGoalsCard initialGoal={hub.goal} onUpdated={onReload} />

      {/* Double Opt-In Audience Capture & Subscribers CSV */}
      {hub.audience && <AudienceSubscribersPanel audience={hub.audience} onChanged={onReload} />}

      {/* Audience Drops V2 (Source Filter, Self-Test Email & Scheduling) */}
      <section className="panel audience-broadcast-panel" data-testid="audience-drops-v2">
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

            <label className="field">
              {t("p12BroadcastSourceLabel")}
              <select
                value={sourceFilter}
                onChange={(e) => {
                  setSourceFilter(e.target.value as "ALL" | "PROFILE" | "COLLECTION");
                  setPreviewData(null);
                }}
              >
                <option value="ALL">{t("p12BroadcastSourceAll")}</option>
                <option value="PROFILE">{t("p12BroadcastSourceProfile")}</option>
                <option value="COLLECTION">{t("p12BroadcastSourceCollection")}</option>
              </select>
            </label>

            <label className="field">
              {t("p12BroadcastScheduleLabel")}
              <input
                type="datetime-local"
                value={scheduledFor}
                onChange={(e) => setScheduledFor(e.target.value)}
                data-testid="broadcast-schedule-input"
              />
            </label>
          </div>

          <div className="form-actions">
            <button
              type="button"
              className="button button-small button-secondary"
              disabled={broadcastAction.busy || !contentReady}
              onClick={() => void handlePreview()}
            >
              <Eye size={14} />
              {t("p11BroadcastPreviewBtn")}
            </button>
            <button
              type="button"
              className="button button-small button-secondary"
              disabled={broadcastAction.busy || !contentReady}
              onClick={() => void handleSendTestSelf()}
              data-testid="broadcast-test-self-btn"
            >
              <TestTube2 size={14} />
              {t("p12BroadcastTestSelfBtn")}
            </button>
            <button
              type="submit"
              className="button button-small"
              disabled={
                broadcastAction.busy ||
                !contentReady ||
                confirmedCount === 0 ||
                Boolean(nextAllowedAt)
              }
            >
              {scheduledFor.trim() ? <CalendarClock size={14} /> : <Send size={14} />}
              {broadcastAction.busy
                ? t("p11BroadcastSending")
                : scheduledFor.trim()
                  ? t("p12BroadcastScheduleBtn")
                  : t("p11BroadcastSendBtn")}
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
                  <th>{t("status")}</th>
                  <th>{t("p10StatsColTarget")}</th>
                  <th>{t("p11BroadcastRecipientsLabel")}</th>
                  <th>{t("date")}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {broadcasts.map((b) => (
                  <tr key={b.id}>
                    <td>
                      <strong>{b.subject}</strong>
                      {b.sourceFilter && b.sourceFilter !== "ALL" && (
                        <small style={{ display: "block", opacity: 0.72 }}>{b.sourceFilter}</small>
                      )}
                    </td>
                    <td>
                      <span className={`status status-${(b.status ?? "SENT").toLowerCase()}`}>
                        {statusBadge(b.status)}
                      </span>
                    </td>
                    <td>{b.campaignName || b.collectionTitle || "—"}</td>
                    <td className="number">
                      {b.queuedCount} / {b.recipientCount} {t("p11BroadcastQueuedBadge")}
                    </td>
                    <td>
                      {b.status === "SCHEDULED" && b.scheduledFor
                        ? new Date(b.scheduledFor).toLocaleString(locale)
                        : new Date(b.sentAt || b.createdAt).toLocaleString(locale)}
                    </td>
                    <td>
                      {b.status === "SCHEDULED" && (
                        <button
                          type="button"
                          className="button button-small button-secondary"
                          disabled={cancellingId === b.id}
                          onClick={() => void handleCancelBroadcast(b.id)}
                        >
                          <XCircle size={13} />
                          {t("p12BroadcastCancelBtn")}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Unified Editorial Calendar (Posts + CRM follow-ups + Events + .ics export) */}
      <UnifiedEditorialCalendar />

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
