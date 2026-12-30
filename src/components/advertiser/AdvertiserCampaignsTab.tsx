"use client";

import { useMemo, useState } from "react";
import { ChevronDown, Search, SlidersHorizontal } from "lucide-react";
import { useLocale } from "@/i18n/provider";
import type { MessageKey } from "@/i18n/messages";
import { filterAdvertiserCampaigns } from "@/lib/pass18";
import type { Campaign } from "@/lib/types";
import { Empty } from "../ui";
import { CampaignCard, CampaignForm } from "../campaigns";
import { AdvertiserPersonalTemplatesPanel, type AdvertiserTemplateDto } from "../pass13-advertiser";
import { ReachBudgetEstimator } from "../pass14-workspace";
import { WhatIfBudgetScenariosCard } from "../pass16-clarity";

type CampaignsFocusMode = "all" | "list" | "tools";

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
  const [focus, setFocus] = useState<CampaignsFocusMode>("all");
  const [query, setQuery] = useState("");
  const [stateFilter, setStateFilter] = useState<string>("ALL");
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

  const stateCounts = useMemo(() => {
    const counts: Record<string, number> = { ALL: campaigns.length };
    for (const c of campaigns) {
      counts[c.state] = (counts[c.state] ?? 0) + 1;
    }
    return counts;
  }, [campaigns]);

  const filteredCampaigns = useMemo(
    () => filterAdvertiserCampaigns(campaigns, { state: stateFilter, query }),
    [campaigns, stateFilter, query],
  );

  const focusPills: { id: CampaignsFocusMode; key: MessageKey }[] = [
    { id: "all", key: "p18AdvCampaignsFocusAll" },
    { id: "list", key: "p18AdvCampaignsFocusList" },
    { id: "tools", key: "p18AdvCampaignsFocusTools" },
  ];

  const stateOptions: { id: string; key: MessageKey }[] = [
    { id: "ALL", key: "p18AdvCampaignsFilterAll" },
    { id: "ACTIVE", key: "statusACTIVE" },
    { id: "PENDING_REVIEW", key: "statusPENDING_REVIEW" },
    { id: "DRAFT", key: "statusDRAFT" },
    { id: "PAUSED", key: "statusPAUSED" },
  ];

  return (
    <div className="advertiser-tab-panel" data-testid="advertiser-tab-campaigns">
      <div
        className="tab-focus-subbar"
        role="tablist"
        aria-label={t("p18AdvCampaignsFocusAll")}
        data-testid="adv-campaigns-focus-bar"
      >
        {focusPills.map((pill) => (
          <button
            key={pill.id}
            type="button"
            role="tab"
            aria-selected={focus === pill.id}
            className={`pill-btn ${focus === pill.id ? "is-active" : ""}`}
            onClick={() => setFocus(pill.id)}
            data-testid={`adv-campaigns-focus-${pill.id}`}
          >
            {t(pill.key)}
          </button>
        ))}
      </div>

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

      {(focus === "all" || focus === "list") && (
        <div className="tab-focus-group" data-testid="adv-campaigns-primary-list">
          {campaigns.length > 0 && (
            <div className="campaigns-filter-toolbar" data-testid="adv-campaigns-filter-bar">
              <label className="campaigns-filter-search">
                <span className="sr-only">{t("p18AdvCampaignsSearchPlaceholder")}</span>
                <div className="input-with-icon">
                  <Search size={15} />
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={t("p18AdvCampaignsSearchPlaceholder")}
                    maxLength={80}
                    data-testid="adv-campaigns-search-input"
                  />
                </div>
              </label>
              <div className="pill-row">
                {stateOptions.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    className={`pill-btn ${stateFilter === st.id ? "is-active" : ""}`}
                    onClick={() => setStateFilter(st.id)}
                    data-testid={`adv-campaigns-state-${st.id.toLowerCase()}`}
                  >
                    <span>{t(st.key)}</span>
                    <span className="pill-tag">{stateCounts[st.id] ?? 0}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {!filteredCampaigns.length ? (
            <Empty>{t("noRecords")}</Empty>
          ) : (
            <div className="campaign-grid">
              {filteredCampaigns.map((c) => (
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
      )}

      {(focus === "all" || focus === "tools") && (
        <details open className="p27-glass-drawer" data-testid="adv-tools-drawer">
          <summary>
            <span className="p27-glass-drawer-summary-left">
              <SlidersHorizontal size={15} aria-hidden="true" />
              <span>{t("p27AdvToolsDrawerTitle")}</span>
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              <small className="field-hint">{t("p27AdvToolsDrawerHint")}</small>
              <ChevronDown size={15} className="p27-glass-drawer-chevron" aria-hidden="true" />
            </span>
          </summary>
          <div className="p27-glass-drawer-body">
            <AdvertiserPersonalTemplatesPanel
              campaigns={campaigns}
              workspaceId={workspaceId}
              onApplyTemplate={(template) => {
                setWhatIfPreset(null);
                setAppliedTemplate({ template, nonce: Date.now() });
                onStartCreate?.();
              }}
            />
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
        </details>
      )}
    </div>
  );
}
