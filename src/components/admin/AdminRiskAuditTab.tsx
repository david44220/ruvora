"use client";

import { Suspense, useState, type FormEvent } from "react";
import { Download } from "lucide-react";
import { useLocale } from "@/i18n/provider";
import { api } from "@/lib/api";
import { useAction } from "@/lib/hooks";
import { classifyAdminAuditCategory, type AdminAuditCategoryFilter } from "@/lib/pass20";
import type { User } from "@/lib/types";
import { Empty, Notice } from "../ui";
import { AdminZeroTrustThreatRadarCard } from "../pass21-security-trust-ux";
import { AdminIpAllowlistAndWatermarkPanel } from "../pass23-security-pol-ux";
import { AdminSiemAndStaffSessionsPanel } from "../pass24-security-audit-ux";
import { FilterResetChip, TableCompactToggle, useTableCompactMode } from "../pass25-clarity-ux";
import { AdminBlockedDomainsAndBackupPanel } from "../pass25-security-audit-ux";
import { ExportsToolsMenu } from "../pass26-calm-ux";
import { AdminAuditChainAndDryRunPanel } from "../pass26-security-features-ux";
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

type AdminAuditFocus = "all" | "logs" | "holds";

export function AdminRiskAuditTab({
  data,
  reload,
}: {
  data: AdminData;
  reload: () => Promise<void>;
}) {
  const { t, locale } = useLocale();
  const { compact: tableCompact } = useTableCompactMode();
  const [focus, setFocus] = useState<AdminAuditFocus>("all");
  const [categoryFilter, setCategoryFilter] = useState<AdminAuditCategoryFilter>("ALL");
  const [auditQuery, setAuditQuery] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const needle = auditQuery.trim().toLowerCase();
  const fromMs = fromDate ? new Date(fromDate).getTime() : null;
  const toMs = toDate ? new Date(toDate).getTime() + 86_399_000 : null;

  const filteredLogs = data.auditLogs.filter((log) => {
    if (categoryFilter !== "ALL" && classifyAdminAuditCategory(log.action) !== categoryFilter) {
      return false;
    }
    if (needle) {
      const ok =
        log.action.toLowerCase().includes(needle) ||
        log.targetId.toLowerCase().includes(needle) ||
        log.id.toLowerCase().includes(needle);
      if (!ok) return false;
    }
    const createdMs = new Date(log.createdAt).getTime();
    if (fromMs !== null && createdMs < fromMs) return false;
    if (toMs !== null && createdMs > toMs) return false;
    return true;
  });

  const activeAuditFiltersCount =
    (categoryFilter !== "ALL" ? 1 : 0) +
    (auditQuery.trim() ? 1 : 0) +
    (fromDate ? 1 : 0) +
    (toDate ? 1 : 0);

  const exportParams = new URLSearchParams();
  if (auditQuery.trim()) exportParams.set("action", auditQuery.trim());
  if (fromDate) exportParams.set("from", fromDate);
  if (toDate) exportParams.set("to", toDate);
  const exportHref = `/api/admin/audit/export${exportParams.toString() ? `?${exportParams.toString()}` : ""}`;
  const show = (sec: Exclude<AdminAuditFocus, "all">) => focus === "all" || focus === sec;

  return (
    <div className="admin-tab-panel" data-testid="admin-tab-panel-audit">
      <AdminZeroTrustThreatRadarCard
        onFilterAuditAction={(actionQuery) => {
          setAuditQuery(actionQuery);
          setCategoryFilter("ALL");
          setFocus("logs");
        }}
      />
      <Suspense fallback={null}>
        <AdminIpAllowlistAndWatermarkPanel />
      </Suspense>
      <AdminSiemAndStaffSessionsPanel />
      <AdminBlockedDomainsAndBackupPanel />
      <AdminAuditChainAndDryRunPanel />
      <div className="studio-focus-bar" data-testid="admin-audit-focus-bar">
        {(
          [
            { id: "all", label: t("p20AdminAuditFocusAll") },
            { id: "logs", label: t("p20AdminAuditFocusLogs") },
            { id: "holds", label: t("p20AdminAuditFocusHolds") },
          ] as const
        ).map((pill) => (
          <button
            key={pill.id}
            type="button"
            className={`pill-btn ${focus === pill.id ? "is-active" : ""}`}
            onClick={() => setFocus(pill.id)}
            data-testid={`admin-audit-focus-${pill.id}`}
          >
            {pill.label}
          </button>
        ))}
      </div>

      {show("logs") && (
        <section className="panel admin-section" data-testid="admin-audit-logs-panel">
          <div className="panel-header" style={{ flexWrap: "wrap", gap: 10 }}>
            <h3>{t("audit")}</h3>
            <div className="button-row">
              <span className="tag">{filteredLogs.length}</span>
              <TableCompactToggle testId="admin-audit-table-compact-toggle" />
              <FilterResetChip
                count={activeAuditFiltersCount}
                onReset={() => {
                  setCategoryFilter("ALL");
                  setAuditQuery("");
                  setFromDate("");
                  setToDate("");
                }}
                testId="admin-audit-filter-reset-chip"
              />
              <a
                href={exportHref}
                className="button button-small button-secondary"
                download
                data-testid="admin-audit-export-csv"
              >
                <Download size={14} /> {t("p15AdminAuditExportCsv")}
              </a>
              <ExportsToolsMenu
                testId="admin-audit-exports-menu"
                actions={[
                  {
                    id: "audit-chain-proof",
                    label: t("p26AuditChainDownload"),
                    href: "/api/admin/audit/chain-proof.json?download=1",
                    download: true,
                    badge: "Ed25519",
                  },
                  {
                    id: "siem-ndjson",
                    label: t("p24SiemDownloadJsonl"),
                    href: "/api/admin/exports/audit.jsonl",
                    download: true,
                    badge: "NDJSON",
                  },
                  {
                    id: "siem-cef",
                    label: t("p24SiemDownloadCef"),
                    href: "/api/admin/exports/audit.cef",
                    download: true,
                    badge: "CEF",
                  },
                  {
                    id: "backup-attestation",
                    label: t("p25BackupAttDownloadBtn"),
                    href: "/api/admin/backup-attestation.json?download=1",
                    download: true,
                    badge: "JSON",
                  },
                  {
                    id: "verify-receipt",
                    label: t("p22VerifyPageTitle"),
                    href: "/verify-receipt",
                  },
                ]}
              />
            </div>
          </div>
          <div
            className="pill-row"
            style={{ marginBottom: 12 }}
            data-testid="admin-audit-category-pills"
          >
            {(
              [
                { id: "ALL", label: t("p20AdminAuditCatAll") },
                { id: "SECURITY", label: t("p20AdminAuditCatSecurity") },
                { id: "FINANCE", label: t("p20AdminAuditCatFinance") },
                { id: "MODERATION", label: t("p20AdminAuditCatModeration") },
              ] as const
            ).map((cat) => (
              <button
                key={cat.id}
                type="button"
                className={`pill-btn ${categoryFilter === cat.id ? "is-active" : ""}`}
                onClick={() => setCategoryFilter(cat.id)}
                data-testid={`admin-audit-cat-${cat.id.toLowerCase()}`}
              >
                {cat.label}
              </button>
            ))}
          </div>
          <div className="admin-audit-filters-grid">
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
            <label className="field">
              {t("p15AdminAuditFromLabel")}
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                data-testid="admin-audit-from"
              />
            </label>
            <label className="field">
              {t("p15AdminAuditToLabel")}
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                data-testid="admin-audit-to"
              />
            </label>
          </div>
          {filteredLogs.length === 0 ? (
            <Empty />
          ) : (
            <div
              className={`table-scroll table-wrap--sticky ${tableCompact ? "p25-table-compact" : ""}`}
            >
              <table className="p21-stacked-table">
                <thead>
                  <tr>
                    <th>{t("activity")}</th>
                    <th className="col-secondary">{t("date")}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLogs.slice(0, 40).map((log) => (
                    <tr key={log.id}>
                      <td data-label={t("activity")}>
                        <strong>{log.action}</strong>
                        <small>{log.targetId}</small>
                      </td>
                      <td data-label={t("date")} className="col-secondary">
                        {new Date(log.createdAt).toLocaleString(locale)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
      {show("holds") && (
        <section className="panel admin-section" data-testid="admin-audit-holds-panel">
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
      )}
    </div>
  );
}
