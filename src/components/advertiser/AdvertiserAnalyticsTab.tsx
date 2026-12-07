"use client";

import { Printer } from "lucide-react";
import { useLocale } from "@/i18n/provider";
import { AdvertiserAnalytics } from "../growth";
import { MonthlyInvoicePdfBar } from "../pass05-advertiser";
import { AdvertiserCohortsPanel } from "../pass15-workspace";

export function AdvertiserAnalyticsTab({
  workspaceId,
  onJumpToCampaigns,
}: {
  workspaceId: string;
  onJumpToCampaigns?: () => void;
}) {
  const { t } = useLocale();
  return (
    <div className="advertiser-tab-panel" data-testid="advertiser-tab-analytics">
      <div className="button-row no-print" style={{ justifyContent: "flex-end" }}>
        <button
          type="button"
          className="button button-small button-secondary"
          onClick={() => window.print()}
          data-testid="advertiser-analytics-print-btn"
        >
          <Printer size={14} /> {t("p15PrintViewBtn")}
        </button>
      </div>
      <AdvertiserAnalytics onJumpToCampaigns={onJumpToCampaigns} />
      <AdvertiserCohortsPanel workspaceId={workspaceId} />
      <MonthlyInvoicePdfBar workspaceId={workspaceId} />
    </div>
  );
}
