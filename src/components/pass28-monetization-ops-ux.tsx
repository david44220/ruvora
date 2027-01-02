"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  Award,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  Copy,
  Crown,
  Download,
  Eye,
  EyeOff,
  FileSignature,
  Flame,
  Heart,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Trash2,
  XCircle,
  Zap,
} from "lucide-react";
import { useLocale } from "@/i18n/provider";
import { errorMessage } from "@/i18n/errors";
import { api, ApiError, minorMoney } from "@/lib/api";
import type { SaasPlanCode, UgcPrecheckResult } from "@/lib/pass28";
import { WHITE_LABEL_THEMES, type BillingCycle, type WhiteLabelTheme } from "@/lib/pass29";
import { DEAL_AGREEMENT_TEMPLATES } from "@/lib/pass30";
import { Notice } from "./ui";
import {
  DealRoomV2StepperAndEscrow,
  type AgreementEscrowBrief,
} from "./pass29-monetization-escrow-ux";

// ============================================================================
// 1. Advertiser & Agency SaaS Plans + White-Label + Workspace Digest Schedule
// ============================================================================

interface WorkspaceSubscriptionView {
  ownerId: string;
  workspaceName: string;
  role: string;
  planCode: SaasPlanCode;
  billingCycle?: BillingCycle;
  monthlyFeeMinor: string;
  status: string;
  currentPeriodKey: string;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  brandLabel: string;
  brandAccentHex: string;
  whiteLabelTheme?: WhiteLabelTheme;
  hideRuvoraFooter?: boolean;
  lastLedgerTransactionId: string | null;
  quotas: {
    maxWorkspaceSeats: number;
    maxAlertRules: number;
    maxShortlists: number;
    whiteLabelEnabled: boolean;
  };
  usage: {
    seatsUsed: number;
    alertRulesUsed: number;
    shortlistsUsed: number;
  };
  advertiserAvailableMinor: string;
  workspaceWeeklyDigestEnabled: boolean;
  lastWorkspaceDigestSentAt: string | null;
  plansCatalog: {
    code: SaasPlanCode;
    monthlyFeeMinor: string;
    annualFeeMinor?: string;
    maxWorkspaceSeats: number;
    maxAlertRules: number;
    maxShortlists: number;
    whiteLabelEnabled: boolean;
  }[];
  development: boolean;
  isDemo: boolean;
}

export function WorkspaceSubscriptionCard({ workspaceId }: { workspaceId?: string }) {
  const { t, locale } = useLocale();
  const [sub, setSub] = useState<WorkspaceSubscriptionView | null>(null);
  const [selectedPlan, setSelectedPlan] = useState<SaasPlanCode>("FREE");
  const [billingCycle, setBillingCycle] = useState<BillingCycle>("MONTHLY");
  const [brandLabel, setBrandLabel] = useState("");
  const [brandAccentHex, setBrandAccentHex] = useState("#d4a259");
  const [whiteLabelTheme, setWhiteLabelTheme] = useState<WhiteLabelTheme>("obsidian_gold");
  const [hideRuvoraFooter, setHideRuvoraFooter] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ error?: boolean; text: string } | null>(null);

  const wsPath = workspaceId ? encodeURIComponent(workspaceId) : "self";

  useEffect(() => {
    let active = true;
    api<WorkspaceSubscriptionView>(`/workspaces/${wsPath}/subscription`)
      .then((res) => {
        if (!active) return;
        setSub(res);
        setSelectedPlan(res.planCode);
        setBillingCycle(res.billingCycle === "ANNUAL" ? "ANNUAL" : "MONTHLY");
        setBrandLabel(res.brandLabel || "");
        setBrandAccentHex(res.brandAccentHex || "#d4a259");
        setWhiteLabelTheme(res.whiteLabelTheme ?? "obsidian_gold");
        setHideRuvoraFooter(Boolean(res.hideRuvoraFooter));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [wsPath]);

  async function handleSavePlan(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const res = await api<WorkspaceSubscriptionView>(`/workspaces/${wsPath}/subscription`, {
        planCode: selectedPlan,
        billingCycle,
        brandLabel: selectedPlan === "AGENCY" ? brandLabel.trim() : "",
        brandAccentHex: selectedPlan === "AGENCY" ? brandAccentHex.trim() : "",
        whiteLabelTheme: selectedPlan === "AGENCY" ? whiteLabelTheme : "obsidian_gold",
        hideRuvoraFooter: selectedPlan === "AGENCY" ? hideRuvoraFooter : false,
      });
      setSub(res);
      setNotice({ text: t("p28SaasUpdatedMsg") });
    } catch (err) {
      setNotice({
        error: true,
        text: errorMessage(err instanceof ApiError ? err.code : "REQUEST_FAILED", locale),
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleWorkspaceDigest(nextEnabled: boolean) {
    const previous = Boolean(sub?.workspaceWeeklyDigestEnabled);
    setSub((prev) => (prev ? { ...prev, workspaceWeeklyDigestEnabled: nextEnabled } : prev));
    setBusy(true);
    setNotice(null);
    try {
      await api(`/workspaces/${wsPath}/digest-schedule`, { enabled: nextEnabled }, "PATCH");
      setNotice({ text: t("p28DigestSavedMsg") });
    } catch (err) {
      setSub((prev) => (prev ? { ...prev, workspaceWeeklyDigestEnabled: previous } : prev));
      setNotice({
        error: true,
        text: errorMessage(err instanceof ApiError ? err.code : "REQUEST_FAILED", locale),
      });
    } finally {
      setBusy(false);
    }
  }

  if (!sub) return null;

  const planLabel = (code: SaasPlanCode) =>
    code === "AGENCY"
      ? t("p28SaasPlanAgency")
      : code === "PRO"
        ? t("p28SaasPlanPro")
        : t("p28SaasPlanFree");

  return (
    <section
      className="panel admin-section"
      style={{ marginTop: 18 }}
      data-testid="p28-workspace-saas-card"
    >
      <div className="panel-header">
        <div>
          <h3 style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <Crown size={17} aria-hidden="true" />
            <span>{t("p28SaasTitle")}</span>
          </h3>
          <p className="panel-description">{t("p28SaasSubtitle")}</p>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
          <span className="pill-tag" data-testid="p28-saas-active-plan">
            {t("p28SaasActivePlan")}: {sub.planCode}
          </span>
          <span className="pill-tag">
            {t("p28SaasAvailableBalance")}: {minorMoney(sub.advertiserAvailableMinor, locale)}
          </span>
          <a
            href={`/api/workspaces/${wsPath}/subscription/invoice.pdf`}
            className="button button-ghost button-small"
            data-testid="p28-saas-invoice-pdf-link"
          >
            <Download size={13} aria-hidden="true" />
            <span>{t("p28SaasInvoiceBtn")}</span>
          </a>
        </div>
      </div>

      {sub.development && (
        <p className="field-hint" style={{ marginBottom: 10 }}>
          {t("p28SaasDevNotice")}
        </p>
      )}
      {notice && <Notice message={notice.text} error={notice.error} />}

      <form onSubmit={(e) => void handleSavePlan(e)}>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            marginBottom: 12,
          }}
        >
          <span className="field-hint">{t("p29AnnualCycleLabel")}</span>
          <div className="p29-seg-group" role="group" aria-label={t("p29AnnualCycleLabel")}>
            <button
              type="button"
              className={`p29-seg-btn ${billingCycle === "MONTHLY" ? "is-active" : ""}`}
              aria-pressed={billingCycle === "MONTHLY"}
              onClick={() => setBillingCycle("MONTHLY")}
              data-testid="p29-ws-cycle-monthly"
            >
              {t("p29PricingCycleMonthly")}
            </button>
            <button
              type="button"
              className={`p29-seg-btn ${billingCycle === "ANNUAL" ? "is-active" : ""}`}
              aria-pressed={billingCycle === "ANNUAL"}
              onClick={() => setBillingCycle("ANNUAL")}
              data-testid="p29-ws-cycle-annual"
            >
              {t("p29PricingCycleAnnual")}
            </button>
          </div>
        </div>

        <div className="p28-saas-grid">
          {sub.plansCatalog.map((plan) => (
            <button
              key={plan.code}
              type="button"
              className={`p28-plan-card ${selectedPlan === plan.code ? "is-selected" : ""}`}
              onClick={() => setSelectedPlan(plan.code)}
              aria-pressed={selectedPlan === plan.code}
              data-testid={`p28-plan-option-${plan.code}`}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <strong>{planLabel(plan.code)}</strong>
                {sub.planCode === plan.code && <span className="pill-tag">OK</span>}
              </div>
              <small className="field-hint" style={{ fontWeight: 600 }}>
                {billingCycle === "ANNUAL" && plan.annualFeeMinor
                  ? `${minorMoney(plan.annualFeeMinor, locale)} ${t("p29PricingPerYear")}`
                  : `${minorMoney(plan.monthlyFeeMinor, locale)} ${t("p29PricingPerMonth")}`}
              </small>
              <small className="field-hint">
                {t("p28SaasSeatsLabel")}: {plan.maxWorkspaceSeats} · {t("p28SaasAlertsLabel")}:{" "}
                {plan.maxAlertRules}
              </small>
              <small className="field-hint">
                {t("p28SaasShortlistsLabel")}: {plan.maxShortlists} · {t("p28SaasWhiteLabelLabel")}:{" "}
                {plan.whiteLabelEnabled ? t("p28SaasWhiteLabelOn") : t("p28SaasWhiteLabelOff")}
              </small>
            </button>
          ))}
        </div>

        {selectedPlan === "AGENCY" && (
          <div className="form-grid" style={{ marginTop: 14 }}>
            <label className="field">
              <span>{t("p28SaasBrandLabelInput")}</span>
              <input
                type="text"
                maxLength={60}
                value={brandLabel}
                onChange={(e) => setBrandLabel(e.target.value)}
                placeholder="Atelier Helios Agency"
                data-testid="p28-whitelabel-name-input"
              />
            </label>
            <label className="field">
              <span>{t("p28SaasBrandAccentInput")}</span>
              <input
                type="text"
                maxLength={7}
                value={brandAccentHex}
                onChange={(e) => setBrandAccentHex(e.target.value)}
                placeholder="#d4a259"
                data-testid="p28-whitelabel-accent-input"
              />
            </label>
            <label className="field">
              <span>{t("p29WhiteLabelThemeLabel")}</span>
              <select
                value={whiteLabelTheme}
                onChange={(e) => setWhiteLabelTheme(e.target.value as WhiteLabelTheme)}
                data-testid="p29-whitelabel-theme-select"
              >
                {WHITE_LABEL_THEMES.map((th) => (
                  <option key={th} value={th}>
                    {th === "ivory_gallery"
                      ? t("p29ThemeIvoryGallery")
                      : th === "nocturne_bronze"
                        ? t("p29ThemeNocturneBronze")
                        : t("p29ThemeObsidianGold")}
                  </option>
                ))}
              </select>
            </label>
            <label
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                cursor: "pointer",
                fontSize: 13,
                alignSelf: "end",
                paddingBottom: 8,
              }}
            >
              <input
                type="checkbox"
                checked={hideRuvoraFooter}
                onChange={(e) => setHideRuvoraFooter(e.target.checked)}
                data-testid="p29-whitelabel-hide-footer"
              />
              <span>{t("p29HideRuvoraFooterLabel")}</span>
            </label>
          </div>
        )}

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 10,
            alignItems: "center",
            marginTop: 14,
          }}
        >
          <button
            type="submit"
            className="button button-small"
            disabled={busy}
            data-testid="p28-saas-apply-btn"
          >
            <Crown size={14} aria-hidden="true" />
            <span>{t("p28SaasApplyBtn")}</span>
          </button>
          <span className="field-hint">
            {t("p28SaasPeriod")}: {sub.currentPeriodKey} · {t("p28SaasSeatsLabel")}:{" "}
            {sub.usage.seatsUsed}/{sub.quotas.maxWorkspaceSeats} · {t("p28SaasShortlistsLabel")}:{" "}
            {sub.usage.shortlistsUsed}/{sub.quotas.maxShortlists}
          </span>
        </div>
      </form>

      <div
        style={{
          marginTop: 16,
          paddingTop: 14,
          borderTop: "1px solid rgba(214, 175, 118, 0.14)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap",
        }}
        data-testid="p28-workspace-digest-schedule"
      >
        <label
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            cursor: "pointer",
            fontSize: 13,
          }}
        >
          <input
            type="checkbox"
            checked={sub.workspaceWeeklyDigestEnabled}
            disabled={busy}
            onChange={(e) => void handleToggleWorkspaceDigest(e.target.checked)}
            data-testid="p28-workspace-digest-checkbox"
          />
          <CalendarClock size={14} aria-hidden="true" />
          <span>{t("p28DigestWorkspaceLabel")}</span>
        </label>
      </div>
    </section>
  );
}

// ============================================================================
// 2. Featured Placement Boost & Priority Review Actions (Campaigns / Events)
// ============================================================================

export function FeaturedBoostAction({
  campaignId,
  workspaceId,
  onSuccess,
}: {
  campaignId: string;
  workspaceId?: string;
  onSuccess?: () => void;
}) {
  const { t, locale } = useLocale();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ error?: boolean; text: string } | null>(null);

  async function triggerBoost(durationDays: 7 | 14) {
    setBusy(true);
    setMsg(null);
    try {
      const qs = workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : "";
      await api(`/campaigns/${encodeURIComponent(campaignId)}/featured-boost${qs}`, {
        durationDays,
      });
      setMsg({ text: t("p28FeaturedSuccessMsg") });
      onSuccess?.();
    } catch (err) {
      setMsg({
        error: true,
        text: errorMessage(err instanceof ApiError ? err.code : "REQUEST_FAILED", locale),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", marginTop: 6 }}>
      <button
        type="button"
        className="button button-ghost button-small"
        disabled={busy}
        onClick={() => void triggerBoost(7)}
        data-testid={`p28-featured-boost-7d-${campaignId}`}
      >
        <Flame size={13} aria-hidden="true" />
        <span>{t("p28FeaturedBtn7d")}</span>
      </button>
      <button
        type="button"
        className="button button-ghost button-small"
        disabled={busy}
        onClick={() => void triggerBoost(14)}
        data-testid={`p28-featured-boost-14d-${campaignId}`}
      >
        <Sparkles size={13} aria-hidden="true" />
        <span>{t("p28FeaturedBtn14d")}</span>
      </button>
      {msg && (
        <span className="field-hint" style={{ color: msg.error ? "#f29b91" : "#9fe0b9" }}>
          {msg.text}
        </span>
      )}
    </div>
  );
}

export function PriorityReviewAction({
  targetKind,
  targetId,
  workspaceId,
  alreadyPrioritized,
  onSuccess,
}: {
  targetKind: "CAMPAIGN" | "EVENT";
  targetId: string;
  workspaceId?: string;
  alreadyPrioritized?: boolean;
  onSuccess?: () => void;
}) {
  const { t, locale } = useLocale();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(Boolean(alreadyPrioritized));
  const [errMsg, setErrMsg] = useState<string | null>(null);

  if (done) {
    return (
      <span className="p28-priority-badge" data-testid={`p28-priority-active-${targetId}`}>
        <Zap size={11} aria-hidden="true" />
        <span>{t("p28PriorityBadge")}</span>
      </span>
    );
  }

  async function handlePriority() {
    setBusy(true);
    setErrMsg(null);
    try {
      const qs = workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : "";
      const url =
        targetKind === "CAMPAIGN"
          ? `/campaigns/${encodeURIComponent(targetId)}/priority-review${qs}`
          : `/events/${encodeURIComponent(targetId)}/priority-review`;
      await api(url, {});
      setDone(true);
      onSuccess?.();
    } catch (err) {
      setErrMsg(errorMessage(err instanceof ApiError ? err.code : "REQUEST_FAILED", locale));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: "inline-flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
      <button
        type="button"
        className="button button-ghost button-small"
        disabled={busy}
        onClick={() => void handlePriority()}
        title={t("p28PriorityDisclaimer")}
        data-testid={`p28-priority-review-btn-${targetId}`}
      >
        <Zap size={13} aria-hidden="true" />
        <span>{t("p28PriorityBtn")}</span>
      </button>
      {errMsg && (
        <span className="field-hint" style={{ color: "#f29b91" }}>
          {errMsg}
        </span>
      )}
    </div>
  );
}

// ============================================================================
// 3. Creator Storefront & Direct Support Studio Panel (/app/creator)
// ============================================================================

interface CreatorStoreManagerData {
  maxProducts: number;
  platformFeeBps: number;
  totals: {
    salesCount: number;
    salesNetMinor: string;
    tipsCount: number;
    tipsNetMinor: string;
  };
  products: {
    id: string;
    slug: string;
    title: string;
    description: string;
    kind: string;
    priceMinor: string;
    deliveryUrl: string | null;
    active: boolean;
    salesCount: number;
  }[];
  salesOrders: {
    id: string;
    productTitle: string;
    buyerName: string;
    grossMinor: string;
    platformFeeMinor: string;
    creatorNetMinor: string;
    buyerNote: string;
    createdAt: string;
  }[];
  receivedTips: {
    id: string;
    supporterName: string;
    grossMinor: string;
    creatorNetMinor: string;
    message: string;
    isPublic: boolean;
    hiddenByCreator: boolean;
    createdAt: string;
  }[];
}

export function CreatorStoreManagerPanel() {
  const { t, locale } = useLocale();
  const [data, setData] = useState<CreatorStoreManagerData | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [kind, setKind] = useState<"DIGITAL_LINK" | "SERVICE_BRIEF">("DIGITAL_LINK");
  const [priceEur, setPriceEur] = useState("19");
  const [deliveryUrl, setDeliveryUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ error?: boolean; text: string } | null>(null);

  async function reload() {
    try {
      const res = await api<CreatorStoreManagerData>("/creator/store/products");
      setData(res);
    } catch {
      // non-blocking
    }
  }

  useEffect(() => {
    let active = true;
    api<CreatorStoreManagerData>("/creator/store/products")
      .then((res) => {
        if (active) setData(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const priceMinor = Math.round(Number(priceEur) * 100);
      await api("/creator/store/products", {
        title: title.trim(),
        description: description.trim(),
        kind,
        priceMinor,
        deliveryUrl: deliveryUrl.trim() || null,
      });
      setTitle("");
      setDescription("");
      setDeliveryUrl("");
      setNotice({ text: t("p28StoreCreateBtn") + " ✓" });
      await reload();
    } catch (err) {
      setNotice({
        error: true,
        text: errorMessage(err instanceof ApiError ? err.code : "REQUEST_FAILED", locale),
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(productId: string) {
    setBusy(true);
    setNotice(null);
    try {
      await api(`/creator/store/products/${encodeURIComponent(productId)}`, undefined, "DELETE");
      await reload();
    } catch (err) {
      setNotice({
        error: true,
        text: errorMessage(err instanceof ApiError ? err.code : "REQUEST_FAILED", locale),
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleModerateTip(tipId: string, hiddenByCreator: boolean) {
    setBusy(true);
    try {
      await api(
        `/creator/support/${encodeURIComponent(tipId)}/visibility`,
        { hiddenByCreator },
        "PATCH",
      );
      await reload();
    } finally {
      setBusy(false);
    }
  }

  if (!data) return null;

  return (
    <section
      className="panel admin-section"
      style={{ marginTop: 18 }}
      data-testid="p28-creator-store-manager"
    >
      <div className="panel-header">
        <div>
          <h3 style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <ShoppingBag size={17} aria-hidden="true" />
            <span>{t("p28StoreManagerTitle")}</span>
          </h3>
          <p className="panel-description">{t("p28StoreSubtitle")}</p>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <span className="pill-tag">
            {t("p28StoreSalesHeading")}: {data.totals.salesCount} (
            {minorMoney(data.totals.salesNetMinor, locale)})
          </span>
          <span className="pill-tag">
            {t("p28StoreTipsHeading")}: {data.totals.tipsCount} (
            {minorMoney(data.totals.tipsNetMinor, locale)})
          </span>
        </div>
      </div>

      {notice && <Notice message={notice.text} error={notice.error} />}

      <form className="form-grid" onSubmit={(e) => void handleCreate(e)} style={{ marginTop: 10 }}>
        <label className="field">
          <span>{t("p28StoreFieldTitle")}</span>
          <input
            type="text"
            minLength={2}
            maxLength={120}
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Pack LUTs Cinéma 2026"
            data-testid="p28-store-title-input"
          />
        </label>
        <label className="field">
          <span>{t("p28StoreFieldKind")}</span>
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as "DIGITAL_LINK" | "SERVICE_BRIEF")}
            data-testid="p28-store-kind-select"
          >
            <option value="DIGITAL_LINK">{t("p28StoreKindDigital")}</option>
            <option value="SERVICE_BRIEF">{t("p28StoreKindBrief")}</option>
          </select>
        </label>
        <label className="field">
          <span>{t("p28StoreFieldPriceEur")}</span>
          <input
            type="number"
            min={2}
            max={5000}
            step={1}
            required
            value={priceEur}
            onChange={(e) => setPriceEur(e.target.value)}
            data-testid="p28-store-price-input"
          />
        </label>
        <label className="field">
          <span>{t("p28StoreFieldDeliveryUrl")}</span>
          <input
            type="url"
            maxLength={400}
            value={deliveryUrl}
            onChange={(e) => setDeliveryUrl(e.target.value)}
            placeholder="https://example.com/creator-kit"
            data-testid="p28-store-url-input"
          />
        </label>
        <label className="field" style={{ gridColumn: "1 / -1" }}>
          <span>{t("p28StoreFieldDesc")}</span>
          <input
            type="text"
            maxLength={500}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Notion template, creative guidelines & rate card."
            data-testid="p28-store-desc-input"
          />
        </label>
        <div style={{ gridColumn: "1 / -1" }}>
          <button
            type="submit"
            className="button button-small"
            disabled={busy}
            data-testid="p28-store-create-btn"
          >
            <Plus size={14} aria-hidden="true" />
            <span>{t("p28StoreCreateBtn")}</span>
          </button>
        </div>
      </form>

      {data.products.length > 0 && (
        <div className="p28-store-list" style={{ marginTop: 14 }}>
          {data.products.map((p) => (
            <div
              key={p.id}
              className="p28-store-item"
              data-testid={`p28-managed-product-${p.slug}`}
            >
              <div className="p28-store-item-head">
                <div>
                  <strong>{p.title}</strong>{" "}
                  {!p.active && <span className="pill-tag">Archived</span>}
                  {p.description && <p className="field-hint">{p.description}</p>}
                </div>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <span className="p28-price-pill">{minorMoney(p.priceMinor, locale)}</span>
                  <button
                    type="button"
                    className="button button-ghost button-small"
                    disabled={busy}
                    onClick={() => void handleDelete(p.id)}
                    aria-label={t("p28StoreDeleteBtn")}
                  >
                    <Trash2 size={13} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {data.receivedTips.length > 0 && (
        <div style={{ marginTop: 16 }}>
          <h4 style={{ display: "inline-flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
            <Heart size={14} aria-hidden="true" />
            <span>{t("p28StoreTipsHeading")}</span>
          </h4>
          <div className="p28-store-list">
            {data.receivedTips.slice(0, 8).map((tip) => (
              <div key={tip.id} className="p28-store-item">
                <div className="p28-store-item-head">
                  <div>
                    <strong>{tip.supporterName}</strong> ·{" "}
                    <span className="field-hint">
                      {t("p28StoreNetLabel")}: {minorMoney(tip.creatorNetMinor, locale)}
                    </span>
                    {tip.message && <p className="field-hint">{tip.message}</p>}
                  </div>
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <button
                      type="button"
                      className="button button-ghost button-small"
                      disabled={busy}
                      onClick={() => void handleModerateTip(tip.id, !tip.hiddenByCreator)}
                      data-testid={`p28-tip-moderate-${tip.id}`}
                    >
                      {tip.hiddenByCreator ? <Eye size={13} /> : <EyeOff size={13} />}
                      <span>
                        {tip.hiddenByCreator ? t("p28SupportUnhideBtn") : t("p28SupportHideBtn")}
                      </span>
                    </button>
                    <a
                      href={`/api/support/tips/${encodeURIComponent(tip.id)}/receipt.json`}
                      className="button button-ghost button-small"
                    >
                      <Download size={13} />
                    </a>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

// ============================================================================
// 4. Deal Room Signed Collaboration Agreement Panel (Inside Brand Inquiry CRM)
// ============================================================================

interface AgreementView {
  id: string;
  inquiryId: string;
  title: string;
  deliverablesSummary: string;
  compensationLabel: string;
  timelineLabel: string;
  usageRightsLabel: string;
  status: string;
  termsHashSha256: string;
  creatorSignedAt: string | null;
  brandSignerName: string;
  brandSignerEmailMask: string;
  brandSignedAt: string | null;
  escrow?: AgreementEscrowBrief | null;
}

export function DealRoomAgreementPanel({
  inquiryId,
  brandName,
}: {
  inquiryId: string;
  brandName: string;
}) {
  const { t, locale } = useLocale();
  const [open, setOpen] = useState(false);
  const [agreement, setAgreement] = useState<AgreementView | null>(null);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    DEAL_AGREEMENT_TEMPLATES[0]?.id ?? "",
  );
  const [title, setTitle] = useState(`Collaboration — ${brandName}`);
  const [deliverablesSummary, setDeliverablesSummary] = useState("");
  const [compensationLabel, setCompensationLabel] = useState("");
  const [timelineLabel, setTimelineLabel] = useState("");
  const [usageRightsLabel, setUsageRightsLabel] = useState(
    "Organic social & owned channels — 90 days",
  );
  const [brandToken, setBrandToken] = useState<string | null>(null);
  const [signerName, setSignerName] = useState("");
  const [signerEmail, setSignerEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ error?: boolean; text: string } | null>(null);

  function applyAgreementTemplate() {
    const tpl = DEAL_AGREEMENT_TEMPLATES.find((x) => x.id === selectedTemplateId);
    if (!tpl) return;
    const isFr = locale === "fr";
    setTitle(`${isFr ? tpl.titleFr : tpl.titleEn} — ${brandName}`);
    setDeliverablesSummary(isFr ? tpl.deliverablesFr : tpl.deliverablesEn);
    setCompensationLabel(isFr ? tpl.compensationFr : tpl.compensationEn);
    setTimelineLabel(isFr ? tpl.timelineFr : tpl.timelineEn);
    setUsageRightsLabel(isFr ? tpl.usageRightsFr : tpl.usageRightsEn);
    setNotice({ text: t("dealTemplateApplied") });
  }

  async function loadAgreement() {
    try {
      const res = await api<{ agreement: AgreementView | null }>(
        `/creator/inquiries/${encodeURIComponent(inquiryId)}/agreement`,
      );
      if (res.agreement) {
        setAgreement(res.agreement);
        setTitle(res.agreement.title);
        setDeliverablesSummary(res.agreement.deliverablesSummary);
        setCompensationLabel(res.agreement.compensationLabel);
        setTimelineLabel(res.agreement.timelineLabel);
        setUsageRightsLabel(res.agreement.usageRightsLabel);
      }
    } catch {
      // non-blocking
    }
  }

  useEffect(() => {
    if (!open) return;
    let active = true;
    api<{ agreement: AgreementView | null }>(
      `/creator/inquiries/${encodeURIComponent(inquiryId)}/agreement`,
    )
      .then((res) => {
        if (!active || !res.agreement) return;
        setAgreement(res.agreement);
        setTitle(res.agreement.title);
        setDeliverablesSummary(res.agreement.deliverablesSummary);
        setCompensationLabel(res.agreement.compensationLabel);
        setTimelineLabel(res.agreement.timelineLabel);
        setUsageRightsLabel(res.agreement.usageRightsLabel);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, inquiryId]);

  async function handleSaveDraft(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      await api(`/creator/inquiries/${encodeURIComponent(inquiryId)}/agreement`, {
        title: title.trim(),
        deliverablesSummary: deliverablesSummary.trim(),
        compensationLabel: compensationLabel.trim(),
        timelineLabel: timelineLabel.trim(),
        usageRightsLabel: usageRightsLabel.trim(),
      });
      await loadAgreement();
      setNotice({ text: t("p28DealRoomSaveBtn") + " ✓" });
    } catch (err) {
      setNotice({
        error: true,
        text: errorMessage(err instanceof ApiError ? err.code : "REQUEST_FAILED", locale),
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleCreatorSign() {
    setBusy(true);
    setNotice(null);
    try {
      const res = await api<{ brandCounterSignToken: string }>(
        `/creator/inquiries/${encodeURIComponent(inquiryId)}/agreement/sign`,
        {},
      );
      setBrandToken(res.brandCounterSignToken);
      await loadAgreement();
    } catch (err) {
      setNotice({
        error: true,
        text: errorMessage(err instanceof ApiError ? err.code : "REQUEST_FAILED", locale),
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleBrandSign(e: FormEvent) {
    e.preventDefault();
    if (!brandToken) return;
    setBusy(true);
    setNotice(null);
    try {
      await api("/public/agreements/sign", {
        token: brandToken,
        signerName: signerName.trim(),
        signerEmail: signerEmail.trim(),
        confirmTerms: true,
      });
      setBrandToken(null);
      await loadAgreement();
      setNotice({ text: t("p28DealRoomStatusExecuted") + " ✓" });
    } catch (err) {
      setNotice({
        error: true,
        text: errorMessage(err instanceof ApiError ? err.code : "REQUEST_FAILED", locale),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ marginTop: 10 }}>
      <button
        type="button"
        className="button button-ghost button-small"
        onClick={() => setOpen((v) => !v)}
        data-testid={`p28-dealroom-toggle-${inquiryId}`}
      >
        <FileSignature size={13} aria-hidden="true" />
        <span>{t("p28DealRoomTitle")}</span>
      </button>

      {open && (
        <div className="p28-dealroom-box" data-testid={`p28-dealroom-panel-${inquiryId}`}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 8,
              flexWrap: "wrap",
            }}
          >
            <strong>{t("p28DealRoomTitle")}</strong>
            {agreement && (
              <span className="pill-tag" data-testid={`p28-dealroom-status-${inquiryId}`}>
                {agreement.status === "EXECUTED"
                  ? t("p28DealRoomStatusExecuted")
                  : agreement.status === "CREATOR_SIGNED"
                    ? t("p28DealRoomStatusCreatorSigned")
                    : t("p28DealRoomStatusDraft")}
              </span>
            )}
          </div>

          {notice && <Notice message={notice.text} error={notice.error} />}

          {agreement?.status !== "EXECUTED" && (
            <>
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: 8,
                  alignItems: "flex-end",
                  marginBottom: 10,
                }}
                data-testid="p30-deal-template-bar"
              >
                <label className="field" style={{ flex: "1 1 220px" }}>
                  <span>{t("dealTemplateLabel")}</span>
                  <select
                    value={selectedTemplateId}
                    onChange={(e) => setSelectedTemplateId(e.target.value)}
                    data-testid="p30-deal-template-select"
                  >
                    {DEAL_AGREEMENT_TEMPLATES.map((tpl) => (
                      <option key={tpl.id} value={tpl.id}>
                        {locale === "fr" ? tpl.labelFr : tpl.labelEn}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  className="button button-secondary button-small"
                  onClick={applyAgreementTemplate}
                  data-testid="p30-deal-template-apply"
                >
                  {t("dealTemplateApplyBtn")}
                </button>
              </div>
              <form onSubmit={(e) => void handleSaveDraft(e)} className="form-grid">
                <label className="field">
                  <span>{t("p28DealRoomFieldTitle")}</span>
                  <input
                    type="text"
                    minLength={3}
                    maxLength={140}
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    data-testid="p28-dealroom-title-input"
                  />
                </label>
                <label className="field">
                  <span>{t("p28DealRoomFieldComp")}</span>
                  <input
                    type="text"
                    minLength={2}
                    maxLength={120}
                    required
                    value={compensationLabel}
                    onChange={(e) => setCompensationLabel(e.target.value)}
                    placeholder="€1,200 fixed + campaign RU"
                    data-testid="p28-dealroom-comp-input"
                  />
                </label>
                <label className="field">
                  <span>{t("p28DealRoomFieldTimeline")}</span>
                  <input
                    type="text"
                    minLength={2}
                    maxLength={120}
                    required
                    value={timelineLabel}
                    onChange={(e) => setTimelineLabel(e.target.value)}
                    placeholder="14 days from brief approval"
                    data-testid="p28-dealroom-timeline-input"
                  />
                </label>
                <label className="field">
                  <span>{t("p28DealRoomFieldRights")}</span>
                  <input
                    type="text"
                    minLength={3}
                    maxLength={240}
                    required
                    value={usageRightsLabel}
                    onChange={(e) => setUsageRightsLabel(e.target.value)}
                  />
                </label>
                <label className="field" style={{ gridColumn: "1 / -1" }}>
                  <span>{t("p28DealRoomFieldDeliverables")}</span>
                  <textarea
                    rows={2}
                    minLength={10}
                    maxLength={1500}
                    required
                    value={deliverablesSummary}
                    onChange={(e) => setDeliverablesSummary(e.target.value)}
                    placeholder="2 vertical Reels + 3 Stories with tracked /go/ link & #publicité disclosure."
                    data-testid="p28-dealroom-deliverables-input"
                  />
                </label>
                <div style={{ gridColumn: "1 / -1", display: "flex", flexWrap: "wrap", gap: 8 }}>
                  <button
                    type="submit"
                    className="button button-small"
                    disabled={busy}
                    data-testid="p28-dealroom-save-btn"
                  >
                    {t("p28DealRoomSaveBtn")}
                  </button>
                  {agreement && (
                    <button
                      type="button"
                      className="button button-ghost button-small"
                      disabled={busy}
                      onClick={() => void handleCreatorSign()}
                      data-testid="p28-dealroom-creator-sign-btn"
                    >
                      <Award size={13} aria-hidden="true" />
                      <span>{t("p28DealRoomSignBtn")}</span>
                    </button>
                  )}
                </div>
              </form>
            </>
          )}

          {brandToken && (
            <div className="p28-store-item" data-testid="p28-dealroom-token-box">
              <p className="field-hint" style={{ margin: 0 }}>
                {t("p28DealRoomTokenBanner")}
              </p>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <code style={{ fontSize: 11, wordBreak: "break-all" }}>{brandToken}</code>
                <button
                  type="button"
                  className="button button-ghost button-small"
                  onClick={() => void navigator.clipboard?.writeText(brandToken)}
                >
                  <Copy size={12} aria-hidden="true" />
                </button>
              </div>
              <form
                onSubmit={(e) => void handleBrandSign(e)}
                className="form-grid"
                style={{ marginTop: 8 }}
              >
                <label className="field">
                  <span>{t("p28DealRoomBrandSignerName")}</span>
                  <input
                    type="text"
                    required
                    value={signerName}
                    onChange={(e) => setSignerName(e.target.value)}
                    data-testid="p28-dealroom-brand-name"
                  />
                </label>
                <label className="field">
                  <span>{t("p28DealRoomBrandSignerEmail")}</span>
                  <input
                    type="email"
                    required
                    value={signerEmail}
                    onChange={(e) => setSignerEmail(e.target.value)}
                    data-testid="p28-dealroom-brand-email"
                  />
                </label>
                <div style={{ gridColumn: "1 / -1" }}>
                  <button
                    type="submit"
                    className="button button-small"
                    disabled={busy}
                    data-testid="p28-dealroom-brand-sign-btn"
                  >
                    {t("p28DealRoomBrandSubmitBtn")}
                  </button>
                </div>
              </form>
            </div>
          )}

          {agreement && (
            <>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                <a
                  href={`/api/creator/inquiries/${encodeURIComponent(inquiryId)}/agreement.pdf`}
                  className="button button-ghost button-small"
                  data-testid="p28-dealroom-pdf-link"
                >
                  <Download size={13} aria-hidden="true" />
                  <span>{t("p28DealRoomPdfBtn")}</span>
                </a>
                <a
                  href={`/api/creator/inquiries/${encodeURIComponent(inquiryId)}/agreement.json`}
                  className="button button-ghost button-small"
                  data-testid="p28-dealroom-json-link"
                >
                  <ShieldCheck size={13} aria-hidden="true" />
                  <span>{t("p28DealRoomJsonBtn")}</span>
                </a>
                {agreement.brandSignerName && (
                  <span className="field-hint">
                    {agreement.brandSignerName} ({agreement.brandSignerEmailMask})
                  </span>
                )}
              </div>
              <DealRoomV2StepperAndEscrow
                agreementId={agreement.id}
                agreementStatus={agreement.status}
                escrow={agreement.escrow}
                onUpdated={() => void loadAgreement()}
              />
            </>
          )}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 5. Automated UGC Deliverable Proof Pre-Check Widget (0 DB Writes, Zero-SSRF)
// ============================================================================

export function UgcPrecheckWidget() {
  const { t, locale } = useLocale();
  const [url, setUrl] = useState("");
  const [captionText, setCaptionText] = useState("");
  const [expectedPromoCode, setExpectedPromoCode] = useState("");
  const [result, setResult] = useState<UgcPrecheckResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  async function handleCheck(e: FormEvent) {
    e.preventDefault();
    if (!url.trim()) return;
    setBusy(true);
    setErrorText(null);
    try {
      const res = await api<UgcPrecheckResult>("/deliverables/precheck", {
        url: url.trim(),
        captionText: captionText.trim(),
        expectedPromoCode: expectedPromoCode.trim(),
      });
      setResult(res);
    } catch (err) {
      setErrorText(errorMessage(err instanceof ApiError ? err.code : "REQUEST_FAILED", locale));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="panel admin-section"
      style={{ marginTop: 18 }}
      data-testid="p28-ugc-precheck-widget"
    >
      <div className="panel-header">
        <div>
          <h3 style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <ShieldCheck size={17} aria-hidden="true" />
            <span>{t("p28UgcPrecheckTitle")}</span>
          </h3>
          <p className="panel-description">{t("p28UgcPrecheckSubtitle")}</p>
        </div>
        {result && (
          <span
            className="pill-tag"
            style={{
              borderColor: result.valid ? "rgba(114, 196, 148, 0.5)" : "rgba(230, 112, 98, 0.5)",
            }}
            data-testid="p28-ugc-precheck-score"
          >
            {t("p28UgcPrecheckScoreLabel")}: {result.score}/100 ·{" "}
            {result.valid ? t("p28UgcPrecheckPassBadge") : t("p28UgcPrecheckFailBadge")}
          </span>
        )}
      </div>

      {errorText && <Notice message={errorText} error />}

      <form className="form-grid" onSubmit={(e) => void handleCheck(e)}>
        <label className="field">
          <span>URL</span>
          <input
            type="text"
            required
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder={t("p28UgcPrecheckUrlPlaceholder")}
            data-testid="p28-ugc-precheck-url"
          />
        </label>
        <label className="field">
          <span>{t("p28UgcPrecheckPromoPlaceholder")}</span>
          <input
            type="text"
            maxLength={40}
            value={expectedPromoCode}
            onChange={(e) => setExpectedPromoCode(e.target.value)}
            placeholder="MIRA20"
            data-testid="p28-ugc-precheck-promo"
          />
        </label>
        <label className="field" style={{ gridColumn: "1 / -1" }}>
          <span>{t("p28UgcPrecheckCaptionPlaceholder")}</span>
          <input
            type="text"
            maxLength={1500}
            value={captionText}
            onChange={(e) => setCaptionText(e.target.value)}
            placeholder="#publicité Code MIRA20"
            data-testid="p28-ugc-precheck-caption"
          />
        </label>
        <div style={{ gridColumn: "1 / -1" }}>
          <button
            type="submit"
            className="button button-small"
            disabled={busy}
            data-testid="p28-ugc-precheck-submit"
          >
            <ShieldCheck size={14} aria-hidden="true" />
            <span>{t("p28UgcPrecheckBtn")}</span>
          </button>
        </div>
      </form>

      {result && (
        <div className="p28-precheck-checks" data-testid="p28-ugc-precheck-results">
          {result.checks.map((c) => (
            <div key={c.code} className={`p28-precheck-row ${c.passed ? "is-pass" : "is-fail"}`}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                {c.passed ? (
                  <CheckCircle2 size={14} color="#7bc09a" aria-hidden="true" />
                ) : (
                  <XCircle size={14} color="#e67062" aria-hidden="true" />
                )}
                <strong>{c.code}</strong>
              </span>
              <span className="field-hint">{c.detail}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

// ============================================================================
// 6. Admin Revenue & Margin P&L Console by Ledger Origin (/admin?tab=economy)
// ============================================================================

interface AdminRevenuePnlResponse {
  summary: {
    totalPlatformRevenueMinor: string;
    distributionPoolMinor: string;
    totalEntriesCount: number;
    origins: {
      kind: string;
      txCount: number;
      amountMinor: string;
      shareBps: number;
    }[];
  };
  canonicalPayloadSha256: string;
  ed25519KeyId: string;
}

export function AdminRevenuePnlPanel() {
  const { t, locale } = useLocale();
  const [data, setData] = useState<AdminRevenuePnlResponse | null>(null);

  useEffect(() => {
    let active = true;
    api<AdminRevenuePnlResponse>("/admin/economy/revenue-pnl")
      .then((res) => {
        if (active) setData(res);
      })
      .catch(() => {
        // Admin MFA may be required outside dev
      });
    return () => {
      active = false;
    };
  }, []);

  if (!data) return null;

  return (
    <section
      className="panel admin-section"
      style={{ marginTop: 18 }}
      data-testid="p28-admin-revenue-pnl"
      id="admin-revenue-pnl"
    >
      <div className="panel-header">
        <div>
          <h3 style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <BarChart3 size={17} aria-hidden="true" />
            <span>{t("p28PnlTitle")}</span>
          </h3>
          <p className="panel-description">{t("p28PnlSubtitle")}</p>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <a
            href="/api/admin/economy/revenue-pnl?format=signed"
            className="button button-ghost button-small"
            download="ruvora-revenue-pnl.json"
            data-testid="p28-pnl-download-json"
          >
            <ShieldCheck size={13} aria-hidden="true" />
            <span>{t("p28PnlDownloadJson")}</span>
          </a>
          <a
            href="/api/admin/economy/revenue-pnl?format=csv"
            className="button button-ghost button-small"
            download="ruvora-revenue-pnl.csv"
            data-testid="p28-pnl-download-csv"
          >
            <Download size={13} aria-hidden="true" />
            <span>{t("p28PnlDownloadCsv")}</span>
          </a>
          <a
            href="/api/admin/economy/revenue-pnl?format=svg"
            className="button button-ghost button-small"
            download="ruvora-revenue-pnl.svg"
            data-testid="p29-pnl-download-svg"
          >
            <BarChart3 size={13} aria-hidden="true" />
            <span>{t("p29PnlExportSvgBtn")}</span>
          </a>
        </div>
      </div>

      <div className="p28-pnl-grid">
        <div className="stat-card system-money">
          <span className="stat-label">{t("p28PnlTotalRevenue")}</span>
          <strong className="stat-value">
            {minorMoney(data.summary.totalPlatformRevenueMinor, locale)}
          </strong>
        </div>
        <div className="stat-card system-ru">
          <span className="stat-label">{t("p28PnlDistPool")}</span>
          <strong className="stat-value">
            {minorMoney(data.summary.distributionPoolMinor, locale)}
          </strong>
        </div>
        <div className="stat-card">
          <span className="stat-label">{t("p28PnlEntriesCount")}</span>
          <strong className="stat-value">{data.summary.totalEntriesCount}</strong>
        </div>
      </div>

      <div className="p28-pnl-table-wrap">
        <table className="p28-pnl-table">
          <thead>
            <tr>
              <th>{t("p28PnlColOrigin")}</th>
              <th>{t("p28PnlColTx")}</th>
              <th>{t("p28PnlColAmount")}</th>
              <th>{t("p28PnlColShare")}</th>
            </tr>
          </thead>
          <tbody>
            {data.summary.origins.map((row) => {
              const label =
                row.kind === "CREATOR_MEMBERSHIP_FEE"
                  ? t("pnlOriginCREATOR_MEMBERSHIP_FEE")
                  : row.kind === "UGC_USAGE_LICENSE_FEE"
                    ? t("pnlOriginUGC_USAGE_LICENSE_FEE")
                    : null;
              return (
                <tr key={row.kind}>
                  <td data-label={t("p28PnlColOrigin")}>
                    <code>{row.kind}</code>
                    {label && (
                      <div className="field-hint" style={{ marginTop: 2 }}>
                        {label}
                      </div>
                    )}
                  </td>
                  <td data-label={t("p28PnlColTx")}>{row.txCount}</td>
                  <td data-label={t("p28PnlColAmount")}>{minorMoney(row.amountMinor, locale)}</td>
                  <td data-label={t("p28PnlColShare")}>{(row.shareBps / 100).toFixed(2)}%</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// ============================================================================
// 7. Personal Automated Weekly Brief Digest Opt-In Card (/app/settings)
// ============================================================================

export function PersonalDigestScheduleCard() {
  const { t, locale } = useLocale();
  const [enabled, setEnabled] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ error?: boolean; text: string } | null>(null);

  useEffect(() => {
    api<{ enabled: boolean }>("/settings/digest-schedule")
      .then((res) => {
        setEnabled(res.enabled);
        setLoaded(true);
      })
      .catch(() => {});
  }, []);

  async function handleToggle(next: boolean) {
    const previous = enabled;
    setEnabled(next);
    setBusy(true);
    setNotice(null);
    try {
      const res = await api<{ enabled: boolean }>(
        "/settings/digest-schedule",
        { enabled: next },
        "PATCH",
      );
      setEnabled(res.enabled);
      setNotice({ text: t("p28DigestSavedMsg") });
    } catch (err) {
      setEnabled(previous);
      setNotice({
        error: true,
        text: errorMessage(err instanceof ApiError ? err.code : "REQUEST_FAILED", locale),
      });
    } finally {
      setBusy(false);
    }
  }

  if (!loaded) return null;

  return (
    <section
      className="panel admin-section"
      style={{ marginTop: 18 }}
      data-testid="p28-personal-digest-card"
    >
      <div className="panel-header">
        <h3 style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          <CalendarClock size={17} aria-hidden="true" />
          <span>{t("p28DigestScheduleTitle")}</span>
        </h3>
      </div>
      {notice && <Notice message={notice.text} error={notice.error} />}
      <label
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 10,
          cursor: "pointer",
          fontSize: 13,
          marginTop: 6,
        }}
      >
        <input
          type="checkbox"
          checked={enabled}
          disabled={busy}
          onChange={(e) => void handleToggle(e.target.checked)}
          data-testid="p28-personal-digest-checkbox"
        />
        <span>{t("p28DigestPersonalLabel")}</span>
      </label>
    </section>
  );
}
