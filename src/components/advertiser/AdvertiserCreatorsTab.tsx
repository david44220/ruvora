"use client";

import { useCallback, useState } from "react";
import { api } from "@/lib/api";
import type { Campaign } from "@/lib/types";
import { useLocale } from "@/i18n/provider";
import type { MessageKey } from "@/i18n/messages";
import { CreatorDirectoryPanel, UgcDeliverablesInboxPanel } from "../pass05-advertiser";
import { CreatorShortlistsPanel, type CreatorShortlistDto } from "../pass13-advertiser";
import { UgcPrecheckWidget } from "../pass28-monetization-ops-ux";
import { useToast } from "../toast";

type CreatorsFocusMode = "all" | "shortlists" | "directory" | "ugc";

export function AdvertiserCreatorsTab({
  campaigns,
  workspaceId,
}: {
  campaigns: Campaign[];
  workspaceId: string;
}) {
  const { t } = useLocale();
  const { showToast } = useToast();
  const [focus, setFocus] = useState<CreatorsFocusMode>("all");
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

  const pills: { id: CreatorsFocusMode; key: MessageKey; badge?: number }[] = [
    { id: "all", key: "p18AdvCreatorsFocusAll" },
    {
      id: "shortlists",
      key: "p18AdvCreatorsFocusShortlists",
      badge: shortlists.length || undefined,
    },
    { id: "directory", key: "p18AdvCreatorsFocusDirectory" },
    { id: "ugc", key: "p18AdvCreatorsFocusUgc" },
  ];

  return (
    <div className="advertiser-tab-panel" data-testid="advertiser-tab-creators">
      <div
        className="tab-focus-subbar"
        role="tablist"
        aria-label={t("p18AdvCreatorsFocusAll")}
        data-testid="adv-creators-focus-bar"
      >
        {pills.map((pill) => (
          <button
            key={pill.id}
            type="button"
            role="tab"
            aria-selected={focus === pill.id}
            className={`pill-btn ${focus === pill.id ? "is-active" : ""}`}
            onClick={() => setFocus(pill.id)}
            data-testid={`adv-creators-focus-${pill.id}`}
          >
            <span>{t(pill.key)}</span>
            {typeof pill.badge === "number" && <span className="pill-tag">{pill.badge}</span>}
          </button>
        ))}
      </div>

      {(focus === "all" || focus === "shortlists") && (
        <CreatorShortlistsPanel
          campaigns={campaigns}
          workspaceId={workspaceId}
          refreshKey={refreshKey}
          onShortlistsLoaded={handleShortlistsLoaded}
        />
      )}
      {(focus === "all" || focus === "directory") && (
        <CreatorDirectoryPanel
          campaigns={campaigns}
          workspaceId={workspaceId}
          shortlists={shortlists}
          onAddToShortlist={handleAddToShortlist}
        />
      )}
      {(focus === "all" || focus === "ugc") && (
        <>
          <UgcDeliverablesInboxPanel workspaceId={workspaceId} />
          <UgcPrecheckWidget />
        </>
      )}
    </div>
  );
}
