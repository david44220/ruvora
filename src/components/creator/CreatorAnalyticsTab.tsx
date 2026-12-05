"use client";

import { useLocale } from "@/i18n/provider";
import type { Dashboard } from "@/lib/types";
import { CreatorAnalytics } from "../growth";
import { ActivityTable } from "../workspace-ui";

export function CreatorAnalyticsTab({ data }: { data: Dashboard }) {
  const { t } = useLocale();
  return (
    <div className="creator-tab-panel" data-testid="creator-tab-panel-analytics">
      <CreatorAnalytics />
      <section className="panel admin-section">
        <div className="panel-header">
          <h3>{t("recentActivity")}</h3>
        </div>
        <ActivityTable items={data.activities} />
      </section>
    </div>
  );
}
