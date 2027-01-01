"use client";
import Link from "next/link";
import { useState } from "react";
import {
  ArrowUpRight,
  Share2,
  Copy,
  Eye,
  Users,
  MousePointer2,
  CheckCircle2,
  Layers3,
  Printer,
  Wallet,
} from "lucide-react";
import { useLocale } from "@/i18n/provider";
import { api, minorMoney, ruNumber } from "@/lib/api";
import { useResource, useAction } from "@/lib/hooks";
import { PageTitle, Stat } from "./workspace-ui";
import { Notice, Empty, Loading, Eyebrow } from "./ui";
import { useDashboard } from "./app-context";
import { ReferralViralKitPanel, type ReferralFunnelData } from "./pass06-promote";
import { BudgetPacingPanel, type BudgetPacingDto } from "./pass13-advertiser";
import { ReferralsFunnelVisual } from "./pass15-workspace";
import type { TimeRangeFilter } from "@/lib/pass15";
import { channelLabel } from "@/lib/social-channels";
import { VectorChartSvgExportButton } from "./pass22-security-merkle-ux";
import { AbSignificanceZTestCard } from "./pass24-security-audit-ux";
import { TableCompactToggle, useTableCompactMode } from "./pass25-clarity-ux";
import {
  ADVERTISER_HORIZON_DAYS,
  type AdvertiserHorizonDays,
  type AdvertiserHorizonRunway,
} from "@/lib/pass25";

type CreatorAnalyticsData = {
  isDemo: boolean;
  summary: {
    profileViews: number;
    attributedSessions: number;
    registrations: number;
    campaignStarts: number;
    validatedActions: number;
    conversions: number;
    rejectedActions: number;
    pendingActivities: number;
    creatorRuMicros: string;
    pendingCreatorRuMicros: string;
    eventJoins: number;
    referrals: number;
    moneyAllocatedMinor: string;
  };
  daily: { date: string; visits: number; starts: number; validatedActions: number }[];
  byChannel?: {
    channel: string;
    visits: number;
    sessions: number;
    registrations: number;
    validatedActions: number;
    conversionRatePct: number;
    creatorRuMicros: string;
  }[];
  campaigns: {
    id: string;
    name: string;
    starts: number;
    validatedActions: number;
    rejectedActions: number;
    creatorRuMicros: string;
  }[];
  allocations: { distributionId: string; createdAt: string; amountMinor: string }[];
};
type AdvertiserAnalyticsData = {
  summary: {
    campaigns: number;
    validatedActions: number;
    rejectedActions: number;
    pendingActivities: number;
    conversions: number;
    grossSpendMinor: string;
    reversedSpendMinor: string;
    netSpendMinor: string;
    ecpcMinor?: string;
    cpaMinor?: string | null;
    advertiserRuMicros: string;
  };
  horizonRunway?: AdvertiserHorizonRunway;
  daily?: { date: string; validatedActions: number; spendMinor: string }[];
  byCountry?: { country: string; validatedActions: number; spendMinor: string }[];
  byPlatform?: { platform: string; validatedActions: number; spendMinor: string }[];
  bySocialChannel?: { channel: string; validatedActions: number; spendMinor: string }[];
  byVariant?: { variantId: string; validatedActions: number; spendMinor: string }[];
  campaigns: {
    id: string;
    name: string;
    deliveryMode?: string;
    validatedActions: number;
    rejectedActions: number;
    spendMinor: string;
    creatorCount: number;
  }[];
  creators: {
    creatorId: string;
    displayName: string;
    validatedActions: number;
    spendMinor: string;
  }[];
  pacing?: BudgetPacingDto[];
};
type GrowthData = {
  summary: {
    profileViews: number;
    attributedSessions: number;
    registrations: number;
    creatorRegistrations: number;
    referralRegistrations: number;
    eventShares: number;
    eventJoins: number;
    shareRegistrations: number;
    publishingCreators: number;
  };
  topCreators: {
    id?: string;
    handle: string | null;
    displayName: string;
    visits: number;
    registrations: number;
    validatedActions: number;
    creatorRuMicros: string;
  }[];
};

export function TrackedShare({
  surface,
  targetId,
  entryUrl,
  cardUrl,
}: {
  surface: "PROFILE" | "EVENT" | "CAMPAIGN" | "REFERRAL";
  targetId?: string;
  entryUrl?: string;
  cardUrl?: string;
}) {
  const { t } = useLocale();
  const action = useAction();
  const [url, setUrl] = useState(entryUrl ?? "");
  async function share() {
    await action.run(async () => {
      let value = url;
      if (!value) {
        const result = await api<{ url?: string; shareLink?: { slug: string }; slug?: string }>(
          "/shares",
          { surface, ...(targetId ? { targetId } : {}) },
        );
        value = result.url ?? `/go/${result.slug ?? result.shareLink?.slug}`;
        setUrl(value);
      }
      const absolute = new URL(value, window.location.origin).href;
      if (navigator.share) {
        try {
          await navigator.share({ title: "Ruvora", url: absolute });
        } catch (e) {
          if ((e as Error).name !== "AbortError") throw e;
        }
      } else await navigator.clipboard.writeText(absolute);
    }, t("p2ShareReady"));
  }
  return (
    <div className="tracked-share">
      <div className="form-actions">
        <button
          className="button button-small button-secondary"
          onClick={share}
          disabled={action.busy}
        >
          <Share2 size={16} />
          {t(action.busy ? "working" : "p2Share")}
        </button>
        {cardUrl && (
          <a className="text-link" href={cardUrl} target="_blank" rel="noopener noreferrer">
            {t("p2ShareCard")}
            <ArrowUpRight size={15} />
          </a>
        )}
      </div>
      {url && (
        <div className="share-copy">
          <span>{url}</span>
          <button
            className="icon-button"
            aria-label={t("p2CopyLink")}
            onClick={() =>
              void action.run(
                () => navigator.clipboard.writeText(new URL(url, window.location.origin).href),
                t("p2CopySuccess"),
              )
            }
          >
            <Copy size={16} />
          </button>
        </div>
      )}
      {action.notice && <Notice message={action.notice} error={action.failed} />}
    </div>
  );
}
export function CreatorAnalytics() {
  const { t, locale } = useLocale();
  const { data: dashboard } = useDashboard();
  const result = useResource<CreatorAnalyticsData>("/analytics/creator");
  if (result.loading) return <Loading />;
  if (!result.data) return <Notice error message={t("unavailable")} />;
  const { summary: s, daily, campaigns, allocations } = result.data;
  const max = Math.max(1, ...daily.map((d) => d.visits));
  const funnel = [
    [t("p2Views"), s.profileViews],
    [t("p2Visitors"), s.attributedSessions],
    [t("p2Registrations"), s.registrations],
    [t("p2Validated"), s.validatedActions],
  ] as const;
  return (
    <>
      <div className="analytics-heading">
        <div>
          <h2>{t("p2Analytics")}</h2>
          <p>{t("p2AnalyticsIntro")}</p>
        </div>
        <TrackedShare
          surface="PROFILE"
          targetId={dashboard?.user.id}
          cardUrl={
            dashboard?.user.handle ? `/share-card/profile/${dashboard.user.handle}` : undefined
          }
        />
      </div>
      <div className="stats-grid">
        <Stat label={t("p2Views")} value={s.profileViews.toLocaleString(locale)} icon={<Eye />} />
        <Stat
          label={t("p2Visitors")}
          value={s.attributedSessions.toLocaleString(locale)}
          icon={<Users />}
        />
        <Stat
          label={t("p2Starts")}
          value={s.campaignStarts.toLocaleString(locale)}
          icon={<MousePointer2 />}
        />
        <Stat
          label={t("p2Validated")}
          value={s.validatedActions.toLocaleString(locale)}
          icon={<CheckCircle2 />}
        />
      </div>
      <div className="analytics-story-grid">
        <section className="panel analytics-chart-panel">
          <div className="panel-header">
            <div>
              <Eyebrow>{t("p2Views")}</Eyebrow>
              <h3>{t("p2Funnel")}</h3>
            </div>
            <span className="tag">
              {daily.length} {t(daily.length === 1 ? "p2DaySingular" : "p2Days")}
            </span>
          </div>
          {s.profileViews === 0 ? (
            <Empty>{t("p2NoAnalytics")}</Empty>
          ) : (
            <div
              className="visits-chart"
              role="img"
              aria-label={`${t("p2Views")}: ${s.profileViews}`}
            >
              {daily.map((day) => (
                <div
                  className="visits-bar"
                  key={day.date}
                  title={`${day.date}: ${day.visits} ${t("p2Views")}`}
                >
                  <span style={{ height: `${(day.visits / max) * 100}%` }} />
                  <small>{new Date(day.date).getUTCDate()}</small>
                </div>
              ))}
            </div>
          )}
          <p className="field-hint">{t("p2AttributionNote")}</p>
        </section>
        <section className="panel funnel-panel">
          <h3>{t("p2Funnel")}</h3>
          {funnel.map(([label, value], i) => (
            <div className="funnel-row" key={label}>
              <span className="funnel-index">0{i + 1}</span>
              <span>{label}</span>
              <strong>{value.toLocaleString(locale)}</strong>
            </div>
          ))}
        </section>
      </div>
      <div className="stats-grid">
        <Stat
          label={t("p2AttributedRU")}
          value={ruNumber(s.creatorRuMicros, locale)}
          hint={t("noCashValue")}
          icon={<Layers3 />}
        />
        <Stat
          label={t("p2PendingRU")}
          value={ruNumber(s.pendingCreatorRuMicros, locale)}
          hint={t("p2PendingNote")}
          icon={<Layers3 />}
        />
        <Stat
          label={t("p2Allocations")}
          value={minorMoney(s.moneyAllocatedMinor, locale)}
          icon={<Wallet />}
        />
        <Stat label={t("p2Conversions")} value={s.conversions} icon={<CheckCircle2 />} />
      </div>
      <section className="panel">
        <h3>{t("p2ByCampaign")}</h3>
        {campaigns.length ? (
          <div className="metric-card-list">
            {campaigns.map((c) => (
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
        ) : (
          <Empty>{t("noRecords")}</Empty>
        )}
      </section>
      <section className="panel admin-section">
        <h3>{t("p6ChannelAnalyticsTitle")}</h3>
        {result.data.byChannel && result.data.byChannel.length > 0 ? (
          <div className="allocation-list">
            {result.data.byChannel.map((row) => (
              <div key={row.channel}>
                <span>
                  {channelLabel(row.channel, locale)}
                  <small>
                    {row.visits} {t("p6ColClicks")} · {row.validatedActions} {t("p2Validated")} (
                    {row.conversionRatePct}%)
                  </small>
                </span>
                <strong>
                  {ruNumber(row.creatorRuMicros, locale)} {t("ruUnit")}
                </strong>
              </div>
            ))}
          </div>
        ) : (
          <Empty>{t("p6NoChannelData")}</Empty>
        )}
      </section>
      <section className="panel admin-section">
        <h3>{t("p2Allocations")}</h3>
        {allocations.length ? (
          <div className="allocation-list">
            {allocations.map((row) => (
              <div key={row.distributionId}>
                <span>{new Date(row.createdAt).toLocaleDateString(locale)}</span>
                <strong>{minorMoney(row.amountMinor, locale)}</strong>
              </div>
            ))}
          </div>
        ) : (
          <Empty>{t("noRecords")}</Empty>
        )}
      </section>
    </>
  );
}
export function AdvertiserAnalytics({
  onJumpToCampaigns,
}: { onJumpToCampaigns?: () => void } = {}) {
  const { t, locale } = useLocale();
  const [horizonDays, setHorizonDays] = useState<AdvertiserHorizonDays>(30);
  const { compact: tableCompact } = useTableCompactMode();
  const result = useResource<AdvertiserAnalyticsData>(`/analytics/advertiser?days=${horizonDays}`);
  if (result.loading && !result.data) return <Loading />;
  if (!result.data) return <Notice error message={t("unavailable")} />;
  const {
    summary: s,
    horizonRunway,
    campaigns,
    creators,
    daily = [],
    byCountry = [],
    byPlatform = [],
    bySocialChannel = [],
    byVariant = [],
    pacing = [],
  } = result.data;
  const total = s.validatedActions + s.rejectedActions;
  const maxDaily = Math.max(1, ...daily.map((d) => d.validatedActions));
  return (
    <section className="admin-section">
      <div className="panel-header">
        <h2>{t("p2ByCampaign")}</h2>
        <div className="button-row">
          <TableCompactToggle testId="adv-analytics-table-compact-toggle" />
          <VectorChartSvgExportButton
            title={t("p2ByCampaign")}
            subtitle={`${s.validatedActions} ${t("p2Validated")} · ${minorMoney(s.netSpendMinor, locale)}`}
            bars={
              daily.length > 0
                ? daily.slice(-10).map((d) => ({
                    label: d.date,
                    value: d.validatedActions,
                    displayValue: `${d.validatedActions} · ${minorMoney(d.spendMinor, locale)}`,
                    accent: "#edbd89",
                  }))
                : campaigns.slice(0, 8).map((c) => ({
                    label: c.name,
                    value: c.validatedActions,
                    displayValue: `${c.validatedActions} · ${minorMoney(c.spendMinor, locale)}`,
                    accent: "#edbd89",
                  }))
            }
            filename="ruvora-advertiser-analytics.svg"
            testId="advertiser-export-svg-btn"
          />
          <a
            className="button button-small button-secondary"
            href="/api/analytics/advertiser/export"
            download
          >
            {t("p4RoiExportCsv")}
            <ArrowUpRight size={15} />
          </a>
        </div>
      </div>

      <div className="p25-horizon-bar" data-testid="adv-horizon-runway-bar">
        <div className="p25-horizon-pills" role="group" aria-label={t("p25HorizonRunway")}>
          {ADVERTISER_HORIZON_DAYS.map((d) => (
            <button
              key={d}
              type="button"
              className={`pill-btn ${horizonDays === d ? "is-active" : ""}`}
              aria-pressed={horizonDays === d}
              onClick={() => setHorizonDays(d)}
              data-testid={`adv-horizon-${d}d`}
            >
              {d === 7 ? t("p25Horizon7d") : d === 30 ? t("p25Horizon30d") : t("p25Horizon90d")}
            </button>
          ))}
        </div>
        {horizonRunway && (
          <div className="p25-horizon-metrics">
            <span>
              {t("p25HorizonBurnRate")}:{" "}
              <strong data-testid="adv-burn-rate-value">
                {minorMoney(horizonRunway.burnRateDailyMinor, locale)}
                {locale === "fr" ? "/j" : "/d"}
              </strong>
            </span>
            <span>
              {t("p25HorizonEscrow")}:{" "}
              <strong data-testid="adv-escrow-value">
                {minorMoney(horizonRunway.remainingEscrowMinor, locale)}
              </strong>
            </span>
            <span>
              {t("p25HorizonRunway")}:{" "}
              <strong data-testid="adv-runway-days-value">
                {horizonRunway.estimatedRunwayDays !== null
                  ? `${horizonRunway.estimatedRunwayDays} ${t("p25HorizonRunwayDays")}`
                  : t("p25HorizonRunwayIdle")}
              </strong>
            </span>
          </div>
        )}
      </div>

      <div className="stats-grid">
        <Stat label={t("p2MediaSpend")} value={minorMoney(s.netSpendMinor, locale)} />
        <Stat label={t("p2Validated")} value={s.validatedActions} />
        <Stat
          label={t("p4RoiEcpc")}
          value={s.validatedActions ? minorMoney(s.ecpcMinor || "0", locale) : "—"}
        />
        <Stat label={t("p4RoiCpa")} value={s.cpaMinor ? minorMoney(s.cpaMinor, locale) : "—"} />
      </div>
      <div className="stats-grid">
        <Stat
          label={t("p2InvalidRate")}
          value={
            total
              ? `${((s.rejectedActions / total) * 100).toLocaleString(locale, { maximumFractionDigits: 1 })}%`
              : "—"
          }
        />
        <Stat label={t("p2Conversions")} value={s.conversions} />
        <Stat label={t("campaigns")} value={s.campaigns} />
        <Stat
          label={t("p7AnalyticsAdvertiserRu")}
          value={ruNumber(s.advertiserRuMicros, locale)}
          hint={t("noCashValue")}
        />
      </div>
      <BudgetPacingPanel pacing={pacing} onJumpToCampaigns={onJumpToCampaigns} />
      {daily.length > 0 && (
        <div className="panel admin-section">
          <div className="panel-header">
            <h3>{t("p4RoiDailyTitle")}</h3>
            <span className="tag">
              {daily.length} {t(daily.length === 1 ? "p2DaySingular" : "p2Days")}
            </span>
          </div>
          <div
            className="visits-chart"
            role="img"
            aria-label={`${t("p4RoiDailyTitle")}: ${s.validatedActions}`}
          >
            {daily.map((day) => (
              <div
                className="visits-bar"
                key={day.date}
                title={`${day.date}: ${day.validatedActions} · ${minorMoney(day.spendMinor, locale)}`}
              >
                <span style={{ height: `${(day.validatedActions / maxDaily) * 100}%` }} />
                <small>{new Date(day.date).getUTCDate()}</small>
              </div>
            ))}
          </div>
        </div>
      )}
      {(byCountry.length > 0 ||
        byPlatform.length > 0 ||
        bySocialChannel.length > 0 ||
        byVariant.length > 0) && (
        <div className="metric-card-list admin-section">
          {byCountry.length > 0 && (
            <article className="panel metric-card">
              <h3>{t("p4RoiByCountry")}</h3>
              <div className="allocation-list">
                {byCountry.slice(0, 5).map((row) => (
                  <div key={row.country}>
                    <span>
                      {row.country}
                      <small>
                        {row.validatedActions} · {t("p2Validated")}
                      </small>
                    </span>
                    <strong>{minorMoney(row.spendMinor, locale)}</strong>
                  </div>
                ))}
              </div>
            </article>
          )}
          {byPlatform.length > 0 && (
            <article className="panel metric-card">
              <h3>{t("p4RoiByPlatform")}</h3>
              <div className="allocation-list">
                {byPlatform.slice(0, 5).map((row) => (
                  <div key={row.platform}>
                    <span>
                      {row.platform}
                      <small>
                        {row.validatedActions} · {t("p2Validated")}
                      </small>
                    </span>
                    <strong>{minorMoney(row.spendMinor, locale)}</strong>
                  </div>
                ))}
              </div>
            </article>
          )}
          {bySocialChannel.length > 0 && (
            <article className="panel metric-card">
              <h3>{t("p6ChannelAnalyticsTitle")}</h3>
              <div className="allocation-list">
                {bySocialChannel.slice(0, 5).map((row) => (
                  <div key={row.channel}>
                    <span>
                      {channelLabel(row.channel, locale)}
                      <small>
                        {row.validatedActions} · {t("p2Validated")}
                      </small>
                    </span>
                    <strong>{minorMoney(row.spendMinor, locale)}</strong>
                  </div>
                ))}
              </div>
            </article>
          )}
          {byVariant.length > 0 && (
            <article className="panel metric-card">
              <h3>{t("p4RoiByVariant")}</h3>
              <div className="allocation-list">
                {byVariant.slice(0, 5).map((row) => (
                  <div key={row.variantId}>
                    <span>
                      {row.variantId}
                      <small>
                        {row.validatedActions} · {t("p2Validated")}
                      </small>
                    </span>
                    <strong>{minorMoney(row.spendMinor, locale)}</strong>
                  </div>
                ))}
              </div>
            </article>
          )}
        </div>
      )}
      <AbSignificanceZTestCard
        campaigns={
          byVariant.length >= 2
            ? [
                {
                  campaignId: "ab-variants-live",
                  campaignName: t("p4RoiByVariant"),
                  variants: byVariant.slice(0, 2).map((row) => ({
                    id: row.variantId,
                    label: row.variantId,
                    clicks: Math.max(row.validatedActions * 4, row.validatedActions),
                    conversions: row.validatedActions,
                  })),
                },
              ]
            : campaigns.length >= 2
              ? [
                  {
                    campaignId: `${campaigns[0]!.id}-vs-${campaigns[1]!.id}`,
                    campaignName: `${campaigns[0]!.name} vs ${campaigns[1]!.name}`,
                    variants: campaigns.slice(0, 2).map((c) => ({
                      id: c.id,
                      label: c.name.slice(0, 18),
                      clicks: c.validatedActions + c.rejectedActions,
                      conversions: c.validatedActions,
                    })),
                  },
                ]
              : []
        }
      />
      <div className="metric-card-list">
        {campaigns.map((c) => (
          <article className="panel metric-card" key={c.id}>
            <h3>{c.name}</h3>
            <dl>
              <div>
                <dt>{t("p2MediaSpend")}</dt>
                <dd>{minorMoney(c.spendMinor, locale)}</dd>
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
                <dt>{t("creators")}</dt>
                <dd>{c.creatorCount}</dd>
              </div>
            </dl>
          </article>
        ))}
      </div>
      <div className="panel admin-section">
        <div className="panel-header">
          <h3>{t("p2ByOrigin")}</h3>
        </div>
        {creators.length ? (
          <div
            className={`table-scroll table-wrap--sticky ${tableCompact ? "p25-table-compact" : ""}`}
          >
            <table className="p21-stacked-table">
              <thead>
                <tr>
                  <th>{t("creators")}</th>
                  <th className="col-secondary">{t("p2Validated")}</th>
                  <th>{t("p2MediaSpend")}</th>
                </tr>
              </thead>
              <tbody>
                {creators.map((c) => (
                  <tr key={c.creatorId}>
                    <td data-label={t("creators")}>{c.displayName}</td>
                    <td data-label={t("p2Validated")} className="col-secondary">
                      {c.validatedActions}
                    </td>
                    <td data-label={t("p2MediaSpend")} className="number">
                      <strong>{minorMoney(c.spendMinor, locale)}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>{t("noRecords")}</Empty>
        )}
      </div>
    </section>
  );
}
export function AdminGrowth() {
  const { t, locale } = useLocale();
  const result = useResource<GrowthData>("/admin/growth");
  if (result.loading) return <Loading />;
  if (!result.data) return <Notice error message={t("unavailable")} />;
  const { s, ...rest } = { s: result.data.summary, ...result.data };
  return (
    <section className="admin-section">
      <h2>{t("p2Growth")}</h2>
      <div className="stats-grid">
        <Stat label={t("p2Views")} value={s.profileViews} />
        <Stat label={t("p2Registrations")} value={s.registrations} />
        <Stat label={t("p2ReferralCount")} value={s.referralRegistrations} />
        <Stat label={t("p2EventShares")} value={s.eventShares} />
      </div>
      <div className="metric-card-list">
        {rest.topCreators.map((c, idx) => (
          <article className="panel metric-card" key={c.id ?? c.handle ?? `creator-${idx}`}>
            {c.handle ? (
              <Link className="text-link" href={`/@${c.handle}`}>
                {c.displayName}
                <ArrowUpRight size={15} />
              </Link>
            ) : (
              <strong>{c.displayName}</strong>
            )}
            <dl>
              <div>
                <dt>{t("p2Views")}</dt>
                <dd>{c.visits}</dd>
              </div>
              <div>
                <dt>{t("p2Registrations")}</dt>
                <dd>{c.registrations}</dd>
              </div>
              <div>
                <dt>{t("p2Validated")}</dt>
                <dd>{c.validatedActions}</dd>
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
  );
}
export function ReferralsScreen() {
  const { t, locale } = useLocale();
  const { data } = useDashboard();
  const [range, setRange] = useState<TimeRangeFilter>("all");
  const funnelRes = useResource<ReferralFunnelData>("/referrals/funnel");
  const ru =
    data?.rewardUnits
      .filter((r) => r.category === "REFERRAL" && r.state === "VALIDATED")
      .reduce((sum, r) => sum + BigInt(r._sum.amountMicros || 0), 0n) ?? 0n;
  if (funnelRes.loading && !funnelRes.data) {
    return <Loading />;
  }
  return (
    <>
      <PageTitle title={t("p2Referrals")} description={t("p2ReferralIntro")}>
        <button
          type="button"
          className="button button-small button-secondary no-print"
          onClick={() => window.print()}
          data-testid="referrals-print-btn"
        >
          <Printer size={14} aria-hidden="true" /> {t("p20PrintReportBtn")}
        </button>
      </PageTitle>
      <div className="stats-grid">
        <Stat label={t("p2ReferralCount")} value={data?.summary.referrals ?? 0} icon={<Users />} />
        <Stat
          label={t("p2ReferralRU")}
          value={ruNumber(ru, locale)}
          hint={t("noCashValue")}
          icon={<Layers3 />}
        />
      </div>
      <ReferralsFunnelVisual
        clicks={(funnelRes.data?.byChannel ?? []).reduce((sum, item) => sum + item.visits, 0)}
        signups={funnelRes.data?.invitedCount ?? data?.summary.referrals ?? 0}
        validatedActivities={funnelRes.data?.validatedCreditsCount ?? 0}
        range={range}
        onRangeChange={setRange}
      />
      <section className="panel invitation-panel">
        <Eyebrow>{t("p2ReferralLink")}</Eyebrow>
        <h2>{t("p2ShareIntro")}</h2>
        <TrackedShare surface="REFERRAL" />
        <p className="field-hint">{t("p2DirectOnly")}</p>
      </section>
      <ReferralViralKitPanel handle={data?.user.handle ?? null} funnelData={funnelRes.data} />
    </>
  );
}
