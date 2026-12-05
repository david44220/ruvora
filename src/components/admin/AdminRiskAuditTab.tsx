"use client";

import { useState, type FormEvent } from "react";
import { useLocale } from "@/i18n/provider";
import { api } from "@/lib/api";
import { useAction } from "@/lib/hooks";
import type { User } from "@/lib/types";
import { Empty, Notice } from "../ui";
import type { AdminData } from "./types";

function HoldControl({ user, reload }: { user: User; reload: () => Promise<void> }) {
  const { t } = useLocale();
  const [reason, setReason] = useState("");
  const [suspended, setSuspended] = useState(Boolean(user.suspended));
  const action = useAction();

  async function update(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const result = await action.run(
      () =>
        api(`/admin/users/${user.id}/hold`, {
          economicHold: !user.economicHold,
          suspended,
          reason,
        }),
      t("operationComplete"),
    );
    if (result) {
      setReason("");
      await reload();
    }
  }

  return (
    <div className="review-card">
      <div className="panel-header">
        <h4>{user.displayName}</h4>
        {user.suspended && <span className="tag">{t("p2SuspendedBadge")}</span>}
      </div>
      <p>
        @{user.handle} · {user.roles.join(" / ")}
      </p>
      <form onSubmit={update} className="form-stack">
        <label className="field">
          {t("reason")}
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            minLength={10}
            maxLength={500}
            required
          />
        </label>
        <label className="checkbox-field">
          <input
            type="checkbox"
            checked={suspended}
            onChange={(e) => setSuspended(e.target.checked)}
          />
          {t("p2SuspendAccount")}
        </label>
        <button className="button button-secondary button-small" disabled={action.busy}>
          {t(user.economicHold ? "releaseHold" : "hold")}
        </button>
      </form>
      {action.notice && <Notice message={action.notice} error={action.failed} />}
    </div>
  );
}

export function AdminRiskAuditTab({
  data,
  reload,
}: {
  data: AdminData;
  reload: () => Promise<void>;
}) {
  const { t, locale } = useLocale();
  const [auditQuery, setAuditQuery] = useState("");

  const needle = auditQuery.trim().toLowerCase();
  const filteredLogs = needle
    ? data.auditLogs.filter(
        (log) =>
          log.action.toLowerCase().includes(needle) ||
          log.targetId.toLowerCase().includes(needle) ||
          log.id.toLowerCase().includes(needle),
      )
    : data.auditLogs;

  return (
    <div className="admin-tab-panel" data-testid="admin-tab-panel-audit">
      <section className="panel admin-section">
        <div className="panel-header">
          <h3>{t("audit")}</h3>
          <span className="tag">{filteredLogs.length}</span>
        </div>
        <label className="field audit-filter">
          {t("p2AuditFilter")}
          <input
            type="search"
            value={auditQuery}
            onChange={(e) => setAuditQuery(e.target.value)}
            placeholder={t("p13AdminAuditSearch")}
            maxLength={120}
            data-testid="admin-audit-search"
          />
        </label>
        {filteredLogs.length === 0 ? (
          <Empty />
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>{t("activity")}</th>
                  <th>{t("date")}</th>
                </tr>
              </thead>
              <tbody>
                {filteredLogs.slice(0, 40).map((log) => (
                  <tr key={log.id}>
                    <td>
                      <strong>{log.action}</strong>
                      <small>{log.targetId}</small>
                    </td>
                    <td>{new Date(log.createdAt).toLocaleString(locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section className="panel admin-section">
        <div className="panel-header">
          <h3>{t("risk")}</h3>
        </div>
        <details open>
          <summary>{t("hold")}</summary>
          <div className="admin-grid" style={{ marginTop: 20 }}>
            {data.users.map((user) => (
              <HoldControl key={user.id} user={user} reload={reload} />
            ))}
          </div>
        </details>
      </section>
    </div>
  );
}
