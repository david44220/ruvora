"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Heart,
  Layers,
  Maximize2,
  Minimize2,
  ShoppingBag,
  Sparkles,
  Tag,
} from "lucide-react";
import { useLocale } from "@/i18n/provider";
import { errorMessage } from "@/i18n/errors";
import { api, ApiError, minorMoney } from "@/lib/api";
import {
  CANONICAL_PUBLIC_STAGE_ARTWORKS,
  CREATOR_TIP_PRESETS_MINOR,
  GLASS_FROST_OPTIONS,
  GLASS_FROST_STORAGE_KEY,
  normalizeGlassFrost,
  normalizeWorkspaceLens,
  WORKSPACE_LENS_STORAGE_KEY,
  type CommercePaymentSource,
  type GlassFrostIntensity,
  type WorkspaceLens,
} from "@/lib/pass28";
import { Notice } from "./ui";
import { CreatorProBadge } from "./pass29-pricing-and-public-ux";
import {
  CreatorBundlesPublicCard,
  type PublicStoreBundleItem,
} from "./pass30-glass-drawers-dock-depth";

// ============================================================================
// 1. Workspace Role Lens Store (Client Ergonomic Filter — Never Alters RBAC)
// ============================================================================

const LENS_EVENT = "ruvora-workspace-lens-change";

function subscribeWorkspaceLens(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => onStoreChange();
  window.addEventListener("storage", handler);
  window.addEventListener(LENS_EVENT, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(LENS_EVENT, handler);
  };
}

function getWorkspaceLensSnapshot(): WorkspaceLens {
  if (typeof window === "undefined") return "all";
  try {
    return normalizeWorkspaceLens(window.localStorage.getItem(WORKSPACE_LENS_STORAGE_KEY));
  } catch {
    return "all";
  }
}

function getWorkspaceLensServerSnapshot(): WorkspaceLens {
  return "all";
}

export function setWorkspaceLensStore(next: WorkspaceLens): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(WORKSPACE_LENS_STORAGE_KEY, next);
    document.documentElement.setAttribute("data-workspace-lens", next);
    window.dispatchEvent(new Event(LENS_EVENT));
  } catch {
    // ignore storage errors
  }
}

export function useWorkspaceLens(): WorkspaceLens {
  const lens = useSyncExternalStore(
    subscribeWorkspaceLens,
    getWorkspaceLensSnapshot,
    getWorkspaceLensServerSnapshot,
  );
  useEffect(() => {
    document.documentElement.setAttribute("data-workspace-lens", lens);
  }, [lens]);
  return lens;
}

export function WorkspaceLensSelector({ roles }: { roles: string[] }) {
  const { t } = useLocale();
  const lens = useWorkspaceLens();

  const available: { key: WorkspaceLens; label: string }[] = [
    { key: "all", label: t("p28LensAll") },
  ];
  if (roles.includes("CREATOR")) available.push({ key: "creator", label: t("p28LensCreator") });
  if (roles.includes("ADVERTISER")) {
    available.push({ key: "advertiser", label: t("p28LensAdvertiser") });
  }
  if (roles.includes("ADMIN")) available.push({ key: "admin", label: t("p28LensAdmin") });

  // Only show the role filter bar when the user actually holds at least 2 distinct role lenses.
  if (available.length < 3) return null;

  return (
    <div
      className="p28-lens-bar"
      role="group"
      aria-label={t("p28LensLabel")}
      data-testid="workspace-lens-selector"
    >
      {available.map((opt) => (
        <button
          key={opt.key}
          type="button"
          className={`p28-lens-pill ${lens === opt.key ? "is-active" : ""}`}
          aria-pressed={lens === opt.key}
          onClick={() => setWorkspaceLensStore(opt.key)}
          data-testid={`workspace-lens-${opt.key}`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

// ============================================================================
// 2. Smoked-Glass Frost Intensity Store (html[data-frost])
// ============================================================================

const FROST_EVENT = "ruvora-glass-frost-change";

function subscribeGlassFrost(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => onStoreChange();
  window.addEventListener("storage", handler);
  window.addEventListener(FROST_EVENT, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(FROST_EVENT, handler);
  };
}

function getGlassFrostSnapshot(): GlassFrostIntensity {
  if (typeof window === "undefined") return "signature";
  try {
    return normalizeGlassFrost(window.localStorage.getItem(GLASS_FROST_STORAGE_KEY));
  } catch {
    return "signature";
  }
}

function getGlassFrostServerSnapshot(): GlassFrostIntensity {
  return "signature";
}

export function setGlassFrostStore(next: GlassFrostIntensity): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(GLASS_FROST_STORAGE_KEY, next);
    document.documentElement.setAttribute("data-frost", next);
    window.dispatchEvent(new Event(FROST_EVENT));
  } catch {
    // ignore storage errors
  }
}

export function useGlassFrost(): GlassFrostIntensity {
  const frost = useSyncExternalStore(
    subscribeGlassFrost,
    getGlassFrostSnapshot,
    getGlassFrostServerSnapshot,
  );
  useEffect(() => {
    document.documentElement.setAttribute("data-frost", frost);
  }, [frost]);
  return frost;
}

export function GlassFrostSelector() {
  const { t } = useLocale();
  const frost = useGlassFrost();

  const labels: Record<GlassFrostIntensity, string> = {
    light: t("p28FrostLight"),
    signature: t("p28FrostSignature"),
    dense: t("p28FrostDense"),
  };

  return (
    <div style={{ marginTop: 8 }} data-testid="p28-frost-selector">
      <p
        className="p27-display-section-title"
        style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
      >
        <Layers size={11} aria-hidden="true" />
        <span>{t("p28FrostTitle")}</span>
      </p>
      <div className="p28-frost-group" role="group" aria-label={t("p28FrostTitle")}>
        {GLASS_FROST_OPTIONS.map((opt) => (
          <button
            key={opt}
            type="button"
            className={`p27-ambience-pill ${frost === opt ? "is-active" : ""}`}
            aria-pressed={frost === opt}
            onClick={() => setGlassFrostStore(opt)}
            data-testid={`p28-frost-${opt}`}
          >
            {labels[opt]}
          </button>
        ))}
      </div>
    </div>
  );
}

// ============================================================================
// 3. Public Canonical Ambient Stage (Strictly Canonical WebP Assets Only)
// ============================================================================

export function PublicAmbientStage({
  variant = "heroBg",
}: {
  variant?: keyof typeof CANONICAL_PUBLIC_STAGE_ARTWORKS;
}) {
  useGlassFrost();
  const src = CANONICAL_PUBLIC_STAGE_ARTWORKS[variant];
  return (
    <div
      className="p28-public-stage no-print"
      aria-hidden="true"
      data-testid="public-ambient-stage"
      data-variant={variant}
    >
      <Image
        src={src}
        alt=""
        width={1280}
        height={720}
        priority={false}
        className="p28-public-stage-img"
      />
      <div className="p28-public-stage-veil" />
    </div>
  );
}

// ============================================================================
// 4. Full-Screen Client Presentation Mode ("Pitch Mode" on Media Kit & Reports)
// ============================================================================

export function PitchModeToggle() {
  const { t } = useLocale();
  const [active, setActive] = useState(false);

  useEffect(() => {
    document.documentElement.setAttribute("data-pitch-mode", active ? "true" : "false");
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setActive(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, [active]);

  useEffect(() => {
    return () => {
      document.documentElement.removeAttribute("data-pitch-mode");
    };
  }, []);

  return (
    <button
      type="button"
      className={`p28-pitch-toggle-btn no-print ${active ? "p28-pitch-exit-floating" : ""}`}
      aria-pressed={active}
      onClick={() => setActive((v) => !v)}
      data-testid="pitch-mode-toggle"
    >
      {active ? (
        <Minimize2 size={14} aria-hidden="true" />
      ) : (
        <Maximize2 size={14} aria-hidden="true" />
      )}
      <span>{active ? t("p28PitchExit") : t("p28PitchEnter")}</span>
    </button>
  );
}

// ============================================================================
// 5. Public Profile /@handle "Bento Luxe" V3 (Storefront + Direct Support)
// ============================================================================

interface PublicStoreProduct {
  id: string;
  slug: string;
  title: string;
  description: string;
  kind: string;
  priceMinor: string;
  currency: string;
  salesCount: number;
  viewerOrderId: string | null;
  deliveryUrl: string | null;
}

interface PublicSupportTip {
  id: string;
  supporterName: string;
  supporterHandle: string | null;
  grossMinor: string;
  message: string;
  createdAt: string;
}

interface PublicStoreResponse {
  creatorHandle: string;
  creatorDisplayName: string;
  creatorPro?: boolean;
  hasActivePromoCodes?: boolean;
  viewerAuthenticated?: boolean;
  viewerIsCreator?: boolean;
  platformFeeBps: number;
  demoFundingAvailable: boolean;
  development: boolean;
  products: PublicStoreProduct[];
  bundles?: PublicStoreBundleItem[];
  support: {
    totalTipsCount: number;
    totalGrossMinor: string;
    recentPublicTips: PublicSupportTip[];
  };
}

interface PromoPreviewState {
  productId: string;
  code: string;
  discountMinor: string;
  finalMinor: string;
}

export function CreatorBentoStoreAndSupport({
  handle,
  isAuthenticated: propAuth,
  isOwnProfile: propOwn,
}: {
  handle: string;
  isAuthenticated?: boolean;
  isOwnProfile?: boolean;
}) {
  const { t, locale } = useLocale();
  const [data, setData] = useState<PublicStoreResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [buyerNote, setBuyerNote] = useState("");
  const [promoCode, setPromoCode] = useState("");
  const [promoPreview, setPromoPreview] = useState<PromoPreviewState | null>(null);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [tipAmountMinor, setTipAmountMinor] = useState<number>(500);
  const [tipMessage, setTipMessage] = useState("");
  const [tipPublic, setTipPublic] = useState(true);
  const [lastOrderReceiptUrl, setLastOrderReceiptUrl] = useState<string | null>(null);
  const [lastTipReceiptUrl, setLastTipReceiptUrl] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ error?: boolean; text: string } | null>(null);

  const isAuthenticated = propAuth ?? Boolean(data?.viewerAuthenticated);
  const isOwnProfile = propOwn ?? Boolean(data?.viewerIsCreator);

  async function reload() {
    try {
      const res = await api<PublicStoreResponse>(
        `/public/profiles/${encodeURIComponent(handle)}/store`,
      );
      setData(res);
    } catch {
      // non-blocking
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    api<PublicStoreResponse>(`/public/profiles/${encodeURIComponent(handle)}/store`)
      .then((res) => {
        if (active) setData(res);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [handle]);

  async function handleValidatePromo(productId?: string) {
    const clean = promoCode.trim().toUpperCase();
    setPromoError(null);
    if (!clean) {
      setPromoPreview(null);
      return;
    }
    const targetProductId = productId ?? data?.products[0]?.id;
    if (!targetProductId) return;
    try {
      const res = await api<{
        valid: boolean;
        reason?: string;
        code?: string;
        discountMinor?: string;
        finalGrossMinor?: string;
      }>(
        `/public/profiles/${encodeURIComponent(handle)}/store/validate-promo?code=${encodeURIComponent(clean)}&productId=${encodeURIComponent(targetProductId)}`,
      );
      if (!res.valid || !res.code || !res.discountMinor || !res.finalGrossMinor) {
        setPromoPreview(null);
        setPromoError(errorMessage(res.reason || "PROMO_CODE_INVALID", locale));
        return;
      }
      setPromoPreview({
        productId: targetProductId,
        code: res.code,
        discountMinor: res.discountMinor,
        finalMinor: res.finalGrossMinor,
      });
    } catch (err) {
      setPromoPreview(null);
      setPromoError(errorMessage(err instanceof ApiError ? err.code : "REQUEST_FAILED", locale));
    }
  }

  async function handleBuy(productId: string, paymentSource: CommercePaymentSource) {
    setBusyId(productId);
    setNotice(null);
    try {
      const feePct = data ? Math.round(data.platformFeeBps / 100) : 5;
      const res = await api<{ id: string; receiptUrl: string; deliveryUrl: string | null }>(
        `/store/products/${encodeURIComponent(productId)}/purchase`,
        {
          paymentSource,
          buyerNote: buyerNote.trim(),
          promoCode: promoCode.trim() ? promoCode.trim().toUpperCase() : undefined,
        },
      );
      setBuyerNote("");
      setPromoCode("");
      setPromoPreview(null);
      setPromoError(null);
      setLastOrderReceiptUrl(res.receiptUrl);
      setNotice({ text: `${t("p28StorePurchasedBadge")} · ${100 - feePct}/${feePct} EUR · 0 RU` });
      await reload();
    } catch (err) {
      setNotice({
        error: true,
        text: errorMessage(err instanceof ApiError ? err.code : "REQUEST_FAILED", locale),
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleSendTip(e: FormEvent, paymentSource: CommercePaymentSource) {
    e.preventDefault();
    setBusyId("tip");
    setNotice(null);
    try {
      const res = await api<{ id: string; receiptUrl: string }>(
        `/public/profiles/${encodeURIComponent(handle)}/support`,
        {
          grossMinor: tipAmountMinor,
          paymentSource,
          message: tipMessage.trim(),
          isPublic: tipPublic,
        },
      );
      setTipMessage("");
      setLastTipReceiptUrl(res.receiptUrl);
      setNotice({ text: t("p28SupportSuccessMsg") });
      await reload();
    } catch (err) {
      setNotice({
        error: true,
        text: errorMessage(err instanceof ApiError ? err.code : "REQUEST_FAILED", locale),
      });
    } finally {
      setBusyId(null);
    }
  }

  if (loading || !data) return null;

  return (
    <section className="p28-bento-grid" data-testid="p28-profile-bento-commerce">
      {/* Bento Card 1: Creator Digital Storefront */}
      <div
        id="creator-storefront"
        className="p28-bento-card"
        data-testid="p28-public-storefront-card"
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            flexWrap: "wrap",
          }}
        >
          <h3 style={{ display: "inline-flex", alignItems: "center", gap: 8, margin: 0 }}>
            <ShoppingBag size={16} aria-hidden="true" />
            <span>{t("p28StoreTitle")}</span>
            {data.creatorPro && <CreatorProBadge />}
          </h3>
          <span className="pill-tag">{data.products.length}</span>
        </div>
        <p className="field-hint" style={{ marginTop: 6 }}>
          {t("p28StoreSubtitle")}
        </p>

        {notice && <Notice message={notice.text} error={notice.error} />}

        {data.products.length === 0 ? (
          <p className="field-hint" style={{ marginTop: 12 }}>
            {t("p28StoreEmpty")}
          </p>
        ) : (
          <div className="p28-store-list">
            {isAuthenticated && !isOwnProfile && (
              <div style={{ display: "grid", gap: 8 }}>
                <input
                  type="text"
                  maxLength={280}
                  value={buyerNote}
                  onChange={(e) => setBuyerNote(e.target.value)}
                  placeholder={t("p28StoreNotePlaceholder")}
                  className="input"
                  aria-label={t("p28StoreNotePlaceholder")}
                  data-testid="p28-store-buyer-note"
                />
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  <input
                    type="text"
                    maxLength={24}
                    value={promoCode}
                    onChange={(e) => {
                      setPromoCode(e.target.value.toUpperCase());
                      setPromoPreview(null);
                      setPromoError(null);
                    }}
                    placeholder={t("p29StorePromoInputPlaceholder")}
                    className="input"
                    style={{ flex: "1 1 160px", minWidth: 0, textTransform: "uppercase" }}
                    aria-label={t("p29StorePromoInputPlaceholder")}
                    data-testid="p29-store-promo-input"
                  />
                  <button
                    type="button"
                    className="button button-ghost button-small"
                    disabled={!promoCode.trim()}
                    onClick={() => void handleValidatePromo()}
                    data-testid="p29-store-promo-apply-btn"
                  >
                    <Tag size={13} aria-hidden="true" />
                    <span>OK</span>
                  </button>
                </div>
                {promoPreview && (
                  <p
                    className="field-hint"
                    style={{ margin: 0, color: "#9fe0b9" }}
                    data-testid="p29-store-promo-preview"
                  >
                    {t("p29StorePromoAppliedPrefix")} <strong>{promoPreview.code}</strong> (−
                    {minorMoney(promoPreview.discountMinor, locale)} →{" "}
                    {minorMoney(promoPreview.finalMinor, locale)})
                  </p>
                )}
                {promoError && (
                  <p className="field-hint" style={{ margin: 0, color: "#f29b91" }}>
                    {promoError}
                  </p>
                )}
              </div>
            )}
            {data.products.map((item) => (
              <article
                key={item.id}
                className="p28-store-item"
                data-testid={`p28-store-item-${item.slug}`}
              >
                <div className="p28-store-item-head">
                  <div>
                    <strong>{item.title}</strong>
                    {item.description && (
                      <p className="field-hint" style={{ marginTop: 3 }}>
                        {item.description}
                      </p>
                    )}
                  </div>
                  <span className="p28-price-pill">
                    {promoPreview && promoPreview.productId === item.id
                      ? minorMoney(promoPreview.finalMinor, locale)
                      : minorMoney(item.priceMinor, locale)}
                  </span>
                </div>

                {item.viewerOrderId ? (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                    <span
                      className="pill-tag"
                      style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
                    >
                      <CheckCircle2 size={12} aria-hidden="true" /> {t("p28StorePurchasedBadge")}
                    </span>
                    {item.deliveryUrl && (
                      <a
                        href={item.deliveryUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="button button-small"
                        data-testid="p28-store-delivery-link"
                      >
                        <ExternalLink size={13} aria-hidden="true" />
                        <span>{t("p28StoreOpenDeliveryBtn")}</span>
                      </a>
                    )}
                    <a
                      href={`/api/store/orders/${encodeURIComponent(item.viewerOrderId)}/receipt.json`}
                      className="button button-ghost button-small"
                      data-testid="p28-store-receipt-link"
                    >
                      <Download size={13} aria-hidden="true" />
                      <span>{t("p28StoreReceiptBtn")}</span>
                    </a>
                  </div>
                ) : isAuthenticated && !isOwnProfile ? (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                    <button
                      type="button"
                      className="button button-small"
                      disabled={busyId !== null}
                      onClick={() => void handleBuy(item.id, "USER_WALLET")}
                      data-testid={`p28-buy-wallet-${item.slug}`}
                    >
                      {t("p28StoreBuyWalletBtn")}
                    </button>
                    {data.demoFundingAvailable && (
                      <button
                        type="button"
                        className="button button-ghost button-small"
                        disabled={busyId !== null}
                        onClick={() => void handleBuy(item.id, "SIMULATED_CLEARING")}
                        data-testid={`p28-buy-demo-${item.slug}`}
                      >
                        <Sparkles size={13} aria-hidden="true" />
                        <span>{t("p28StoreBuyDemoBtn")}</span>
                      </button>
                    )}
                  </div>
                ) : !isAuthenticated ? (
                  <Link
                    href={`/login?returnTo=/@${encodeURIComponent(handle)}`}
                    className="button button-ghost button-small"
                  >
                    {t("p28StoreSignInToBuy")}
                  </Link>
                ) : null}
              </article>
            ))}
          </div>
        )}
        {data.bundles && data.bundles.length > 0 && (
          <CreatorBundlesPublicCard
            bundles={data.bundles}
            viewerAuthenticated={isAuthenticated}
            viewerIsCreator={isOwnProfile}
            paymentSource={data.demoFundingAvailable ? "SIMULATED_CLEARING" : "USER_WALLET"}
            promoCode={promoCode}
            onPurchased={reload}
          />
        )}
        {lastOrderReceiptUrl && (
          <div style={{ marginTop: 10 }}>
            <a href={lastOrderReceiptUrl} className="button button-ghost button-small">
              <Download size={13} aria-hidden="true" />
              <span>{t("p28StoreReceiptBtn")}</span>
            </a>
          </div>
        )}
      </div>

      {/* Bento Card 2: Direct Creator Support / Tips */}
      <div id="creator-support" className="p28-bento-card" data-testid="p28-public-support-card">
        <div
          style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}
        >
          <h3 style={{ display: "inline-flex", alignItems: "center", gap: 8, margin: 0 }}>
            <Heart size={16} aria-hidden="true" />
            <span>{t("p28SupportTitle")}</span>
          </h3>
          <span className="pill-tag">{data.support.totalTipsCount}</span>
        </div>
        <p className="field-hint" style={{ marginTop: 6 }}>
          {t("p28SupportSubtitle")}
        </p>

        {isAuthenticated && !isOwnProfile ? (
          <form onSubmit={(e) => void handleSendTip(e, "USER_WALLET")} style={{ marginTop: 10 }}>
            <div className="p28-tip-presets" role="group" aria-label={t("p28SupportTitle")}>
              {CREATOR_TIP_PRESETS_MINOR.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  className={`p28-tip-preset ${tipAmountMinor === amt ? "is-active" : ""}`}
                  aria-pressed={tipAmountMinor === amt}
                  onClick={() => setTipAmountMinor(amt)}
                  data-testid={`p28-tip-preset-${amt}`}
                >
                  {minorMoney(String(amt), locale)}
                </button>
              ))}
            </div>
            <textarea
              rows={2}
              maxLength={240}
              value={tipMessage}
              onChange={(e) => setTipMessage(e.target.value)}
              placeholder={t("p28SupportMessagePlaceholder")}
              className="input"
              style={{ marginTop: 10, width: "100%" }}
              data-testid="p28-tip-message-input"
            />
            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                marginTop: 8,
                fontSize: 12,
                cursor: "pointer",
              }}
            >
              <input
                type="checkbox"
                checked={tipPublic}
                onChange={(e) => setTipPublic(e.target.checked)}
              />
              <span>{t("p28SupportPublicLabel")}</span>
            </label>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
              <button
                type="submit"
                className="button button-small"
                disabled={busyId !== null}
                data-testid="p28-tip-send-wallet"
              >
                {t("p28SupportSendWalletBtn")}
              </button>
              {data.demoFundingAvailable && (
                <button
                  type="button"
                  className="button button-ghost button-small"
                  disabled={busyId !== null}
                  onClick={(e) => void handleSendTip(e, "SIMULATED_CLEARING")}
                  data-testid="p28-tip-send-demo"
                >
                  <Sparkles size={13} aria-hidden="true" />
                  <span>{t("p28SupportSendDemoBtn")}</span>
                </button>
              )}
            </div>
          </form>
        ) : !isAuthenticated ? (
          <div style={{ marginTop: 10 }}>
            <Link
              href={`/login?returnTo=/@${encodeURIComponent(handle)}`}
              className="button button-ghost button-small"
            >
              {t("p28StoreSignInToBuy")}
            </Link>
          </div>
        ) : null}

        {lastTipReceiptUrl && (
          <div style={{ marginTop: 10 }}>
            <a
              href={lastTipReceiptUrl}
              className="button button-ghost button-small"
              data-testid="p28-tip-receipt-link"
            >
              <Download size={13} aria-hidden="true" />
              <span>{t("p28StoreReceiptBtn")}</span>
            </a>
          </div>
        )}

        <div style={{ marginTop: 14 }}>
          <p className="field-hint" style={{ fontWeight: 600 }}>
            {t("p28SupportRecentTitle")}
          </p>
          {data.support.recentPublicTips.length === 0 ? (
            <p className="field-hint" style={{ marginTop: 6 }}>
              {t("p28SupportEmpty")}
            </p>
          ) : (
            <div className="p28-store-list">
              {data.support.recentPublicTips.slice(0, 5).map((tip) => (
                <div key={tip.id} className="p28-store-item" data-testid="p28-public-tip-item">
                  <div className="p28-store-item-head">
                    <strong>
                      {tip.supporterName}
                      {tip.supporterHandle ? ` (@${tip.supporterHandle})` : ""}
                    </strong>
                    <span className="p28-price-pill">{minorMoney(tip.grossMinor, locale)}</span>
                  </div>
                  {tip.message && (
                    <p className="field-hint" style={{ margin: 0 }}>
                      {tip.message}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
