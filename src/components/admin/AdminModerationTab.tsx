"use client";

import { useState } from "react";
import { useLocale } from "@/i18n/provider";
import { api } from "@/lib/api";
import { useAction } from "@/lib/hooks";
import type { Activity, Campaign } from "@/lib/types";
import { Empty, Notice, Status } from "../ui";
import { AdminPass05Queues } from "../pass05-security-admin";
import { AdminBioVerificationAuditPanel } from "../pass17-visual-ux";
import type { AdminData } from "./types";

function ReviewCard({
  item,
  kind,
  reload,
}: {
  item: Campaign | Activity;
  kind: "campaigns" | "activities";
  reload: () => Promise<void>;
}) {
  const { t } = useLocale();
  const action = useAction();
  const [reason, setReason] = useState("");
  const [verified, setVerified] = useState(false);
  const activity = item as Activity & { evidence?: string };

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
    <article className="review-card">
      <div className="panel-header">
        <h4>{kind === "campaigns" ? (item as Campaign).name : activity.campaign.name}</h4>
        <Status value={item.state} />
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
        <Status value={activity.state} />
      </div>
      <p>
        {activity.user?.displayName}
        {activity.user?.handle ? ` (@${activity.user.handle})` : ""} ·{" "}
        {new Date(activity.validatedAt || activity.createdAt).toLocaleString(locale)}
      </p>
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

  return (
    <div className="admin-tab-panel" data-testid="admin-tab-panel-moderation">
      <div className="admin-grid">
        <section className="panel">
          <div className="panel-header">
            <h3>{t("campaignReviews")}</h3>
          </div>
          <div className="list-stack">
            {data.campaigns.length ? (
              data.campaigns.map((item) => (
                <ReviewCard key={item.id} item={item} kind="campaigns" reload={reload} />
              ))
            ) : (
              <Empty />
            )}
          </div>
        </section>
        <section className="panel">
          <div className="panel-header">
            <h3>{t("activityReviews")}</h3>
          </div>
          <div className="list-stack">
            {data.activities.length ? (
              data.activities.map((item) => (
                <ReviewCard key={item.id} item={item} kind="activities" reload={reload} />
              ))
            ) : (
              <Empty />
            )}
          </div>
        </section>
      </div>
      {data.validatedActivities && data.validatedActivities.length > 0 && (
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
      <AdminPass05Queues onChanged={() => void reload()} />
      <AdminBioVerificationAuditPanel />
    </div>
  );
}
