"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { ShieldCheck, CircleDollarSign, Wallet, Activity as ActivityIcon } from "lucide-react";
import { useLocale } from "@/i18n/provider";
import type { MessageKey } from "@/i18n/messages";
import { minorMoney } from "@/lib/api";
import { useResource } from "@/lib/hooks";
import { PageTitle, Stat } from "./workspace-ui";
import { Loading, Notice, Skeleton } from "./ui";
import type { AdminData } from "./admin/types";

const AdminModerationTab = dynamic(
  () => import("./admin/AdminModerationTab").then((m) => m.AdminModerationTab),
  { loading: () => <Skeleton rows={3} /> },
);
const AdminEconomyTab = dynamic(
  () => import("./admin/AdminEconomyTab").then((m) => m.AdminEconomyTab),
  { loading: () => <Skeleton rows={3} /> },
);
const AdminEventsApprovalsTab = dynamic(
  () => import("./admin/AdminEventsApprovalsTab").then((m) => m.AdminEventsApprovalsTab),
  { loading: () => <Skeleton rows={3} /> },
);
const AdminOpsTab = dynamic(() => import("./admin/AdminOpsTab").then((m) => m.AdminOpsTab), {
  loading: () => <Skeleton rows={3} />,
});
const AdminRiskAuditTab = dynamic(
  () => import("./admin/AdminRiskAuditTab").then((m) => m.AdminRiskAuditTab),
  { loading: () => <Skeleton rows={3} /> },
);

interface AdminSecurityStatus {
  mfaEnabled: boolean;
  currentSessionId: string;
  sessions: { id: string; mfaVerifiedAt: string | null }[];
}

type AdminTabKey = "moderation" | "economy" | "events" | "ops" | "audit";
const ADMIN_TABS: readonly AdminTabKey[] = ["moderation", "economy", "events", "ops", "audit"];

function parseAdminTab(raw: string | null): AdminTabKey {
  return raw && (ADMIN_TABS as readonly string[]).includes(raw)
    ? (raw as AdminTabKey)
    : "moderation";
}

export function AdminScreen() {
  const { t, locale } = useLocale();
  const result = useResource<AdminData>("/admin");
  const sec = useResource<AdminSecurityStatus>("/security");
  const [renderedAt] = useState(() => Date.now());
  const [activeTab, setActiveTab] = useState<AdminTabKey>(() => {
    if (typeof window === "undefined") return "moderation";
    return parseAdminTab(new URLSearchParams(window.location.search).get("tab"));
  });

  function switchTab(next: AdminTabKey) {
    setActiveTab(next);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", next);
      window.history.replaceState(null, "", url.pathname + url.search);
    }
  }

  if (result.loading) return <Loading />;
  if (result.error || !result.data) return <Notice error message={t("unavailable")} />;
  const d = result.data;
  const currentSession = sec.data?.sessions.find((s) => s.id === sec.data?.currentSessionId);
  const mfaFresh = Boolean(
    currentSession?.mfaVerifiedAt &&
    renderedAt - new Date(currentSession.mfaVerifiedAt).getTime() <= 15 * 60_000,
  );

  const tabMeta: { key: AdminTabKey; labelKey: MessageKey; count?: number }[] = [
    {
      key: "moderation",
      labelKey: "p13AdminTabModeration",
      count: d.campaigns.length + d.activities.length,
    },
    { key: "economy", labelKey: "p13AdminTabEconomy" },
    { key: "events", labelKey: "p13AdminTabEvents" },
    { key: "ops", labelKey: "p13AdminTabOps" },
    { key: "audit", labelKey: "p13AdminTabAudit", count: d.auditLogs.length },
  ];

  return (
    <>
      <PageTitle title={t("admin")} description={t("adminIntro")} />
      {sec.data && (
        <div className={`panel mfa-status-banner ${mfaFresh ? "mfa-fresh" : "mfa-stale"}`}>
          <div>
            <strong>{t(mfaFresh ? "p2MfaStatusFresh" : "p2MfaStatusRequired")}</strong>
          </div>
          <Link className="button button-small button-secondary" href="/app/security">
            {t("p2StepUp")}
          </Link>
        </div>
      )}
      <div className="stats-grid">
        <Stat
          label={t("retained")}
          value={minorMoney(d.profitability.retainedRevenueMinor, locale)}
          hint="EUR"
          icon={<CircleDollarSign />}
        />
        <Stat
          label={t("userLiabilities")}
          value={minorMoney(d.profitability.userLiabilitiesMinor, locale)}
          hint={t("balance")}
          icon={<Wallet />}
        />
        <Stat label={t("campaignReviews")} value={d.campaigns.length} icon={<ShieldCheck />} />
        <Stat label={t("activityReviews")} value={d.activities.length} icon={<ActivityIcon />} />
      </div>
      <div className="stats-grid">
        <Stat
          label={t("p2GrossRevenue")}
          value={minorMoney(d.profitability.grossValidatedRevenueMinor, locale)}
        />
        <Stat
          label={t("p2PrizeLiability")}
          value={minorMoney(d.profitability.eventPrizeLiabilitiesMinor, locale)}
        />
        <Stat
          label={t("p2AvailableFunds")}
          value={minorMoney(d.profitability.advertiserAvailableMinor, locale)}
        />
        <Stat
          label={t("p2PoolLiability")}
          value={minorMoney(d.profitability.distributionPoolMinor, locale)}
        />
      </div>

      <nav
        className="promote-tabs admin-tabs"
        role="tablist"
        aria-label={t("admin")}
        data-testid="admin-tabs"
      >
        {tabMeta.map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.key}
            className={`promote-tab ${activeTab === tab.key ? "is-active" : ""}`}
            onClick={() => switchTab(tab.key)}
            data-testid={`admin-tab-${tab.key}`}
          >
            {t(tab.labelKey)}
            {typeof tab.count === "number" && tab.count > 0 && (
              <span className="admin-tab-badge">{tab.count}</span>
            )}
          </button>
        ))}
      </nav>

      {activeTab === "moderation" && <AdminModerationTab data={d} reload={result.reload} />}
      {activeTab === "economy" && <AdminEconomyTab data={d} reload={result.reload} />}
      {activeTab === "events" && <AdminEventsApprovalsTab />}
      {activeTab === "ops" && <AdminOpsTab />}
      {activeTab === "audit" && <AdminRiskAuditTab data={d} reload={result.reload} />}
    </>
  );
}
