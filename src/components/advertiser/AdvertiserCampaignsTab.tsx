"use client";

import { useState } from "react";
import { useLocale } from "@/i18n/provider";
import type { Campaign } from "@/lib/types";
import { Empty } from "../ui";
import { CampaignCard, CampaignForm } from "../campaigns";
import { AdvertiserPersonalTemplatesPanel, type AdvertiserTemplateDto } from "../pass13-advertiser";
import { ReachBudgetEstimator } from "../pass14-workspace";

export function AdvertiserCampaignsTab({
  campaigns,
  creating,
  fundingEnabled,
  workspaceId,
  onStartCreate,
  onCreated,
  reload,
}: {
  campaigns: Campaign[];
  creating: boolean;
  fundingEnabled: boolean;
  workspaceId: string;
  onStartCreate?: () => void;
  onCreated: () => void;
  reload: () => Promise<void>;
}) {
  const { t } = useLocale();
  const [appliedTemplate, setAppliedTemplate] = useState<{
    template: AdvertiserTemplateDto;
    nonce: number;
  } | null>(null);

  return (
    <div className="advertiser-tab-panel" data-testid="advertiser-tab-campaigns">
      <AdvertiserPersonalTemplatesPanel
        campaigns={campaigns}
        workspaceId={workspaceId}
        onApplyTemplate={(template) => {
          setAppliedTemplate({ template, nonce: Date.now() });
          onStartCreate?.();
        }}
      />
      {(creating || Boolean(appliedTemplate)) && (
        <CampaignForm
          key={appliedTemplate ? `tpl-${appliedTemplate.nonce}` : "new"}
          workspaceId={workspaceId}
          initialPersonalTemplate={appliedTemplate?.template ?? null}
          onCreated={() => {
            setAppliedTemplate(null);
            onCreated();
          }}
        />
      )}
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
      <ReachBudgetEstimator compact />
    </div>
  );
}
