"use client";

import { useLocale } from "@/i18n/provider";
import type { Campaign } from "@/lib/types";
import { Empty } from "../ui";
import { CampaignCard, CampaignForm } from "../campaigns";

export function AdvertiserCampaignsTab({
  campaigns,
  creating,
  fundingEnabled,
  workspaceId,
  onCreated,
  reload,
}: {
  campaigns: Campaign[];
  creating: boolean;
  fundingEnabled: boolean;
  workspaceId: string;
  onCreated: () => void;
  reload: () => Promise<void>;
}) {
  const { t } = useLocale();
  return (
    <div className="advertiser-tab-panel" data-testid="advertiser-tab-campaigns">
      {creating && <CampaignForm workspaceId={workspaceId} onCreated={onCreated} />}
      {!campaigns.length ? (
        <Empty>{t("noRecords")}</Empty>
      ) : (
        <div className="campaign-grid">
          {campaigns.map((c) => (
            <CampaignCard
              key={c.id}
              campaign={c}
              fundingEnabled={fundingEnabled}
              workspaceId={workspaceId}
              reload={reload}
            />
          ))}
        </div>
      )}
    </div>
  );
}
