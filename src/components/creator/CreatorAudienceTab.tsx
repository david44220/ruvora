"use client";

import { useLocale } from "@/i18n/provider";
import type { Dashboard } from "@/lib/types";
import { AudienceVerificationCard } from "../pass04-creator";
import { ButtonLink, Eyebrow, Orb } from "../ui";

export function CreatorAudienceTab({
  data,
  reload,
}: {
  data: Dashboard;
  reload: () => Promise<void>;
}) {
  const { t } = useLocale();
  return (
    <div className="creator-tab-panel" data-testid="creator-tab-panel-audience">
      <AudienceVerificationCard data={data} reload={reload} />
      <div className="profile-studio-card">
        <div>
          <Eyebrow>{t("publicLink")}</Eyebrow>
          <h2>@{data.user.handle}</h2>
          <p>{t("linkDescriptionLabel")}</p>
          <div className="form-actions">
            <ButtonLink href="/app/settings" small>
              {t("manageProfile")}
            </ButtonLink>
            {data.user.handle && (
              <ButtonLink
                href={`/media-kit/${encodeURIComponent(data.user.handle)}`}
                small
                secondary
              >
                {t("p14MediaKitOpenWeb")}
              </ButtonLink>
            )}
          </div>
        </div>
        <Orb size={250} loading="eager" sizes="(max-width: 760px) 270px, 250px" />
      </div>
      <div className="dashboard-grid">
        <section className="panel">
          <h3>{t("eligibility")}</h3>
          <p className="panel-description">
            {t(data.eligibility.creatorEligible ? "eligible" : "notEligible")}
          </p>
          <div className="progress-track">
            <span
              style={{
                width: `${Math.min(100, (data.user.followers / data.eligibility.followerThreshold) * 100)}%`,
              }}
            />
          </div>
          <p className="panel-description number">
            {data.user.followers} / {data.eligibility.followerThreshold} · {t("followers")}
          </p>
          <p className="field-hint">{t("heroDisclaimer")}</p>
        </section>
        <section className="panel">
          <h3>{t("activeEvents")}</h3>
          <p className="panel-description">{t("eventDescription")}</p>
          <ButtonLink href="/app/events" secondary small>
            {t("eventLink")}
          </ButtonLink>
        </section>
      </div>
    </div>
  );
}
