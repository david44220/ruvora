"use client";

import { useEffect, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import {
  Calendar,
  CheckCircle2,
  Crown,
  Download,
  ExternalLink,
  Eye,
  KeyRound,
  Layers,
  Lock,
  Package,
  Sparkles,
  X,
} from "lucide-react";
import { useLocale } from "@/i18n/provider";
import { errorMessage } from "@/i18n/errors";
import { api, ApiError, minorMoney } from "@/lib/api";
import type { CommercePaymentSource } from "@/lib/pass28";
import {
  AMBIENT_DEPTH_OPTIONS,
  AMBIENT_DEPTH_STORAGE_KEY,
  normalizeAmbientDepth,
  type AmbientDepth,
} from "@/lib/pass30";
import { Notice } from "./ui";

// ============================================================================
// 1. Reusable Slide-Over Obsidian Glass Drawer (Reclaims ~45% vertical space)
// ============================================================================

export function SlideOverGlassDrawer({
  open,
  onClose,
  title,
  subtitle,
  testId,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  testId?: string;
  children: ReactNode;
}) {
  const { t } = useLocale();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="p30-drawer-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        className="p30-drawer-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-testid={testId ?? "p30-slideover-drawer"}
      >
        <div className="p30-drawer-head">
          <div>
            <h3>{title}</h3>
            {subtitle && (
              <p className="field-hint" style={{ marginTop: 4 }}>
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            className="p30-drawer-close"
            onClick={onClose}
            aria-label={t("drawerCloseLabel")}
            data-testid={testId ? `${testId}-close` : "p30-slideover-drawer-close"}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <div>{children}</div>
      </aside>
    </div>
  );
}

// ============================================================================
// 2. Ambient Depth Control (subtle | cinema | gallery) + Alt+G Background Peek
// ============================================================================

const DEPTH_EVENT = "ruvora-ambient-depth-change";
const BG_PEEK_EVENT = "ruvora-bg-peek-change";
let bgPeekActiveMem = false;

function subscribeAmbientDepth(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => onStoreChange();
  window.addEventListener("storage", handler);
  window.addEventListener(DEPTH_EVENT, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(DEPTH_EVENT, handler);
  };
}

function getAmbientDepthSnapshot(): AmbientDepth {
  if (typeof window === "undefined") return "cinema";
  try {
    return normalizeAmbientDepth(window.localStorage.getItem(AMBIENT_DEPTH_STORAGE_KEY));
  } catch {
    return "cinema";
  }
}

export function setAmbientDepthStore(next: AmbientDepth): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(AMBIENT_DEPTH_STORAGE_KEY, next);
    document.documentElement.setAttribute("data-ambient-depth", next);
    window.dispatchEvent(new Event(DEPTH_EVENT));
  } catch {
    // ignore storage errors
  }
}

export function useAmbientDepth(): AmbientDepth {
  const depth = useSyncExternalStore(
    subscribeAmbientDepth,
    getAmbientDepthSnapshot,
    () => "cinema" as AmbientDepth,
  );
  useEffect(() => {
    document.documentElement.setAttribute("data-ambient-depth", depth);
  }, [depth]);
  return depth;
}

function subscribeBgPeek(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => onStoreChange();
  window.addEventListener(BG_PEEK_EVENT, handler);
  return () => window.removeEventListener(BG_PEEK_EVENT, handler);
}

export function toggleBgPeekStore(force?: boolean): void {
  if (typeof window === "undefined") return;
  bgPeekActiveMem = typeof force === "boolean" ? force : !bgPeekActiveMem;
  document.documentElement.setAttribute("data-bg-peek", bgPeekActiveMem ? "true" : "false");
  window.dispatchEvent(new Event(BG_PEEK_EVENT));
}

export function useBgPeek(): boolean {
  return useSyncExternalStore(
    subscribeBgPeek,
    () => bgPeekActiveMem,
    () => false,
  );
}

export function AmbientDepthSelector() {
  const { t } = useLocale();
  const depth = useAmbientDepth();
  const peeking = useBgPeek();

  const labels: Record<AmbientDepth, string> = {
    subtle: t("ambientDepthSubtle"),
    cinema: t("ambientDepthCinema"),
    gallery: t("ambientDepthGallery"),
  };

  return (
    <div style={{ marginTop: 8 }} data-testid="p30-ambient-depth-selector">
      <p
        className="p27-display-section-title"
        style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
      >
        <Layers size={11} aria-hidden="true" />
        <span>{t("ambientDepthTitle")}</span>
      </p>
      <div className="p28-frost-group" role="group" aria-label={t("ambientDepthTitle")}>
        {AMBIENT_DEPTH_OPTIONS.map((opt) => (
          <button
            key={opt}
            type="button"
            className={`p27-ambience-pill ${depth === opt ? "is-active" : ""}`}
            aria-pressed={depth === opt}
            onClick={() => setAmbientDepthStore(opt)}
            data-testid={`p30-depth-${opt}`}
          >
            {labels[opt]}
          </button>
        ))}
      </div>
      <button
        type="button"
        className="p27-display-toggle-row"
        style={{ marginTop: 8 }}
        aria-pressed={peeking}
        onClick={() => toggleBgPeekStore()}
        data-testid="p30-bg-peek-toggle"
      >
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <Eye size={12} aria-hidden="true" />
          <strong>{t("ambientBgPeekBtn")}</strong>
        </span>
        <span className={`p27-display-pill-state ${peeking ? "is-on" : ""}`}>
          {peeking ? "ON" : "Alt+G"}
        </span>
      </button>
    </div>
  );
}

/**
 * Global Alt+G shortcut listener + floating exit pill for pure canonical artwork preview.
 */
export function BackgroundPeekGlobalHandler() {
  const { t } = useLocale();
  useAmbientDepth();
  const peeking = useBgPeek();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === "g") {
        e.preventDefault();
        toggleBgPeekStore();
      } else if (e.key === "Escape" && bgPeekActiveMem) {
        toggleBgPeekStore(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!peeking) return null;

  return (
    <button
      type="button"
      className="p30-bg-peek-banner"
      onClick={() => toggleBgPeekStore(false)}
      data-testid="p30-bg-peek-exit-btn"
    >
      <Sparkles size={14} aria-hidden="true" />
      <span>{t("ambientBgPeekExit")}</span>
    </button>
  );
}

// ============================================================================
// 3. Floating Contextual Dock (/@handle & /pricing)
// ============================================================================

export function FloatingContextualDock({
  items,
  testId = "p30-floating-dock",
}: {
  items: { id: string; href: string; label: string }[];
  testId?: string;
}) {
  if (items.length === 0) return null;
  return (
    <nav className="p30-floating-dock no-print" aria-label="Quick sections" data-testid={testId}>
      {items.map((item) => (
        <a key={item.id} href={item.href} data-testid={`${testId}-${item.id}`}>
          {item.label}
        </a>
      ))}
    </nav>
  );
}

// ============================================================================
// 4. Public /@handle Bento Cards: Private Club, Storefront Bundles, Booking Slots
// ============================================================================

interface PublicClubData {
  creatorHandle: string | null;
  creatorDisplayName: string;
  creatorPro: boolean;
  platformFeeBps: number;
  viewerAuthenticated: boolean;
  viewerIsCreator: boolean;
  demoFundingAvailable: boolean;
  tiers: {
    id: string;
    name: string;
    description: string;
    monthlyPriceMinor: string;
    perks: string[];
    activeMembersCount: number;
    viewerSubscriptionId: string | null;
    viewerSubscribed: boolean;
    exclusiveResourceUrl: string | null;
    receiptUrl: string | null;
  }[];
}

export function CreatorClubPublicCard({ handle }: { handle: string }) {
  const { t, locale } = useLocale();
  const [data, setData] = useState<PublicClubData | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [paymentSource, setPaymentSource] = useState<CommercePaymentSource>("USER_WALLET");
  const [notice, setNotice] = useState<{ error?: boolean; text: string } | null>(null);

  async function reload() {
    try {
      const res = await api<PublicClubData>(`/public/profiles/${encodeURIComponent(handle)}/club`);
      setData(res);
    } catch {
      // non-blocking
    }
  }

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void reload();
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handle]);

  if (!data || data.tiers.length === 0) return null;

  async function joinTier(tierId: string) {
    setBusyId(tierId);
    setNotice(null);
    try {
      await api(`/club/tiers/${encodeURIComponent(tierId)}/subscribe`, { paymentSource });
      setNotice({ text: t("clubPublicJoinedToast") });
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

  async function cancelSub(subId: string) {
    setBusyId(subId);
    setNotice(null);
    try {
      await api(`/club/subscriptions/${encodeURIComponent(subId)}/cancel`, {});
      setNotice({ text: t("clubPublicCanceled") });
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

  return (
    <section
      id="creator-private-club"
      className="panel"
      style={{ marginTop: 18 }}
      data-testid="public-creator-club-section"
    >
      <div className="panel-header">
        <div>
          <span className="p30-slot-pill">
            <Crown size={12} aria-hidden="true" />
            <span>{t("clubPublicEyebrow")}</span>
          </span>
          <h3 style={{ marginTop: 6 }}>{t("clubPublicTitle")}</h3>
          <p className="field-hint">{t("clubPublicSub")}</p>
        </div>
        {data.demoFundingAvailable && data.viewerAuthenticated && !data.viewerIsCreator && (
          <select
            value={paymentSource}
            onChange={(e) => setPaymentSource(e.target.value as CommercePaymentSource)}
            aria-label="Payment source"
            style={{ width: "auto", fontSize: "0.8rem" }}
          >
            <option value="USER_WALLET">Wallet EUR</option>
            <option value="SIMULATED_CLEARING">Demo Clearing (Dev)</option>
          </select>
        )}
      </div>

      {notice && <Notice message={notice.text} error={notice.error} />}

      <div className="p30-card-grid" style={{ marginTop: 12 }}>
        {data.tiers.map((tier) => (
          <article
            key={tier.id}
            className={`p30-item-card ${tier.viewerSubscribed ? "p30-item-card--highlight" : ""}`}
            data-testid={`public-club-tier-${tier.id}`}
          >
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
              <strong>{tier.name}</strong>
              <span className="badge">
                {minorMoney(tier.monthlyPriceMinor, locale)} {t("clubPublicPerMonth")}
              </span>
            </div>
            {tier.description && <p className="field-hint">{tier.description}</p>}
            <ul className="p30-perk-list">
              {tier.perks.map((perk, idx) => (
                <li key={idx}>{perk}</li>
              ))}
            </ul>
            <div style={{ marginTop: "auto", paddingTop: 8, display: "grid", gap: 8 }}>
              {tier.exclusiveResourceUrl && (
                <a
                  href={tier.exclusiveResourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="button button-small"
                  data-testid={`public-club-resource-${tier.id}`}
                >
                  <ExternalLink size={13} aria-hidden="true" />
                  <span>{t("clubPublicUnlockedLink")}</span>
                </a>
              )}
              {tier.viewerSubscribed && tier.viewerSubscriptionId ? (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                  <span className="tag tag-verified">
                    <CheckCircle2 size={12} aria-hidden="true" /> {t("clubPublicSubscribed")}
                  </span>
                  {tier.receiptUrl && (
                    <a href={tier.receiptUrl} className="button button-ghost button-small" download>
                      <Download size={12} aria-hidden="true" />
                      <span>{t("clubPublicReceiptBtn")}</span>
                    </a>
                  )}
                  <button
                    type="button"
                    className="button button-secondary button-small"
                    disabled={busyId === tier.viewerSubscriptionId}
                    onClick={() => void cancelSub(tier.viewerSubscriptionId!)}
                  >
                    {t("clubPublicCancelBtn")}
                  </button>
                </div>
              ) : !data.viewerIsCreator ? (
                data.viewerAuthenticated ? (
                  <button
                    type="button"
                    className="button button-small"
                    disabled={busyId === tier.id}
                    onClick={() => void joinTier(tier.id)}
                    data-testid={`public-club-join-${tier.id}`}
                  >
                    {t("clubPublicSubscribeBtn")} {minorMoney(tier.monthlyPriceMinor, locale)}
                  </button>
                ) : (
                  <p className="field-hint">{t("clubPublicLoginHint")}</p>
                )
              ) : null}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

export interface PublicStoreBundleItem {
  id: string;
  slug: string;
  title: string;
  description: string;
  discountPct: number;
  individualTotalMinor: string;
  bundlePriceMinor: string;
  salesCount: number;
  viewerOrderId: string | null;
  items: {
    id: string;
    title: string;
    priceMinor: string;
    deliveryUrl: string | null;
  }[];
}

export function CreatorBundlesPublicCard({
  bundles,
  viewerAuthenticated,
  viewerIsCreator,
  paymentSource,
  promoCode,
  onPurchased,
}: {
  bundles: PublicStoreBundleItem[];
  viewerAuthenticated: boolean;
  viewerIsCreator: boolean;
  paymentSource: CommercePaymentSource;
  promoCode: string;
  onPurchased: () => Promise<void>;
}) {
  const { t, locale } = useLocale();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ error?: boolean; text: string } | null>(null);

  if (!bundles || bundles.length === 0) return null;

  async function buyBundle(bundleId: string) {
    setBusyId(bundleId);
    setNotice(null);
    try {
      await api(`/store/bundles/${encodeURIComponent(bundleId)}/purchase`, {
        paymentSource,
        promoCode: promoCode.trim(),
      });
      setNotice({ text: t("bundlePurchased") });
      await onPurchased();
    } catch (err) {
      setNotice({
        error: true,
        text: errorMessage(err instanceof ApiError ? err.code : "REQUEST_FAILED", locale),
      });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div style={{ marginTop: 16 }} data-testid="public-store-bundles-section">
      <h4 style={{ margin: "0 0 10px", display: "inline-flex", alignItems: "center", gap: 6 }}>
        <Package size={15} aria-hidden="true" />
        <span>{t("bundlePublicTitle")}</span>
      </h4>
      {notice && <Notice message={notice.text} error={notice.error} />}
      <div className="p30-card-grid">
        {bundles.map((b) => (
          <article
            key={b.id}
            className="p30-item-card p30-item-card--highlight"
            data-testid={`public-store-bundle-${b.id}`}
          >
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
              <strong>{b.title}</strong>
              <span className="p30-slot-pill">-{b.discountPct}%</span>
            </div>
            {b.description && <p className="field-hint">{b.description}</p>}
            <p className="field-hint">
              {b.items.length} {t("bundleIncludesCount")}: {b.items.map((i) => i.title).join(" + ")}
            </p>
            <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
              <strong>{minorMoney(b.bundlePriceMinor, locale)}</strong>
              <span
                className="muted"
                style={{ textDecoration: "line-through", fontSize: "0.82rem" }}
              >
                {minorMoney(b.individualTotalMinor, locale)}
              </span>
            </div>
            {b.viewerOrderId ? (
              <div style={{ display: "grid", gap: 6 }}>
                {b.items
                  .filter((i) => i.deliveryUrl)
                  .map((i) => (
                    <a
                      key={i.id}
                      href={i.deliveryUrl!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="button button-secondary button-small"
                    >
                      <ExternalLink size={12} aria-hidden="true" />
                      <span>{i.title}</span>
                    </a>
                  ))}
              </div>
            ) : !viewerIsCreator && viewerAuthenticated ? (
              <button
                type="button"
                className="button button-small"
                disabled={busyId === b.id}
                onClick={() => void buyBundle(b.id)}
                data-testid={`public-bundle-buy-${b.id}`}
              >
                {t("bundleBuyBtn")} · {minorMoney(b.bundlePriceMinor, locale)}
              </button>
            ) : null}
          </article>
        ))}
      </div>
    </div>
  );
}

interface PublicBookingSlot {
  id: string;
  monthKey: string;
  slotLabel: string;
  formatTitle: string;
  indicativeMinor: string;
  status: string;
}

export function CreatorBookingCalendarPublicCard({ handle }: { handle: string }) {
  const { t, locale } = useLocale();
  const [slots, setSlots] = useState<PublicBookingSlot[]>([]);
  const [activeSlot, setActiveSlot] = useState<PublicBookingSlot | null>(null);
  const [senderName, setSenderName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [senderEmail, setSenderEmail] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ error?: boolean; text: string } | null>(null);

  async function reload() {
    try {
      const res = await api<{ slots: PublicBookingSlot[] }>(
        `/public/profiles/${encodeURIComponent(handle)}/booking-slots`,
      );
      setSlots(res.slots ?? []);
    } catch {
      // non-blocking
    }
  }

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void reload();
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handle]);

  if (slots.length === 0) return null;

  async function submitSlotRequest(e: FormEvent) {
    e.preventDefault();
    if (!activeSlot) return;
    setBusy(true);
    setNotice(null);
    try {
      await api(
        `/public/profiles/${encodeURIComponent(handle)}/booking-slots/${encodeURIComponent(activeSlot.id)}/request`,
        {
          senderName: senderName.trim(),
          companyName: companyName.trim(),
          senderEmail: senderEmail.trim(),
          message: message.trim(),
        },
      );
      setNotice({ text: t("bookingPublicRequested") });
      setActiveSlot(null);
      setSenderName("");
      setCompanyName("");
      setSenderEmail("");
      setMessage("");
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

  return (
    <section
      id="creator-booking-calendar"
      className="panel"
      style={{ marginTop: 18 }}
      data-testid="public-booking-calendar-section"
    >
      <div className="panel-header">
        <div>
          <span className="p30-slot-pill">
            <Calendar size={12} aria-hidden="true" />
            <span>{t("bookingPublicEyebrow")}</span>
          </span>
          <h3 style={{ marginTop: 6 }}>{t("bookingPublicTitle")}</h3>
          <p className="field-hint">{t("bookingPublicSub")}</p>
        </div>
      </div>

      {notice && <Notice message={notice.text} error={notice.error} />}

      <div className="p30-card-grid" style={{ marginTop: 12 }}>
        {slots.map((s) => (
          <article key={s.id} className="p30-item-card" data-testid={`public-booking-slot-${s.id}`}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
              <span className="badge">{s.monthKey}</span>
              <span
                className={`p30-slot-pill ${s.status === "BOOKED" ? "is-booked" : s.status !== "OPEN" ? "is-closed" : ""}`}
              >
                {s.status === "OPEN"
                  ? t("bookingStatusOPEN")
                  : s.status === "REQUESTED"
                    ? t("bookingStatusREQUESTED")
                    : s.status === "BOOKED"
                      ? t("bookingStatusBOOKED")
                      : t("bookingStatusCLOSED")}
              </span>
            </div>
            <strong>{s.slotLabel}</strong>
            <p className="field-hint">{s.formatTitle}</p>
            {BigInt(s.indicativeMinor) > 0n && (
              <p style={{ fontSize: "0.86rem", fontWeight: 600 }}>
                {minorMoney(s.indicativeMinor, locale)}
              </p>
            )}
            {s.status === "OPEN" && (
              <button
                type="button"
                className="button button-small"
                onClick={() => setActiveSlot(s)}
                data-testid={`public-booking-reserve-${s.id}`}
              >
                {t("bookingPublicReserveBtn")}
              </button>
            )}
          </article>
        ))}
      </div>

      <SlideOverGlassDrawer
        open={Boolean(activeSlot)}
        onClose={() => setActiveSlot(null)}
        title={activeSlot ? `${activeSlot.monthKey} · ${activeSlot.slotLabel}` : ""}
        subtitle={activeSlot?.formatTitle}
        testId="public-booking-request-drawer"
      >
        <form className="form-grid" onSubmit={submitSlotRequest}>
          <label className="field">
            <span>{t("name")}</span>
            <input
              required
              minLength={2}
              maxLength={80}
              value={senderName}
              onChange={(e) => setSenderName(e.target.value)}
            />
          </label>
          <label className="field">
            <span>{t("p12InquiryBrandLabel")}</span>
            <input
              maxLength={80}
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
            />
          </label>
          <label className="field">
            <span>{t("email")}</span>
            <input
              type="email"
              required
              value={senderEmail}
              onChange={(e) => setSenderEmail(e.target.value)}
            />
          </label>
          <label className="field">
            <span>{t("p12InquiryMessageLabel")}</span>
            <textarea
              required
              minLength={10}
              maxLength={1200}
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
          </label>
          <button type="submit" className="button" disabled={busy}>
            {t("bookingPublicReserveBtn")}
          </button>
        </form>
      </SlideOverGlassDrawer>
    </section>
  );
}

// ============================================================================
// 5. Confidential Media Kit Access Banner & Optional 6-Digit PIN Gate
// ============================================================================

export function MediaKitConfidentialPinGate({
  handle,
  accessToken,
}: {
  handle: string;
  accessToken?: string;
}) {
  const { t, locale } = useLocale();
  const [state, setState] = useState<{
    checked: boolean;
    valid: boolean;
    requiresPin: boolean;
    unlocked: boolean;
    showDetailedRates: boolean;
    label: string;
  }>({
    checked: false,
    valid: false,
    requiresPin: false,
    unlocked: false,
    showDetailedRates: false,
    label: "",
  });
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    api<{
      valid: boolean;
      requiresPin: boolean;
      unlocked: boolean;
      showDetailedRates: boolean;
      label: string;
    }>(
      `/public/media-kit/${encodeURIComponent(handle)}/access?token=${encodeURIComponent(accessToken)}`,
    )
      .then((res) => {
        if (active) setState({ checked: true, ...res });
      })
      .catch(() => {
        if (active) setState((s) => ({ ...s, checked: true, valid: false }));
      });
    return () => {
      active = false;
    };
  }, [handle, accessToken]);

  if (!accessToken || !state.checked || !state.valid) return null;

  async function unlockPin(e: FormEvent) {
    e.preventDefault();
    if (!accessToken) return;
    setBusy(true);
    setErrMsg(null);
    try {
      const res = await api<{
        unlocked: boolean;
        label: string;
        showDetailedRates: boolean;
      }>(`/public/media-kit/${encodeURIComponent(handle)}/unlock`, {
        token: accessToken,
        pin: pin.trim(),
      });
      setState({
        checked: true,
        valid: true,
        requiresPin: false,
        unlocked: res.unlocked,
        showDetailedRates: res.showDetailedRates,
        label: res.label,
      });
    } catch (err) {
      setErrMsg(errorMessage(err instanceof ApiError ? err.code : "MEDIA_KIT_PIN_INVALID", locale));
    } finally {
      setBusy(false);
    }
  }

  if (state.unlocked) {
    return (
      <div className="p30-confidential-banner" data-testid="mediakit-confidential-unlocked">
        <KeyRound size={14} aria-hidden="true" />
        <span>
          {t("mediaKitConfidentialBanner")} ({state.label})
        </span>
      </div>
    );
  }

  if (state.requiresPin) {
    return (
      <form
        className="p30-pin-gate"
        onSubmit={unlockPin}
        data-testid="mediakit-confidential-pin-gate"
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Lock size={16} aria-hidden="true" />
          <strong>{t("mediaKitPinGateTitle")}</strong>
        </div>
        <p className="field-hint">{t("mediaKitPinGateSub")}</p>
        {errMsg && <Notice message={errMsg} error />}
        <label className="field">
          <span>{t("mediaKitPinInputLabel")}</span>
          <input
            inputMode="numeric"
            pattern="[0-9]{6}"
            maxLength={6}
            required
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
            placeholder="000000"
            data-testid="mediakit-pin-input"
          />
        </label>
        <button
          type="submit"
          className="button button-small"
          disabled={busy || pin.length !== 6}
          data-testid="mediakit-pin-unlock-btn"
        >
          {t("mediaKitPinUnlockBtn")}
        </button>
      </form>
    );
  }

  return null;
}
