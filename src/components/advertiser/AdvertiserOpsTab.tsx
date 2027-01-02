"use client";

import { useState } from "react";
import { useLocale } from "@/i18n/provider";
import type { Campaign } from "@/lib/types";
import { AdvertiserIntegrationsHub, WorkspaceTeamPanel } from "../pass04-advertiser";
import { WorkspaceAuditLogPanel } from "../pass10-advertiser-pro";
import { CampaignShareReportsPanel } from "../pass14-workspace";
import { MonthlyAccountingZipCard } from "../pass17-visual-ux";
import { OfflineWebhookHmacSandboxCard } from "../pass20-security-status-ux";
import { ExportsToolsMenu } from "../pass26-calm-ux";
import { WorkspaceExecutiveDigestCard } from "../pass26-security-features-ux";
import { WorkspaceSubscriptionCard } from "../pass28-monetization-ops-ux";
import {
  BrandDealEscrowDeskPanel,
  WorkspaceKybVerifiedBadgePanel,
} from "../pass29-monetization-escrow-ux";
import {
  UgcUsageRightsLicensePanel,
  WorkspaceApiKeysPanel,
} from "../pass30-monetization-security-tax-ux";

type OpsFocusKey = "all" | "reports" | "webhooks" | "team";

export function AdvertiserOpsTab({
  campaigns,
  workspaceId,
}: {
  campaigns: Campaign[];
  workspaceId: string;
}) {
  const { t } = useLocale();
  const [focus, setFocus] = useState<OpsFocusKey>("all");
  const show = (key: Exclude<OpsFocusKey, "all">) => focus === "all" || focus === key;
  const wsParam = encodeURIComponent(workspaceId || "self");

  return (
    <div className="advertiser-tab-panel" data-testid="advertiser-tab-ops">
      <div className="p26-calm-header" style={{ marginBottom: 12 }}>
        <div
          className="studio-focus-bar"
          style={{ margin: 0 }}
          data-testid="advertiser-ops-focus-bar"
        >
          {(
            [
              { id: "all", label: t("p17AdvOpsFocusAll") },
              { id: "reports", label: t("p17AdvOpsFocusReports") },
              { id: "webhooks", label: t("p17AdvOpsFocusWebhooks") },
              { id: "team", label: t("p17AdvOpsFocusTeam") },
            ] as const
          ).map((pill) => (
            <button
              key={pill.id}
              type="button"
              className={`pill-btn ${focus === pill.id ? "is-active" : ""}`}
              onClick={() => setFocus(pill.id)}
              data-testid={`adv-ops-focus-${pill.id}`}
            >
              {pill.label}
            </button>
          ))}
        </div>
        <ExportsToolsMenu
          testId="advertiser-ops-exports-menu"
          actions={[
            {
              id: "digest-pdf",
              label: t("p26DigestPdfBtn"),
              href: `/api/workspaces/${wsParam}/executive-digest.pdf`,
              download: true,
              badge: "PDF",
            },
            {
              id: "digest-csv",
              label: t("p26DigestCsvBtn"),
              href: `/api/workspaces/${wsParam}/executive-digest.csv`,
              download: true,
              badge: "CSV",
            },
            {
              id: "verify-receipt",
              label: t("p22VerifyPageTitle"),
              href: "/verify-receipt",
            },
          ]}
        />
      </div>

      <div className={`adv-ops-focus-group ${show("reports") ? "" : "is-hidden-focus"}`}>
        <WorkspaceSubscriptionCard workspaceId={workspaceId} />
        <WorkspaceKybVerifiedBadgePanel workspaceId={workspaceId} />
        <BrandDealEscrowDeskPanel workspaceId={workspaceId} />
        <UgcUsageRightsLicensePanel scope="brand" workspaceId={workspaceId} />
        <WorkspaceExecutiveDigestCard workspaceId={workspaceId} />
        <MonthlyAccountingZipCard scope="advertiser" workspaceId={workspaceId} />
        <CampaignShareReportsPanel campaigns={campaigns} workspaceId={workspaceId} />
      </div>

      <div className={`adv-ops-focus-group ${show("webhooks") ? "" : "is-hidden-focus"}`}>
        <WorkspaceApiKeysPanel workspaceId={workspaceId} />
        <AdvertiserIntegrationsHub campaigns={campaigns} workspaceId={workspaceId} />
        <OfflineWebhookHmacSandboxCard />
      </div>

      <div className={`adv-ops-focus-group ${show("team") ? "" : "is-hidden-focus"}`}>
        <WorkspaceTeamPanel />
        <WorkspaceAuditLogPanel workspaceId={workspaceId} />
      </div>
    </div>
  );
}
