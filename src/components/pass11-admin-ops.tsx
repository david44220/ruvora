"use client";

import { Activity, CheckCircle2, Mail, RefreshCw, ShieldAlert, Webhook } from "lucide-react";
import { useLocale } from "@/i18n/provider";
import { api } from "@/lib/api";
import { useAction, useResource } from "@/lib/hooks";
import { Empty, Eyebrow, Loading, Notice } from "./ui";
import { Stat } from "./workspace-ui";
import { AdminOpsQueueObservability } from "./pass15-workspace";

interface AdminOpsHealthData {
  checkedAt: string;
  environment: string;
  emailProvider: string;
  paymentProvider: string;
  migrationsApplied: number;
  ledger: {
    balanced: boolean;
    netSumMinor: string;
    transactionCount: number;
    unbalancedJournalCount: number;
  };
  approvals: {
    pendingCount: number;
    expiringSoonCount: number;
  };
  mailOutbox: {
    counts: { pending: number; processing: number; delivered: number; failed: number };
    oldestPendingAt?: string | null;
    recentFailed: {
      id: string;
      purpose: string;
      attempts: number;
      lastErrorCode: string | null;
      createdAt: string;
      nextAttemptAt: string;
    }[];
  };
  webhooks: {
    counts: { received: number; processing: number; processed: number; failed: number };
    oldestPendingAt?: string | null;
    recentFailed: {
      id: string;
      provider: string;
      eventType: string;
      attempts: number;
      lastErrorCode: string | null;
      createdAt: string;
    }[];
  };
}

export function AdminOpsHealthPanel() {
  const { t, locale } = useLocale();
  const healthRes = useResource<AdminOpsHealthData>("/admin/ops-health");
  const retryAction = useAction();

  async function retryMail(mailId: string) {
    const res = await retryAction.run(
      () => api(`/admin/mail-outbox/${encodeURIComponent(mailId)}/retry`, {}),
      t("p11OpsRetriedMail"),
    );
    if (res) void healthRes.reload();
  }

  async function retryFailedWebhook(webhookId: string) {
    const res = await retryAction.run(
      () =>
        api(`/admin/webhooks/${encodeURIComponent(webhookId)}/retry`, {
          reason: "Operator manual retry from Operational Health Center.",
        }),
      t("p11OpsRetriedWebhook"),
    );
    if (res) void healthRes.reload();
  }

  const h = healthRes.data;

  return (
    <section className="panel admin-section admin-ops-health-panel">
      <div className="panel-header">
        <div>
          <Eyebrow>{t("p11OpsEyebrow")}</Eyebrow>
          <h2>{t("p11OpsTitle")}</h2>
          <p className="panel-description">{t("p11OpsSubtitle")}</p>
        </div>
        <button
          type="button"
          className="button button-small button-secondary"
          disabled={healthRes.loading}
          onClick={() => void healthRes.reload()}
        >
          <RefreshCw size={14} />
          {t("p11OpsRefreshBtn")}
        </button>
      </div>

      {healthRes.loading ? (
        <Loading />
      ) : healthRes.error || !h ? (
        <Notice error message={t("unavailable")} />
      ) : (
        <>
          <div className="stats-grid">
            <Stat
              label={t("p11OpsLedgerLabel")}
              value={h.ledger.balanced ? t("p11OpsLedgerBalanced") : t("p11OpsLedgerUnbalanced")}
              hint={`${h.ledger.transactionCount} / ${h.ledger.unbalancedJournalCount} ${t("p11OpsLedgerMeta")}`}
              icon={h.ledger.balanced ? <CheckCircle2 /> : <ShieldAlert />}
            />
            <Stat
              label={t("p11OpsMigrationsLabel")}
              value={h.migrationsApplied}
              hint={h.environment}
              icon={<Activity />}
            />
            <Stat
              label={t("p11OpsProvidersLabel")}
              value={`${h.emailProvider} / ${h.paymentProvider}`}
              hint={new Date(h.checkedAt).toLocaleTimeString(locale)}
              icon={<Mail />}
            />
            <Stat
              label={t("p11OpsApprovalsExpiring")}
              value={`${h.approvals.expiringSoonCount} / ${h.approvals.pendingCount}`}
              icon={<Webhook />}
            />
          </div>

          <div style={{ marginTop: 14 }}>
            <AdminOpsQueueObservability
              mailCounts={h.mailOutbox.counts}
              mailOldestPendingAt={h.mailOutbox.oldestPendingAt}
              webhookCounts={h.webhooks.counts}
              webhookOldestPendingAt={h.webhooks.oldestPendingAt}
            />
          </div>

          {retryAction.notice && <Notice message={retryAction.notice} error={retryAction.failed} />}

          <div className="admin-grid" style={{ marginTop: 18 }}>
            <div className="ops-queue-card">
              <h3>{t("p11OpsMailQueueTitle")}</h3>
              <div className="profile-badge-row" style={{ justifyContent: "flex-start" }}>
                <span className="tag">
                  {t("p11OpsStatusPending")}: <strong>{h.mailOutbox.counts.pending}</strong>
                </span>
                <span className="tag tag-verified">
                  {t("p11OpsStatusDelivered")}: <strong>{h.mailOutbox.counts.delivered}</strong>
                </span>
                <span className="tag">
                  {t("p11OpsStatusFailed")}: <strong>{h.mailOutbox.counts.failed}</strong>
                </span>
              </div>
              <h4 style={{ marginTop: 14 }}>{t("p11OpsFailedMailTitle")}</h4>
              {h.mailOutbox.recentFailed.length === 0 ? (
                <Empty>{t("p11OpsFailedMailEmpty")}</Empty>
              ) : (
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Purpose</th>
                        <th>Error</th>
                        <th>Attempts</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {h.mailOutbox.recentFailed.map((m) => (
                        <tr key={m.id}>
                          <td>
                            <strong>{m.purpose}</strong>
                            <small>{new Date(m.createdAt).toLocaleString(locale)}</small>
                          </td>
                          <td>
                            <code>{m.lastErrorCode || "FAILED"}</code>
                          </td>
                          <td className="number">{m.attempts}</td>
                          <td>
                            <button
                              type="button"
                              className="button button-small button-secondary"
                              disabled={retryAction.busy}
                              onClick={() => void retryMail(m.id)}
                            >
                              {t("p11OpsRetryBtn")}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="ops-queue-card">
              <h3>{t("p11OpsWebhookQueueTitle")}</h3>
              <div className="profile-badge-row" style={{ justifyContent: "flex-start" }}>
                <span className="tag">
                  {t("p11OpsStatusPending")}: <strong>{h.webhooks.counts.received}</strong>
                </span>
                <span className="tag tag-verified">
                  {t("p11OpsStatusProcessed")}: <strong>{h.webhooks.counts.processed}</strong>
                </span>
                <span className="tag">
                  {t("p11OpsStatusFailed")}: <strong>{h.webhooks.counts.failed}</strong>
                </span>
              </div>
              <h4 style={{ marginTop: 14 }}>{t("p11OpsFailedWebhooksTitle")}</h4>
              {h.webhooks.recentFailed.length === 0 ? (
                <Empty>{t("p11OpsFailedWebhooksEmpty")}</Empty>
              ) : (
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Event</th>
                        <th>Error</th>
                        <th>Attempts</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {h.webhooks.recentFailed.map((w) => (
                        <tr key={w.id}>
                          <td>
                            <strong>
                              {w.provider} · {w.eventType}
                            </strong>
                            <small>{new Date(w.createdAt).toLocaleString(locale)}</small>
                          </td>
                          <td>
                            <code>{w.lastErrorCode || "FAILED"}</code>
                          </td>
                          <td className="number">{w.attempts}</td>
                          <td>
                            <button
                              type="button"
                              className="button button-small button-secondary"
                              disabled={retryAction.busy}
                              onClick={() => void retryFailedWebhook(w.id)}
                            >
                              {t("p11OpsRetryBtn")}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
