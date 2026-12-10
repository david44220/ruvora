"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Activity as ActivityIcon,
  Aperture,
  Compass,
  Download,
  FileText,
  Fingerprint,
  LayoutDashboard,
  Link2,
  Megaphone,
  MoreHorizontal,
  Settings,
  Shield,
  Smartphone,
  Trophy,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { useLocale } from "@/i18n/provider";
import { useResource } from "@/lib/hooks";
import { buildRoleAdaptiveMobileNav, type MobileNavItemId } from "@/lib/pass17";
import type { CustomLink, Role } from "@/lib/types";
import { Eyebrow, Loading } from "./ui";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISS_KEY = "ruvora_pwa_banner_dismissed_v1";

export function PwaInstallBanner() {
  const { t } = useLocale();
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [iosHint, setIosHint] = useState(false);
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (isStandalone) return;
    try {
      if (window.localStorage.getItem(DISMISS_KEY) === "1") return;
    } catch {
      // Ignore storage access errors in private mode.
    }

    const ua = window.navigator.userAgent.toLowerCase();
    const isIos = /(iphone|ipad|ipod)/.test(ua) && /safari/.test(ua) && !/crios|fxios/.test(ua);
    if (isIos) {
      queueMicrotask(() => {
        setIosHint(true);
        setDismissed(false);
      });
    }

    const handler = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
      setDismissed(false);
    };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  if (dismissed || (!deferredPrompt && !iosHint)) return null;

  function dismiss() {
    setDismissed(true);
    try {
      window.localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // Ignore storage errors.
    }
  }

  async function install() {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === "accepted") {
      setDeferredPrompt(null);
      setDismissed(true);
    }
  }

  return (
    <div className="pwa-install-banner" role="region" aria-label={t("p7PwaInstallTitle")}>
      <div className="pwa-install-copy">
        <Smartphone size={18} />
        <div>
          <strong>{t("p7PwaInstallTitle")}</strong>
          <small>{iosHint ? t("p7PwaIosHint") : t("p7PwaInstallDesc")}</small>
        </div>
      </div>
      <div className="pwa-install-actions">
        {deferredPrompt && (
          <button type="button" className="button button-small" onClick={() => void install()}>
            <Download size={14} />
            {t("p7PwaInstallBtn")}
          </button>
        )}
        <button
          type="button"
          className="icon-button"
          aria-label={t("p7PwaDismiss")}
          onClick={dismiss}
        >
          <X size={16} />
        </button>
      </div>
    </div>
  );
}

export function MobileBottomNav({ roles = ["USER"] }: { roles?: readonly Role[] }) {
  const { t } = useLocale();
  const pathname = usePathname();
  const [sheetOpen, setSheetOpen] = useState(false);
  const { primary, sheet } = buildRoleAdaptiveMobileNav(roles);

  useEffect(() => {
    if (!sheetOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSheetOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheetOpen]);

  const metaFor = (id: MobileNavItemId) => {
    switch (id) {
      case "home":
        return { label: t("p7MobileTabHome"), icon: <LayoutDashboard size={19} /> };
      case "promote":
        return { label: t("p7MobileTabPromote"), icon: <Megaphone size={19} /> };
      case "offers":
        return { label: t("p7MobileTabOffers"), icon: <Compass size={19} /> };
      case "wallet":
        return { label: t("p7MobileTabWallet"), icon: <Wallet size={19} /> };
      case "advertiser":
        return { label: t("p17MobileTabCampaigns"), icon: <Aperture size={19} /> };
      case "eventStudio":
        return { label: t("p17MobileTabEventStudio"), icon: <Trophy size={19} /> };
      case "creator":
        return { label: t("creatorStudio"), icon: <Fingerprint size={18} /> };
      case "settings":
        return { label: t("p7MobileTabProfile"), icon: <Settings size={18} /> };
      case "security":
        return { label: t("p2AccountSecurity"), icon: <Shield size={18} /> };
      case "activity":
        return { label: t("activity"), icon: <ActivityIcon size={18} /> };
      case "referrals":
        return { label: t("p2Referrals"), icon: <Users size={18} /> };
      case "events":
        return { label: t("navEvents"), icon: <Trophy size={18} /> };
      case "admin":
        return { label: t("admin"), icon: <Shield size={18} /> };
    }
  };

  const sheetHasActive = sheet.some((s) => s.href === pathname);

  return (
    <>
      <nav className="mobile-bottom-nav" aria-label={t("menu")}>
        {primary.map((item) => {
          const active = pathname === item.href;
          const meta = metaFor(item.id);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={active ? "mobile-tab active" : "mobile-tab"}
              aria-current={active ? "page" : undefined}
              onClick={() => setSheetOpen(false)}
            >
              {meta.icon}
              <span>{meta.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          className={sheetOpen || sheetHasActive ? "mobile-tab active" : "mobile-tab"}
          aria-expanded={sheetOpen}
          aria-haspopup="dialog"
          onClick={() => setSheetOpen((v) => !v)}
          data-testid="mobile-nav-more-btn"
        >
          <MoreHorizontal size={19} />
          <span>{t("p17MobileTabMore")}</span>
        </button>
      </nav>

      {sheetOpen && (
        <div
          className="mobile-more-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={t("p17MobileSheetTitle")}
          data-testid="mobile-more-sheet"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSheetOpen(false);
          }}
        >
          <div className="mobile-more-sheet">
            <div className="panel-header" style={{ marginBottom: 4 }}>
              <div>
                <Eyebrow>RUVORA</Eyebrow>
                <strong style={{ fontSize: "1rem" }}>{t("p17MobileSheetTitle")}</strong>
              </div>
              <button
                type="button"
                className="icon-button"
                aria-label={t("close")}
                onClick={() => setSheetOpen(false)}
              >
                <X size={18} />
              </button>
            </div>
            <div className="mobile-more-grid">
              {sheet.map((item) => {
                const meta = metaFor(item.id);
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`mobile-more-link ${active ? "is-active" : ""}`}
                    onClick={() => setSheetOpen(false)}
                  >
                    {meta.icon}
                    <span>{meta.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function MediaKitAndLinksPanel({
  handle,
  customLinks,
}: {
  handle: string | null;
  customLinks: CustomLink[];
}) {
  const { t } = useLocale();
  const clicks = useResource<{ totalClicks: number; byLinkId: Record<string, number> }>(
    "/profiles/link-clicks",
  );

  if (!handle) return null;

  return (
    <section className="panel admin-section">
      <div className="panel-header">
        <div>
          <Eyebrow>{t("p7MediaKitTitle")}</Eyebrow>
          <h3>{t("p7MediaKitTitle")}</h3>
        </div>
        <div className="button-row">
          <Link
            className="button button-small button-secondary"
            href={`/media-kit/${encodeURIComponent(handle)}`}
            data-testid="creator-open-web-mediakit"
          >
            {t("p14MediaKitOpenWeb")}
          </Link>
          <a className="button button-small" href={`/api/media-kit/${encodeURIComponent(handle)}`}>
            <FileText size={15} />
            {t("p7MediaKitBtn")}
          </a>
        </div>
      </div>
      <p className="panel-description">{t("p7MediaKitDesc")}</p>

      <div className="p7-link-telemetry-block">
        <div className="panel-header" style={{ marginBottom: 10 }}>
          <div>
            <strong>{t("p7LinkAnalyticsTitle")}</strong>
            <p className="field-hint" style={{ margin: "4px 0 0" }}>
              {t("p7LinkAnalyticsDesc")}
            </p>
          </div>
          <span className="tag">
            <Link2 size={13} />
            {clicks.data?.totalClicks ?? 0} {t("p7LinkClicksLabel")}
          </span>
        </div>
        {clicks.loading ? (
          <Loading />
        ) : customLinks.length > 0 ? (
          <div className="allocation-list">
            {customLinks.map((link, idx) => {
              const linkId = link.id || `legacy_${idx}`;
              const count = clicks.data?.byLinkId[linkId] ?? 0;
              return (
                <div key={linkId} className="team-member-row">
                  <span>
                    <strong>
                      {link.title}{" "}
                      {link.pinned && <span className="tag">{t("p7LinkPinnedBadge")}</span>}
                    </strong>
                    <small>{link.url}</small>
                  </span>
                  <span className="tag number">
                    {count} {t("p7LinkClicksLabel")}
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="field-hint">{t("noLinks")}</p>
        )}
      </div>
    </section>
  );
}
