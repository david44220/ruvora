"use client";

import { useCallback, useState } from "react";
import { api } from "@/lib/api";
import type { Campaign } from "@/lib/types";
import { useLocale } from "@/i18n/provider";
import { CreatorDirectoryPanel, UgcDeliverablesInboxPanel } from "../pass05-advertiser";
import { CreatorShortlistsPanel, type CreatorShortlistDto } from "../pass13-advertiser";
import { useToast } from "../toast";

export function AdvertiserCreatorsTab({
  campaigns,
  workspaceId,
}: {
  campaigns: Campaign[];
  workspaceId: string;
}) {
  const { t } = useLocale();
  const { showToast } = useToast();
  const [shortlists, setShortlists] = useState<CreatorShortlistDto[]>([]);
  const [refreshKey, setRefreshKey] = useState(0);

  const handleShortlistsLoaded = useCallback((rows: CreatorShortlistDto[]) => {
    setShortlists(rows);
  }, []);

  async function handleAddToShortlist(shortlistId: string, creatorId: string) {
    const qs = workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : "";
    await api(`/advertiser/shortlists/${encodeURIComponent(shortlistId)}/items${qs}`, {
      creatorId,
    });
    showToast(t("p13ShortlistAdded"), "success");
    setRefreshKey((k) => k + 1);
  }

  return (
    <div className="advertiser-tab-panel" data-testid="advertiser-tab-creators">
      <CreatorShortlistsPanel
        campaigns={campaigns}
        workspaceId={workspaceId}
        refreshKey={refreshKey}
        onShortlistsLoaded={handleShortlistsLoaded}
      />
      <CreatorDirectoryPanel
        campaigns={campaigns}
        workspaceId={workspaceId}
        shortlists={shortlists}
        onAddToShortlist={handleAddToShortlist}
      />
      <UgcDeliverablesInboxPanel workspaceId={workspaceId} />
    </div>
  );
}
