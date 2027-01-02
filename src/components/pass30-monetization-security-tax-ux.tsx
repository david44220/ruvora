"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  Archive,
  Calendar,
  CheckCircle2,
  Copy,
  Crown,
  Download,
  FileCheck2,
  FileText,
  KeyRound,
  Link2,
  Mail,
  Package,
  Plus,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useLocale } from "@/i18n/provider";
import type { MessageKey } from "@/i18n/messages";
import { errorMessage } from "@/i18n/errors";
import { api, ApiError, minorMoney } from "@/lib/api";
import {
  computeStoreBundlePrice,
  UGC_LICENSE_CHANNELS,
  WORKSPACE_API_KEY_SCOPES,
  type EscrowDisputeResolutionMode,
  type UgcLicenseChannel,
  type WorkspaceApiKeyScope,
} from "@/lib/pass30";
import { SlideOverGlassDrawer } from "./pass30-glass-drawers-dock-depth";
import { Notice } from "./ui";

// ============================================================================
// 1. Creator Private Club Manager Panel (Slide-Over Drawer Form)
// ============================================================================

interface CreatorClubManagerData {
  creatorPro: boolean;
  platformFeeBps: number;
  maxActiveTiers: number;
  totals: {
    activeMembersCount: number;
    totalSubscriptionsCount: number;
    totalNetMinor: string;
  };
  tiers: {
    id: string;
    name: string;
    description: string;
    monthlyPriceMinor: string;
    perks: string[];
    exclusiveResourceUrl: string | null;
    isActive: boolean;
    activeMembersCount: number;
  }[];
}

export function CreatorClubManagerPanel() {
  const { t, locale } = useLocale();
  const [data, setData] = useState<CreatorClubManagerData | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [priceEur, setPriceEur] = useState("15");
  const [perksText, setPerksText] = useState("");
  const [resourceUrl, setResourceUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ error?: boolean; text: string } | null>(null);

  async function reload() {
    try {
      const res = await api<CreatorClubManagerData>("/creator/club");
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
  }, []);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const perks = perksText
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 6);
      await api("/creator/club/tiers", {
        name: name.trim(),
        description: description.trim(),
        monthlyPriceMinor: Math.round(Number(priceEur) * 100),
        perks: perks.length > 0 ? perks : [name.trim()],
        exclusiveResourceUrl: resourceUrl.trim() || null,
      });
      setName("");
      setDescription("");
      setPerksText("");
      setResourceUrl("");
      setDrawerOpen(false);
      setNotice({ text: t("clubTierCreated") });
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

  async function toggleTier(id: string, nextActive: boolean) {
    setBusy(true);
    try {
      await api(`/creator/club/tiers/${encodeURIComponent(id)}`, { isActive: nextActive }, "PATCH");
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
      id="creator-club-manager"
      className="panel"
      style={{ marginTop: 18 }}
      data-testid="creator-club-manager-panel"
    >
      <div className="panel-header">
        <div>
          <h3 className="inline-flex-gap">
            <Crown size={17} aria-hidden="true" />
            <span>{t("clubTitle")}</span>
          </h3>
          <p className="field-hint" style={{ marginTop: 4 }}>
            {t("clubSub")}
          </p>
        </div>
        <button
          type="button"
          className="button button-small"
          onClick={() => setDrawerOpen(true)}
          data-testid="club-open-drawer-btn"
        >
          <Plus size={14} aria-hidden="true" />
          <span>{t("clubNewTierBtn")}</span>
        </button>
      </div>

      {notice && <Notice message={notice.text} error={notice.error} />}

      {data && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 10 }}>
          <span className="badge">
            {t("clubTierMembers")}: {data.totals.activeMembersCount}
          </span>
          <span className="badge">Net EUR: {minorMoney(data.totals.totalNetMinor, locale)}</span>
        </div>
      )}

      {!data || data.tiers.length === 0 ? (
        <p className="field-hint" style={{ marginTop: 12 }}>
          {t("clubTierEmpty")}
        </p>
      ) : (
        <div className="p30-card-grid" style={{ marginTop: 12 }}>
          {data.tiers.map((tier) => (
            <article
              key={tier.id}
              className="p30-item-card"
              data-testid={`club-tier-card-${tier.id}`}
            >
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                <strong>{tier.name}</strong>
                <span className="badge">
                  {minorMoney(tier.monthlyPriceMinor, locale)} {t("clubPublicPerMonth")}
                </span>
              </div>
              {tier.description && <p className="field-hint">{tier.description}</p>}
              <ul className="p30-perk-list">
                {tier.perks.map((p, i) => (
                  <li key={i}>{p}</li>
                ))}
              </ul>
              <div
                style={{
                  marginTop: "auto",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <span className="field-hint">
                  {tier.activeMembersCount} {t("clubTierMembers").toLowerCase()}
                </span>
                <button
                  type="button"
                  className="button button-secondary button-small"
                  disabled={busy}
                  onClick={() => void toggleTier(tier.id, !tier.isActive)}
                >
                  {tier.isActive ? t("clubTierTogglePause") : t("clubTierToggleActivate")}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      <SlideOverGlassDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={t("clubTitle")}
        subtitle={t("clubSub")}
        testId="club-create-drawer"
      >
        <form className="form-grid" onSubmit={handleCreate}>
          <label className="field">
            <span>{t("clubTierName")}</span>
            <input
              required
              minLength={2}
              maxLength={80}
              placeholder={t("clubTierNamePlaceholder")}
              value={name}
              onChange={(e) => setName(e.target.value)}
              data-testid="club-tier-name-input"
            />
          </label>
          <label className="field">
            <span>{t("clubTierDesc")}</span>
            <textarea
              rows={2}
              maxLength={400}
              placeholder={t("clubTierDescPlaceholder")}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>
          <label className="field">
            <span>{t("clubTierPrice")}</span>
            <input
              type="number"
              required
              min={3}
              max={199}
              step="1"
              value={priceEur}
              onChange={(e) => setPriceEur(e.target.value)}
              data-testid="club-tier-price-input"
            />
          </label>
          <label className="field">
            <span>{t("clubTierPerks")}</span>
            <textarea
              rows={3}
              required
              placeholder={t("clubTierPerksPlaceholder")}
              value={perksText}
              onChange={(e) => setPerksText(e.target.value)}
              data-testid="club-tier-perks-input"
            />
          </label>
          <label className="field">
            <span>{t("clubTierResourceUrl")}</span>
            <input
              type="url"
              placeholder="https://example.org/members-vault"
              value={resourceUrl}
              onChange={(e) => setResourceUrl(e.target.value)}
              data-testid="club-tier-url-input"
            />
          </label>
          <button
            type="submit"
            className="button"
            disabled={busy}
            data-testid="club-tier-submit-btn"
          >
            {t("clubTierCreateBtn")}
          </button>
        </form>
      </SlideOverGlassDrawer>
    </section>
  );
}

// ============================================================================
// 2. Creator Storefront Bundles Panel (Slide-Over Drawer + Live BigInt Preview)
// ============================================================================

interface BundleManagerData {
  maxBundles: number;
  bundles: {
    id: string;
    title: string;
    description: string;
    discountPct: number;
    individualTotalMinor: string;
    bundlePriceMinor: string;
    isActive: boolean;
    salesCount: number;
    products: { id: string; title: string; priceMinor: string }[];
  }[];
}

interface StoreProductLite {
  id: string;
  title: string;
  priceMinor: string;
  active: boolean;
}

export function CreatorBundlesManagerPanel() {
  const { t, locale } = useLocale();
  const [data, setData] = useState<BundleManagerData | null>(null);
  const [products, setProducts] = useState<StoreProductLite[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [discountPct, setDiscountPct] = useState(20);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ error?: boolean; text: string } | null>(null);

  async function reload() {
    try {
      const [bRes, pRes] = await Promise.all([
        api<BundleManagerData>("/creator/store/bundles"),
        api<{ products: StoreProductLite[] }>("/creator/store/products"),
      ]);
      setData(bRes);
      setProducts((pRes.products ?? []).filter((p) => p.active));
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
  }, []);

  const preview = useMemo(() => {
    if (selectedIds.length < 2) return null;
    const prices = selectedIds
      .map((id) => products.find((p) => p.id === id))
      .filter(Boolean)
      .map((p) => BigInt(p!.priceMinor));
    if (prices.length < 2) return null;
    try {
      return computeStoreBundlePrice(prices, discountPct);
    } catch {
      return null;
    }
  }, [selectedIds, products, discountPct]);

  function toggleProduct(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 5 ? [...prev, id] : prev,
    );
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      await api("/creator/store/bundles", {
        title: title.trim(),
        description: description.trim(),
        productIds: selectedIds,
        discountPct,
      });
      setTitle("");
      setDescription("");
      setSelectedIds([]);
      setDrawerOpen(false);
      setNotice({ text: t("bundleCreated") });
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
      className="panel"
      style={{ marginTop: 18 }}
      data-testid="creator-bundles-manager-panel"
    >
      <div className="panel-header">
        <div>
          <h3 className="inline-flex-gap">
            <Package size={17} aria-hidden="true" />
            <span>{t("bundleTitle")}</span>
          </h3>
          <p className="field-hint" style={{ marginTop: 4 }}>
            {t("bundleSub")}
          </p>
        </div>
        <button
          type="button"
          className="button button-small"
          onClick={() => setDrawerOpen(true)}
          disabled={products.length < 2}
          data-testid="bundle-open-drawer-btn"
        >
          <Plus size={14} aria-hidden="true" />
          <span>{t("bundleNewBtn")}</span>
        </button>
      </div>

      {notice && <Notice message={notice.text} error={notice.error} />}

      {products.length < 2 && (
        <p className="field-hint" style={{ marginTop: 8 }}>
          {t("bundleNeedTwoProducts")}
        </p>
      )}

      {!data || data.bundles.length === 0 ? (
        <p className="field-hint" style={{ marginTop: 10 }}>
          {t("bundleEmpty")}
        </p>
      ) : (
        <div className="p30-card-grid" style={{ marginTop: 12 }}>
          {data.bundles.map((b) => (
            <article key={b.id} className="p30-item-card" data-testid={`bundle-card-${b.id}`}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                <strong>{b.title}</strong>
                <span className="p30-slot-pill">-{b.discountPct}%</span>
              </div>
              <p className="field-hint">{b.products.map((p) => p.title).join(" + ")}</p>
              <div
                style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}
              >
                <strong>{minorMoney(b.bundlePriceMinor, locale)}</strong>
                <span className="field-hint">
                  {b.salesCount} {t("p28StoreSalesHeading").toLowerCase()}
                </span>
              </div>
            </article>
          ))}
        </div>
      )}

      <SlideOverGlassDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={t("bundleTitle")}
        subtitle={t("bundleSub")}
        testId="bundle-create-drawer"
      >
        <form className="form-grid" onSubmit={handleCreate}>
          <label className="field">
            <span>{t("bundleNameLabel")}</span>
            <input
              required
              minLength={2}
              maxLength={120}
              placeholder={t("bundleNamePlaceholder")}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              data-testid="bundle-title-input"
            />
          </label>
          <label className="field">
            <span>{t("bundleDescLabel")}</span>
            <textarea
              rows={2}
              maxLength={500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>
          <div className="field">
            <span>{t("bundleSelectProducts")}</span>
            <div style={{ display: "grid", gap: 6, marginTop: 6 }}>
              {products.map((p) => (
                <label key={p.id} className="checkbox-field">
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(p.id)}
                    onChange={() => toggleProduct(p.id)}
                    data-testid={`bundle-product-check-${p.id}`}
                  />
                  <span>
                    {p.title} ({minorMoney(p.priceMinor, locale)})
                  </span>
                </label>
              ))}
            </div>
          </div>
          <label className="field">
            <span>
              {t("bundleDiscountLabel")}: <strong>{discountPct}%</strong>
            </span>
            <input
              type="range"
              min={15}
              max={40}
              value={discountPct}
              onChange={(e) => setDiscountPct(Number(e.target.value))}
            />
          </label>
          {preview && (
            <div className="p30-item-card p30-item-card--highlight">
              <span>
                {t("bundlePreviewPrice")}:{" "}
                <strong>{minorMoney(preview.bundlePriceMinor.toString(), locale)}</strong> (
                {t("bundleSaveBadge")} {minorMoney(preview.discountMinor.toString(), locale)})
              </span>
            </div>
          )}
          <button
            type="submit"
            className="button"
            disabled={busy || selectedIds.length < 2}
            data-testid="bundle-submit-btn"
          >
            {t("bundleCreateBtn")}
          </button>
        </form>
      </SlideOverGlassDrawer>
    </section>
  );
}

// ============================================================================
// 3. Creator Sponsorship Booking Calendar Manager Panel (Slide-Over Drawer)
// ============================================================================

interface CreatorBookingSlotRow {
  id: string;
  monthKey: string;
  slotLabel: string;
  formatTitle: string;
  indicativeMinor: string;
  status: string;
  bookedByName: string;
}

export function CreatorBookingSlotsManagerPanel() {
  const { t, locale } = useLocale();
  const [slots, setSlots] = useState<CreatorBookingSlotRow[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [monthKey, setMonthKey] = useState("2027-05");
  const [slotLabel, setSlotLabel] = useState("");
  const [formatTitle, setFormatTitle] = useState("");
  const [indicativeEur, setIndicativeEur] = useState("850");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ error?: boolean; text: string } | null>(null);

  async function reload() {
    try {
      const res = await api<{ slots: CreatorBookingSlotRow[] }>("/creator/booking-slots");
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
  }, []);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      await api("/creator/booking-slots", {
        monthKey: monthKey.trim(),
        slotLabel: slotLabel.trim(),
        formatTitle: formatTitle.trim(),
        indicativeMinor: Math.max(0, Math.round(Number(indicativeEur || "0") * 100)),
      });
      setSlotLabel("");
      setFormatTitle("");
      setDrawerOpen(false);
      setNotice({ text: t("bookingCreated") });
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

  async function updateStatus(id: string, status: string) {
    setBusy(true);
    try {
      await api(`/creator/booking-slots/${encodeURIComponent(id)}`, { status }, "PATCH");
      await reload();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      id="creator-booking-manager"
      className="panel"
      style={{ marginTop: 18 }}
      data-testid="creator-booking-manager-panel"
    >
      <div className="panel-header">
        <div>
          <h3 className="inline-flex-gap">
            <Calendar size={17} aria-hidden="true" />
            <span>{t("bookingTitle")}</span>
          </h3>
          <p className="field-hint" style={{ marginTop: 4 }}>
            {t("bookingSub")}
          </p>
        </div>
        <button
          type="button"
          className="button button-small"
          onClick={() => setDrawerOpen(true)}
          data-testid="booking-open-drawer-btn"
        >
          <Plus size={14} aria-hidden="true" />
          <span>{t("bookingNewBtn")}</span>
        </button>
      </div>

      {notice && <Notice message={notice.text} error={notice.error} />}

      {slots.length === 0 ? (
        <p className="field-hint" style={{ marginTop: 10 }}>
          {t("bookingEmpty")}
        </p>
      ) : (
        <div className="p30-card-grid" style={{ marginTop: 12 }}>
          {slots.map((s) => (
            <article key={s.id} className="p30-item-card" data-testid={`booking-slot-row-${s.id}`}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                <span className="badge">{s.monthKey}</span>
                <span className="p30-slot-pill">
                  {t(
                    s.status === "OPEN"
                      ? "bookingStatusOPEN"
                      : s.status === "REQUESTED"
                        ? "bookingStatusREQUESTED"
                        : s.status === "BOOKED"
                          ? "bookingStatusBOOKED"
                          : "bookingStatusCLOSED",
                  )}
                </span>
              </div>
              <strong>{s.slotLabel}</strong>
              <p className="field-hint">{s.formatTitle}</p>
              {s.bookedByName && <p className="field-hint">↳ {s.bookedByName}</p>}
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: "auto" }}>
                {s.status !== "BOOKED" && (
                  <button
                    type="button"
                    className="button button-secondary button-small"
                    disabled={busy}
                    onClick={() => void updateStatus(s.id, "BOOKED")}
                  >
                    {t("bookingMarkBooked")}
                  </button>
                )}
                {s.status !== "OPEN" && (
                  <button
                    type="button"
                    className="button button-ghost button-small"
                    disabled={busy}
                    onClick={() => void updateStatus(s.id, "OPEN")}
                  >
                    {t("bookingMarkOpen")}
                  </button>
                )}
                {s.status !== "CLOSED" && (
                  <button
                    type="button"
                    className="button button-ghost button-small"
                    disabled={busy}
                    onClick={() => void updateStatus(s.id, "CLOSED")}
                  >
                    {t("bookingMarkClosed")}
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      <SlideOverGlassDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={t("bookingTitle")}
        subtitle={t("bookingSub")}
        testId="booking-create-drawer"
      >
        <form className="form-grid" onSubmit={handleCreate}>
          <label className="field">
            <span>{t("bookingMonthLabel")}</span>
            <input
              required
              pattern="\d{4}-(0[1-9]|1[0-2])"
              value={monthKey}
              onChange={(e) => setMonthKey(e.target.value)}
              data-testid="booking-month-input"
            />
          </label>
          <label className="field">
            <span>{t("bookingSlotLabel")}</span>
            <input
              required
              minLength={2}
              maxLength={60}
              placeholder={t("bookingSlotLabelPlaceholder")}
              value={slotLabel}
              onChange={(e) => setSlotLabel(e.target.value)}
              data-testid="booking-label-input"
            />
          </label>
          <label className="field">
            <span>{t("bookingFormatLabel")}</span>
            <input
              required
              minLength={2}
              maxLength={100}
              placeholder={t("bookingFormatPlaceholder")}
              value={formatTitle}
              onChange={(e) => setFormatTitle(e.target.value)}
              data-testid="booking-format-input"
            />
          </label>
          <label className="field">
            <span>{t("bookingIndicativeLabel")}</span>
            <input
              type="number"
              min={0}
              max={50000}
              value={indicativeEur}
              onChange={(e) => setIndicativeEur(e.target.value)}
            />
          </label>
          <button type="submit" className="button" disabled={busy} data-testid="booking-submit-btn">
            {t("bookingCreateBtn")}
          </button>
        </form>
      </SlideOverGlassDrawer>
    </section>
  );
}

// ============================================================================
// 4. Confidential Expirable Media Kit Links Manager Panel (Slide-Over Drawer)
// ============================================================================

interface MediaKitLinkRow {
  id: string;
  label: string;
  hasPin: boolean;
  showDetailedRates: boolean;
  viewCount: number;
  expiresAt: string;
  active: boolean;
}

export function MediaKitAccessLinksPanel() {
  const { t, locale } = useLocale();
  const [links, setLinks] = useState<MediaKitLinkRow[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [label, setLabel] = useState("");
  const [durationDays, setDurationDays] = useState<7 | 30>(7);
  const [pin, setPin] = useState("");
  const [showDetailedRates, setShowDetailedRates] = useState(true);
  const [createdUrl, setCreatedUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ error?: boolean; text: string } | null>(null);

  async function reload() {
    try {
      const res = await api<{ links: MediaKitLinkRow[] }>("/creator/media-kit/links");
      setLinks(res.links ?? []);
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
  }, []);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const res = await api<{ shareUrl: string }>("/creator/media-kit/links", {
        label: label.trim(),
        durationDays,
        pin: pin.trim() || null,
        showDetailedRates,
      });
      setCreatedUrl(res.shareUrl);
      setLabel("");
      setPin("");
      setDrawerOpen(false);
      setNotice({ text: t("mediaKitLinkCreated") });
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

  async function revoke(id: string) {
    setBusy(true);
    try {
      await api(`/creator/media-kit/links/${encodeURIComponent(id)}`, undefined, "DELETE");
      setNotice({ text: t("mediaKitLinkRevoked") });
      await reload();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel" style={{ marginTop: 18 }} data-testid="creator-mediakit-links-panel">
      <div className="panel-header">
        <div>
          <h3 className="inline-flex-gap">
            <Link2 size={17} aria-hidden="true" />
            <span>{t("mediaKitLinksTitle")}</span>
          </h3>
          <p className="field-hint" style={{ marginTop: 4 }}>
            {t("mediaKitLinksSub")}
          </p>
        </div>
        <button
          type="button"
          className="button button-small"
          onClick={() => setDrawerOpen(true)}
          data-testid="mediakit-link-open-drawer-btn"
        >
          <Plus size={14} aria-hidden="true" />
          <span>{t("mediaKitLinksNewBtn")}</span>
        </button>
      </div>

      {notice && <Notice message={notice.text} error={notice.error} />}

      {createdUrl && (
        <div
          className="p30-secret-reveal"
          style={{ marginTop: 10 }}
          data-testid="mediakit-link-reveal"
        >
          <code>{createdUrl}</code>
          <button
            type="button"
            className="button button-secondary button-small"
            style={{ width: "fit-content" }}
            onClick={() => void navigator.clipboard?.writeText(createdUrl)}
          >
            <Copy size={13} aria-hidden="true" />
            <span>{t("copyAction")}</span>
          </button>
        </div>
      )}

      {links.length === 0 ? (
        <p className="field-hint" style={{ marginTop: 10 }}>
          {t("mediaKitLinkEmpty")}
        </p>
      ) : (
        <div style={{ display: "grid", gap: 8, marginTop: 12 }}>
          {links.map((l) => (
            <div key={l.id} className="p30-milestone-row">
              <div>
                <strong>{l.label}</strong>
                <div className="field-hint">
                  {l.viewCount} {t("mediaKitLinkViews")} · exp. {l.expiresAt.slice(0, 10)}{" "}
                  {l.hasPin ? "· PIN" : ""}
                </div>
              </div>
              {l.active && (
                <button
                  type="button"
                  className="button button-secondary button-small"
                  disabled={busy}
                  onClick={() => void revoke(l.id)}
                >
                  <Trash2 size={13} aria-hidden="true" />
                  <span>{t("mediaKitLinkRevokeBtn")}</span>
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      <SlideOverGlassDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={t("mediaKitLinksTitle")}
        subtitle={t("mediaKitLinksSub")}
        testId="mediakit-link-create-drawer"
      >
        <form className="form-grid" onSubmit={handleCreate}>
          <label className="field">
            <span>{t("mediaKitLinkLabel")}</span>
            <input
              required
              minLength={2}
              maxLength={80}
              placeholder={t("mediaKitLinkLabelPlaceholder")}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              data-testid="mediakit-link-label-input"
            />
          </label>
          <label className="field">
            <span>{t("mediaKitLinkDuration")}</span>
            <select
              value={durationDays}
              onChange={(e) => setDurationDays(Number(e.target.value) as 7 | 30)}
            >
              <option value={7}>7 jours / days</option>
              <option value={30}>30 jours / days</option>
            </select>
          </label>
          <label className="field">
            <span>{t("mediaKitLinkPin")}</span>
            <input
              inputMode="numeric"
              pattern="[0-9]{6}"
              maxLength={6}
              placeholder={t("mediaKitLinkPinPlaceholder")}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
              data-testid="mediakit-link-pin-input"
            />
          </label>
          <label className="checkbox-field">
            <input
              type="checkbox"
              checked={showDetailedRates}
              onChange={(e) => setShowDetailedRates(e.target.checked)}
            />
            <span>{t("mediaKitLinkDetailedRates")}</span>
          </label>
          <button
            type="submit"
            className="button"
            disabled={busy}
            data-testid="mediakit-link-submit-btn"
          >
            {t("mediaKitLinkCreateBtn")}
          </button>
        </form>
      </SlideOverGlassDrawer>
    </section>
  );
}

// ============================================================================
// 5. UGC Paid-Media / Whitelisting Usage Rights Licenses Panel (Drawer + PDF/JSON)
// ============================================================================

interface UgcLicenseRow {
  id: string;
  creatorHandle: string | null;
  creatorDisplayName: string;
  brandDisplayName: string;
  assetTitle: string;
  assetUrl: string;
  durationDays: number;
  territory: string;
  channels: string[];
  grossMinor: string;
  platformFeeMinor: string;
  creatorNetMinor: string;
  endsAt: string;
  jsonUrl: string;
  pdfUrl: string;
}

export function UgcUsageRightsLicensePanel({
  scope,
  workspaceId,
}: {
  scope: "brand" | "creator";
  workspaceId?: string;
}) {
  const { t, locale } = useLocale();
  const [licenses, setLicenses] = useState<UgcLicenseRow[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [creatorHandle, setCreatorHandle] = useState("");
  const [assetTitle, setAssetTitle] = useState("");
  const [assetUrl, setAssetUrl] = useState("");
  const [durationDays, setDurationDays] = useState<30 | 90 | 365>(90);
  const [territory, setTerritory] = useState("Worldwide");
  const [channels, setChannels] = useState<UgcLicenseChannel[]>(["META_ADS", "TIKTOK_SPARK"]);
  const [priceEur, setPriceEur] = useState("250");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ error?: boolean; text: string } | null>(null);

  const wsQs = workspaceId ? `&workspaceId=${encodeURIComponent(workspaceId)}` : "";

  async function reload() {
    try {
      const res = await api<{ licenses: UgcLicenseRow[] }>(
        `/deal-room/ugc-licenses?scope=${scope}${wsQs}`,
      );
      setLicenses(res.licenses ?? []);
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
  }, [scope, workspaceId]);

  function toggleChannel(ch: UgcLicenseChannel) {
    setChannels((prev) =>
      prev.includes(ch) ? (prev.length > 1 ? prev.filter((x) => x !== ch) : prev) : [...prev, ch],
    );
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const qs = workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : "";
      await api(`/deal-room/ugc-licenses${qs}`, {
        creatorHandle: creatorHandle.trim().replace(/^@/, ""),
        assetTitle: assetTitle.trim(),
        assetUrl: assetUrl.trim(),
        durationDays,
        territory: territory.trim() || "Worldwide",
        channels,
        grossMinor: Math.round(Number(priceEur) * 100),
        paymentSource: "USER_WALLET",
      });
      setCreatorHandle("");
      setAssetTitle("");
      setAssetUrl("");
      setDrawerOpen(false);
      setNotice({ text: t("ugcLicenseCreated") });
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
      id="ugc-usage-licenses"
      className="panel"
      style={{ marginTop: 18 }}
      data-testid={`ugc-licenses-panel-${scope}`}
    >
      <div className="panel-header">
        <div>
          <h3 className="inline-flex-gap">
            <FileCheck2 size={17} aria-hidden="true" />
            <span>{t("ugcLicenseTitle")}</span>
          </h3>
          <p className="field-hint" style={{ marginTop: 4 }}>
            {t("ugcLicenseSub")}
          </p>
        </div>
        {scope === "brand" && (
          <button
            type="button"
            className="button button-small"
            onClick={() => setDrawerOpen(true)}
            data-testid="ugc-license-open-drawer-btn"
          >
            <Plus size={14} aria-hidden="true" />
            <span>{t("ugcLicenseNewBtn")}</span>
          </button>
        )}
      </div>

      {notice && <Notice message={notice.text} error={notice.error} />}

      {licenses.length === 0 ? (
        <p className="field-hint" style={{ marginTop: 10 }}>
          {t("ugcLicenseEmpty")}
        </p>
      ) : (
        <div className="p30-card-grid" style={{ marginTop: 12 }}>
          {licenses.map((lic) => (
            <article
              key={lic.id}
              className="p30-item-card"
              data-testid={`ugc-license-card-${lic.id}`}
            >
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                <strong>{lic.assetTitle}</strong>
                <span className="badge" style={{ whiteSpace: "nowrap", flexShrink: 0 }}>
                  {lic.durationDays}
                  {locale === "fr" ? "\u00a0j" : "d"}
                </span>
              </div>
              <p className="field-hint">
                @{lic.creatorHandle ?? "creator"} · {lic.territory} · {lic.channels.join(", ")}
              </p>
              <p className="field-hint">
                {t("ugcLicenseActiveUntil")}: {lic.endsAt.slice(0, 10)} ·{" "}
                <strong>{minorMoney(lic.grossMinor, locale)}</strong>
              </p>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: "auto" }}>
                <a href={lic.jsonUrl} className="button button-secondary button-small" download>
                  <Download size={12} aria-hidden="true" />
                  <span>{t("ugcLicenseJsonBtn")}</span>
                </a>
                <a
                  href={lic.pdfUrl}
                  className="button button-ghost button-small"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <FileText size={12} aria-hidden="true" />
                  <span>{t("ugcLicensePdfBtn")}</span>
                </a>
              </div>
            </article>
          ))}
        </div>
      )}

      {scope === "brand" && (
        <SlideOverGlassDrawer
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          title={t("ugcLicenseTitle")}
          subtitle={t("ugcLicenseSub")}
          testId="ugc-license-create-drawer"
        >
          <form className="form-grid" onSubmit={handleCreate}>
            <label className="field">
              <span>{t("ugcLicenseCreatorHandle")}</span>
              <input
                required
                placeholder="mira"
                value={creatorHandle}
                onChange={(e) => setCreatorHandle(e.target.value)}
                data-testid="ugc-license-handle-input"
              />
            </label>
            <label className="field">
              <span>{t("ugcLicenseAssetTitle")}</span>
              <input
                required
                minLength={3}
                maxLength={140}
                placeholder={t("ugcLicenseAssetTitlePlaceholder")}
                value={assetTitle}
                onChange={(e) => setAssetTitle(e.target.value)}
                data-testid="ugc-license-title-input"
              />
            </label>
            <label className="field">
              <span>{t("ugcLicenseAssetUrl")}</span>
              <input
                type="url"
                required
                placeholder="https://example.org/ugc/master-hook"
                value={assetUrl}
                onChange={(e) => setAssetUrl(e.target.value)}
                data-testid="ugc-license-url-input"
              />
            </label>
            <div className="grid-2">
              <label className="field">
                <span>{t("ugcLicenseDuration")}</span>
                <select
                  value={durationDays}
                  onChange={(e) => setDurationDays(Number(e.target.value) as 30 | 90 | 365)}
                >
                  <option value={30}>30 jours / days</option>
                  <option value={90}>90 jours / days</option>
                  <option value={365}>365 jours / days</option>
                </select>
              </label>
              <label className="field">
                <span>{t("ugcLicensePrice")}</span>
                <input
                  type="number"
                  required
                  min={25}
                  max={25000}
                  value={priceEur}
                  onChange={(e) => setPriceEur(e.target.value)}
                  data-testid="ugc-license-price-input"
                />
              </label>
            </div>
            <label className="field">
              <span>{t("ugcLicenseTerritory")}</span>
              <input required value={territory} onChange={(e) => setTerritory(e.target.value)} />
            </label>
            <div className="field">
              <span>{t("ugcLicenseChannels")}</span>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 4 }}>
                {UGC_LICENSE_CHANNELS.map((ch) => (
                  <button
                    key={ch}
                    type="button"
                    className={`pill-btn ${channels.includes(ch) ? "is-active" : ""}`}
                    onClick={() => toggleChannel(ch)}
                  >
                    {ch}
                  </button>
                ))}
              </div>
            </div>
            <button
              type="submit"
              className="button"
              disabled={busy}
              data-testid="ugc-license-submit-btn"
            >
              {t("ugcLicensePurchaseBtn")}
            </button>
          </form>
        </SlideOverGlassDrawer>
      )}
    </section>
  );
}

// ============================================================================
// 6. Deal Escrow Multi-Milestone & Dispute Inline Controller
// ============================================================================

export interface EscrowMilestoneView {
  id: string;
  sequence: number;
  title: string;
  amountMinor: string;
  status: string;
  deliverableUrl: string | null;
  ugcPrecheckScore: number | null;
}

export interface EscrowDisputeView {
  id: string;
  status: string;
  openedByRole: string;
  reason: string;
  resolutionMode: string | null;
  creatorShareBps: number | null;
}

export function EscrowMilestonesAndDisputeBlock({
  escrowId,
  escrowStatus,
  grossMinor,
  milestones,
  dispute,
  role,
  workspaceId,
  onChanged,
}: {
  escrowId: string;
  escrowStatus: string;
  grossMinor: string;
  milestones: EscrowMilestoneView[];
  dispute: EscrowDisputeView | null;
  role: "brand" | "creator";
  workspaceId?: string;
  onChanged: () => Promise<void>;
}) {
  const { t, locale } = useLocale();
  const [msDrawerOpen, setMsDrawerOpen] = useState(false);
  const [disputeDrawerOpen, setDisputeDrawerOpen] = useState(false);
  const halfEur = Math.floor(Number(grossMinor) / 200);
  const remEur = Number(grossMinor) / 100 - halfEur;
  const [rows, setRows] = useState<{ title: string; eur: string }[]>([
    { title: "Jalon 1 · Script & Brouillon", eur: String(halfEur) },
    { title: "Jalon 2 · Publication Finale", eur: String(remEur) },
  ]);
  const [delivUrls, setDelivUrls] = useState<Record<string, string>>({});
  const [disputeReason, setDisputeReason] = useState("");
  const [disputeEvidence, setDisputeEvidence] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ error?: boolean; text: string } | null>(null);

  const wsQs = workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : "";
  const isUnsettled = escrowStatus === "FUNDED" || escrowStatus === "DELIVERABLE_SUBMITTED";
  const isDisputed = Boolean(dispute && dispute.status !== "RESOLVED");

  const draftSumMinor = rows.reduce(
    (acc, r) => acc + BigInt(Math.round(Number(r.eur || 0) * 100)),
    0n,
  );
  const sumMatches = draftSumMinor === BigInt(grossMinor);

  async function saveMilestones(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      await api(`/deal-room/escrows/${encodeURIComponent(escrowId)}/milestones${wsQs}`, {
        milestones: rows.map((r) => ({
          title: r.title.trim(),
          amountMinor: Math.round(Number(r.eur) * 100),
        })),
      });
      setMsDrawerOpen(false);
      setNotice({ text: t("milestoneSaved") });
      await onChanged();
    } catch (err) {
      setNotice({
        error: true,
        text: errorMessage(err instanceof ApiError ? err.code : "REQUEST_FAILED", locale),
      });
    } finally {
      setBusy(false);
    }
  }

  async function submitMsDeliverable(milestoneId: string) {
    const url = (delivUrls[milestoneId] ?? "").trim();
    if (!url) return;
    setBusy(true);
    setNotice(null);
    try {
      await api(`/deal-room/milestones/${encodeURIComponent(milestoneId)}/deliverable`, {
        deliverableUrl: url,
        captionText: "#publicité #ad",
      });
      setNotice({ text: t("milestoneSubmitted") });
      await onChanged();
    } catch (err) {
      setNotice({
        error: true,
        text: errorMessage(err instanceof ApiError ? err.code : "REQUEST_FAILED", locale),
      });
    } finally {
      setBusy(false);
    }
  }

  async function settleMs(milestoneId: string, action: "RELEASE" | "REFUND") {
    setBusy(true);
    setNotice(null);
    try {
      await api(`/deal-room/milestones/${encodeURIComponent(milestoneId)}/settle${wsQs}`, {
        action,
      });
      setNotice({ text: action === "RELEASE" ? t("milestoneReleased") : t("milestoneRefunded") });
      await onChanged();
    } catch (err) {
      setNotice({
        error: true,
        text: errorMessage(err instanceof ApiError ? err.code : "REQUEST_FAILED", locale),
      });
    } finally {
      setBusy(false);
    }
  }

  async function openDispute(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      await api(`/deal-room/escrows/${encodeURIComponent(escrowId)}/dispute`, {
        reason: disputeReason.trim(),
        evidenceUrl: disputeEvidence.trim() || null,
      });
      setDisputeDrawerOpen(false);
      setDisputeReason("");
      setDisputeEvidence("");
      setNotice({ text: t("escrowDisputeOpened") });
      await onChanged();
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
    <div style={{ marginTop: 10, display: "grid", gap: 8 }}>
      {notice && <Notice message={notice.text} error={notice.error} />}

      {dispute && (
        <div className="p30-dispute-banner" data-testid={`escrow-dispute-banner-${escrowId}`}>
          <span className="inline-flex-gap">
            <AlertTriangle size={14} aria-hidden="true" />
            <strong>
              {dispute.status === "OPEN"
                ? t("escrowDisputeBadgeOpen")
                : dispute.status === "FIRST_APPROVED"
                  ? t("escrowDisputeBadgeFirstApproved")
                  : t("escrowDisputeBadgeResolved")}
            </strong>
          </span>
          <span className="field-hint">{dispute.reason.slice(0, 100)}</span>
        </div>
      )}

      {milestones.length > 0 && (
        <div style={{ display: "grid", gap: 6 }} data-testid={`escrow-milestones-${escrowId}`}>
          {milestones.map((m) => {
            const stKey = `milestoneStatus${m.status}` as MessageKey;
            return (
              <div key={m.id} className="p30-milestone-row">
                <div>
                  <strong>
                    #{m.sequence} · {m.title}
                  </strong>{" "}
                  <span className="badge">{minorMoney(m.amountMinor, locale)}</span>{" "}
                  <span className="p30-slot-pill">{t(stKey)}</span>
                </div>
                {!isDisputed &&
                  role === "creator" &&
                  (m.status === "PENDING" || m.status === "DELIVERABLE_SUBMITTED") && (
                    <div
                      style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}
                    >
                      <input
                        type="url"
                        placeholder="https://..."
                        value={delivUrls[m.id] ?? m.deliverableUrl ?? ""}
                        onChange={(e) =>
                          setDelivUrls((prev) => ({ ...prev, [m.id]: e.target.value }))
                        }
                        style={{ minWidth: 160, padding: "4px 8px", fontSize: "0.8rem" }}
                      />
                      <button
                        type="button"
                        className="button button-small"
                        disabled={busy}
                        onClick={() => void submitMsDeliverable(m.id)}
                      >
                        {t("milestoneSubmitBtn")}
                      </button>
                    </div>
                  )}
                {!isDisputed &&
                  role === "brand" &&
                  (m.status === "PENDING" || m.status === "DELIVERABLE_SUBMITTED") && (
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {m.status === "DELIVERABLE_SUBMITTED" && (
                        <button
                          type="button"
                          className="button button-small"
                          disabled={busy}
                          onClick={() => void settleMs(m.id, "RELEASE")}
                        >
                          {t("milestoneReleaseBtn")}
                        </button>
                      )}
                      <button
                        type="button"
                        className="button button-secondary button-small"
                        disabled={busy}
                        onClick={() => void settleMs(m.id, "REFUND")}
                      >
                        {t("milestoneRefundBtn")}
                      </button>
                    </div>
                  )}
              </div>
            );
          })}
        </div>
      )}

      {isUnsettled && !isDisputed && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {role === "brand" && escrowStatus === "FUNDED" && milestones.length === 0 && (
            <button
              type="button"
              className="button button-secondary button-small"
              onClick={() => setMsDrawerOpen(true)}
              data-testid={`escrow-milestones-btn-${escrowId}`}
            >
              {t("milestoneConfigureBtn")}
            </button>
          )}
          <button
            type="button"
            className="button button-ghost button-small"
            onClick={() => setDisputeDrawerOpen(true)}
            data-testid={`escrow-dispute-open-btn-${escrowId}`}
          >
            <Scale size={13} aria-hidden="true" />
            <span>{t("escrowDisputeOpenBtn")}</span>
          </button>
        </div>
      )}

      <SlideOverGlassDrawer
        open={msDrawerOpen}
        onClose={() => setMsDrawerOpen(false)}
        title={t("milestoneTitle")}
        subtitle={t("milestoneSub")}
        testId="escrow-milestones-drawer"
      >
        <form className="form-grid" onSubmit={saveMilestones}>
          {rows.map((r, idx) => (
            <div key={idx} className="grid-2">
              <label className="field">
                <span>
                  {t("milestoneTitleLabel")} #{idx + 1}
                </span>
                <input
                  required
                  minLength={2}
                  value={r.title}
                  onChange={(e) =>
                    setRows((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, title: e.target.value } : item,
                      ),
                    )
                  }
                />
              </label>
              <label className="field">
                <span>{t("milestoneAmountLabel")}</span>
                <input
                  type="number"
                  required
                  min={10}
                  step="0.01"
                  value={r.eur}
                  onChange={(e) =>
                    setRows((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, eur: e.target.value } : item)),
                    )
                  }
                />
              </label>
            </div>
          ))}
          {rows.length < 4 && (
            <button
              type="button"
              className="button button-secondary button-small"
              onClick={() =>
                setRows((prev) => [...prev, { title: `Jalon ${prev.length + 1}`, eur: "10" }])
              }
            >
              {t("milestoneAddRow")}
            </button>
          )}
          <div className="p30-item-card">
            <span>
              {t("milestoneSumLabel")}:{" "}
              <strong>{minorMoney(draftSumMinor.toString(), locale)}</strong> /{" "}
              {minorMoney(grossMinor, locale)} —{" "}
              {sumMatches ? t("milestoneSumMatch") : t("milestoneSumMismatch")}
            </span>
          </div>
          <button type="submit" className="button" disabled={busy || !sumMatches}>
            {t("milestoneSaveBtn")}
          </button>
        </form>
      </SlideOverGlassDrawer>

      <SlideOverGlassDrawer
        open={disputeDrawerOpen}
        onClose={() => setDisputeDrawerOpen(false)}
        title={t("escrowDisputeTitle")}
        testId="escrow-dispute-drawer"
      >
        <form className="form-grid" onSubmit={openDispute}>
          <label className="field">
            <span>{t("escrowDisputeReason")}</span>
            <textarea
              required
              minLength={10}
              maxLength={1200}
              rows={4}
              value={disputeReason}
              onChange={(e) => setDisputeReason(e.target.value)}
            />
          </label>
          <label className="field">
            <span>{t("escrowDisputeEvidence")}</span>
            <input
              type="url"
              placeholder="https://..."
              value={disputeEvidence}
              onChange={(e) => setDisputeEvidence(e.target.value)}
            />
          </label>
          <button type="submit" className="button button-danger" disabled={busy}>
            {t("escrowDisputeSubmitBtn")}
          </button>
        </form>
      </SlideOverGlassDrawer>
    </div>
  );
}

// ============================================================================
// 7. Unified Billing & Annual Tax Summary Tab (/app/wallet?tab=tax)
// ============================================================================

interface AnnualTaxSummaryData {
  taxYear: number;
  environment: string;
  totalGrossCreditsMinor: string;
  settledPayoutsMinor: string;
  settledPayoutsCount: number;
  totalCommerceSpendMinor: string;
  ledgerEntriesCount: number;
  categories: { code: string; entriesCount: number; amountMinor: string }[];
}

export function WalletTaxSummaryTab() {
  const { t, locale } = useLocale();
  const currentYear = new Date().getUTCFullYear();
  const [year, setYear] = useState(currentYear);
  const [data, setData] = useState<AnnualTaxSummaryData | null>(null);

  useEffect(() => {
    let active = true;
    api<AnnualTaxSummaryData>(`/wallet/tax-summary?year=${year}`)
      .then((res) => {
        if (active) setData(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [year]);

  const catLabels: Record<string, MessageKey> = {
    VALIDATED_ACTIVITIES: "taxCategoryValidated",
    STOREFRONT: "taxCategoryStorefront",
    DIRECT_SUPPORT: "taxCategorySupport",
    CREATOR_CLUB: "taxCategoryClub",
    DEAL_ESCROW: "taxCategoryEscrow",
    UGC_LICENSE: "taxCategoryUgcLicense",
    OTHER_CREDITS: "taxCategoryOther",
  };

  return (
    <section className="panel" data-testid="wallet-tax-summary-panel">
      <div className="panel-header">
        <div>
          <h3 className="inline-flex-gap">
            <Archive size={17} aria-hidden="true" />
            <span>{t("taxCenterTitle")}</span>
          </h3>
          <p className="field-hint" style={{ marginTop: 4 }}>
            {t("taxCenterSub")}
          </p>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
          <label className="field" style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <span>{t("taxYearLabel")}</span>
            <select
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              data-testid="tax-year-select"
            >
              {[currentYear, currentYear - 1, currentYear - 2].map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </label>
          <a
            href={`/api/wallet/tax-summary.json?year=${year}`}
            className="button button-secondary button-small"
            download
            data-testid="tax-download-json"
          >
            <Download size={13} aria-hidden="true" />
            <span>{t("taxDownloadJson")}</span>
          </a>
          <a
            href={`/api/wallet/tax-summary.pdf?year=${year}`}
            className="button button-secondary button-small"
            target="_blank"
            rel="noopener noreferrer"
            data-testid="tax-download-pdf"
          >
            <FileText size={13} aria-hidden="true" />
            <span>{t("taxDownloadPdf")}</span>
          </a>
          <a
            href={`/api/wallet/tax-summary.zip?year=${year}`}
            className="button button-small"
            download
            data-testid="tax-download-zip"
          >
            <Archive size={13} aria-hidden="true" />
            <span>{t("taxDownloadZip")}</span>
          </a>
        </div>
      </div>

      {data && (
        <>
          <div className="p30-card-grid" style={{ marginTop: 14 }}>
            <div className="p30-item-card p30-item-card--highlight">
              <span className="field-hint">{t("taxTotalCredits")}</span>
              <strong style={{ fontSize: "1.2rem" }}>
                {minorMoney(data.totalGrossCreditsMinor, locale)}
              </strong>
            </div>
            <div className="p30-item-card">
              <span className="field-hint">
                {t("taxTotalPayouts")} ({data.settledPayoutsCount})
              </span>
              <strong style={{ fontSize: "1.2rem" }}>
                {minorMoney(data.settledPayoutsMinor, locale)}
              </strong>
            </div>
            <div className="p30-item-card">
              <span className="field-hint">{t("taxTotalCommerceSpend")}</span>
              <strong style={{ fontSize: "1.2rem" }}>
                {minorMoney(data.totalCommerceSpendMinor, locale)}
              </strong>
            </div>
            <div className="p30-item-card">
              <span className="field-hint">{t("taxEntriesCount")}</span>
              <strong style={{ fontSize: "1.2rem" }}>{data.ledgerEntriesCount}</strong>
            </div>
          </div>

          <div style={{ display: "grid", gap: 6, marginTop: 14 }}>
            {data.categories.map((cat) => (
              <div key={cat.code} className="p30-milestone-row">
                <span>
                  <strong>{t(catLabels[cat.code] ?? "taxCategoryOther")}</strong>{" "}
                  <small className="field-hint">({cat.entriesCount})</small>
                </span>
                <strong>{minorMoney(cat.amountMinor, locale)}</strong>
              </div>
            ))}
          </div>

          <p className="field-hint" style={{ marginTop: 12 }}>
            {t("taxDisclaimer")}
          </p>
        </>
      )}
    </section>
  );
}

// ============================================================================
// 8. Scoped Workspace Read-Only REST API Keys Panel (/app/advertiser?tab=ops)
// ============================================================================

interface WorkspaceApiKeyRow {
  id: string;
  label: string;
  keyPrefix: string;
  scopes: WorkspaceApiKeyScope[];
  allowedCidrs: string;
  expiresAt: string | null;
  useCount: number;
  active: boolean;
}

export function WorkspaceApiKeysPanel({ workspaceId }: { workspaceId?: string }) {
  const { t, locale } = useLocale();
  const [keys, setKeys] = useState<WorkspaceApiKeyRow[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [label, setLabel] = useState("");
  const [scopes, setScopes] = useState<WorkspaceApiKeyScope[]>([
    "campaigns:read",
    "analytics:read",
  ]);
  const [allowedCidrs, setAllowedCidrs] = useState("");
  const [expiresInDays, setExpiresInDays] = useState<30 | 90 | 365>(90);
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ error?: boolean; text: string } | null>(null);

  const wsPath = encodeURIComponent(workspaceId || "self");

  async function reload() {
    try {
      const res = await api<{ keys: WorkspaceApiKeyRow[] }>(`/workspaces/${wsPath}/api-keys`);
      setKeys(res.keys ?? []);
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
  }, [workspaceId]);

  function toggleScope(sc: WorkspaceApiKeyScope) {
    setScopes((prev) =>
      prev.includes(sc) ? (prev.length > 1 ? prev.filter((x) => x !== sc) : prev) : [...prev, sc],
    );
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const res = await api<{ secretKey: string }>(`/workspaces/${wsPath}/api-keys`, {
        label: label.trim(),
        scopes,
        allowedCidrs: allowedCidrs.trim(),
        expiresInDays,
      });
      setRevealedKey(res.secretKey);
      setLabel("");
      setAllowedCidrs("");
      setDrawerOpen(false);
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

  async function revoke(id: string) {
    setBusy(true);
    try {
      await api(`/workspaces/${wsPath}/api-keys/${encodeURIComponent(id)}`, undefined, "DELETE");
      setNotice({ text: t("apiKeysRevoked") });
      await reload();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      id="workspace-api-keys"
      className="panel"
      style={{ marginTop: 18 }}
      data-testid="workspace-api-keys-panel"
    >
      <div className="panel-header">
        <div>
          <h3 className="inline-flex-gap">
            <KeyRound size={17} aria-hidden="true" />
            <span>{t("apiKeysTitle")}</span>
          </h3>
          <p className="field-hint" style={{ marginTop: 4 }}>
            {t("apiKeysSub")}
          </p>
          <p className="field-hint" style={{ marginTop: 2 }}>
            <code>{t("apiKeysEndpointHint")}</code>
          </p>
        </div>
        <button
          type="button"
          className="button button-small"
          onClick={() => setDrawerOpen(true)}
          data-testid="apikey-open-drawer-btn"
        >
          <Plus size={14} aria-hidden="true" />
          <span>{t("apiKeysNewBtn")}</span>
        </button>
      </div>

      {notice && <Notice message={notice.text} error={notice.error} />}

      {revealedKey && (
        <div
          className="p30-secret-reveal"
          style={{ marginTop: 10 }}
          data-testid="apikey-secret-reveal"
        >
          <strong>{t("apiKeysRevealWarning")}</strong>
          <code>{revealedKey}</code>
          <button
            type="button"
            className="button button-secondary button-small"
            style={{ width: "fit-content" }}
            onClick={() => void navigator.clipboard?.writeText(revealedKey)}
          >
            <Copy size={13} aria-hidden="true" />
            <span>{t("copyAction")}</span>
          </button>
        </div>
      )}

      {keys.length === 0 ? (
        <p className="field-hint" style={{ marginTop: 10 }}>
          {t("apiKeysEmpty")}
        </p>
      ) : (
        <div style={{ display: "grid", gap: 8, marginTop: 12 }}>
          {keys.map((k) => (
            <div key={k.id} className="p30-milestone-row" data-testid={`apikey-row-${k.id}`}>
              <div>
                <strong>{k.label}</strong> <code>{k.keyPrefix}…</code>
                <div className="field-hint">
                  {k.scopes.join(", ")} · {k.useCount} req
                  {k.allowedCidrs ? ` · CIDR: ${k.allowedCidrs}` : ""}
                </div>
              </div>
              {k.active && (
                <button
                  type="button"
                  className="button button-secondary button-small"
                  disabled={busy}
                  onClick={() => void revoke(k.id)}
                >
                  {t("apiKeysRevokeBtn")}
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      <SlideOverGlassDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={t("apiKeysTitle")}
        subtitle={t("apiKeysSub")}
        testId="apikey-create-drawer"
      >
        <form className="form-grid" onSubmit={handleCreate}>
          <label className="field">
            <span>{t("apiKeysLabel")}</span>
            <input
              required
              minLength={2}
              maxLength={60}
              placeholder={t("apiKeysLabelPlaceholder")}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              data-testid="apikey-label-input"
            />
          </label>
          <div className="field">
            <span>{t("apiKeysScopes")}</span>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 4 }}>
              {WORKSPACE_API_KEY_SCOPES.map((sc) => (
                <button
                  key={sc}
                  type="button"
                  className={`pill-btn ${scopes.includes(sc) ? "is-active" : ""}`}
                  onClick={() => toggleScope(sc)}
                >
                  {sc}
                </button>
              ))}
            </div>
          </div>
          <label className="field">
            <span>{t("apiKeysCidrs")}</span>
            <input
              placeholder="198.51.100.0/24"
              value={allowedCidrs}
              onChange={(e) => setAllowedCidrs(e.target.value)}
            />
          </label>
          <label className="field">
            <span>{t("apiKeysExpiry")}</span>
            <select
              value={expiresInDays}
              onChange={(e) => setExpiresInDays(Number(e.target.value) as 30 | 90 | 365)}
            >
              <option value={30}>30 jours / days</option>
              <option value={90}>90 jours / days</option>
              <option value={365}>365 jours / days</option>
            </select>
          </label>
          <button type="submit" className="button" disabled={busy} data-testid="apikey-submit-btn">
            {t("apiKeysCreateBtn")}
          </button>
        </form>
      </SlideOverGlassDrawer>
    </section>
  );
}

// ============================================================================
// 9. Anti-Hijack Email Change & Commercial Terms Consent Ledger (/app/security)
// ============================================================================

export function AntiHijackEmailChangePanel({
  initialPending,
}: {
  initialPending?: { newEmail: string; expiresAt: string } | null;
} = {}) {
  const { t, locale } = useLocale();
  const [pending, setPending] = useState<{ newEmail: string; expiresAt: string } | null>(
    initialPending ?? null,
  );
  const [newEmail, setNewEmail] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ error?: boolean; text: string } | null>(null);

  async function reload() {
    try {
      const res = await api<{ pending: { newEmail: string; expiresAt: string } | null }>(
        "/security/email-change",
      );
      setPending(res.pending);
    } catch {
      // non-blocking
    }
  }

  useEffect(() => {
    if (initialPending !== undefined) return;
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void reload();
    });
    return () => {
      active = false;
    };
  }, [initialPending]);

  async function requestChange(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      await api("/security/email-change", {
        newEmail: newEmail.trim(),
        currentPassword,
      });
      setNewEmail("");
      setCurrentPassword("");
      setNotice({ text: t("emailChangeRequested") });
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

  async function cancelChange() {
    setBusy(true);
    try {
      await api("/security/email-change/cancel", {});
      setNotice({ text: t("emailChangeCanceled") });
      await reload();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel" style={{ marginTop: 18 }} data-testid="security-email-change-panel">
      <div className="panel-header">
        <div>
          <h3 className="inline-flex-gap">
            <Mail size={17} aria-hidden="true" />
            <span>{t("emailChangeTitle")}</span>
          </h3>
          <p className="field-hint" style={{ marginTop: 4 }}>
            {t("emailChangeSub")}
          </p>
        </div>
      </div>

      {notice && <Notice message={notice.text} error={notice.error} />}

      {pending && (
        <div className="p30-dispute-banner" style={{ marginTop: 10 }}>
          <span>
            {t("emailChangePendingBanner")} <strong>{pending.newEmail}</strong> (exp.{" "}
            {pending.expiresAt.slice(0, 16).replace("T", " ")})
          </span>
          <button
            type="button"
            className="button button-secondary button-small"
            disabled={busy}
            onClick={() => void cancelChange()}
          >
            {t("emailChangeCancelBtn")}
          </button>
        </div>
      )}

      <form className="stack" onSubmit={requestChange} style={{ gap: 12, marginTop: 12 }}>
        <div className="grid-2">
          <label className="field">
            <span>{t("emailChangeNewLabel")}</span>
            <input
              type="email"
              required
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              data-testid="email-change-new-input"
            />
          </label>
          <label className="field">
            <span>{t("emailChangePasswordLabel")}</span>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              data-testid="email-change-pwd-input"
            />
          </label>
        </div>
        <button
          type="submit"
          className="button button-small"
          style={{ width: "fit-content" }}
          disabled={busy}
          data-testid="email-change-submit-btn"
        >
          {t("emailChangeRequestBtn")}
        </button>
      </form>
    </section>
  );
}

interface TermsConsentRow {
  id: string;
  contextKind: string;
  termsVersion: string;
  termsHashSha256: string;
  acceptedAt: string;
}

export function TermsConsentLedgerPanel({
  initialRecords,
}: {
  initialRecords?: TermsConsentRow[];
} = {}) {
  const { t } = useLocale();
  const [records, setRecords] = useState<TermsConsentRow[]>(initialRecords ?? []);

  useEffect(() => {
    if (initialRecords !== undefined) return;
    let active = true;
    api<{ records: TermsConsentRow[] }>("/security/terms-consents")
      .then((res) => {
        if (active) setRecords(res.records ?? []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [initialRecords]);

  return (
    <section className="panel" style={{ marginTop: 18 }} data-testid="security-terms-ledger-panel">
      <div className="panel-header">
        <div>
          <h3 className="inline-flex-gap">
            <ShieldCheck size={17} aria-hidden="true" />
            <span>{t("termsLedgerTitle")}</span>
          </h3>
          <p className="field-hint" style={{ marginTop: 4 }}>
            {t("termsLedgerSub")}
          </p>
        </div>
      </div>

      {records.length === 0 ? (
        <p className="field-hint" style={{ marginTop: 10 }}>
          {t("termsLedgerEmpty")}
        </p>
      ) : (
        <div style={{ display: "grid", gap: 6, marginTop: 12 }}>
          {records.map((r) => (
            <div key={r.id} className="p30-milestone-row">
              <div>
                <strong>{r.contextKind}</strong> · {t("termsLedgerVersion")} {r.termsVersion}
                <div className="field-hint">
                  {t("termsLedgerHash")}: <code>{r.termsHashSha256.slice(0, 16)}…</code>
                </div>
              </div>
              <span className="field-hint">{r.acceptedAt.slice(0, 10)}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

// ============================================================================
// 10. Admin 4-Eyes MFA Deal Escrow Disputes Queue (/admin?tab=moderation)
// ============================================================================

interface AdminEscrowDisputeRow {
  id: string;
  escrowId: string;
  agreementTitle: string;
  creatorHandle: string | null;
  brandDisplayName: string;
  remainingMinor: string;
  openedByRole: string;
  reason: string;
  status: string;
  resolutionMode: string | null;
  creatorShareBps: number | null;
  firstAdminName: string | null;
}

export function AdminEscrowDisputesQueuePanel() {
  const { t, locale } = useLocale();
  const [disputes, setDisputes] = useState<AdminEscrowDisputeRow[]>([]);
  const [modes, setModes] = useState<Record<string, EscrowDisputeResolutionMode>>({});
  const [pcts, setPcts] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ error?: boolean; text: string } | null>(null);

  async function reload() {
    try {
      const res = await api<{ disputes: AdminEscrowDisputeRow[] }>("/admin/escrow-disputes");
      setDisputes(res.disputes ?? []);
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
  }, []);

  async function submitDecision(d: AdminEscrowDisputeRow) {
    setBusyId(d.id);
    setNotice(null);
    const mode =
      modes[d.id] ??
      ((d.resolutionMode as EscrowDisputeResolutionMode | null) || "RELEASE_TO_CREATOR");
    const pctNum = Math.max(0, Math.min(100, Number(pcts[d.id] ?? "50")));
    const bps =
      mode === "CUSTOM_SPLIT"
        ? d.creatorShareBps !== null && !pcts[d.id]
          ? d.creatorShareBps
          : Math.round(pctNum * 100)
        : undefined;
    try {
      const res = await api<{ stage: "FIRST_APPROVED" | "RESOLVED" }>(
        `/admin/escrow-disputes/${encodeURIComponent(d.id)}/review`,
        {
          resolutionMode: mode,
          ...(bps !== undefined ? { creatorShareBps: bps } : {}),
          note: (notes[d.id] ?? "").trim(),
        },
      );
      setNotice({
        text:
          res.stage === "RESOLVED"
            ? t("adminEscrowDisputeSettled")
            : t("adminEscrowDisputeFirstDone"),
      });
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

  const openList = disputes.filter((d) => d.status !== "RESOLVED");

  return (
    <section className="panel" style={{ marginTop: 18 }} data-testid="admin-escrow-disputes-panel">
      <div className="panel-header">
        <div>
          <h3 className="inline-flex-gap">
            <ShieldAlert size={17} aria-hidden="true" />
            <span>{t("adminEscrowDisputesTitle")}</span>
          </h3>
          <p className="field-hint" style={{ marginTop: 4 }}>
            {t("adminEscrowDisputesSub")}
          </p>
        </div>
        <span className="badge">4-Eyes MFA · {openList.length}</span>
      </div>

      {notice && <Notice message={notice.text} error={notice.error} />}

      {openList.length === 0 ? (
        <p className="field-hint" style={{ marginTop: 10 }}>
          {t("adminEscrowDisputesEmpty")}
        </p>
      ) : (
        <div style={{ display: "grid", gap: 12, marginTop: 12 }}>
          {openList.map((d) => {
            const currentMode =
              modes[d.id] ??
              ((d.resolutionMode as EscrowDisputeResolutionMode | null) || "RELEASE_TO_CREATOR");
            return (
              <article
                key={d.id}
                className="p30-item-card"
                data-testid={`admin-dispute-row-${d.id}`}
              >
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <strong>{d.agreementTitle}</strong>
                  <span className="p30-slot-pill">
                    {d.status} · {minorMoney(d.remainingMinor, locale)}
                  </span>
                </div>
                <p className="field-hint">
                  @{d.creatorHandle ?? "creator"} ↔ {d.brandDisplayName} ({d.openedByRole}):{" "}
                  {d.reason}
                </p>
                {d.firstAdminName && (
                  <p className="field-hint">
                    <Sparkles size={12} aria-hidden="true" /> 1/2 Admin: {d.firstAdminName} (
                    {d.resolutionMode}
                    {d.creatorShareBps !== null
                      ? ` · ${(d.creatorShareBps / 100).toFixed(0)}%`
                      : ""}
                    )
                  </p>
                )}
                <div className="grid-2">
                  <label className="field">
                    <span>{t("adminEscrowDisputeMode")}</span>
                    <select
                      value={currentMode}
                      onChange={(e) =>
                        setModes((prev) => ({
                          ...prev,
                          [d.id]: e.target.value as EscrowDisputeResolutionMode,
                        }))
                      }
                    >
                      <option value="RELEASE_TO_CREATOR">{t("adminEscrowDisputeRelease")}</option>
                      <option value="REFUND_TO_BRAND">{t("adminEscrowDisputeRefund")}</option>
                      <option value="CUSTOM_SPLIT">{t("adminEscrowDisputeSplit")}</option>
                    </select>
                  </label>
                  {currentMode === "CUSTOM_SPLIT" && (
                    <label className="field">
                      <span>{t("adminEscrowDisputeCreatorPct")}</span>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={
                          pcts[d.id] ??
                          (d.creatorShareBps !== null ? String(d.creatorShareBps / 100) : "50")
                        }
                        onChange={(e) => setPcts((prev) => ({ ...prev, [d.id]: e.target.value }))}
                      />
                    </label>
                  )}
                </div>
                <label className="field">
                  <span>{t("adminEscrowDisputeNote")}</span>
                  <input
                    minLength={3}
                    maxLength={400}
                    value={notes[d.id] ?? ""}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [d.id]: e.target.value }))}
                  />
                </label>
                <button
                  type="button"
                  className="button button-small"
                  style={{ width: "fit-content" }}
                  disabled={busyId === d.id || (notes[d.id] ?? "").trim().length < 3}
                  onClick={() => void submitDecision(d)}
                >
                  <CheckCircle2 size={14} aria-hidden="true" />
                  <span>{t("adminEscrowDisputeApproveBtn")}</span>
                </button>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
