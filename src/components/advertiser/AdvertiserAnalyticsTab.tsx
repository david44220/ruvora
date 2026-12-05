"use client";

import { AdvertiserAnalytics } from "../growth";
import { MonthlyInvoicePdfBar } from "../pass05-advertiser";

export function AdvertiserAnalyticsTab({
  workspaceId,
  onJumpToCampaigns,
}: {
  workspaceId: string;
  onJumpToCampaigns?: () => void;
}) {
  return (
    <div className="advertiser-tab-panel" data-testid="advertiser-tab-analytics">
      <AdvertiserAnalytics onJumpToCampaigns={onJumpToCampaigns} />
      <MonthlyInvoicePdfBar workspaceId={workspaceId} />
    </div>
  );
}
