"use client";

import { useState } from "react";
import { useLocale } from "@/i18n/provider";
import type { Campaign } from "@/lib/types";
import { AdvertiserIntegrationsHub, WorkspaceTeamPanel } from "../pass04-advertiser";
import { WorkspaceAuditLogPanel } from "../pass10-advertiser-pro";
import { CampaignShareReportsPanel } from "../pass14-workspace";
import { MonthlyAccountingZipCard } from "../pass17-visual-ux";
import { OfflineWebhookHmacSandboxCard } from "../pass20-security-status-ux";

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

  return (
    <div className="advertiser-tab-panel" data-testid="advertiser-tab-ops">
      <div className="studio-focus-bar" data-testid="advertiser-ops-focus-bar">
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

      <div className={`adv-ops-focus-group ${show("reports") ? "" : "is-hidden-focus"}`}>
        <MonthlyAccountingZipCard scope="advertiser" workspaceId={workspaceId} />
        <CampaignShareReportsPanel campaigns={campaigns} workspaceId={workspaceId} />
      </div>

      <div className={`adv-ops-focus-group ${show("webhooks") ? "" : "is-hidden-focus"}`}>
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
