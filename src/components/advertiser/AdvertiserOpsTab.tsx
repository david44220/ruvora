"use client";

import type { Campaign } from "@/lib/types";
import { AdvertiserIntegrationsHub, WorkspaceTeamPanel } from "../pass04-advertiser";
import { WorkspaceAuditLogPanel } from "../pass10-advertiser-pro";
import { CampaignShareReportsPanel } from "../pass14-workspace";

export function AdvertiserOpsTab({
  campaigns,
  workspaceId,
}: {
  campaigns: Campaign[];
  workspaceId: string;
}) {
  return (
    <div className="advertiser-tab-panel" data-testid="advertiser-tab-ops">
      <CampaignShareReportsPanel campaigns={campaigns} workspaceId={workspaceId} />
      <AdvertiserIntegrationsHub campaigns={campaigns} workspaceId={workspaceId} />
      <WorkspaceTeamPanel />
      <WorkspaceAuditLogPanel workspaceId={workspaceId} />
    </div>
  );
}
