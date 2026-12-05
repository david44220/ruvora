"use client";

import { useLocale } from "@/i18n/provider";
import { ruNumber } from "@/lib/api";
import { useResource } from "@/lib/hooks";
import type { Dashboard } from "@/lib/types";
import { BrandInquiriesInboxPanel } from "../pass12-cockpit";

interface MiniCreatorAnalytics {
  campaigns: {
    id: string;
    name: string;
    starts: number;
    validatedActions: number;
    rejectedActions: number;
    creatorRuMicros: string;
  }[];
}

export function CreatorInquiriesTab({
  data,
  reload,
}: {
  data: Dashboard;
  reload: () => Promise<void>;
}) {
  const { t, locale } = useLocale();
  const analytics = useResource<MiniCreatorAnalytics>("/analytics/creator");
  const attributedCampaigns = analytics.data?.campaigns ?? [];

  return (
    <div className="creator-tab-panel" data-testid="creator-tab-panel-inquiries">
      <BrandInquiriesInboxPanel
        onChanged={() => void reload()}
        creatorName={data.user.displayName}
        creatorHandle={data.user.handle}
      />
      {attributedCampaigns.length > 0 && (
        <section className="panel admin-section">
          <h3>{t("p2ByCampaign")}</h3>
          <div className="metric-card-list">
            {attributedCampaigns.map((c) => (
              <article className="metric-card" key={c.id}>
                <h4>{c.name}</h4>
                <dl>
                  <div>
                    <dt>{t("p2Starts")}</dt>
                    <dd>{c.starts}</dd>
                  </div>
                  <div>
                    <dt>{t("p2Validated")}</dt>
                    <dd>{c.validatedActions}</dd>
                  </div>
                  <div>
                    <dt>{t("p2Rejected")}</dt>
                    <dd>{c.rejectedActions}</dd>
                  </div>
                  <div>
                    <dt>{t("creatorRU")}</dt>
                    <dd>{ruNumber(c.creatorRuMicros, locale)}</dd>
                  </div>
                </dl>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
