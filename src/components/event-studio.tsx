"use client";
import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import {
  Plus,
  ArrowUpRight,
  Trophy,
  Wallet,
  CalendarDays,
  Download,
  Package,
  ShieldCheck,
  AlertTriangle,
} from "lucide-react";
import { useLocale } from "@/i18n/provider";
import { messages } from "@/i18n/messages";
import { api, minorMoney } from "@/lib/api";
import { useAction, useResource } from "@/lib/hooks";
import { evaluateEventTierSum, type EventStudioStep } from "@/lib/pass19";
import type { RuvoraEvent } from "@/lib/types";
import { useDashboard } from "./app-context";
import { PageTitle, Stat } from "./workspace-ui";
import { Notice, Empty, Loading, Status, Eyebrow } from "./ui";
import { EventPrizeSimulatorCard } from "./pass13-wallet-events";
import { EventStandalonePrizeSimulator } from "./pass15-workspace";
import { EventPreflightReadinessCard } from "./pass26-security-features-ux";
import { PriorityReviewAction } from "./pass28-monetization-ops-ux";
import { EventCoHostManagerPanel } from "./pass29-monetization-escrow-ux";
export interface ManagedEvent extends RuvoraEvent {
  ownerId: string | null;
  sponsorId: string | null;
  hostId: string | null;
  prizeBudgetMinor: string;
  fundedMinor: string;
  fundingState: string;
  configVersion: string;
  reviewReason?: string;
  priorityReviewAt?: string | null;
  settlements?: { id: string; state: string }[];
}

export function DevelopmentDeposit({ onFunded }: { onFunded: () => void }) {
  const { t, locale } = useLocale();
  const action = useAction();
  const key = useRef<string | null>(null);
  const [depositRaw, setDepositRaw] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    key.current ??= crypto.randomUUID();
    const form = new FormData(e.currentTarget);
    const result = await action.run(
      () =>
        api("/payments/deposit", {
          amountMinor: String(form.get("amountMinor")),
          idempotencyKey: key.current,
        }),
      t("operationComplete"),
    );
    if (result) {
      key.current = null;
      onFunded();
    }
  }
  return (
    <section className="panel deposit-panel">
      <h3>{t("p2AvailableFunds")}</h3>
      <p className="field-hint">{t("p2DepositNote")}</p>
      <form onSubmit={submit} className="inline-form">
        <label className="field">
          {t("p2DepositAmount")}
          <input
            name="amountMinor"
            type="number"
            min="1"
            step="1"
            max="100000000"
            required
            onChange={(e) => setDepositRaw(e.target.value)}
          />
          {/^\d+$/.test(depositRaw.trim()) && (
            <span className="money-preview">
              {t("p2FormattedAmount")}: {minorMoney(depositRaw.trim(), locale)}
            </span>
          )}
        </label>
        <button className="button button-small button-secondary" disabled={action.busy}>
          {t(action.busy ? "working" : "p2Deposit")}
        </button>
      </form>
      {action.notice && <Notice message={action.notice} error={action.failed} />}
    </section>
  );
}
function EventCreation({ onCreated }: { onCreated: () => void }) {
  const { t, locale } = useLocale();
  const { data } = useDashboard();
  const action = useAction();
  const key = useRef(crypto.randomUUID());
  const [step, setStep] = useState<EventStudioStep>("all");
  const [titleRaw, setTitleRaw] = useState("");
  const [descEnRaw, setDescEnRaw] = useState("");
  const [rulesEnRaw, setRulesEnRaw] = useState<string>(messages.en.eventRuleText);
  const [startAtRaw, setStartAtRaw] = useState("");
  const [endAtRaw, setEndAtRaw] = useState("");
  const [prizeRaw, setPrizeRaw] = useState("0");
  const [capRaw, setCapRaw] = useState("500");
  const [tiersRaw, setTiersRaw] = useState("5000,3000,2000");
  const tierEval = evaluateEventTierSum(tiersRaw);
  const tierNumbers = tierEval.numbers;
  const tierSum = tierEval.sumBps;
  const parsedPrizeMinor = /^\d+$/.test(prizeRaw.trim()) ? BigInt(prizeRaw.trim()) : 0n;
  const parsedCap = Math.max(1, Number(capRaw) || 500);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const title = String(f.get("title"));
    const prizeBudgetMinor = String(f.get("prizeBudgetMinor") || "0");
    const parts = String(f.get("tiers") || "")
      .split(",")
      .map(Number);
    const countries = String(f.get("countries"))
      .split(",")
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    const points = String(f.get("milestones") || "")
      .split(",")
      .map(Number)
      .filter((n) => Number.isInteger(n) && n > 0);
    const content = (locale: "en" | "fr") => ({
      title,
      description: String(f.get(`description-${locale}`)),
      rules: String(f.get(`rules-${locale}`)),
    });
    const result = await action.run(
      () =>
        api("/events", {
          slug: String(f.get("slug")),
          localizedContent: { en: content("en"), fr: content("fr") },
          startAt: new Date(String(f.get("startAt"))).toISOString(),
          endAt: new Date(String(f.get("endAt"))).toISOString(),
          prizeBudgetMinor,
          visibility: String(f.get("visibility")),
          ...(data?.user.roles.includes("ADVERTISER") ? { sponsor: data.user.displayName } : {}),
          idempotencyKey: key.current,
          configuration: {
            version: `event-${Date.now()}`,
            pointRules: {
              IMPRESSION: 0,
              QUALIFIED_VIEW: 15,
              CLICK: 10,
              CONVERSION: 50,
              CREATOR_PROMOTION: 15,
              SPONSORED_MISSION: 25,
            },
            maxPointsPerUserPerDay: Number(f.get("dailyCap")),
            participantCap: Number(f.get("participantCap")),
            allowedCountries: countries,
            milestones: points.map((n) => ({
              points: n,
              title: { en: `${n} points`, fr: `${n} points` },
            })),
            rewardTiers:
              BigInt(prizeBudgetMinor) > 0n
                ? parts.map((shareBps, i) => ({ fromRank: i + 1, toRank: i + 1, shareBps }))
                : [],
            ruBonusBudgetMicros: "0",
            unusedFunds: "RETURN_SPONSOR",
          },
        }),
      t("p2EventCreated"),
    );
    if (result) onCreated();
  }
  return (
    <section className="panel admin-section">
      <h3>{t("p2CreateEvent")}</h3>
      <div
        className="p19-stepper-bar"
        role="tablist"
        aria-label={t("p2CreateEvent")}
        data-testid="event-creation-stepper"
      >
        {(
          [
            { id: "all" as const, label: t("p19EventStepAll") },
            { id: 1 as const, label: t("p19EventStep1") },
            { id: 2 as const, label: t("p19EventStep2") },
            { id: 3 as const, label: t("p19EventStep3") },
          ] as const
        ).map((item) => (
          <button
            key={String(item.id)}
            type="button"
            role="tab"
            aria-selected={step === item.id}
            className={`p19-step-btn ${step === item.id ? "is-active" : ""}`}
            onClick={() => setStep(item.id)}
            data-testid={`event-step-btn-${item.id}`}
          >
            {item.label}
          </button>
        ))}
      </div>
      <form onSubmit={submit} className="form-stack">
        {/* Step 1: Identity & Bilingual Rules */}
        <div
          className={`p19-step-section ${step === "all" || step === 1 ? "" : "is-hidden"}`}
          data-testid="event-step-pane-1"
        >
          <div className="form-grid">
            <label className="field">
              {t("p2EventTitle")}
              <input
                name="title"
                minLength={3}
                maxLength={120}
                required
                onChange={(e) => setTitleRaw(e.target.value)}
              />
            </label>
            <label className="field">
              {t("publicLink")}
              <input
                name="slug"
                pattern="[a-z0-9]+(-[a-z0-9]+)*"
                minLength={3}
                maxLength={100}
                required
              />
            </label>
            <label className="field">
              {t("p2EnglishDescription")}
              <textarea
                name="description-en"
                minLength={10}
                maxLength={3000}
                required
                onChange={(e) => setDescEnRaw(e.target.value)}
              />
            </label>
            <label className="field">
              {t("p2FrenchDescription")}
              <textarea name="description-fr" minLength={10} maxLength={3000} required />
            </label>
            <label className="field">
              {t("p2EnglishRules")}
              <textarea
                name="rules-en"
                defaultValue={messages.en.eventRuleText}
                minLength={10}
                maxLength={5000}
                required
                onChange={(e) => setRulesEnRaw(e.target.value)}
              />
            </label>
            <label className="field">
              {t("p2FrenchRules")}
              <textarea
                name="rules-fr"
                defaultValue={messages.fr.eventRuleText}
                minLength={10}
                maxLength={5000}
                required
              />
            </label>
          </div>
        </div>

        {/* Step 2: Dates, Countries, Visibility & Caps */}
        <div
          className={`p19-step-section ${step === "all" || step === 2 ? "" : "is-hidden"}`}
          data-testid="event-step-pane-2"
        >
          <div className="form-grid">
            <label className="field">
              {t("startDate")}
              <input
                name="startAt"
                type="datetime-local"
                required
                onChange={(e) => setStartAtRaw(e.target.value)}
              />
            </label>
            <label className="field">
              {t("endDate")}
              <input
                name="endAt"
                type="datetime-local"
                required
                onChange={(e) => setEndAtRaw(e.target.value)}
              />
            </label>
            <label className="field">
              {t("p2ParticipantCap")}
              <input
                name="participantCap"
                type="number"
                min="1"
                max="10000"
                defaultValue="500"
                onChange={(e) => setCapRaw(e.target.value)}
                required
              />
            </label>
            <label className="field">
              {t("p2AllowedCountries")}
              <input name="countries" defaultValue={data?.user.country || "FR"} required />
            </label>
            <label className="field">
              {t("p2Visibility")}
              <select name="visibility">
                <option value="PUBLIC">{t("p2Public")}</option>
                <option value="UNLISTED">{t("p2Unlisted")}</option>
              </select>
            </label>
            <label className="field">
              {t("p2DailyPointCap")}
              <input
                name="dailyCap"
                type="number"
                min="1"
                max="10000000"
                defaultValue="100"
                required
              />
            </label>
            <label className="field full-width">
              {t("p2MilestonePoints")}
              <input name="milestones" defaultValue="100,500,1000" />
            </label>
          </div>
        </div>

        {/* Step 3: Prize Pool & 10,000 bps Tiers */}
        <div
          className={`p19-step-section ${step === "all" || step === 3 ? "" : "is-hidden"}`}
          data-testid="event-step-pane-3"
        >
          <div className="form-grid">
            <label className="field">
              {t("p2PrizeBudget")}
              <input
                name="prizeBudgetMinor"
                type="number"
                min="0"
                step="1"
                defaultValue="0"
                readOnly={!data?.user.roles.includes("ADVERTISER")}
                onChange={(e) => setPrizeRaw(e.target.value)}
                required
              />
              {/^\d+$/.test(prizeRaw.trim()) && (
                <span className="money-preview">
                  {t("p2FormattedAmount")}: {minorMoney(prizeRaw.trim(), locale)}
                </span>
              )}
            </label>
            <label className="field">
              {t("p2RewardTiers")}
              <input
                name="tiers"
                defaultValue="5000,3000,2000"
                onChange={(e) => setTiersRaw(e.target.value)}
                required
              />
              <span className="money-preview">
                {t("p2TierTotal")}:{" "}
                {tierNumbers.map((n) => `${(n / 100).toLocaleString(locale)}%`).join(" + ")} ={" "}
                {(tierSum / 100).toLocaleString(locale)}%
              </span>
              <span
                className={`tag p19-tier-status ${tierEval.isExact10000 ? "tag-verified" : "p19-tag-warn"}`}
                data-testid="event-tier-sum-badge"
              >
                {tierEval.isExact10000 ? (
                  <ShieldCheck size={13} aria-hidden="true" />
                ) : (
                  <AlertTriangle size={13} aria-hidden="true" />
                )}
                {t(tierEval.isExact10000 ? "p19EventTierExactOk" : "p19EventTierExactWarn")}
              </span>
              <span className="field-hint">{t("p2TierNote")}</span>
            </label>
          </div>
          <EventPrizeSimulatorCard
            prizeBudgetMinor={parsedPrizeMinor}
            participantCap={parsedCap}
            tierSharesBps={tierNumbers}
          />
        </div>
        <EventPreflightReadinessCard
          title={titleRaw}
          summary={descEnRaw}
          rulesText={rulesEnRaw}
          startAt={startAtRaw ? new Date(startAtRaw).toISOString() : ""}
          endAt={endAtRaw ? new Date(endAtRaw).toISOString() : ""}
          reserveMinor={prizeRaw}
          tiersBps={tierNumbers}
        />
        {action.notice && <Notice message={action.notice} error={action.failed} />}
        <div>
          <button className="button" disabled={action.busy}>
            {t(action.busy ? "working" : "submitDraft")}
            <Plus size={17} />
          </button>
        </div>
      </form>
    </section>
  );
}
function ManagedEventCard({ event, reload }: { event: ManagedEvent; reload: () => Promise<void> }) {
  const { t, locale } = useLocale();
  const { data } = useDashboard();
  const action = useAction();
  const [reason, setReason] = useState("");
  const fundKey = useRef<string | null>(null);
  const remaining = BigInt(event.prizeBudgetMinor) - BigInt(event.fundedMinor);
  const hasFinalizedSettlement =
    event.state === "SETTLED" || Boolean(event.settlements?.some((s) => s.state === "FINALIZED"));
  async function transition(kind: string) {
    await action.run(async () => {
      await api(`/events/${event.id}/transition`, {
        action: kind,
        reason,
        idempotencyKey: crypto.randomUUID(),
      });
      await reload();
    }, t("p2EventUpdated"));
  }
  async function fund() {
    fundKey.current ??= crypto.randomUUID();
    const result = await action.run(
      () =>
        api(`/events/${event.id}/fund`, {
          amountMinor: remaining.toString(),
          idempotencyKey: fundKey.current,
        }),
      t("p2FundsReserved"),
    );
    if (result) await reload();
  }
  return (
    <article className="panel managed-event-card">
      <div className="panel-header">
        <span className="tag">
          <Trophy size={14} />
          {t("navEvents")}
        </span>
        <Status value={event.state} />
      </div>
      <h3>{event.title}</h3>
      <p className="panel-description">{event.description}</p>
      <dl className="event-management-facts">
        <div>
          <dt>{t("p2PrizePool")}</dt>
          <dd>
            {minorMoney(event.fundedMinor, locale)} / {minorMoney(event.prizeBudgetMinor, locale)}
          </dd>
        </div>
        <div>
          <dt>{t("p2PrizeFunding")}</dt>
          <dd>
            <Status value={event.fundingState} />
          </dd>
        </div>
        <div>
          <dt>{t("ends")}</dt>
          <dd>{new Date(event.endAt).toLocaleString(locale)}</dd>
        </div>
      </dl>
      {event.reviewReason && <p className="field-hint">{event.reviewReason}</p>}
      <div className="form-actions" style={{ marginBottom: 10 }}>
        <Link className="text-link" href={`/events/${event.slug}`}>
          {t("eventLink")}
          <ArrowUpRight size={15} />
        </Link>
        <a
          href={`/api/events/${encodeURIComponent(event.slug)}/event-kit-zip?lang=${locale}`}
          className="button button-small button-secondary"
          title={t("p19EventKitZipHint")}
          download
          data-testid={`managed-event-kit-zip-${event.slug}`}
        >
          <Package size={14} aria-hidden="true" />
          {t("p19EventKitZipBtn")}
        </a>
        {hasFinalizedSettlement && (
          <a
            href={`/api/events/${encodeURIComponent(event.slug)}/settlement-proof`}
            className="button button-small button-secondary"
            title={t("p19EventSettlementProofHint")}
            download
            data-testid={`managed-event-settlement-proof-${event.slug}`}
          >
            <ShieldCheck size={14} aria-hidden="true" />
            {t("p19EventSettlementProofBtn")}
          </a>
        )}
      </div>
      {!["SETTLED", "CANCELLED", "REJECTED"].includes(event.state) && (
        <>
          <label className="field">
            <span>{t("reason")}</span>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              minLength={10}
              maxLength={500}
            />
          </label>
          <div className="form-actions">
            {remaining > 0n &&
              event.sponsorId === data?.user.id &&
              ["DRAFT", "PENDING_REVIEW", "APPROVED"].includes(event.state) && (
                <button className="button button-small" disabled={action.busy} onClick={fund}>
                  {t("p2FundPrize")}
                </button>
              )}
            {event.state === "DRAFT" && (
              <button
                className="button button-small"
                onClick={() => transition("SUBMIT")}
                disabled={action.busy || reason.length < 10}
              >
                {t("submitReview")}
              </button>
            )}
            {["APPROVED", "PAUSED"].includes(event.state) && (
              <button
                className="button button-small"
                onClick={() => transition("ACTIVATE")}
                disabled={action.busy || reason.length < 10}
              >
                {t("p2ActivateEvent")}
              </button>
            )}
            {event.state === "ACTIVE" && (
              <button
                className="button button-small button-secondary"
                onClick={() => transition("PAUSE")}
                disabled={action.busy || reason.length < 10}
              >
                {t("p2PauseEvent")}
              </button>
            )}
            {["ACTIVE", "PAUSED", "APPROVED"].includes(event.state) && (
              <button
                className="button button-small button-secondary"
                onClick={() => transition("COMPLETE")}
                disabled={action.busy || reason.length < 10 || new Date(event.endAt) > new Date()}
              >
                {t("p2CompleteEvent")}
              </button>
            )}
            {["DRAFT", "PENDING_REVIEW", "APPROVED", "ACTIVE", "PAUSED"].includes(event.state) && (
              <button
                className="button button-small button-danger"
                onClick={() => transition("CANCEL")}
                disabled={action.busy || reason.length < 10}
              >
                {t("p2CancelEvent")}
              </button>
            )}
            {event.state === "PENDING_REVIEW" && (
              <PriorityReviewAction
                targetKind="EVENT"
                targetId={event.slug}
                alreadyPrioritized={Boolean(event.priorityReviewAt)}
                onSuccess={() => void reload()}
              />
            )}
            <a
              href={`/api/events/${encodeURIComponent(event.slug)}/leaderboard/export`}
              className="button button-small button-secondary"
              download
              data-testid={`event-leaderboard-csv-${event.slug}`}
            >
              <Download size={14} />
              {t("p15EventLeaderboardCsv")}
            </a>
          </div>
          {!["CANCELLED", "SETTLED"].includes(event.state) && (
            <EventCoHostManagerPanel eventSlug={event.slug} />
          )}
        </>
      )}
      {action.notice && <Notice message={action.notice} error={action.failed} />}
    </article>
  );
}
type EventStudioTab = "events" | "create" | "simulator";

function initialEventStudioTab(): EventStudioTab {
  if (typeof window === "undefined") return "events";
  const param = new URLSearchParams(window.location.search).get("tab");
  if (param === "create" || param === "simulator") return param;
  return "events";
}

export function EventStudio() {
  const { t, locale } = useLocale();
  const { data, reload: reloadDashboard } = useDashboard();
  const result = useResource<{ events: ManagedEvent[]; availableMinor?: string }>("/events/manage");
  const [activeTab, setActiveTab] = useState<EventStudioTab>(initialEventStudioTab);
  const isAdvertiser = Boolean(data?.user.roles.includes("ADVERTISER"));
  const funds = useResource<{ availableMinor: string; development: boolean }>(
    isAdvertiser ? "/payments/account" : null,
  );

  function switchTab(next: EventStudioTab) {
    setActiveTab(next);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", next);
      window.history.replaceState(null, "", url.pathname + url.search);
    }
  }

  async function reload() {
    await Promise.all([result.reload(), funds.reload(), reloadDashboard()]);
  }
  const events = result.data?.events ?? [];
  const total = events.reduce((sum, e) => sum + BigInt(e.fundedMinor || 0), 0n);
  return (
    <>
      <PageTitle title={t("p2EventStudio")} description={t("p2EventStudioIntro")}>
        <button
          type="button"
          className="button button-small"
          onClick={() => switchTab(activeTab === "create" ? "events" : "create")}
        >
          {t(activeTab === "create" ? "close" : "p2CreateEvent")}
          <Plus size={16} />
        </button>
      </PageTitle>
      <div className="stats-grid">
        <Stat label={t("navEvents")} value={events.length} icon={<CalendarDays />} />
        <Stat label={t("p2PrizePool")} value={minorMoney(total, locale)} icon={<Trophy />} />
        {data?.user.roles.includes("ADVERTISER") && (
          <Stat
            label={t("p2AvailableFunds")}
            value={minorMoney(funds.data?.availableMinor || "0", locale)}
            icon={<Wallet />}
          />
        )}
      </div>

      {data?.user.roles.includes("ADVERTISER") && funds.data?.development && (
        <DevelopmentDeposit onFunded={() => void reload()} />
      )}

      <nav
        className="promote-tabs event-studio-tabs"
        role="tablist"
        aria-label={t("p2EventStudio")}
        data-testid="event-studio-tabs"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "events"}
          className={`promote-tab ${activeTab === "events" ? "is-active" : ""}`}
          onClick={() => switchTab("events")}
          data-testid="event-tab-events"
        >
          <span>{t("p15EventTabEvents")}</span>
          <span className="pill-tag">{events.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "create"}
          className={`promote-tab ${activeTab === "create" ? "is-active" : ""}`}
          onClick={() => switchTab("create")}
          data-testid="event-tab-create"
        >
          <span>{t("p15EventTabCreate")}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "simulator"}
          className={`promote-tab ${activeTab === "simulator" ? "is-active" : ""}`}
          onClick={() => switchTab("simulator")}
          data-testid="event-tab-simulator"
        >
          <span>{t("p15EventTabSimulator")}</span>
        </button>
      </nav>

      {activeTab === "create" && (
        <EventCreation
          onCreated={() => {
            switchTab("events");
            void reload();
          }}
        />
      )}

      {activeTab === "simulator" && <EventStandalonePrizeSimulator />}

      {activeTab === "events" && (
        <div className="managed-events-grid" data-testid="event-studio-list">
          {result.loading ? (
            <Loading />
          ) : result.error ? (
            <Notice error message={t("unavailable")} />
          ) : events.length ? (
            events.map((event) => <ManagedEventCard key={event.id} event={event} reload={reload} />)
          ) : (
            <Empty>{t("noEvents")}</Empty>
          )}
        </div>
      )}

      <p className="field-hint">{t("p2SettlementNote")}</p>
      <Eyebrow>{t("independentNature")}</Eyebrow>
    </>
  );
}
