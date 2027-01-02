"use client";
import Link from "next/link";
import Image from "next/image";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowUpRight,
  ArrowRight,
  ChevronDown,
  Menu,
  X,
  Globe2,
  LoaderCircle,
  AlertCircle,
  Check,
  Sparkles,
  WifiOff,
} from "lucide-react";
import { useLocale } from "@/i18n/provider";
import { type MessageKey } from "@/i18n/messages";
import { AccessibilityToggles } from "./pass22-a11y-chrome";
import { FooterMerkleFreshnessPill } from "./pass23-footer-pill";
export function Brand({ compact = false }: { compact?: boolean }) {
  const { t } = useLocale();
  return (
    <Link className="brand" href="/" aria-label={t("backHome")}>
      <span className="brand-symbol" aria-hidden="true">
        r
      </span>
      {!compact && <span>ruvora</span>}
    </Link>
  );
}
export function LanguageSwitch() {
  const { t, locale, setLocale } = useLocale();
  return (
    <button
      className="language-switch"
      aria-label={t("language")}
      onClick={() => setLocale(locale === "en" ? "fr" : "en")}
    >
      <Globe2 size={15} />
      {locale.toUpperCase()}
    </button>
  );
}
export function PublicNav() {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [discoverOpen, setDiscoverOpen] = useState(false);
  const discoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!discoverOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setDiscoverOpen(false);
    }
    function onClickOutside(e: MouseEvent) {
      if (discoverRef.current && !discoverRef.current.contains(e.target as Node)) {
        setDiscoverOpen(false);
      }
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onClickOutside);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onClickOutside);
    };
  }, [discoverOpen]);

  function closeMenus() {
    setOpen(false);
    setDiscoverOpen(false);
  }

  return (
    <header className="public-header">
      <div className="nav-inner">
        <Brand />
        <nav className={open ? "public-nav is-open" : "public-nav"} aria-label={t("menu")}>
          <div className="nav-discover-wrap" ref={discoverRef}>
            <button
              type="button"
              className="nav-discover-trigger"
              aria-expanded={discoverOpen}
              aria-haspopup="menu"
              onClick={() => setDiscoverOpen((v) => !v)}
              data-testid="nav-discover-trigger"
            >
              <span>{t("p16NavDiscover")}</span>
              <ChevronDown size={14} aria-hidden="true" />
            </button>
            <div
              className={discoverOpen ? "nav-discover-menu is-open" : "nav-discover-menu"}
              role="menu"
              data-testid="nav-discover-menu"
            >
              <Link
                className="nav-discover-item"
                role="menuitem"
                onClick={closeMenus}
                href="/explore"
              >
                <span>{t("p7NavExplore")}</span>
                <ArrowUpRight size={13} aria-hidden="true" />
              </Link>
              <Link
                className="nav-discover-item"
                role="menuitem"
                onClick={closeMenus}
                href="/deals"
              >
                <span>{t("p12NavDeals")}</span>
                <ArrowUpRight size={13} aria-hidden="true" />
              </Link>
              <Link
                className="nav-discover-item"
                role="menuitem"
                onClick={closeMenus}
                href="/creators"
              >
                <span>{t("navCreators")}</span>
                <ArrowUpRight size={13} aria-hidden="true" />
              </Link>
              <Link
                className="nav-discover-item"
                role="menuitem"
                onClick={closeMenus}
                href="/packs"
              >
                <span>{t("p15NavPacks")}</span>
                <ArrowUpRight size={13} aria-hidden="true" />
              </Link>
              <Link
                className="nav-discover-item"
                role="menuitem"
                onClick={closeMenus}
                href="/status"
              >
                <span>{t("p20StatusNavLabel")}</span>
                <ArrowUpRight size={13} aria-hidden="true" />
              </Link>
              <Link
                className="nav-discover-item"
                role="menuitem"
                onClick={closeMenus}
                href="/guide"
              >
                <span>{t("p22GuideNavLabel")}</span>
                <ArrowUpRight size={13} aria-hidden="true" />
              </Link>
              <Link
                className="nav-discover-item"
                role="menuitem"
                onClick={closeMenus}
                href="/verify-receipt"
              >
                <span>{t("p22VerifyNavLabel")}</span>
                <ArrowUpRight size={13} aria-hidden="true" />
              </Link>
              <Link
                className="nav-discover-item"
                role="menuitem"
                onClick={closeMenus}
                href="/audit-view"
              >
                <span>{t("p22NavAuditView")}</span>
                <ArrowUpRight size={13} aria-hidden="true" />
              </Link>
            </div>
          </div>
          <Link onClick={closeMenus} href="/events">
            {t("navEvents")}
          </Link>
          <Link onClick={closeMenus} href="/pricing">
            {t("p29NavPricing")}
          </Link>
          <Link onClick={closeMenus} href="/economy">
            {t("navEconomy")}
          </Link>
          <div className="p22-mobile-nav-a11y">
            <AccessibilityToggles />
          </div>
        </nav>
        <div className="nav-actions">
          <AccessibilityToggles compact />
          <LanguageSwitch />
          <Link className="login-link" href="/login">
            {t("login")}
          </Link>
          <Link className="button button-small" href="/register">
            {t("getLink")}
            <ArrowUpRight size={16} />
          </Link>
          <button
            className="menu-toggle icon-button"
            onClick={() => setOpen(!open)}
            aria-expanded={open}
            aria-label={open ? t("close") : t("menu")}
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
      </div>
      <PwaOfflineBanner />
    </header>
  );
}
export function PwaOfflineBanner() {
  const { t } = useLocale();
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    const sync = () => setOffline(typeof navigator !== "undefined" && navigator.onLine === false);
    sync();
    window.addEventListener("offline", sync);
    window.addEventListener("online", sync);
    return () => {
      window.removeEventListener("offline", sync);
      window.removeEventListener("online", sync);
    };
  }, []);

  if (!offline) return null;

  return (
    <div className="wrap">
      <div className="pwa-offline-banner" role="status" data-testid="pwa-offline-banner">
        <WifiOff size={16} aria-hidden="true" />
        <div>
          <strong>{t("p20OfflineBannerTitle")}</strong> — <span>{t("p20OfflineBannerBody")}</span>
        </div>
      </div>
    </div>
  );
}
export function ButtonLink({
  children,
  href,
  secondary = false,
  small = false,
}: {
  children: ReactNode;
  href: string;
  secondary?: boolean;
  small?: boolean;
}) {
  return (
    <Link
      href={href}
      className={`button ${secondary ? "button-secondary" : ""} ${small ? "button-small" : ""}`}
    >
      {children}
      <ArrowUpRight size={17} />
    </Link>
  );
}
export function Orb({
  className = "",
  size = 240,
  priority = false,
  loading = "lazy",
  sizes = `${size}px`,
}: {
  className?: string;
  size?: number;
  priority?: boolean;
  loading?: "eager" | "lazy";
  sizes?: string;
}) {
  return (
    <Image
      className={`canonical-orb ${className}`}
      src="/assets/orbs/ruvora-orb.webp"
      alt=""
      width={size}
      height={size}
      priority={priority}
      loading={priority ? "eager" : loading}
      sizes={sizes}
    />
  );
}
export function Eyebrow({ children }: { children: ReactNode }) {
  return <p className="eyebrow">{children}</p>;
}
export function Status({ value }: { value: string }) {
  const { t } = useLocale();
  const key = `status${value}` as MessageKey;
  return <span className={`status status-${value.toLowerCase()}`}>{t(key) || value}</span>;
}
export function Loading() {
  const { t } = useLocale();
  return (
    <div className="loading-state" role="status">
      <LoaderCircle className="spin" size={24} />
      {t("loading")}
    </div>
  );
}
export function Skeleton({ rows = 3 }: { rows?: number }) {
  const { t } = useLocale();
  return (
    <div className="skeleton-panel" role="status" aria-label={t("loading")}>
      <div className="skeleton-line skeleton-title" />
      <div className="skeleton-grid">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="skeleton-card">
            <div className="skeleton-line skeleton-sm" />
            <div className="skeleton-line skeleton-md" />
            <div className="skeleton-line skeleton-lg" />
          </div>
        ))}
      </div>
    </div>
  );
}
export function AvatarBadge({
  avatarUrl,
  name,
  size = 44,
  className = "",
}: {
  avatarUrl?: string | null;
  name: string;
  size?: number;
  className?: string;
}) {
  const initials = (name || "R")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");
  return (
    <span
      className={`avatar-badge ${className}`}
      style={{ width: size, height: size, fontSize: Math.max(12, Math.round(size * 0.36)) }}
    >
      {avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- dynamic Sharp WebP avatar served from /api/avatars/[handle]
        <img
          src={avatarUrl}
          alt={name}
          width={size}
          height={size}
          className="avatar-badge-img"
          loading="lazy"
        />
      ) : (
        <span aria-hidden="true">{initials || "R"}</span>
      )}
    </span>
  );
}
export function Notice({ message, error = false }: { message: string; error?: boolean }) {
  return (
    <div className={`notice ${error ? "notice-error" : ""}`} role={error ? "alert" : "status"}>
      {error ? <AlertCircle size={18} /> : <Check size={18} />}
      <span>{message}</span>
    </div>
  );
}
export function Empty({ children }: { children?: ReactNode }) {
  const { t } = useLocale();
  return (
    <div className="empty-state">
      <Sparkles size={25} />
      <p>{children || t("noRecords")}</p>
    </div>
  );
}
export function Footer() {
  const { t } = useLocale();
  return (
    <footer className="footer wrap">
      <div>
        <Brand />
        <p>{t("footerNote")}</p>
      </div>
      <div className="footer-links">
        <Link href="/pricing">{t("p29NavPricing")}</Link>
        <Link href="/creators">{t("p14NavCreatorsDir")}</Link>
        <Link href="/packs">{t("p15NavPacks")}</Link>
        <Link href="/deals">{t("p12NavDeals")}</Link>
        <Link href="/economy">{t("navEconomy")}</Link>
        <Link href="/guide">{t("p22GuideNavLabel")}</Link>
        <Link href="/verify-receipt">{t("p22VerifyNavLabel")}</Link>
        <Link href="/audit-view">{t("p22NavAuditView")}</Link>
        <Link href="/status">{t("p20StatusNavLabel")}</Link>
        <Link href="/privacy">{t("privacy")}</Link>
        <Link href="/terms">{t("terms")}</Link>
        <a href="/.well-known/security.txt" target="_blank" rel="noreferrer">
          security.txt
        </a>
        <LanguageSwitch />
      </div>
      <div className="footer-bottom">
        <span>{t("copyright")}</span>
        <FooterMerkleFreshnessPill />
        <span>{t("noGuarantee")}</span>
        <ArrowRight size={18} />
      </div>
    </footer>
  );
}
