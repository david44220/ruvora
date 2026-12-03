"use client";

import type { Campaign } from "@/lib/types";
import { CreatorDirectoryPanel, UgcDeliverablesInboxPanel } from "../pass05-advertiser";

export function AdvertiserCreatorsTab({
  campaigns,
  workspaceId,
}: {
  campaigns: Campaign[];
  workspaceId: string;
}) {
  return (
    <div className="advertiser-tab-panel" data-testid="advertiser-tab-creators">
      <CreatorDirectoryPanel campaigns={campaigns} workspaceId={workspaceId} />
      <UgcDeliverablesInboxPanel workspaceId={workspaceId} />
    </div>
  );
}
