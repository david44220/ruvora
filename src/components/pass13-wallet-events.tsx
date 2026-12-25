"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Award, CalendarPlus, CheckCircle2, Clock, Coins, Layers3, Trophy } from "lucide-react";
import { useLocale } from "@/i18n/provider";
import type { Transaction } from "@/lib/types";
import { simulateEventPrizeSplit } from "@/lib/pass13";
import { Eyebrow } from "./ui";
import { VectorChartSvgExportButton } from "./pass22-security-merkle-ux";

/**
 * Zero-dependency SVG breakdown charts keeping EUR Ledger entries strictly separated
 * from non-monetary Reward Units (ADR-001).
 */
export function WalletBreakdownCharts({
  transactions,
  rewardUnits,
}: {
  transactions: Transaction[];
  rewardUnits: { state: string; category: string; _sum: { amountMicros: string } }[];
}) {
  const { t, locale } = useLocale();

  const recentMoney = useMemo(() => {
    return transactions
      .slice(0, 8)
      .reverse()
      .map((tx) => ({
        id: tx.id,
        label: new Date(tx.createdAt).toLocaleDateString(locale === "fr" ? "fr-FR" : "en-US", {
          day: "2-digit",
          month: "2-digit",
        }),
        amountMinor: Number(tx.amountMinor || "0"),
      }));
  }, [transactions, locale]);

  const maxMoney = Math.max(100, ...recentMoney.map((m) => Math.abs(m.amountMinor)));

  const ruBuckets = useMemo(() => {
    return rewardUnits.map((ru) => ({
      key: `${ru.category}-${ru.state}`,
      label: `${ru.category} · ${ru.state}`,
      ru: Number(ru._sum.amountMicros || "0") / 1_000_000,
    }));
  }, [rewardUnits]);
  const maxRu = Math.max(1, ...ruBuckets.map((b) => b.ru));

  const svgBars = [
    ...recentMoney.map((m) => ({
      label: `EUR · ${m.label}`,
      value: Math.abs(m.amountMinor) / 100,
      displayValue: `${(m.amountMinor / 100).toFixed(2)} €`,
      accent: m.amountMinor >= 0 ? "#edbd89" : "#d98276",
    })),
    ...ruBuckets.map((b) => ({
      label: `RU · ${b.label}`,
      value: b.ru,
      displayValue: `${b.ru.toFixed(2)} RU`,
      accent: "#a6e3b8",
    })),
  ];

  return (
    <section className="panel wallet-charts-panel" data-testid="wallet-breakdown-charts">
      <div className="panel-header">
        <div>
          <Eyebrow>{t("p13WalletChartsEyebrow")}</Eyebrow>
          <h3>{t("p13WalletChartsTitle")}</h3>
        </div>
        <VectorChartSvgExportButton
          title={t("p13WalletChartsTitle")}
          subtitle={t("p13WalletChartsEyebrow")}
          bars={
            svgBars.length > 0
              ? svgBars
              : [{ label: "EUR", value: 0, displayValue: "0.00 €", accent: "#edbd89" }]
          }
          filename="ruvora-wallet-analytics.svg"
          testId="wallet-export-svg-btn"
        />
      </div>
      <div className="wallet-charts-grid">
        <div className="wallet-chart-card">
          <div className="wallet-chart-head">
            <Coins size={15} />
            <strong>{t("p13WalletChartMoneyTitle")}</strong>
          </div>
          {recentMoney.length === 0 ? (
            <p className="muted-copy">{t("noRecords")}</p>
          ) : (
            <svg
              className="wallet-bar-svg"
              viewBox={`0 0 ${Math.max(240, recentMoney.length * 42)} 92`}
              role="img"
              aria-label={t("p13WalletChartMoneyTitle")}
            >
              {recentMoney.map((item, idx) => {
                const h = Math.max(8, Math.round((Math.abs(item.amountMinor) / maxMoney) * 58));
                const x = idx * 42 + 8;
                const y = 68 - h;
                const positive = item.amountMinor >= 0;
                return (
                  <g key={item.id}>
                    <rect
                      x={x}
                      y={y}
                      width={26}
                      height={h}
                      rx={5}
                      fill={positive ? "#edbd89" : "#d98276"}
                      fillOpacity={0.88}
                    />
                    <text
                      x={x + 13}
                      y={84}
                      textAnchor="middle"
                      fontSize="9"
                      fill="rgba(244,240,232,0.65)"
                    >
                      {item.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          )}
        </div>

        <div className="wallet-chart-card">
          <div className="wallet-chart-head">
            <Layers3 size={15} />
            <strong>{t("p13WalletChartRuTitle")}</strong>
          </div>
          {ruBuckets.length === 0 ? (
            <p className="muted-copy">{t("noRecords")}</p>
          ) : (
            <div className="ru-bars-list">
              {ruBuckets.map((bucket) => (
                <div key={bucket.key} className="ru-bar-row">
                  <div className="goal-bar-head">
                    <span>{bucket.label}</span>
                    <strong>{bucket.ru.toFixed(2)} RU</strong>
                  </div>
                  <div className="goal-track">
                    <div
                      className="goal-fill"
                      style={{ width: `${Math.min(100, Math.max(4, (bucket.ru / maxRu) * 100))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

/** 4-step visual status stepper for each PayoutRequest row. */
export function PayoutProgressStepper({ state }: { state: string }) {
  const { t } = useLocale();
  const upper = state.toUpperCase();
  if (upper === "REJECTED" || upper === "FAILED" || upper === "CANCELLED") {
    return (
      <div className="payout-stepper is-rejected" data-testid="payout-stepper">
        <span className="pill-tag">{t("p13PayoutStepRejected")}</span>
      </div>
    );
  }
  const activeStep =
    upper === "SETTLED" || upper === "PAID"
      ? 3
      : upper === "APPROVED"
        ? 2
        : upper === "PROCESSING" || upper === "IN_REVIEW"
          ? 1
          : 0;
  const steps = [
    t("p13PayoutStepRequested"),
    t("p13PayoutStepReview"),
    t("p13PayoutStepApproved"),
    t("p13PayoutStepSettled"),
  ];
  return (
    <ol className="payout-stepper" data-testid="payout-stepper">
      {steps.map((label, idx) => (
        <li key={label} className={idx <= activeStep ? "is-reached" : ""}>
          <span className="payout-step-dot">
            {idx <= activeStep ? <CheckCircle2 size={13} /> : idx + 1}
          </span>
          <span>{label}</span>
        </li>
      ))}
    </ol>
  );
}

/** Live reduced-motion-safe countdown banner + RFC 5545 .ics calendar export button. */
export function EventCountdownBar({
  slug,
  startAt,
  endAt,
}: {
  slug: string;
  startAt: string;
  endAt: string;
}) {
  const { t } = useLocale();
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const startMs = Date.parse(startAt);
  const endMs = Date.parse(endAt);

  let prefix = t("p13EventCountdownLive");
  let diffMs = endMs - nowMs;
  if (nowMs < startMs) {
    prefix = t("p13EventCountdownStarts");
    diffMs = startMs - nowMs;
  }

  const ended = diffMs <= 0;
  const totalMin = Math.max(0, Math.floor(diffMs / 60_000));
  const days = Math.floor(totalMin / 1440);
  const hours = Math.floor((totalMin % 1440) / 60);
  const mins = totalMin % 60;

  return (
    <div className="event-countdown-bar" data-testid="event-countdown-bar">
      <div className="event-countdown-clock">
        <Clock size={15} />
        {ended ? (
          <strong>{t("p13EventCountdownEnded")}</strong>
        ) : (
          <span>
            {prefix}{" "}
            <strong>
              {days}d {String(hours).padStart(2, "0")}h {String(mins).padStart(2, "0")}m
            </strong>
          </span>
        )}
      </div>
      <a
        href={`/api/events/${encodeURIComponent(slug)}/ics`}
        download={`ruvora-event-${slug}.ics`}
        className="button button-small button-secondary"
        data-testid="event-download-ics"
      >
        <CalendarPlus size={15} />
        {t("p13EventAddCalendar")}
      </a>
    </div>
  );
}

/** Gold / Silver / Bronze Top-3 Visual Podium for Event Leaderboard. */
export function EventTop3Podium({
  leaderboard,
}: {
  leaderboard: {
    userId: string;
    displayName: string;
    handle: string;
    points: number;
    rank: number;
  }[];
}) {
  const { t } = useLocale();
  const top3 = leaderboard.slice(0, 3);
  if (top3.length === 0) return null;

  return (
    <section className="panel event-podium-panel" data-testid="event-top3-podium">
      <Eyebrow>{t("p13EventPodiumEyebrow")}</Eyebrow>
      <h3>
        <Trophy size={17} /> {t("p13EventPodiumTitle")}
      </h3>
      <div className="event-podium-grid">
        {top3.map((row) => (
          <article key={row.userId} className={`podium-card podium-rank-${row.rank}`}>
            <span className="podium-medal">
              <Award size={16} /> #{row.rank}
            </span>
            <strong>{row.displayName}</strong>
            <Link href={`/@${row.handle}`} className="podium-handle">
              @{row.handle}
            </Link>
            <span className="podium-points">
              {row.points.toLocaleString()} {t("epUnit")}
            </span>
          </article>
        ))}
      </div>
    </section>
  );
}

/**
 * Deterministic Prize Split Simulator in Event Studio backed by Ruvora's exact
 * largest-remainder allocation math.
 */
export function EventPrizeSimulatorCard({
  prizeBudgetMinor,
  participantCap,
  tierSharesBps,
}: {
  prizeBudgetMinor: bigint;
  participantCap: number;
  tierSharesBps: number[];
}) {
  const { t, locale } = useLocale();

  const sim = useMemo(() => {
    const tiers = tierSharesBps
      .map((shareBps, idx) => ({
        fromRank: idx + 1,
        toRank: idx + 1,
        shareBps: Math.max(0, Math.round(shareBps)),
      }))
      .filter((tier) => tier.shareBps > 0);
    return simulateEventPrizeSplit({
      prizeBudgetMinor: prizeBudgetMinor < 0n ? 0n : prizeBudgetMinor,
      participantCap: Math.max(1, participantCap),
      rewardTiers: tiers,
    });
  }, [prizeBudgetMinor, participantCap, tierSharesBps]);

  const fmt = (minor: bigint) =>
    new Intl.NumberFormat(locale === "fr" ? "fr-FR" : "en-US", {
      style: "currency",
      currency: "EUR",
      minimumFractionDigits: 2,
    }).format(Number(minor) / 100);

  return (
    <section className="panel event-sim-panel" data-testid="event-prize-simulator">
      <Eyebrow>{t("p13EventSimEyebrow")}</Eyebrow>
      <h3>{t("p13EventSimTitle")}</h3>
      <p className="muted-copy">{t("p13EventSimDesc")}</p>
      <div className="event-sim-table">
        {sim.tiers.map((tier) => (
          <div key={`${tier.fromRank}-${tier.toRank}`} className="event-sim-row">
            <span>
              {t("p13EventSimRankRange")} #{tier.fromRank}
              {tier.toRank > tier.fromRank ? `–#${tier.toRank}` : ""}
            </span>
            <span>{(tier.shareBps / 100).toFixed(1)}%</span>
            <strong>{fmt(tier.tierPoolMinor)}</strong>
            <span className="muted-copy">
              {t("p13EventSimPerWinner")}: {fmt(tier.perSlotMaxMinor)}
            </span>
          </div>
        ))}
        {sim.unallocatedBps > 0 && (
          <div className="event-sim-row is-unallocated">
            <span>{t("p13EventSimUnallocated")}</span>
            <span>{(sim.unallocatedBps / 100).toFixed(1)}%</span>
            <strong>{fmt(sim.unallocatedMinor)}</strong>
            <span />
          </div>
        )}
      </div>
    </section>
  );
}
