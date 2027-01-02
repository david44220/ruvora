"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  BadgeCheck,
  CheckCircle2,
  Copy,
  Crown,
  Download,
  ExternalLink,
  FileText,
  Scale,
  ShieldCheck,
  Sparkles,
  Tag,
  Trash2,
  UserPlus,
} from "lucide-react";
import { useLocale } from "@/i18n/provider";
import { errorMessage } from "@/i18n/errors";
import { api, ApiError, minorMoney } from "@/lib/api";
import {
  WHITE_LABEL_THEMES,
  type BillingCycle,
  type StorePromoDiscountType,
  type WhiteLabelTheme,
} from "@/lib/pass29";
import { type CommercePaymentSource } from "@/lib/pass28";
import { VerifiedBrandSeal } from "./pass29-pricing-and-public-ux";
import {
  EscrowMilestonesAndDisputeBlock,
  type EscrowDisputeView,
  type EscrowMilestoneView,
} from "./pass30-monetization-security-tax-ux";
import { Notice } from "./ui";

// ============================================================================
// 1. Creator Pro Membership + Spotlight Boost + Storefront Promo Codes + Co-Host Invites
// ============================================================================

interface CreatorSubData {
  planCode: "FREE" | "CREATOR_PRO";
  billingCycle: BillingCycle;
  status: string;
  feeMinor: string;
  commerceFeeBps: number;
  currentPeriodKey: string;
  currentPeriodEnd: string;
  mediaKitTheme: WhiteLabelTheme;
  hideRuvoraFooter: boolean;
  lastLedgerTransactionId: string | null;
  quotas: {
    maxStoreProducts: number;
    maxAlertRules: number;
    whiteLabelMediaKit: boolean;
  };
  usage: {
    storeProductsUsed: number;
    alertRulesUsed: number;
  };
  userAvailableMinor: string;
  demoFundingAvailable: boolean;
  development: boolean;
}

interface SpotlightData {
  profilePublished: boolean;
  slotsUsed: number;
  slotsMax: number;
  slotsRemaining: number;
  activeBoost: {
    id: string;
    durationDays: number;
    feeMinor: string;
    startsAt: string;
    endsAt: string;
  } | null;
  packages: { durationDays: 7 | 14 | 30; feeMinor: string }[];
  demoFundingAvailable: boolean;
}

interface StorePromoItem {
  id: string;
  code: string;
  discountType: StorePromoDiscountType;
  discountValue: number;
  maxUses: number;
  usesCount: number;
  active: boolean;
  expiresAt: string | null;
}

interface CoHostInviteItem {
  id: string;
  role: string;
  status: string;
  note: string;
  event: {
    id: string;
    slug: string;
    title: string;
    sponsor: string;
    state: string;
  };
}

export function CreatorProAndSpotlightPanel({ onMutated }: { onMutated?: () => void }) {
  const { t, locale } = useLocale();
  const [sub, setSub] = useState<CreatorSubData | null>(null);
  const [spotlight, setSpotlight] = useState<SpotlightData | null>(null);
  const [promos, setPromos] = useState<StorePromoItem[]>([]);
  const [coHostInvites, setCoHostInvites] = useState<CoHostInviteItem[]>([]);

  const [planCode, setPlanCode] = useState<"FREE" | "CREATOR_PRO">("FREE");
  const [billingCycle, setBillingCycle] = useState<BillingCycle>("MONTHLY");
  const [mediaKitTheme, setMediaKitTheme] = useState<WhiteLabelTheme>("obsidian_gold");
  const [hideRuvoraFooter, setHideRuvoraFooter] = useState(false);
  const [paymentSource, setPaymentSource] = useState<CommercePaymentSource>("USER_WALLET");

  const [promoCode, setPromoCode] = useState("");
  const [promoType, setPromoType] = useState<StorePromoDiscountType>("PERCENT");
  const [promoValue, setPromoValue] = useState("15");
  const [promoMaxUses, setPromoMaxUses] = useState("50");

  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [subRes, spotRes, promoRes, coRes] = await Promise.all([
        api<CreatorSubData>("/creator/subscription"),
        api<SpotlightData>("/creator/spotlight"),
        api<{ items: StorePromoItem[] }>("/creator/store/promos"),
        api<{ items: CoHostInviteItem[] }>("/creator/co-hosts"),
      ]);
      setSub(subRes);
      setPlanCode(subRes.planCode);
      setBillingCycle(subRes.billingCycle);
      setMediaKitTheme(subRes.mediaKitTheme);
      setHideRuvoraFooter(subRes.hideRuvoraFooter);
      if (subRes.demoFundingAvailable && BigInt(subRes.userAvailableMinor) < 1900n) {
        setPaymentSource("SIMULATED_CLEARING");
      }
      setSpotlight(spotRes);
      setPromos(promoRes.items);
      setCoHostInvites(coRes.items);
    } catch {
      // non-fatal on initial load
    }
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void loadAll();
    });
    return () => {
      active = false;
    };
  }, [loadAll]);

  async function saveCreatorPlan(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setStatusMsg(null);
    try {
      await api("/creator/subscription", {
        planCode,
        billingCycle,
        mediaKitTheme,
        hideRuvoraFooter,
        paymentSource,
      });
      setStatusMsg({ kind: "ok", text: t("p29CreatorProSavedNotice") });
      await loadAll();
      onMutated?.();
    } catch (err) {
      const code = err instanceof ApiError ? err.code : "REQUEST_FAILED";
      setStatusMsg({ kind: "error", text: errorMessage(code, locale) });
    } finally {
      setBusy(false);
    }
  }

  async function buySpotlight(durationDays: 7 | 14 | 30) {
    setBusy(true);
    setStatusMsg(null);
    try {
      await api("/creator/spotlight", { durationDays, paymentSource });
      setStatusMsg({ kind: "ok", text: t("p29SpotlightSuccess") });
      await loadAll();
    } catch (err) {
      const code = err instanceof ApiError ? err.code : "REQUEST_FAILED";
      setStatusMsg({ kind: "error", text: errorMessage(code, locale) });
    } finally {
      setBusy(false);
    }
  }

  async function createPromo(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setStatusMsg(null);
    try {
      const rawNum = Number(promoValue);
      const discountValue =
        promoType === "FIXED_MINOR" ? Math.round(rawNum * 100) : Math.round(rawNum);
      await api("/creator/store/promos", {
        code: promoCode,
        discountType: promoType,
        discountValue,
        maxUses: Number(promoMaxUses) || 50,
      });
      setPromoCode("");
      await loadAll();
    } catch (err) {
      const code = err instanceof ApiError ? err.code : "REQUEST_FAILED";
      setStatusMsg({ kind: "error", text: errorMessage(code, locale) });
    } finally {
      setBusy(false);
    }
  }

  async function togglePromo(item: StorePromoItem) {
    setBusy(true);
    try {
      await api(
        `/creator/store/promos/${encodeURIComponent(item.id)}`,
        { active: !item.active },
        "PATCH",
      );
      await loadAll();
    } catch (err) {
      const code = err instanceof ApiError ? err.code : "REQUEST_FAILED";
      setStatusMsg({ kind: "error", text: errorMessage(code, locale) });
    } finally {
      setBusy(false);
    }
  }

  async function removePromo(id: string) {
    setBusy(true);
    try {
      await api(`/creator/store/promos/${encodeURIComponent(id)}`, undefined, "DELETE");
      await loadAll();
    } catch (err) {
      const code = err instanceof ApiError ? err.code : "REQUEST_FAILED";
      setStatusMsg({ kind: "error", text: errorMessage(code, locale) });
    } finally {
      setBusy(false);
    }
  }

  async function respondCoHost(id: string, decision: "ACCEPT" | "DECLINE") {
    setBusy(true);
    try {
      await api(`/creator/co-hosts/${encodeURIComponent(id)}/respond`, { decision });
      await loadAll();
    } catch (err) {
      const code = err instanceof ApiError ? err.code : "REQUEST_FAILED";
      setStatusMsg({ kind: "error", text: errorMessage(code, locale) });
    } finally {
      setBusy(false);
    }
  }

  const themeLabels: Record<WhiteLabelTheme, string> = {
    obsidian_gold: t("p29ThemeObsidianGold"),
    ivory_gallery: t("p29ThemeIvoryGallery"),
    nocturne_bronze: t("p29ThemeNocturneBronze"),
  };

  return (
    <div style={{ display: "grid", gap: 18 }} data-testid="p29-creator-monetization-suite">
      {statusMsg && <Notice message={statusMsg.text} error={statusMsg.kind === "error"} />}

      {sub && (
        <section className="panel" data-testid="creator-pro-panel">
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 10,
            }}
          >
            <div>
              <h3 style={{ margin: 0, display: "inline-flex", alignItems: "center", gap: 8 }}>
                <Crown size={18} aria-hidden="true" />
                <span>{t("p29CreatorProTitle")}</span>
              </h3>
              <p className="muted" style={{ marginTop: 4, fontSize: "0.86rem" }}>
                {t("p29CreatorProSubtitle")}
              </p>
            </div>
            <span className={sub.planCode === "CREATOR_PRO" ? "p29-pro-badge" : "badge"}>
              {sub.planCode === "CREATOR_PRO" ? t("p29CreatorProBadge") : t("p29CreatorFreeBadge")}
            </span>
          </div>

          <div className="p29-roi-kpis" style={{ marginTop: 12 }}>
            <div className="p29-roi-kpi">
              <span>{t("p29CreatorProCommissionLabel")}</span>
              <strong>{(sub.commerceFeeBps / 100).toFixed(0)}%</strong>
            </div>
            <div className="p29-roi-kpi">
              <span>{t("p29CreatorProProductsLimitLabel")}</span>
              <strong>
                {sub.usage.storeProductsUsed} / {sub.quotas.maxStoreProducts}
              </strong>
            </div>
            <div className="p29-roi-kpi">
              <span>{t("p29CreatorProAlertsLimitLabel")}</span>
              <strong>
                {sub.usage.alertRulesUsed} / {sub.quotas.maxAlertRules}
              </strong>
            </div>
            <div className="p29-roi-kpi">
              <span>EUR</span>
              <strong>{minorMoney(sub.userAvailableMinor, locale)}</strong>
            </div>
          </div>

          <form onSubmit={saveCreatorPlan} style={{ display: "grid", gap: 12, marginTop: 16 }}>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                gap: 10,
              }}
            >
              <label className="field">
                <span>Plan</span>
                <select
                  value={planCode}
                  onChange={(e) => setPlanCode(e.target.value as "FREE" | "CREATOR_PRO")}
                  data-testid="creator-pro-plan-select"
                >
                  <option value="FREE">{t("p29PricingCreatorFreeName")} (0 € · 5%)</option>
                  <option value="CREATOR_PRO">
                    {t("p29PricingCreatorProName")} (19 €/mo · 190 €/yr · 3%)
                  </option>
                </select>
              </label>

              <label className="field">
                <span>{t("p29AnnualCycleLabel")}</span>
                <select
                  value={billingCycle}
                  onChange={(e) => setBillingCycle(e.target.value as BillingCycle)}
                  data-testid="creator-pro-cycle-select"
                >
                  <option value="MONTHLY">{t("p29PricingCycleMonthly")} (19 €)</option>
                  <option value="ANNUAL">{t("p29PricingCycleAnnual")} (190 €)</option>
                </select>
              </label>

              <label className="field">
                <span>{t("p29CreatorProThemeLabel")}</span>
                <select
                  value={mediaKitTheme}
                  onChange={(e) => setMediaKitTheme(e.target.value as WhiteLabelTheme)}
                  disabled={planCode !== "CREATOR_PRO"}
                  data-testid="creator-pro-theme-select"
                >
                  {WHITE_LABEL_THEMES.map((th) => (
                    <option key={th} value={th}>
                      {themeLabels[th]}
                    </option>
                  ))}
                </select>
              </label>

              {sub.demoFundingAvailable && (
                <label className="field">
                  <span>Source (EUR)</span>
                  <select
                    value={paymentSource}
                    onChange={(e) => setPaymentSource(e.target.value as CommercePaymentSource)}
                    data-testid="creator-pro-source-select"
                  >
                    <option value="USER_WALLET">Wallet EUR</option>
                    <option value="SIMULATED_CLEARING">Demo Clearing (Dev)</option>
                  </select>
                </label>
              )}
            </div>

            {planCode === "CREATOR_PRO" && (
              <label
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  fontSize: "0.86rem",
                }}
              >
                <input
                  type="checkbox"
                  checked={hideRuvoraFooter}
                  onChange={(e) => setHideRuvoraFooter(e.target.checked)}
                  data-testid="creator-pro-hide-footer"
                />
                <span>{t("p29HideRuvoraFooterLabel")}</span>
              </label>
            )}

            <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
              <button
                type="submit"
                className="button button-small"
                disabled={busy}
                data-testid="creator-pro-save-btn"
              >
                {planCode === "CREATOR_PRO" && sub.planCode !== "CREATOR_PRO"
                  ? t("p29CreatorProUpgradeBtn")
                  : t("p29CreatorProSaveBtn")}
              </button>
              <a
                href="/api/creator/subscription/invoice.pdf"
                className="button button-secondary button-small"
                target="_blank"
                rel="noopener noreferrer"
                data-testid="creator-pro-invoice-link"
              >
                <FileText size={14} aria-hidden="true" />
                <span>{t("p29CreatorProInvoiceBtn")}</span>
              </a>
            </div>
          </form>
        </section>
      )}

      {spotlight && (
        <section className="panel" data-testid="creator-spotlight-panel">
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 8,
            }}
          >
            <div>
              <h3 style={{ margin: 0, display: "inline-flex", alignItems: "center", gap: 8 }}>
                <Sparkles size={17} aria-hidden="true" />
                <span>{t("p29SpotlightTitle")}</span>
              </h3>
              <p className="muted" style={{ marginTop: 4, fontSize: "0.86rem" }}>
                {t("p29SpotlightSubtitle")} ({spotlight.slotsUsed}/{spotlight.slotsMax})
              </p>
            </div>
            {spotlight.activeBoost && (
              <span className="p29-sponsored-badge" data-testid="creator-spotlight-active">
                {t("p29SpotlightActiveUntil")}: {spotlight.activeBoost.endsAt.slice(0, 10)}
              </span>
            )}
          </div>
          {!spotlight.activeBoost && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 12 }}>
              <button
                type="button"
                className="button button-secondary button-small"
                disabled={busy || !spotlight.profilePublished || spotlight.slotsRemaining <= 0}
                onClick={() => void buySpotlight(7)}
                data-testid="spotlight-buy-7d"
              >
                {t("p29SpotlightBuy7d")}
              </button>
              <button
                type="button"
                className="button button-secondary button-small"
                disabled={busy || !spotlight.profilePublished || spotlight.slotsRemaining <= 0}
                onClick={() => void buySpotlight(14)}
                data-testid="spotlight-buy-14d"
              >
                {t("p29SpotlightBuy14d")}
              </button>
              <button
                type="button"
                className="button button-small"
                disabled={busy || !spotlight.profilePublished || spotlight.slotsRemaining <= 0}
                onClick={() => void buySpotlight(30)}
                data-testid="spotlight-buy-30d"
              >
                {t("p29SpotlightBuy30d")}
              </button>
            </div>
          )}
        </section>
      )}

      <section className="panel" data-testid="store-promos-panel">
        <h3 style={{ margin: 0, display: "inline-flex", alignItems: "center", gap: 8 }}>
          <Tag size={17} aria-hidden="true" />
          <span>{t("p29StorePromosTitle")}</span>
        </h3>
        <p className="muted" style={{ marginTop: 4, fontSize: "0.86rem" }}>
          {t("p29StorePromosSubtitle")}
        </p>

        <form
          onSubmit={createPromo}
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
            gap: 10,
            marginTop: 12,
            alignItems: "end",
          }}
        >
          <label className="field">
            <span>{t("p29StorePromoCodeLabel")}</span>
            <input
              type="text"
              required
              minLength={3}
              maxLength={24}
              placeholder="LAUNCH20"
              value={promoCode}
              onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
              data-testid="store-promo-code-input"
            />
          </label>
          <label className="field">
            <span>{t("p29StorePromoTypeLabel")}</span>
            <select
              value={promoType}
              onChange={(e) => setPromoType(e.target.value as StorePromoDiscountType)}
              data-testid="store-promo-type-select"
            >
              <option value="PERCENT">{t("p29StorePromoTypePercent")}</option>
              <option value="FIXED_MINOR">{t("p29StorePromoTypeFixed")}</option>
            </select>
          </label>
          <label className="field">
            <span>{t("p29StorePromoValueLabel")}</span>
            <input
              type="number"
              required
              min={1}
              max={promoType === "PERCENT" ? 80 : 2500}
              value={promoValue}
              onChange={(e) => setPromoValue(e.target.value)}
              data-testid="store-promo-value-input"
            />
          </label>
          <label className="field">
            <span>{t("p29StorePromoMaxUsesLabel")}</span>
            <input
              type="number"
              required
              min={1}
              max={10000}
              value={promoMaxUses}
              onChange={(e) => setPromoMaxUses(e.target.value)}
              data-testid="store-promo-maxuses-input"
            />
          </label>
          <button
            type="submit"
            className="button button-small"
            disabled={busy}
            data-testid="store-promo-create-btn"
          >
            {t("p29StorePromoCreateBtn")}
          </button>
        </form>

        <div style={{ display: "grid", gap: 8, marginTop: 14 }}>
          {promos.length === 0 ? (
            <p className="muted" style={{ fontSize: "0.84rem" }}>
              {t("p29StorePromoEmpty")}
            </p>
          ) : (
            promos.map((p) => (
              <div
                key={p.id}
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 8,
                  padding: "10px 12px",
                  borderRadius: 12,
                  background: "rgba(12, 10, 8, 0.55)",
                  border: "1px solid rgba(237, 189, 137, 0.16)",
                }}
                data-testid={`store-promo-row-${p.code}`}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <code>{p.code}</code>
                  <span className="badge">
                    {p.discountType === "PERCENT"
                      ? `-${p.discountValue}%`
                      : `-${minorMoney(String(p.discountValue), locale)}`}
                  </span>
                  <span className="muted" style={{ fontSize: "0.8rem" }}>
                    {p.usesCount} / {p.maxUses}
                  </span>
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    type="button"
                    className="button button-secondary button-small"
                    disabled={busy}
                    onClick={() => void togglePromo(p)}
                  >
                    {p.active ? t("p29StorePromoToggleActive") : t("p29StorePromoTogglePaused")}
                  </button>
                  <button
                    type="button"
                    className="button button-secondary button-small"
                    disabled={busy}
                    onClick={() => void removePromo(p.id)}
                    aria-label="Delete promo code"
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {coHostInvites.length > 0 && (
        <section className="panel" data-testid="creator-cohost-invites-panel">
          <h3 style={{ margin: 0, display: "inline-flex", alignItems: "center", gap: 8 }}>
            <UserPlus size={17} aria-hidden="true" />
            <span>{t("p29CoHostMyInvitesTitle")}</span>
          </h3>
          <div style={{ display: "grid", gap: 10, marginTop: 12 }}>
            {coHostInvites.map((inv) => (
              <div
                key={inv.id}
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 10,
                  padding: "10px 14px",
                  borderRadius: 12,
                  background: "rgba(12, 10, 8, 0.55)",
                  border: "1px solid rgba(237, 189, 137, 0.16)",
                }}
                data-testid={`creator-cohost-invite-${inv.event.slug}`}
              >
                <div>
                  <Link href={`/events/${inv.event.slug}`} style={{ fontWeight: 600 }}>
                    {inv.event.title}
                  </Link>
                  <div className="muted" style={{ fontSize: "0.8rem" }}>
                    {inv.role} · {inv.status}
                    {inv.note ? ` · ${inv.note}` : ""}
                  </div>
                </div>
                {inv.status === "INVITED" && (
                  <div style={{ display: "flex", gap: 8 }}>
                    <button
                      type="button"
                      className="button button-small"
                      disabled={busy}
                      onClick={() => void respondCoHost(inv.id, "ACCEPT")}
                      data-testid={`cohost-accept-${inv.id}`}
                    >
                      {t("p29CoHostAcceptBtn")}
                    </button>
                    <button
                      type="button"
                      className="button button-secondary button-small"
                      disabled={busy}
                      onClick={() => void respondCoHost(inv.id, "DECLINE")}
                      data-testid={`cohost-decline-${inv.id}`}
                    >
                      {t("p29CoHostDeclineBtn")}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

// ============================================================================
// 2. Deal Room V2 — 5-Step Progress Stepper + Creator Escrow Proof Box
// ============================================================================

export interface AgreementEscrowBrief {
  id: string;
  status: string;
  grossMinor: string;
  platformFeeBps: number;
  platformFeeMinor: string;
  creatorNetMinor: string;
  deliverableUrl: string | null;
  deliverablePrecheckScore: number | null;
  deliverableNote: string;
  deliverableSubmittedAt: string | null;
  settledAt: string | null;
  receiptUrl: string | null;
  milestones?: EscrowMilestoneView[];
  dispute?: EscrowDisputeView | null;
}

export function DealRoomV2StepperAndEscrow({
  agreementId,
  agreementStatus,
  escrow,
  onUpdated,
}: {
  agreementId: string;
  agreementStatus: string;
  escrow?: AgreementEscrowBrief | null;
  onUpdated?: () => void;
}) {
  const { t, locale } = useLocale();
  const [url, setUrl] = useState(escrow?.deliverableUrl ?? "");
  const [note, setNote] = useState(escrow?.deliverableNote ?? "");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const stepIndex =
    escrow && (escrow.status === "RELEASED" || escrow.status === "REFUNDED")
      ? 4
      : escrow
        ? 3
        : agreementStatus === "EXECUTED"
          ? 2
          : agreementStatus === "CREATOR_SIGNED"
            ? 1
            : 0;

  const steps = [
    t("p29EscrowStepDraft"),
    t("p29EscrowStepCreatorSigned"),
    t("p29EscrowStepExecuted"),
    t("p29EscrowStepFunded"),
    t("p29EscrowStepSettled"),
  ];

  async function submitProof(e: FormEvent) {
    e.preventDefault();
    if (!escrow) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await api<{ precheck: { score: number } }>(
        `/deal-room/escrows/${encodeURIComponent(escrow.id)}/deliverable`,
        { deliverableUrl: url, deliverableNote: note },
      );
      setMsg({
        kind: "ok",
        text: `${t("p29EscrowStatusSubmitted")} · Pre-check ${res.precheck.score}/100`,
      });
      onUpdated?.();
    } catch (err) {
      const code = err instanceof ApiError ? err.code : "REQUEST_FAILED";
      setMsg({ kind: "error", text: errorMessage(code, locale) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ marginTop: 12 }} data-testid="deal-room-v2-escrow-box">
      <div className="p29-escrow-stepper" aria-label={t("p29EscrowTitle")}>
        {steps.map((label, idx) => (
          <div
            key={label}
            className={`p29-escrow-step ${idx < stepIndex ? "is-done" : idx === stepIndex ? "is-current" : ""}`}
          >
            {idx + 1}. {label}
          </div>
        ))}
      </div>

      {agreementStatus === "EXECUTED" && !escrow && (
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            padding: "8px 12px",
            borderRadius: 10,
            background: "rgba(237, 189, 137, 0.08)",
            border: "1px solid rgba(237, 189, 137, 0.24)",
            fontSize: "0.82rem",
          }}
        >
          <span>
            {t("p29EscrowAgreementIdLabel")}:{" "}
            <code data-testid="deal-room-agreement-id">{agreementId}</code>
          </span>
          <button
            type="button"
            className="button button-secondary button-small"
            onClick={() => {
              void navigator.clipboard?.writeText(agreementId);
              setCopied(true);
              setTimeout(() => setCopied(false), 1800);
            }}
          >
            <Copy size={13} aria-hidden="true" />
            <span>{copied ? "OK" : "Copy ID"}</span>
          </button>
        </div>
      )}

      {escrow && (
        <div
          style={{
            marginTop: 10,
            padding: 12,
            borderRadius: 12,
            background: "rgba(12, 10, 8, 0.6)",
            border: "1px solid rgba(237, 189, 137, 0.22)",
            display: "grid",
            gap: 10,
          }}
        >
          <div
            style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 8 }}
          >
            <strong>
              {t("p29EscrowTitle")} · {minorMoney(escrow.grossMinor, locale)}
            </strong>
            <span className="badge" data-testid="deal-escrow-status">
              {escrow.status}
            </span>
          </div>
          <div className="muted" style={{ fontSize: "0.82rem" }}>
            Net creator (92%): <strong>{minorMoney(escrow.creatorNetMinor, locale)}</strong> ·
            Platform (8%): <strong>{minorMoney(escrow.platformFeeMinor, locale)}</strong>
            {escrow.deliverablePrecheckScore !== null
              ? ` · UGC Pre-check: ${escrow.deliverablePrecheckScore}/100`
              : ""}
          </div>

          {msg && <Notice message={msg.text} error={msg.kind === "error"} />}

          {(escrow.status === "FUNDED" || escrow.status === "DELIVERABLE_SUBMITTED") &&
            (!escrow.milestones || escrow.milestones.length === 0) && (
              <form onSubmit={submitProof} style={{ display: "grid", gap: 8 }}>
                <label className="field">
                  <span>{t("p29EscrowDeliverableUrlLabel")}</span>
                  <input
                    type="url"
                    required
                    placeholder="https://youtube.com/watch?v=..."
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    data-testid="escrow-deliverable-url"
                  />
                </label>
                <label className="field">
                  <span>{t("p29EscrowDeliverableNoteLabel")}</span>
                  <input
                    type="text"
                    maxLength={500}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    data-testid="escrow-deliverable-note"
                  />
                </label>
                <button
                  type="submit"
                  className="button button-small"
                  disabled={busy}
                  data-testid="escrow-submit-proof-btn"
                >
                  {t("p29EscrowSubmitProofBtn")}
                </button>
              </form>
            )}

          <EscrowMilestonesAndDisputeBlock
            escrowId={escrow.id}
            escrowStatus={escrow.status}
            grossMinor={escrow.grossMinor}
            milestones={escrow.milestones ?? []}
            dispute={escrow.dispute ?? null}
            role="creator"
            onChanged={async () => {
              onUpdated?.();
            }}
          />

          {escrow.receiptUrl && (
            <a
              href={escrow.receiptUrl}
              className="button button-secondary button-small"
              download
              data-testid="escrow-download-receipt"
            >
              <Download size={14} aria-hidden="true" />
              <span>{t("p29EscrowDownloadReceiptBtn")}</span>
            </a>
          )}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 3. Brand Deal Room Escrows Desk (Mounted in AdvertiserOpsTab)
// ============================================================================

interface BrandEscrowRow {
  id: string;
  agreementId: string;
  agreementTitle: string;
  creatorHandle: string | null;
  creatorDisplayName: string;
  grossMinor: string;
  platformFeeMinor: string;
  creatorNetMinor: string;
  status: string;
  deliverableUrl: string | null;
  deliverablePrecheckScore: number | null;
  receiptUrl: string | null;
  milestones?: EscrowMilestoneView[];
  dispute?: EscrowDisputeView | null;
}

export function BrandDealEscrowDeskPanel({ workspaceId }: { workspaceId?: string }) {
  const { t, locale } = useLocale();
  const [escrows, setEscrows] = useState<BrandEscrowRow[]>([]);
  const [agreementId, setAgreementId] = useState("");
  const [amountEur, setAmountEur] = useState("250");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const wsQuery = workspaceId ? `&workspaceId=${encodeURIComponent(workspaceId)}` : "";

  const load = useCallback(async () => {
    try {
      const res = await api<{ escrows: BrandEscrowRow[] }>(
        `/deal-room/escrows?scope=brand${wsQuery}`,
      );
      setEscrows(res.escrows);
    } catch {
      // ignore if viewer lacks workspace
    }
  }, [wsQuery]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void load();
    });
    return () => {
      active = false;
    };
  }, [load]);

  async function fundEscrow(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const grossMinor = Math.round(Number(amountEur) * 100);
      await api(
        `/deal-room/agreements/${encodeURIComponent(agreementId.trim())}/escrow${workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : ""}`,
        { grossMinor },
      );
      setAgreementId("");
      setMsg({ kind: "ok", text: t("p29EscrowStatusFunded") });
      await load();
    } catch (err) {
      const code = err instanceof ApiError ? err.code : "REQUEST_FAILED";
      setMsg({ kind: "error", text: errorMessage(code, locale) });
    } finally {
      setBusy(false);
    }
  }

  async function settle(escrowId: string, action: "RELEASE" | "REFUND") {
    setBusy(true);
    setMsg(null);
    try {
      await api(
        `/deal-room/escrows/${encodeURIComponent(escrowId)}/settle${workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : ""}`,
        { action },
      );
      setMsg({
        kind: "ok",
        text: action === "RELEASE" ? t("p29EscrowStatusReleased") : t("p29EscrowStatusRefunded"),
      });
      await load();
    } catch (err) {
      const code = err instanceof ApiError ? err.code : "REQUEST_FAILED";
      setMsg({ kind: "error", text: errorMessage(code, locale) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="panel admin-section"
      style={{ marginTop: 18 }}
      data-testid="brand-deal-escrow-panel"
    >
      <h3 style={{ margin: 0, display: "inline-flex", alignItems: "center", gap: 8 }}>
        <Scale size={18} aria-hidden="true" />
        <span>{t("p29EscrowBrandDeskTitle")}</span>
      </h3>
      <p className="muted" style={{ marginTop: 4, fontSize: "0.86rem" }}>
        {t("p29EscrowBrandDeskSubtitle")}
      </p>

      {msg && <Notice message={msg.text} error={msg.kind === "error"} />}

      <form
        onSubmit={fundEscrow}
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
          gap: 10,
          marginTop: 12,
          alignItems: "end",
        }}
      >
        <label className="field">
          <span>{t("p29EscrowAgreementIdLabel")}</span>
          <input
            type="text"
            required
            placeholder="cm..."
            value={agreementId}
            onChange={(e) => setAgreementId(e.target.value)}
            data-testid="brand-escrow-agreement-id"
          />
        </label>
        <label className="field">
          <span>{t("p29EscrowAmountLabel")}</span>
          <input
            type="number"
            required
            min={50}
            max={50000}
            value={amountEur}
            onChange={(e) => setAmountEur(e.target.value)}
            data-testid="brand-escrow-amount"
          />
        </label>
        <button
          type="submit"
          className="button button-small"
          disabled={busy}
          data-testid="brand-escrow-fund-btn"
        >
          {t("p29EscrowFundBtn")}
        </button>
      </form>

      {escrows.length > 0 && (
        <div style={{ display: "grid", gap: 10, marginTop: 14 }}>
          {escrows.map((e) => (
            <div
              key={e.id}
              style={{
                padding: 12,
                borderRadius: 12,
                background: "rgba(12, 10, 8, 0.55)",
                border: "1px solid rgba(237, 189, 137, 0.18)",
                display: "grid",
                gap: 8,
              }}
              data-testid={`brand-escrow-row-${e.id}`}
            >
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  justifyContent: "space-between",
                  gap: 8,
                }}
              >
                <strong>
                  {e.agreementTitle} · @{e.creatorHandle ?? e.creatorDisplayName}
                </strong>
                <span className="badge">{e.status}</span>
              </div>
              <div className="muted" style={{ fontSize: "0.82rem" }}>
                {minorMoney(e.grossMinor, locale)} → Creator:{" "}
                {minorMoney(e.creatorNetMinor, locale)} (92%) · Fee:{" "}
                {minorMoney(e.platformFeeMinor, locale)} (8%)
                {e.deliverablePrecheckScore !== null
                  ? ` · Pre-check ${e.deliverablePrecheckScore}/100`
                  : ""}
              </div>
              {e.deliverableUrl && (
                <a
                  href={e.deliverableUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    fontSize: "0.82rem",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                  }}
                >
                  <ExternalLink size={13} aria-hidden="true" />
                  <span>{e.deliverableUrl}</span>
                </a>
              )}
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {e.status === "DELIVERABLE_SUBMITTED" &&
                  (!e.milestones || e.milestones.length === 0) && (
                    <button
                      type="button"
                      className="button button-small"
                      disabled={busy}
                      onClick={() => void settle(e.id, "RELEASE")}
                      data-testid={`brand-escrow-release-${e.id}`}
                    >
                      <CheckCircle2 size={14} aria-hidden="true" />
                      <span>{t("p29EscrowReleaseBtn")}</span>
                    </button>
                  )}
                {(e.status === "FUNDED" || e.status === "DELIVERABLE_SUBMITTED") &&
                  (!e.milestones || e.milestones.length === 0) && (
                    <button
                      type="button"
                      className="button button-secondary button-small"
                      disabled={busy}
                      onClick={() => void settle(e.id, "REFUND")}
                      data-testid={`brand-escrow-refund-${e.id}`}
                    >
                      {t("p29EscrowRefundBtn")}
                    </button>
                  )}
                {e.receiptUrl && (
                  <a
                    href={e.receiptUrl}
                    download
                    className="button button-secondary button-small"
                    data-testid={`brand-escrow-receipt-${e.id}`}
                  >
                    <Download size={14} aria-hidden="true" />
                    <span>{t("p29EscrowDownloadReceiptBtn")}</span>
                  </a>
                )}
              </div>
              <EscrowMilestonesAndDisputeBlock
                escrowId={e.id}
                escrowStatus={e.status}
                grossMinor={e.grossMinor}
                milestones={e.milestones ?? []}
                dispute={e.dispute ?? null}
                role="brand"
                workspaceId={workspaceId}
                onChanged={load}
              />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

// ============================================================================
// 4. Verified Brand / Agency KYB Seal Panel (AdvertiserOpsTab)
// ============================================================================

interface KybBadgeState {
  isActive: boolean;
  feeMinor: string;
  badge: {
    id: string;
    legalName: string;
    registrationRef: string;
    websiteUrl: string;
    status: string;
    approvalsCount: number;
    verifiedAt: string | null;
    expiresAt: string | null;
    reviewNote: string;
  } | null;
}

export function WorkspaceKybVerifiedBadgePanel({ workspaceId }: { workspaceId?: string }) {
  const { t, locale } = useLocale();
  const [data, setData] = useState<KybBadgeState | null>(null);
  const [legalName, setLegalName] = useState("");
  const [registrationRef, setRegistrationRef] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const wsPath = workspaceId ? encodeURIComponent(workspaceId) : "self";

  const load = useCallback(async () => {
    try {
      const res = await api<KybBadgeState>(`/workspaces/${wsPath}/verified-badge`);
      setData(res);
      if (res.badge) {
        setLegalName(res.badge.legalName);
        setRegistrationRef(res.badge.registrationRef);
        setWebsiteUrl(res.badge.websiteUrl);
      }
    } catch {
      // ignore if unauthorized
    }
  }, [wsPath]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void load();
    });
    return () => {
      active = false;
    };
  }, [load]);

  async function applyKyb(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await api(`/workspaces/${wsPath}/verified-badge`, {
        legalName,
        registrationRef,
        websiteUrl,
      });
      setMsg({ kind: "ok", text: t("p29KybStatusPending") });
      await load();
    } catch (err) {
      const code = err instanceof ApiError ? err.code : "REQUEST_FAILED";
      setMsg({ kind: "error", text: errorMessage(code, locale) });
    } finally {
      setBusy(false);
    }
  }

  const b = data?.badge;
  const canApply = !b || b.status === "REJECTED" || b.status === "REVOKED" || !data?.isActive;
  const isPending = b?.status === "PENDING_REVIEW";

  return (
    <section
      className="panel admin-section"
      style={{ marginTop: 18 }}
      data-testid="workspace-kyb-panel"
    >
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 8,
        }}
      >
        <div>
          <h3 style={{ margin: 0, display: "inline-flex", alignItems: "center", gap: 8 }}>
            <BadgeCheck size={18} aria-hidden="true" />
            <span>{t("p29KybTitle")}</span>
          </h3>
          <p className="muted" style={{ marginTop: 4, fontSize: "0.86rem" }}>
            {t("p29KybSubtitle")}
          </p>
        </div>
        {data?.isActive && <VerifiedBrandSeal />}
      </div>

      {msg && <Notice message={msg.text} error={msg.kind === "error"} />}

      {b && (
        <div
          style={{
            marginTop: 10,
            padding: "10px 14px",
            borderRadius: 12,
            background: "rgba(12, 10, 8, 0.55)",
            border: "1px solid rgba(237, 189, 137, 0.18)",
            fontSize: "0.85rem",
          }}
          data-testid="workspace-kyb-status"
        >
          <strong>
            {b.status === "APPROVED"
              ? t("p29KybStatusApproved")
              : b.status === "PENDING_REVIEW"
                ? `${t("p29KybStatusPending")} (${b.approvalsCount}/2)`
                : b.status === "REJECTED"
                  ? t("p29KybStatusRejected")
                  : t("p29KybStatusRevoked")}
          </strong>
          {b.expiresAt && <span className="muted"> · {b.expiresAt.slice(0, 10)}</span>}
          {b.reviewNote && (
            <div className="muted" style={{ marginTop: 4 }}>
              {b.reviewNote}
            </div>
          )}
        </div>
      )}

      {canApply && !isPending && (
        <form
          onSubmit={applyKyb}
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
            gap: 10,
            marginTop: 12,
            alignItems: "end",
          }}
        >
          <label className="field">
            <span>{t("p29KybLegalNameLabel")}</span>
            <input
              type="text"
              required
              minLength={2}
              maxLength={120}
              value={legalName}
              onChange={(e) => setLegalName(e.target.value)}
              data-testid="kyb-legal-name"
            />
          </label>
          <label className="field">
            <span>{t("p29KybRegRefLabel")}</span>
            <input
              type="text"
              required
              minLength={3}
              maxLength={60}
              placeholder="FR-RCS-892014221"
              value={registrationRef}
              onChange={(e) => setRegistrationRef(e.target.value)}
              data-testid="kyb-reg-ref"
            />
          </label>
          <label className="field">
            <span>{t("p29KybWebsiteLabel")}</span>
            <input
              type="url"
              required
              placeholder="https://brand.example.com"
              value={websiteUrl}
              onChange={(e) => setWebsiteUrl(e.target.value)}
              data-testid="kyb-website-url"
            />
          </label>
          <button
            type="submit"
            className="button button-small"
            disabled={busy}
            data-testid="kyb-apply-btn"
          >
            {t("p29KybApplyBtn")}
          </button>
        </form>
      )}
    </section>
  );
}

// ============================================================================
// 5. Admin Verified Brand KYB 4-Eyes MFA Review Queue (AdminModerationTab)
// ============================================================================

interface AdminKybRow {
  id: string;
  ownerDisplayName: string;
  legalName: string;
  registrationRef: string;
  websiteUrl: string;
  status: string;
  feeMinor: string;
  approvalsCount: number;
  firstApproverName: string | null;
  canActorApprove: boolean;
  reviewNote: string;
}

export function AdminKybReviewQueuePanel() {
  const { t, locale } = useLocale();
  const [items, setItems] = useState<AdminKybRow[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await api<{ items: AdminKybRow[] }>("/admin/kyb/badges");
      setItems(res.items);
    } catch {
      // ignore if non-admin
    }
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void load();
    });
    return () => {
      active = false;
    };
  }, [load]);

  async function review(id: string, decision: "APPROVE" | "REJECT" | "REVOKE") {
    const reviewNote = (notes[id] || "").trim() || `Admin ${decision} decision`;
    setBusyId(id);
    setMsg(null);
    try {
      const res = await api<{ stage: string }>(
        `/admin/kyb/badges/${encodeURIComponent(id)}/review`,
        { decision, reviewNote },
      );
      setMsg({
        kind: "ok",
        text:
          res.stage === "FIRST_APPROVAL"
            ? t("p29KybFirstApprovalRecorded")
            : res.stage === "APPROVED"
              ? t("p29KybStatusApproved")
              : res.stage === "REJECTED"
                ? t("p29KybStatusRejected")
                : t("p29KybStatusRevoked"),
      });
      await load();
    } catch (err) {
      const code = err instanceof ApiError ? err.code : "REQUEST_FAILED";
      setMsg({ kind: "error", text: errorMessage(code, locale) });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="panel" style={{ marginTop: 18 }} data-testid="admin-kyb-queue-panel">
      <h3 style={{ margin: 0, display: "inline-flex", alignItems: "center", gap: 8 }}>
        <ShieldCheck size={18} aria-hidden="true" />
        <span>{t("p29KybAdminQueueTitle")}</span>
      </h3>

      {msg && <Notice message={msg.text} error={msg.kind === "error"} />}

      {items.length === 0 ? (
        <p className="muted" style={{ marginTop: 10, fontSize: "0.86rem" }}>
          {t("p29KybAdminQueueEmpty")}
        </p>
      ) : (
        <div style={{ display: "grid", gap: 10, marginTop: 12 }}>
          {items.map((item) => (
            <div
              key={item.id}
              style={{
                padding: 12,
                borderRadius: 12,
                background: "rgba(12, 10, 8, 0.55)",
                border: "1px solid rgba(237, 189, 137, 0.18)",
                display: "grid",
                gap: 8,
              }}
              data-testid={`admin-kyb-row-${item.id}`}
            >
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  justifyContent: "space-between",
                  gap: 8,
                }}
              >
                <strong>
                  {item.legalName} ({item.ownerDisplayName})
                </strong>
                <span className="badge">
                  {item.status} · {item.approvalsCount}/2
                </span>
              </div>
              <div className="muted" style={{ fontSize: "0.82rem" }}>
                Ref: <code>{item.registrationRef}</code> · {item.websiteUrl} ·{" "}
                {minorMoney(item.feeMinor, locale)}
                {item.firstApproverName ? ` · 1st: ${item.firstApproverName}` : ""}
              </div>
              {(item.status === "PENDING_REVIEW" || item.status === "APPROVED") && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                  <input
                    type="text"
                    placeholder={t("p29KybAdminNotePlaceholder")}
                    value={notes[item.id] ?? ""}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [item.id]: e.target.value }))}
                    style={{ flex: "1 1 200px", minWidth: 0 }}
                  />
                  {item.status === "PENDING_REVIEW" && (
                    <>
                      <button
                        type="button"
                        className="button button-small"
                        disabled={busyId === item.id || !item.canActorApprove}
                        onClick={() => void review(item.id, "APPROVE")}
                        data-testid={`admin-kyb-approve-${item.id}`}
                      >
                        {t("p29KybAdminApproveBtn")}
                      </button>
                      <button
                        type="button"
                        className="button button-secondary button-small"
                        disabled={busyId === item.id}
                        onClick={() => void review(item.id, "REJECT")}
                        data-testid={`admin-kyb-reject-${item.id}`}
                      >
                        {t("p29KybAdminRejectBtn")}
                      </button>
                    </>
                  )}
                  {item.status === "APPROVED" && (
                    <button
                      type="button"
                      className="button button-secondary button-small"
                      disabled={busyId === item.id}
                      onClick={() => void review(item.id, "REVOKE")}
                      data-testid={`admin-kyb-revoke-${item.id}`}
                    >
                      {t("p29KybAdminRevokeBtn")}
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

// ============================================================================
// 6. Sponsored Event Co-Hosts Manager (Mounted inside EventStudioScreen)
// ============================================================================

interface EventCoHostRow {
  id: string;
  creatorHandle: string | null;
  creatorDisplayName: string;
  role: string;
  status: string;
  note: string;
}

export function EventCoHostManagerPanel({ eventSlug }: { eventSlug: string }) {
  const { t, locale } = useLocale();
  const [items, setItems] = useState<EventCoHostRow[]>([]);
  const [handle, setHandle] = useState("");
  const [role, setRole] = useState<"CO_HOST" | "PROMOTER">("CO_HOST");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await api<{ items: EventCoHostRow[] }>(
        `/events/${encodeURIComponent(eventSlug)}/co-hosts`,
      );
      setItems(res.items);
    } catch {
      // ignore if viewer lacks access
    }
  }, [eventSlug]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void load();
    });
    return () => {
      active = false;
    };
  }, [load]);

  async function invite(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await api(`/events/${encodeURIComponent(eventSlug)}/co-hosts`, {
        creatorHandle: handle,
        role,
      });
      setHandle("");
      setMsg({ kind: "ok", text: t("p29CoHostInviteBtn") });
      await load();
    } catch (err) {
      const code = err instanceof ApiError ? err.code : "REQUEST_FAILED";
      setMsg({ kind: "error", text: errorMessage(code, locale) });
    } finally {
      setBusy(false);
    }
  }

  async function revoke(id: string) {
    setBusy(true);
    try {
      await api(
        `/events/${encodeURIComponent(eventSlug)}/co-hosts/${encodeURIComponent(id)}`,
        undefined,
        "DELETE",
      );
      await load();
    } catch (err) {
      const code = err instanceof ApiError ? err.code : "REQUEST_FAILED";
      setMsg({ kind: "error", text: errorMessage(code, locale) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      style={{
        marginTop: 12,
        padding: 12,
        borderRadius: 12,
        background: "rgba(12, 10, 8, 0.5)",
        border: "1px solid rgba(237, 189, 137, 0.16)",
      }}
      data-testid={`event-cohosts-manager-${eventSlug}`}
    >
      <div
        style={{
          fontWeight: 600,
          fontSize: "0.88rem",
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
        }}
      >
        <UserPlus size={15} aria-hidden="true" />
        <span>{t("p29CoHostTitle")}</span>
      </div>
      <p className="muted" style={{ margin: "4px 0 10px", fontSize: "0.8rem" }}>
        {t("p29CoHostSubtitle")}
      </p>

      {msg && <Notice message={msg.text} error={msg.kind === "error"} />}

      <form
        onSubmit={invite}
        style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}
      >
        <input
          type="text"
          required
          placeholder={t("p29CoHostHandlePlaceholder")}
          value={handle}
          onChange={(e) => setHandle(e.target.value)}
          style={{ flex: "1 1 150px", minWidth: 0 }}
          data-testid={`cohost-handle-input-${eventSlug}`}
        />
        <select
          value={role}
          onChange={(e) => setRole(e.target.value as "CO_HOST" | "PROMOTER")}
          data-testid={`cohost-role-select-${eventSlug}`}
        >
          <option value="CO_HOST">{t("p29CoHostRoleCoHost")}</option>
          <option value="PROMOTER">{t("p29CoHostRolePromoter")}</option>
        </select>
        <button
          type="submit"
          className="button button-small"
          disabled={busy}
          data-testid={`cohost-invite-btn-${eventSlug}`}
        >
          {t("p29CoHostInviteBtn")}
        </button>
      </form>

      {items.length > 0 && (
        <div style={{ display: "grid", gap: 6, marginTop: 10 }}>
          {items.map((c) => (
            <div
              key={c.id}
              style={{
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
                fontSize: "0.82rem",
              }}
            >
              <span>
                <strong>{c.creatorDisplayName}</strong> (@{c.creatorHandle}) · {c.role} ·{" "}
                <span className="badge">{c.status}</span>
              </span>
              {c.status !== "REVOKED" && (
                <button
                  type="button"
                  className="button button-secondary button-small"
                  disabled={busy}
                  onClick={() => void revoke(c.id)}
                >
                  {t("p29CoHostRevokeBtn")}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
