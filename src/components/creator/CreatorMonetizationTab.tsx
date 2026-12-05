"use client";

import type { Dashboard } from "@/lib/types";
import { CreatorPromoCodesPanel } from "../pass04-creator";
import { EmbeddableWidgetCard } from "../pass05-creator";
import { MediaKitAndLinksPanel } from "../pwa-mobile";

export function CreatorMonetizationTab({ data }: { data: Dashboard }) {
  return (
    <div className="creator-tab-panel" data-testid="creator-tab-panel-monetization">
      <MediaKitAndLinksPanel handle={data.user.handle} customLinks={data.user.customLinks ?? []} />
      <CreatorPromoCodesPanel handle={data.user.handle} />
      <EmbeddableWidgetCard handle={data.user.handle} />
    </div>
  );
}
