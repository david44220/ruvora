"use client";

import { useState } from "react";
import { useLocale } from "@/i18n/provider";
import type { Campaign } from "@/lib/types";
import { Empty } from "../ui";
import { CampaignCard, CampaignForm } from "../campaigns";
import { AdvertiserPersonalTemplatesPanel, type AdvertiserTemplateDto } from "../pass13-advertiser";
import { ReachBudgetEstimator } from "../pass14-workspace";
import { WhatIfBudgetScenariosCard } from "../pass16-clarity";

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
  const [whatIfPreset, setWhatIfPreset] = useState<{
    budgetMinor: string;
    dailyBudgetMinor: string;
    unitCostMinor: string;
    nonce: number;
  } | null>(null);

  const formKey = whatIfPreset
    ? `whatif-${whatIfPreset.nonce}`
    : appliedTemplate
      ? `tpl-${appliedTemplate.nonce}`
      : "new";

  return (
    <div className="advertiser-tab-panel" data-testid="advertiser-tab-campaigns">
      <AdvertiserPersonalTemplatesPanel
        campaigns={campaigns}
        workspaceId={workspaceId}
        onApplyTemplate={(template) => {
          setWhatIfPreset(null);
          setAppliedTemplate({ template, nonce: Date.now() });
          onStartCreate?.();
        }}
      />
      {(creating || Boolean(appliedTemplate) || Boolean(whatIfPreset)) && (
        <CampaignForm
          key={formKey}
          workspaceId={workspaceId}
          initialPersonalTemplate={appliedTemplate?.template ?? null}
          whatIfPreset={whatIfPreset}
          onCreated={() => {
            setAppliedTemplate(null);
            setWhatIfPreset(null);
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
      <WhatIfBudgetScenariosCard
        baseBudgetMinor={10_000n}
        unitCostMinor={100n}
        durationDays={14}
        onApply={(scenario) => {
          setAppliedTemplate(null);
          setWhatIfPreset({
            budgetMinor: scenario.budgetMinor,
            dailyBudgetMinor: scenario.dailyBudgetMinor,
            unitCostMinor: scenario.unitCostMinor,
            nonce: Date.now(),
          });
          onStartCreate?.();
        }}
      />
    </div>
  );
}
