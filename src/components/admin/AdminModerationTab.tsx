"use client";

import { useState } from "react";
import { useLocale } from "@/i18n/provider";
import { api } from "@/lib/api";
import { useAction } from "@/lib/hooks";
import { ADMIN_MODERATION_REASON_PRESETS, type AdminModerationFocus } from "@/lib/pass19";
import type { Activity, Campaign } from "@/lib/types";
import { Empty, Notice, Status } from "../ui";
import { AdminPass05Queues } from "../pass05-security-admin";
import { AdminBioVerificationAuditPanel } from "../pass17-visual-ux";
import { SlaAgingBadge, useQueueKeyboardNav } from "../pass25-clarity-ux";
import { AdminKybReviewQueuePanel } from "../pass29-monetization-escrow-ux";
import { AdminEscrowDisputesQueuePanel } from "../pass30-monetization-security-tax-ux";
import type { AdminData } from "./types";

function ReviewCard({
  item,
  kind,
  reload,
  focused = false,
  onSelect,
}: {
  item: Campaign | Activity;
  kind: "campaigns" | "activities";
  reload: () => Promise<void>;
  focused?: boolean;
  onSelect?: () => void;
}) {
  const { t, locale } = useLocale();
  const action = useAction();
  const [reason, setReason] = useState("");
  const [verified, setVerified] = useState(false);
  const activity = item as Activity & { evidence?: string };
  const presets = ADMIN_MODERATION_REASON_PRESETS[kind];
  const createdRef = (item as { createdAt?: string }).createdAt ?? (item as Campaign).startAt;

  async function review(decision: string) {
    const result = await action.run(
      () =>
        api(`/admin/${kind}/${item.id}/review`, {
          decision,
          reason,
          ...(kind === "activities" ? { evidenceVerified: verified } : {}),
        }),
      t("reviewed"),
    );
    if (result) await reload();
  }

  return (
    <article
      className={`review-card ${focused ? "p25-queue-item--focused" : ""}`}
      data-queue-focused={focused ? "true" : undefined}
      onClick={onSelect}
    >
      <div className="panel-header">
        <h4>{kind === "campaigns" ? (item as Campaign).name : activity.campaign.name}</h4>
        <div className="button-row" style={{ gap: 6 }}>
          {kind === "campaigns" &&
            Boolean((item as Campaign & { priorityReviewAt?: string | null }).priorityReviewAt) && (
              <span className="p28-priority-badge" data-testid={`admin-priority-badge-${item.id}`}>
                {t("p28PriorityBadge")}
              </span>
            )}
          {createdRef && (
            <SlaAgingBadge createdAt={createdRef} testId={`admin-sla-badge-${item.id}`} />
          )}
          <Status value={item.state} />
        </div>
      </div>
      {kind === "activities" && (
        <>
          <p>{activity.user?.displayName}</p>
          <div
            className="profile-badge-row"
            style={{ marginBlock: 8, justifyContent: "flex-start" }}
          >
            {(() => {
              const score = activity.riskScore ?? 0;
              const level = score >= 60 ? "high" : score >= 25 ? "medium" : "low";
              const label =
                level === "high"
                  ? t("p4RiskHigh")
                  : level === "medium"
                    ? t("p4RiskMedium")
                    : t("p4RiskLow");
              return (
                <span className={`tag risk-badge risk-${level}`}>
                  {t("p4RiskScore")}: {score}/100 · {label}
                </span>
              );
            })()}
            {activity.providerConversions?.some((c) => c.decision === "VERIFIED") && (
              <span className="tag tag-verified">{t("p4WebhookVerifiedBadge")}</span>
            )}
            {activity.abVariantId && <span className="tag">A/B: {activity.abVariantId}</span>}
            {activity.promoCodeUsed && <span className="tag">{activity.promoCodeUsed}</span>}
          </div>
          {Array.isArray(activity.riskSignals) && activity.riskSignals.length > 0 && (
            <p className="field-hint" style={{ marginBottom: 8 }}>
              {activity.riskSignals.join(" · ")}
            </p>
          )}
          {activity.evidence && <p className="review-evidence">{activity.evidence}</p>}
        </>
      )}
      <div className="p19-reason-presets" aria-label={t("p19AdminReasonPresetsLabel")}>
        <span className="field-hint">{t("p19AdminReasonPresetsLabel")}:</span>
        {presets.map((preset) => {
          const text = locale === "fr" ? preset.fr : preset.en;
          return (
            <button
              key={preset.id}
              type="button"
              className="p19-reason-chip"
              onClick={() => setReason(text)}
              data-testid={`admin-reason-preset-${preset.id}`}
            >
              {text.length > 56 ? `${text.slice(0, 56)}…` : text}
            </button>
          );
        })}
      </div>
      <label className="field">
        {t("reason")}
        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          minLength={10}
          maxLength={500}
        />
      </label>
      {kind === "activities" && (
        <label className="checkbox-field">
          <input
            type="checkbox"
            checked={verified}
            onChange={(e) => setVerified(e.target.checked)}
          />
          {t("evidenceVerified")}
        </label>
      )}
      <div className="form-actions">
        <button
          className="button"
          disabled={action.busy || reason.trim().length < 10}
          onClick={() => review(kind === "campaigns" ? "APPROVE" : "VALIDATE")}
        >
          {t(kind === "campaigns" ? "approve" : "validate")}
        </button>
        <button
          className="button button-danger"
          disabled={action.busy || reason.trim().length < 10}
          onClick={() => review("REJECT")}
        >
          {t("reject")}
        </button>
      </div>
      {action.notice && <Notice message={action.notice} error={action.failed} />}
    </article>
  );
}

function ReversalCard({
  activity,
  reload,
}: {
  activity: Activity & { evidence?: string };
  reload: () => Promise<void>;
}) {
  const { t, locale } = useLocale();
  const action = useAction();
  const [reason, setReason] = useState("");
  const presets = ADMIN_MODERATION_REASON_PRESETS.reversals;

  async function reverse() {
    const result = await action.run(
      () => api(`/admin/activities/${activity.id}/reverse`, { reason }),
      t("p2ActivityReversed"),
    );
    if (result) {
      setReason("");
      await reload();
    }
  }

  return (
    <article className="review-card">
      <div className="panel-header">
        <h4>{activity.campaign.name}</h4>
        <div className="button-row" style={{ gap: 6 }}>
          <SlaAgingBadge createdAt={activity.validatedAt || activity.createdAt} />
          <Status value={activity.state} />
        </div>
      </div>
      <p>
        {activity.user?.displayName}
        {activity.user?.handle ? ` (@${activity.user.handle})` : ""} ·{" "}
        {new Date(activity.validatedAt || activity.createdAt).toLocaleString(locale)}
      </p>
      <div className="p19-reason-presets" aria-label={t("p19AdminReasonPresetsLabel")}>
        {presets.map((preset) => {
          const text = locale === "fr" ? preset.fr : preset.en;
          return (
            <button
              key={preset.id}
              type="button"
              className="p19-reason-chip"
              onClick={() => setReason(text)}
              data-testid={`admin-reason-preset-${preset.id}`}
            >
              {text.length > 56 ? `${text.slice(0, 56)}…` : text}
            </button>
          );
        })}
      </div>
      <label className="field">
        {t("reason")}
        <input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          minLength={10}
          maxLength={500}
        />
      </label>
      <div className="form-actions">
        <button
          className="button button-danger button-small"
          disabled={action.busy || reason.trim().length < 10}
          onClick={reverse}
        >
          {t(action.busy ? "working" : "p2ReverseActivity")}
        </button>
      </div>
      {action.notice && <Notice message={action.notice} error={action.failed} />}
    </article>
  );
}

export function AdminModerationTab({
  data,
  reload,
}: {
  data: AdminData;
  reload: () => Promise<void>;
}) {
  const { t } = useLocale();
  const [focus, setFocus] = useState<AdminModerationFocus>("all");
  const [activeQueueIndex, setActiveQueueIndex] = useState(-1);

  const activityQueueCount = data.activities.length + (data.validatedActivities?.length ?? 0);
  const showCampaigns = focus === "all" || focus === "campaigns";
  const showActivities = focus === "all" || focus === "activities";
  const showPayoutsDisputes = focus === "all" || focus === "payouts_disputes";
  const showBio = focus === "all" || focus === "bio";

  const visibleQueueCount =
    (showCampaigns ? data.campaigns.length : 0) + (showActivities ? data.activities.length : 0);
  useQueueKeyboardNav(visibleQueueCount, activeQueueIndex, setActiveQueueIndex);

  const focusTabs: { id: AdminModerationFocus; label: string; count?: number }[] = [
    { id: "all", label: t("p19AdminModFocusAll") },
    { id: "campaigns", label: t("p19AdminModFocusCampaigns"), count: data.campaigns.length },
    { id: "activities", label: t("p19AdminModFocusActivities"), count: activityQueueCount },
    { id: "payouts_disputes", label: t("p19AdminModFocusPayoutsDisputes") },
    { id: "bio", label: t("p19AdminModFocusBio") },
  ];

  const activitiesOffset = showCampaigns ? data.campaigns.length : 0;

  return (
    <div className="admin-tab-panel" data-testid="admin-tab-panel-moderation">
      <div
        className="p19-focus-bar"
        role="tablist"
        aria-label={t("p19AdminModFocusAll")}
        data-testid="admin-moderation-focus-bar"
      >
        {focusTabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={focus === tab.id}
            className={`p19-focus-pill ${focus === tab.id ? "is-active" : ""}`}
            onClick={() => {
              setFocus(tab.id);
              setActiveQueueIndex(-1);
            }}
            data-testid={`admin-mod-focus-${tab.id}`}
          >
            <span>{tab.label}</span>
            {typeof tab.count === "number" ? (
              <span className="p19-focus-count">{tab.count}</span>
            ) : null}
          </button>
        ))}
        <span className="p25-jk-hint" data-testid="admin-queue-jk-hint">
          {t("p25QueueJkHint")}
        </span>
      </div>

      {(showCampaigns || showActivities) && (
        <div className="admin-grid">
          {showCampaigns && (
            <section className="panel" data-testid="admin-mod-section-campaigns">
              <div className="panel-header">
                <h3>{t("campaignReviews")}</h3>
              </div>
              <div className="list-stack">
                {data.campaigns.length ? (
                  data.campaigns.map((item, idx) => (
                    <ReviewCard
                      key={item.id}
                      item={item}
                      kind="campaigns"
                      reload={reload}
                      focused={activeQueueIndex === idx}
                      onSelect={() => setActiveQueueIndex(idx)}
                    />
                  ))
                ) : (
                  <Empty />
                )}
              </div>
            </section>
          )}
          {showActivities && (
            <section className="panel" data-testid="admin-mod-section-activities">
              <div className="panel-header">
                <h3>{t("activityReviews")}</h3>
              </div>
              <div className="list-stack">
                {data.activities.length ? (
                  data.activities.map((item, idx) => (
                    <ReviewCard
                      key={item.id}
                      item={item}
                      kind="activities"
                      reload={reload}
                      focused={activeQueueIndex === activitiesOffset + idx}
                      onSelect={() => setActiveQueueIndex(activitiesOffset + idx)}
                    />
                  ))
                ) : (
                  <Empty />
                )}
              </div>
            </section>
          )}
        </div>
      )}

      {showActivities && data.validatedActivities && data.validatedActivities.length > 0 && (
        <section className="panel admin-section">
          <div className="panel-header">
            <h3>{t("p2ValidatedActivities")}</h3>
          </div>
          <details>
            <summary>{data.validatedActivities.length}</summary>
            <div className="admin-grid" style={{ marginTop: 20 }}>
              {data.validatedActivities.map((item) => (
                <ReversalCard key={item.id} activity={item} reload={reload} />
              ))}
            </div>
          </details>
        </section>
      )}

      {showPayoutsDisputes && <AdminPass05Queues onChanged={() => void reload()} />}
      {showPayoutsDisputes && <AdminEscrowDisputesQueuePanel />}
      {showBio && <AdminBioVerificationAuditPanel />}
      {(showPayoutsDisputes || showBio) && <AdminKybReviewQueuePanel />}
    </div>
  );
}
