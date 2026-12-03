"use client";

import { AdvertiserAnalytics } from "../growth";
import { MonthlyInvoicePdfBar } from "../pass05-advertiser";

export function AdvertiserAnalyticsTab({ workspaceId }: { workspaceId: string }) {
  return (
    <div className="advertiser-tab-panel" data-testid="advertiser-tab-analytics">
      <AdvertiserAnalytics />
      <MonthlyInvoicePdfBar workspaceId={workspaceId} />
    </div>
  );
}
