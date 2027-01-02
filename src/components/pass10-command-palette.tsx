"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ArrowUpRight, Copy, Search, X } from "lucide-react";
import { useLocale } from "@/i18n/provider";
import { api } from "@/lib/api";
import { filterPaletteCommands, type PaletteCommand } from "@/lib/command-palette";
import { normalizeDensity } from "@/lib/pass14";
import { pushRecentPaletteId, readRecentPaletteIds } from "@/lib/pass16";
import { togglePrivacyEyeStore, toggleSidebarCollapsedStore } from "@/lib/pass17";
import { toggleHighContrastPref, toggleLargeFontPref } from "@/lib/pass22";
import { parseSmartCommandJump, toggleCockpitMode } from "@/lib/pass23";
import { toggleZenMode } from "@/lib/pass24";
import {
  getRecentPages,
  PALETTE_PREFIXES,
  recordRecentPage,
  toggleTableCompact,
  type RecentPageEntry,
} from "@/lib/pass25";
import { setAmbientModeStore, toggleGalleryFocusStore } from "@/lib/pass27";
import { setGlassFrostStore, setWorkspaceLensStore } from "./pass28-public-bento-ux";
import { toggleBgPeekStore } from "./pass30-glass-drawers-dock-depth";
import type { Campaign, DashboardPaletteMeta, User } from "@/lib/types";
import { useToast } from "./toast";

export function CommandPalette({
  user,
  campaigns,
  paletteMeta,
}: {
  user: User;
  campaigns: Campaign[];
  paletteMeta?: DashboardPaletteMeta;
}) {
  const { t, locale, setLocale } = useLocale();
  const { showToast } = useToast();
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [recentIds, setRecentIds] = useState<string[]>(() => readRecentPaletteIds());
  const [recentPages, setRecentPages] = useState<RecentPageEntry[]>(() => getRecentPages());
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!pathname) return;
    recordRecentPage(pathname, pathname);
  }, [pathname]);

  useEffect(() => {
    function onKeyDown(e: globalThis.KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => {
          const next = !prev;
          if (next) {
            setQuery("");
            setActiveIndex(0);
            setRecentIds(readRecentPaletteIds());
            setRecentPages(getRecentPages());
          }
          return next;
        });
      } else if (e.key === "Escape") {
        setOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (open) {
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  const commands = useMemo<PaletteCommand[]>(() => {
    const list: PaletteCommand[] = [
      {
        id: "nav-overview",
        section: "nav",
        label: t("overview"),
        subtitle: "/app",
        href: "/app",
        keywords: ["dashboard", "accueil", "home", "cockpit"],
      },
      {
        id: "nav-promote",
        section: "nav",
        label: t("p6NavPromote"),
        subtitle: "/app/promote",
        href: "/app/promote",
        keywords: ["studio", "social", "tiktok", "instagram", "scripts"],
      },
      {
        id: "nav-opportunities",
        section: "nav",
        label: t("opportunities"),
        subtitle: "/app/opportunities",
        href: "/app/opportunities",
        keywords: ["campaigns", "offres", "ugc", "participer"],
      },
      {
        id: "nav-explore",
        section: "nav",
        label: t("p10CmdExplore"),
        subtitle: "/explore",
        href: "/explore",
        keywords: ["marketplace", "discover", "comparateur", "leaderboard"],
      },
      {
        id: "nav-deals",
        section: "nav",
        label: t("p12CmdActionOpenDeals"),
        subtitle: "/deals",
        href: "/deals",
        keywords: ["deals", "promo", "codes", "bons plans", "reduction"],
      },
      {
        id: "nav-creators-dir",
        section: "nav",
        label: t("p14CmdActionOpenCreators"),
        subtitle: "/creators",
        href: "/creators",
        keywords: ["creators", "createurs", "directory", "annuaire", "media kit"],
      },
      {
        id: "nav-packs-dir",
        section: "pack",
        label: t("p15CmdCollectionsDir"),
        subtitle: "/packs",
        href: "/packs",
        keywords: ["packs", "collections", "selections", "multi-offres", "bundles"],
      },
      {
        id: "nav-economy-trust",
        section: "nav",
        label: t("navEconomy"),
        subtitle: "/economy",
        href: "/economy",
        keywords: ["economy", "economie", "trust", "ledger", "ru", "xp", "margin"],
      },
      {
        id: "nav-wallet",
        section: "nav",
        label: t("rewards"),
        subtitle: "/app/wallet",
        href: "/app/wallet",
        keywords: ["payout", "eur", "ru", "retrait", "wallet", "portefeuille"],
      },
      {
        id: "nav-referrals",
        section: "nav",
        label: t("p2Referrals"),
        subtitle: "/app/referrals",
        href: "/app/referrals",
        keywords: ["parrainage", "invite", "filleul"],
      },
      {
        id: "nav-events",
        section: "nav",
        label: t("navEvents"),
        subtitle: "/app/events",
        href: "/app/events",
        keywords: ["rush", "challenge", "evenements"],
      },
      {
        id: "nav-activity",
        section: "nav",
        label: t("activity"),
        subtitle: "/app/activity",
        href: "/app/activity",
        keywords: ["dispute", "historique", "contestation"],
      },
      {
        id: "nav-settings",
        section: "nav",
        label: t("settings"),
        subtitle: "/app/settings",
        href: "/app/settings",
        keywords: ["profile", "avatar", "theme", "notifications", "parametres"],
      },
      {
        id: "nav-security",
        section: "nav",
        label: t("p2AccountSecurity"),
        subtitle: "/app/security",
        href: "/app/security",
        keywords: ["mfa", "passkey", "rgpd", "gdpr", "securite"],
      },
    ];

    if (user.roles.includes("CREATOR")) {
      list.push({
        id: "nav-creator",
        section: "nav",
        label: t("creatorStudio"),
        subtitle: "/app/creator",
        href: "/app/creator",
        keywords: ["mediakit", "promo", "embed", "audience", "inquiries", "partenariat"],
      });
    }
    if (user.roles.includes("ADVERTISER")) {
      list.push(
        {
          id: "nav-advertiser",
          section: "nav",
          label: t("campaignManager"),
          subtitle: "/app/advertiser",
          href: "/app/advertiser",
          keywords: ["annonceur", "agence", "topup", "budget", "webhook", "audit", "pdf"],
        },
        {
          id: "nav-adv-creators",
          section: "nav",
          label: `${t("campaignManager")} · ${t("p12AdvTabCreators")}`,
          subtitle: "/app/advertiser?tab=creators",
          href: "/app/advertiser?tab=creators",
          keywords: ["ugc", "directory", "annuaire", "createurs"],
        },
        {
          id: "nav-adv-analytics",
          section: "nav",
          label: `${t("campaignManager")} · ${t("p12AdvTabAnalytics")}`,
          subtitle: "/app/advertiser?tab=analytics",
          href: "/app/advertiser?tab=analytics",
          keywords: ["roi", "facture", "invoice", "pdf", "analytics"],
        },
        {
          id: "nav-adv-ops",
          section: "nav",
          label: `${t("campaignManager")} · ${t("p12AdvTabOps")}`,
          subtitle: "/app/advertiser?tab=ops",
          href: "/app/advertiser?tab=ops",
          keywords: ["team", "equipe", "webhook", "audit"],
        },
      );
    }
    if (user.roles.includes("CREATOR") || user.roles.includes("ADVERTISER")) {
      list.push(
        {
          id: "nav-event-studio",
          section: "nav",
          label: t("p2EventStudio"),
          subtitle: "/app/event-studio",
          href: "/app/event-studio",
          keywords: ["sponsor", "prize", "event studio", "simulateur", "cagnotte"],
        },
        {
          id: "nav-event-studio-create",
          section: "nav",
          label: t("p19CmdEventStudioCreate"),
          subtitle: "/app/event-studio?tab=create",
          href: "/app/event-studio?tab=create",
          keywords: ["create event", "creer evenement", "stepper", "10000", "bps", "tiers"],
        },
        {
          id: "nav-event-studio-sim",
          section: "nav",
          label: t("p19CmdEventStudioSim"),
          subtitle: "/app/event-studio?tab=simulator",
          href: "/app/event-studio?tab=simulator",
          keywords: ["prize", "cagnotte", "simulateur", "event simulator", "paliers"],
        },
      );
    }
    if (user.roles.includes("ADMIN")) {
      list.push(
        {
          id: "nav-admin",
          section: "nav",
          label: t("admin"),
          subtitle: "/admin",
          href: "/admin",
          keywords: ["moderation", "review", "distribution", "ops"],
        },
        {
          id: "nav-admin-moderation",
          section: "nav",
          label: t("p19CmdAdminModeration"),
          subtitle: "/admin?tab=moderation",
          href: "/admin?tab=moderation",
          keywords: ["moderation", "4-eyes", "disputes", "payouts", "bio", "litiges"],
        },
        {
          id: "nav-admin-economy",
          section: "nav",
          label: t("p19CmdAdminEconomy"),
          subtitle: "/admin?tab=economy",
          href: "/admin?tab=economy",
          keywords: ["economy", "economie", "rules", "regles", "distribution", "diff"],
        },
        {
          id: "action-admin-lock-sudo",
          section: "action",
          label: t("p21CmdLockSudoTitle"),
          subtitle: t("p21CmdLockSudoSubtitle"),
          href: "/admin",
          actionId: "LOCK_ADMIN_SUDO",
          keywords: ["sudo", "mfa", "lock", "verrouiller", "admin", "security"],
        },
      );
    }
    list.push(
      {
        id: "nav-public-status",
        section: "nav",
        label: t("p21CmdStatusTitle"),
        subtitle: t("p21CmdStatusSubtitle"),
        href: "/status",
        keywords: ["status", "statut", "health", "uptime", "circuit breaker", "ledger"],
      },
      {
        id: "nav-legal-privacy",
        section: "nav",
        label: t("p21CmdPrivacyTitle"),
        subtitle: t("p21CmdPrivacySubtitle"),
        href: "/privacy",
        keywords: ["privacy", "confidentialite", "gdpr", "rgpd", "retention", "aes"],
      },
      {
        id: "nav-legal-terms",
        section: "nav",
        label: t("p21CmdTermsTitle"),
        subtitle: t("p21CmdTermsSubtitle"),
        href: "/terms",
        keywords: ["terms", "conditions", "cgu", "4 systems", "money", "ru", "xp"],
      },
      {
        id: "nav-security-txt",
        section: "nav",
        label: t("p21CmdSecurityTxtTitle"),
        subtitle: t("p21CmdSecurityTxtSubtitle"),
        href: "/.well-known/security.txt",
        external: true,
        keywords: ["security.txt", "rfc9116", "ed25519", "disclosure", "pgp", "signing"],
      },
    );
    if (user.handle) {
      list.push(
        {
          id: "nav-public-profile",
          section: "nav",
          label: `${t("openProfile")} (@${user.handle})`,
          subtitle: `/@${user.handle}`,
          href: `/@${user.handle}`,
          keywords: ["bio", "link", "public", user.handle],
        },
        {
          id: "nav-web-mediakit",
          section: "nav",
          label: `${t("p14CmdActionOpenWebMediaKit")} (@${user.handle})`,
          subtitle: `/media-kit/${user.handle}`,
          href: `/media-kit/${user.handle}`,
          keywords: ["media kit", "mediakit", "tarifs", "rate card", user.handle],
        },
      );
    }

    // Quick Actions (Pass 12 v2 + Pass 18 V4 + Pass 19 V5 Direct Actions)
    const nowUtc = new Date();
    const currentYm = `${nowUtc.getUTCFullYear()}-${String(nowUtc.getUTCMonth() + 1).padStart(2, "0")}`;
    const monthlyZipScope =
      user.roles.includes("ADVERTISER") && !user.roles.includes("CREATOR")
        ? "advertiser"
        : "creator";

    list.push(
      {
        id: "action-open-sha256-verifier",
        section: "action",
        label: t("p19CmdActionVerifier"),
        subtitle: "/economy#sha256-verifier · G+V",
        href: "/economy#sha256-verifier",
        keywords: [
          "sha256",
          "verifier",
          "verificateur",
          "receipt",
          "recu",
          "proof",
          "preuve",
          "gdpr",
          "rgpd",
          "settlement",
          "hash",
        ],
      },
      {
        id: "nav-pass22-guide",
        section: "nav",
        label: t("p22CmdGuide"),
        subtitle: "/guide · G+G",
        href: "/guide",
        keywords: ["guide", "architecture", "zero-trust", "merkle", "transparence", "security"],
      },
      {
        id: "nav-pass22-audit-view",
        section: "nav",
        label: t("p22CmdAuditView"),
        subtitle: "/audit-view · G+U",
        href: "/audit-view",
        keywords: ["audit", "view key", "ruv_vk", "watch-only", "comptable", "zero-pii"],
      },
      {
        id: "nav-pass22-verify-receipt",
        section: "nav",
        label: t("p22CmdVerifyReceipt"),
        subtitle: "/verify-receipt",
        href: "/verify-receipt",
        keywords: ["verify", "receipt", "merkle", "ed25519", "drag", "drop", "permalink"],
      },
      {
        id: "action-toggle-high-contrast",
        section: "action",
        label: t("p22CmdToggleContrast"),
        subtitle: "WCAG AAA",
        href: "#",
        actionId: "TOGGLE_HIGH_CONTRAST",
        keywords: ["contrast", "contraste", "aaa", "wcag", "accessibility", "accessibilite"],
      },
      {
        id: "action-toggle-font-scale",
        section: "action",
        label: t("p22CmdToggleFontScale"),
        subtitle: "+12%",
        href: "#",
        actionId: "TOGGLE_FONT_SCALE",
        keywords: ["font", "text", "texte", "zoom", "large", "112", "accessibility"],
      },
      {
        id: "action-toggle-privacy",
        section: "action",
        label: t("p18CmdTogglePrivacy"),
        subtitle: "Alt+P",
        href: "#",
        actionId: "TOGGLE_PRIVACY_EYE",
        keywords: ["privacy", "discret", "mask", "masquer", "eye", "balance", "solde", "alt+p"],
      },
      {
        id: "action-toggle-density",
        section: "action",
        label: t("p18CmdToggleDensity"),
        subtitle: `${t("p14DensityComfort")} / ${t("p14DensityCompact")}`,
        href: "#",
        actionId: "TOGGLE_DENSITY",
        keywords: ["density", "densite", "compact", "comfort", "confort", "table"],
      },
      {
        id: "action-toggle-sidebar",
        section: "action",
        label: t("p18CmdToggleSidebar"),
        subtitle: "[",
        href: "#",
        actionId: "TOGGLE_SIDEBAR",
        keywords: ["sidebar", "rail", "collapse", "replier", "menu"],
      },
      {
        id: "action-toggle-lang",
        section: "action",
        label: t("p18CmdSwitchLocale"),
        subtitle: locale === "fr" ? "FR → EN" : "EN → FR",
        href: "#",
        actionId: "TOGGLE_LOCALE",
        keywords: ["lang", "langue", "fr", "en", "english", "francais", "switch"],
      },
      {
        id: "action-monthly-zip",
        section: "action",
        label: t("p18CmdDownloadMonthlyZip"),
        subtitle: `/api/accounting/monthly-zip?period=${currentYm}&scope=${monthlyZipScope}`,
        href: `/api/accounting/monthly-zip?period=${currentYm}&scope=${monthlyZipScope}`,
        actionId: "DOWNLOAD_MONTHLY_ZIP",
        keywords: ["zip", "archive", "accounting", "comptable", "statement", "invoice", "sha256"],
      },
      {
        id: "action-new-subid",
        section: "action",
        label: t("p12CmdActionNewSubId"),
        subtitle: "/app/promote?tab=stats",
        href: "/app/promote?tab=stats",
        keywords: ["subid", "tag", "batch", "link", "tracking"],
      },
    );
    if (user.handle) {
      list.push(
        {
          id: "action-copy-public-profile",
          section: "action",
          label: t("p18CmdCopyPublicProfile"),
          subtitle: `/@${user.handle}`,
          href: `/@${user.handle}`,
          copyValue: `/@${user.handle}`,
          keywords: ["copy", "copier", "ruvora link", "handle", user.handle],
        },
        {
          id: "action-media-kit-pdf",
          section: "action",
          label: t("p12CmdActionMediaKitPdf"),
          subtitle: `/api/media-kit/${user.handle}`,
          href: `/api/media-kit/${encodeURIComponent(user.handle)}`,
          external: true,
          keywords: ["pdf", "mediakit", "kit", "download", "telecharger"],
        },
      );
    }

    // 4 Promotion Studio deep-links
    list.push(
      {
        id: "studio-tab-studio",
        section: "studio",
        label: `${t("p6NavPromote")} · ${t("p10TabStudio")}`,
        subtitle: "/app/promote?tab=studio",
        href: "/app/promote?tab=studio",
        keywords: ["carousel", "reels", "shorts", "tiktok", "story", "qr", "og"],
      },
      {
        id: "studio-tab-packs",
        section: "studio",
        label: `${t("p6NavPromote")} · ${t("p10TabPacks")}`,
        subtitle: "/app/promote?tab=packs",
        href: "/app/promote?tab=packs",
        keywords: ["collection", "vitrine", "showcase", "vanity", "bridge", "embed"],
      },
      {
        id: "studio-tab-audience",
        section: "studio",
        label: `${t("p6NavPromote")} · ${t("p10TabAudience")}`,
        subtitle: "/app/promote?tab=audience",
        href: "/app/promote?tab=audience",
        keywords: ["newsletter", "subscribers", "planner", "ics", "streak", "badges", "drop"],
      },
      {
        id: "studio-tab-stats",
        section: "studio",
        label: `${t("p6NavPromote")} · ${t("p10TabStats")}`,
        subtitle: "/app/promote?tab=stats",
        href: "/app/promote?tab=stats",
        keywords: ["analytics", "clicks", "liens", "stats", "csv", "subid"],
      },
    );

    // Creator Collection Packs
    for (const pack of paletteMeta?.packs ?? []) {
      list.push({
        id: `pack-${pack.id}`,
        section: "pack",
        label: pack.title,
        subtitle: pack.url,
        href: pack.url,
        keywords: ["pack", "collection", pack.slug, pack.title],
      });
    }

    // Creator Promo Codes (1-click copy via palette!)
    for (const promo of paletteMeta?.promoCodes ?? []) {
      list.push({
        id: `promo-${promo.code}`,
        section: "promo",
        label: promo.code,
        subtitle: `${promo.campaignName} · ${t("p12DealsCopyCode")}`,
        href: "/app/creator",
        copyValue: promo.code,
        keywords: ["promo", "code", promo.code, promo.campaignName],
      });
    }

    // Creator Post-Tags (subId)
    for (const item of paletteMeta?.subIds ?? []) {
      list.push({
        id: `subid-${item.id}`,
        section: "subid",
        label: `#${item.subId}`,
        subtitle: `${item.socialChannel} · ${item.url}`,
        href: "/app/promote?tab=stats",
        copyValue: item.url,
        keywords: ["subid", "tag", item.subId, item.socialChannel],
      });
    }

    // Active campaigns quick-jump
    const active = campaigns.filter((c) => c.state === "ACTIVE").slice(0, 8);
    for (const c of active) {
      list.push({
        id: `camp-${c.id}`,
        section: "campaign",
        label: c.name,
        subtitle: `${t("p10CmdPromoteCampaign")} · ${c.objective}`,
        href: `/app/promote?tab=studio&campaign=${encodeURIComponent(c.id)}`,
        keywords: ["campaign", "offre", c.objective, c.name],
      });
    }

    // Active Sponsored Events quick-jump (Pass 19 V5)
    for (const ev of paletteMeta?.events ?? []) {
      list.push({
        id: `event-${ev.id}`,
        section: "event",
        label: ev.title,
        subtitle: `/events/${ev.slug}`,
        href: `/events/${encodeURIComponent(ev.slug)}`,
        keywords: ["event", "evenement", "rush", "podium", "kit", ev.slug, ev.title],
      });
    }

    // Contextual commands for the current page (Pass 16 V3)
    if (user.handle) {
      list.unshift({
        id: "ctx-copy-public-link",
        section: "contextual",
        label: t("p16CmdCopyPublicLink"),
        subtitle: `/@${user.handle}`,
        href: `/@${user.handle}`,
        copyValue: `/@${user.handle}`,
        keywords: ["copy", "copier", "ruvora link", "profile", user.handle],
      });
    }
    if (pathname?.startsWith("/app/wallet")) {
      list.unshift({
        id: "ctx-wallet-payouts",
        section: "contextual",
        label: t("p16CmdOpenWalletPayouts"),
        subtitle: "/app/wallet?tab=payouts",
        href: "/app/wallet?tab=payouts",
        keywords: ["payout", "retrait", "pdf", "statement", "releve"],
      });
    }
    if (pathname?.startsWith("/app/promote") || pathname?.startsWith("/app/creator")) {
      list.unshift({
        id: "ctx-editorial-calendar",
        section: "contextual",
        label: t("p16CmdOpenEditorialCal"),
        subtitle: "/app/promote?tab=audience",
        href: "/app/promote?tab=audience",
        keywords: ["calendar", "calendrier", "ics", "editorial", "planning"],
      });
    }

    // Pass 23: Cockpit Essentiel/Complet toggle + Proof of Liabilities + Canary Honeytokens + Creator Monetization
    list.push(
      {
        id: "action-toggle-cockpit-mode",
        section: "action",
        label: t("p23CmdToggleCockpit"),
        subtitle: "/app",
        href: "/app",
        actionId: "TOGGLE_COCKPIT_MODE",
        keywords: ["cockpit", "essentiel", "essential", "complet", "full", "mode", "vue"],
      },
      {
        id: "nav-pol-merkle-sum",
        section: "nav",
        label: t("p23CmdJumpPol"),
        subtitle: "/app/wallet#proof-of-liabilities",
        href: "/app/wallet#proof-of-liabilities",
        keywords: ["pol", "liabilities", "passif", "merkle-sum", "merkle", "solvency", "proof"],
      },
      {
        id: "nav-canary-honeytokens",
        section: "nav",
        label: t("p23CmdJumpCanary"),
        subtitle: "/app/security?tab=audit",
        href: "/app/security?tab=audit",
        keywords: ["canary", "honeytoken", "leurre", "view key", "audit", "zero-trust"],
      },
      {
        id: "nav-creator-monetization",
        section: "nav",
        label: t("p23CmdJumpMonetization"),
        subtitle: "/app/creator?tab=monetization",
        href: "/app/creator?tab=monetization",
        keywords: ["monetization", "attestation", "performance", "creator", "mediakit", "g+m"],
      },
      {
        id: "action-toggle-zen-mode",
        section: "action",
        label: t("p24CmdToggleZen"),
        subtitle: "Zen [data-zen]",
        href: pathname || "/guide",
        actionId: "TOGGLE_ZEN_MODE",
        keywords: ["zen", "lecture", "reading", "focus", "distraction", "calme"],
      },
      {
        id: "action-download-audit-pack",
        section: "action",
        label: t("p24CmdAuditPack"),
        subtitle: "/api/wallet/audit-pack.json",
        href: "/api/wallet/audit-pack.json?download=1",
        actionId: "DOWNLOAD_MONTHLY_ZIP",
        keywords: ["audit", "pack", "wallet", "pdf", "json", "merkle", "pol", "period"],
      },
    );

    if (user.roles.includes("ADMIN")) {
      list.push({
        id: "action-admin-siem-ndjson",
        section: "action",
        label: t("p24CmdSiemNdjson"),
        subtitle: "/api/admin/exports/audit.jsonl",
        href: "/api/admin/exports/audit.jsonl",
        actionId: "DOWNLOAD_MONTHLY_ZIP",
        keywords: ["siem", "ndjson", "cef", "audit", "soc", "logs", "admin"],
      });
    }
    if (user.roles.includes("ADVERTISER")) {
      list.push({
        id: "nav-adv-ab-ztest",
        section: "nav",
        label: t("p24CmdAbZTest"),
        subtitle: "/app/advertiser?tab=analytics#ab-significance-ztest",
        href: "/app/advertiser?tab=analytics#ab-significance-ztest",
        keywords: ["ab", "ztest", "significance", "statistique", "p-value", "variant"],
      });
    }

    // Pass 25: Travel Vault Lock, Recovery Kit PDF, Closure Check, Guard Sim, Batch Verifier, Blocked Domains, Compact Columns
    list.push(
      {
        id: "p25-travel-lock",
        section: "nav",
        label: t("p25CmdkTravelLock"),
        subtitle: "/app/security?tab=sessions",
        href: "/app/security?tab=sessions",
        prefixes: ["@sec"],
        keywords: ["travel", "voyage", "lock", "verrou", "ip", "cidr", "allowlist", "security"],
      },
      {
        id: "p25-recovery-kit-pdf",
        section: "action",
        label: t("p25CmdkRecoveryKit"),
        subtitle: "/api/security/recovery-kit.pdf",
        href: "/api/security/recovery-kit.pdf",
        actionId: "DOWNLOAD_MONTHLY_ZIP",
        prefixes: ["@sec"],
        keywords: ["recovery", "kit", "pdf", "cold", "froid", "backup", "zero-secret"],
      },
      {
        id: "p25-closure-check",
        section: "nav",
        label: t("p25CmdkClosureCheck"),
        subtitle: "/app/security?tab=passkeys",
        href: "/app/security?tab=passkeys",
        prefixes: ["@sec"],
        keywords: ["closure", "cloture", "gdpr", "rgpd", "preflight", "erasure", "art 17"],
      },
      {
        id: "p25-guard-simulator",
        section: "nav",
        label: t("p25CmdkGuardSim"),
        subtitle: "/app/wallet?tab=payouts",
        href: "/app/wallet?tab=payouts",
        prefixes: ["@wallet", "@sec"],
        keywords: ["guard", "simulate", "simulator", "dry-run", "payout", "retrait", "wallet"],
      },
      {
        id: "p25-batch-rollback-verifier",
        section: "nav",
        label: t("p25CmdkBatchVerify"),
        subtitle: "/verify-receipt",
        href: "/verify-receipt",
        prefixes: ["@verify"],
        keywords: [
          "batch",
          "rollback",
          "anti-rollback",
          "merkle",
          "checkpoint",
          "verify",
          "offline",
        ],
      },
      {
        id: "p25-toggle-table-compact",
        section: "action",
        label: t("p25CmdkToggleCompact"),
        subtitle: `${t("p25TableCompactLabel")} / ${t("p25TableFullLabel")}`,
        href: pathname || "/app/wallet",
        actionId: "TOGGLE_TABLE_COMPACT",
        prefixes: ["@wallet", "@admin"],
        keywords: ["compact", "columns", "colonnes", "table", "tableau", "density"],
      },
      {
        id: "p26-document-anchors",
        section: "nav",
        label: t("p26CmdDocumentAnchors"),
        subtitle: "/app/security?tab=passkeys#document-anchor-card",
        href: "/app/security?tab=passkeys#document-anchor-card",
        prefixes: ["@sec", "@verify"],
        keywords: [
          "anchor",
          "ancrage",
          "zero-upload",
          "document",
          "sha256",
          "proof",
          "preuve",
          "contract",
          "contrat",
        ],
      },
      {
        id: "p26-key-pinning",
        section: "nav",
        label: t("p26CmdKeyPinning"),
        subtitle: "/verify-receipt",
        href: "/verify-receipt",
        prefixes: ["@verify", "@sec"],
        keywords: ["pin", "pinning", "fingerprint", "empreinte", "ed25519", "rfc9530", "digest"],
      },
      {
        id: "p27-ambience-gallery",
        section: "action",
        label: t("p27CmdAmbienceGallery"),
        subtitle: "Galerie · Smoked Glass",
        href: pathname,
        actionId: "SET_AMBIENCE_GALLERY",
        keywords: ["ambience", "ambiance", "gallery", "galerie", "background", "fond", "glass"],
      },
      {
        id: "p27-ambience-balanced",
        section: "action",
        label: t("p27CmdAmbienceBalanced"),
        subtitle: "Équilibré · Smoked Glass",
        href: pathname,
        actionId: "SET_AMBIENCE_BALANCED",
        keywords: ["ambience", "ambiance", "balanced", "equilibre", "background", "fond"],
      },
      {
        id: "p27-ambience-minimal",
        section: "action",
        label: t("p27CmdAmbienceMinimal"),
        subtitle: "Minimal · Focus",
        href: pathname,
        actionId: "SET_AMBIENCE_MINIMAL",
        keywords: ["ambience", "ambiance", "minimal", "calm", "background", "fond"],
      },
      {
        id: "p27-gallery-focus",
        section: "action",
        label: t("p27CmdGalleryFocus"),
        subtitle: "Alt+B",
        href: pathname,
        actionId: "TOGGLE_GALLERY_FOCUS",
        keywords: ["gallery", "galerie", "focus", "margins", "marges", "artwork", "alt+b"],
      },
      {
        id: "p27-weekly-brief-pdf",
        section: "action",
        label: t("p27CmdWeeklyBriefPdf"),
        subtitle: "/api/dashboard/weekly-brief.pdf",
        href: "/api/dashboard/weekly-brief.pdf",
        actionId: "DOWNLOAD_MONTHLY_ZIP",
        prefixes: ["@wallet", "@verify"],
        keywords: ["weekly", "brief", "hebdo", "hebdomadaire", "pdf", "ed25519", "signed"],
      },
      {
        id: "p27-alert-rules",
        section: "nav",
        label: t("p27CmdAlertRules"),
        subtitle: "/app/settings#alert-rules-card",
        href: "/app/settings#alert-rules-card",
        prefixes: ["@sec"],
        keywords: ["alert", "alerte", "threshold", "seuil", "rules", "regles", "budget"],
      },
      {
        id: "p27-budget-simulator",
        section: "nav",
        label: t("p27CmdBudgetSimulator"),
        subtitle: "/economy#budget-split-simulator",
        href: "/economy#budget-split-simulator",
        prefixes: ["@wallet"],
        keywords: ["budget", "split", "simulator", "simulateur", "escrow", "sequestre", "creators"],
      },
      // Pass 28 Command Palette V13: Frost Intensity, Workspace Lens, Storefront & Revenue P&L
      {
        id: "p28-frost-light",
        section: "action",
        label: t("p28CmdFrostLight"),
        subtitle: "Glass · Light",
        href: pathname,
        actionId: "SET_FROST_LIGHT",
        keywords: ["frost", "verre", "glass", "light", "leger", "blur"],
      },
      {
        id: "p28-frost-signature",
        section: "action",
        label: t("p28CmdFrostSignature"),
        subtitle: "Glass · Signature",
        href: pathname,
        actionId: "SET_FROST_SIGNATURE",
        keywords: ["frost", "verre", "glass", "signature", "blur"],
      },
      {
        id: "p28-frost-dense",
        section: "action",
        label: t("p28CmdFrostDense"),
        subtitle: "Glass · Dense",
        href: pathname,
        actionId: "SET_FROST_DENSE",
        keywords: ["frost", "verre", "glass", "dense", "focus", "blur"],
      },
      {
        id: "p28-lens-all",
        section: "action",
        label: t("p28CmdLensAll"),
        subtitle: "Sidebar Lens",
        href: pathname,
        actionId: "SET_LENS_ALL",
        keywords: ["lens", "filtre", "role", "all", "tous", "sidebar"],
      },
    );
    if (user.roles.includes("CREATOR")) {
      list.push(
        {
          id: "p28-lens-creator",
          section: "action",
          label: t("p28CmdLensCreator"),
          subtitle: "Sidebar Lens",
          href: pathname,
          actionId: "SET_LENS_CREATOR",
          keywords: ["lens", "filtre", "role", "creator", "createur"],
        },
        {
          id: "p28-creator-storefront",
          section: "nav",
          label: t("p28CmdStorefront"),
          subtitle: "/app/creator?tab=monetization",
          href: "/app/creator?tab=monetization",
          prefixes: ["@wallet"],
          keywords: ["store", "boutique", "tip", "soutien", "digital", "product", "commerce"],
        },
      );
    }
    if (user.roles.includes("ADVERTISER")) {
      list.push(
        {
          id: "p28-lens-advertiser",
          section: "action",
          label: t("p28CmdLensAdvertiser"),
          subtitle: "Sidebar Lens",
          href: pathname,
          actionId: "SET_LENS_ADVERTISER",
          keywords: ["lens", "filtre", "role", "advertiser", "annonceur"],
        },
        {
          id: "p26-executive-digest",
          section: "nav",
          label: t("p26CmdExecutiveDigest"),
          subtitle: "/app/advertiser?tab=ops",
          href: "/app/advertiser?tab=ops",
          prefixes: ["@wallet"],
          keywords: [
            "digest",
            "executive",
            "exécutif",
            "agency",
            "agence",
            "pdf",
            "csv",
            "runway",
            "saas",
          ],
        },
      );
    }
    if (user.roles.includes("ADMIN")) {
      list.push(
        {
          id: "p28-admin-revenue-pnl",
          section: "nav",
          label: t("p28CmdRevenuePnl"),
          subtitle: "/admin?tab=economy#admin-revenue-pnl",
          href: "/admin?tab=economy#admin-revenue-pnl",
          prefixes: ["@admin", "@wallet", "@verify"],
          keywords: [
            "revenue",
            "revenus",
            "pnl",
            "marge",
            "margin",
            "saas",
            "boost",
            "store",
            "platform",
          ],
        },
        {
          id: "p25-admin-blocked-domains",
          section: "nav",
          label: t("p25CmdkBlockedDomains"),
          subtitle: "/admin?tab=audit",
          href: "/admin?tab=audit",
          prefixes: ["@admin", "@sec"],
          keywords: [
            "blocked",
            "domains",
            "homoglyph",
            "idn",
            "backup",
            "attestation",
            "dossier",
            "360",
            "admin",
          ],
        },
        {
          id: "p26-admin-audit-chain-proof",
          section: "nav",
          label: t("p26CmdAuditChainProof"),
          subtitle: "/admin?tab=audit#admin-audit-chain-proof-card",
          href: "/admin?tab=audit#admin-audit-chain-proof-card",
          prefixes: ["@admin", "@sec", "@verify"],
          keywords: [
            "audit",
            "chain",
            "chaîne",
            "proof",
            "preuve",
            "dry-run",
            "policy",
            "simulateur",
            "ip-jump",
            "burst",
          ],
        },
      );
    }

    // Pass 29: Command Palette V14 — /pricing, Creator Pro, Storefront Promos, KYB Seal, Event Co-Hosts
    list.push({
      id: "p29-pricing-page",
      section: "nav",
      label: t("p29CmdPricing"),
      subtitle: "/pricing",
      href: "/pricing",
      keywords: [
        "pricing",
        "tarifs",
        "plans",
        "fees",
        "frais",
        "roi",
        "calculator",
        "pro",
        "agency",
      ],
    });
    if (user.roles.includes("CREATOR")) {
      list.push(
        {
          id: "p29-creator-pro",
          section: "nav",
          label: t("p29CmdCreatorPro"),
          subtitle: "/app/creator?tab=monetization",
          href: "/app/creator?tab=monetization",
          keywords: [
            "creator pro",
            "createur pro",
            "media kit",
            "theme",
            "white-label",
            "3%",
            "97%",
          ],
        },
        {
          id: "p29-store-promos",
          section: "nav",
          label: t("p29CmdStorePromos"),
          subtitle: "/app/creator?tab=monetization",
          href: "/app/creator?tab=monetization",
          keywords: ["promo", "code", "discount", "remise", "boutique", "store", "spotlight"],
        },
      );
    }
    if (user.roles.includes("ADVERTISER")) {
      list.push({
        id: "p29-kyb-seal",
        section: "nav",
        label: t("p29CmdKybSeal"),
        subtitle: "/app/advertiser?tab=ops",
        href: "/app/advertiser?tab=ops",
        keywords: [
          "kyb",
          "verified brand",
          "marque verifiee",
          "sceau",
          "escrow",
          "sequestre",
          "deal room",
        ],
      });
    }
    if (user.roles.includes("CREATOR") || user.roles.includes("ADVERTISER")) {
      list.push({
        id: "p29-event-cohosts",
        section: "nav",
        label: t("p29CmdEventCoHosts"),
        subtitle: "/app/event-studio",
        href: "/app/event-studio",
        keywords: ["co-host", "cohost", "co-animateur", "event", "evenement", "invite"],
      });
    }

    // Pass 30: Command Palette V15 — @club, @tax, @licenses, @keys, @booking & Alt+G Background Peek
    list.push(
      {
        id: "p30-wallet-tax",
        section: "nav",
        label: t("cmdkTax"),
        subtitle: "@tax · /app/wallet?tab=tax",
        href: "/app/wallet?tab=tax",
        prefixes: ["@wallet", "@verify"],
        keywords: ["@tax", "tax", "fiscal", "comptable", "annual", "annuel", "zip", "pdf"],
      },
      {
        id: "p30-bg-peek",
        section: "action",
        label: t("cmdkBgPeek"),
        subtitle: "Alt+G",
        href: pathname,
        actionId: "TOGGLE_BG_PEEK",
        keywords: ["peek", "background", "artwork", "fond", "alt+g", "depth", "gallery"],
      },
    );
    if (user.roles.includes("CREATOR")) {
      list.push(
        {
          id: "p30-creator-club",
          section: "nav",
          label: t("cmdkClub"),
          subtitle: "@club · /app/creator?tab=monetization#creator-club-manager",
          href: "/app/creator?tab=monetization#creator-club-manager",
          prefixes: ["@wallet"],
          keywords: ["@club", "club", "prive", "private", "membership", "bundle", "bundles"],
        },
        {
          id: "p30-creator-booking",
          section: "nav",
          label: t("cmdkBooking"),
          subtitle: "@booking · /app/creator?tab=monetization#creator-booking-manager",
          href: "/app/creator?tab=monetization#creator-booking-manager",
          keywords: ["@booking", "booking", "calendar", "calendrier", "creneaux", "slots"],
        },
      );
    }
    if (user.roles.includes("ADVERTISER")) {
      list.push(
        {
          id: "p30-ugc-licenses",
          section: "nav",
          label: t("cmdkLicenses"),
          subtitle: "@licenses · /app/advertiser?tab=ops#ugc-usage-licenses",
          href: "/app/advertiser?tab=ops#ugc-usage-licenses",
          prefixes: ["@wallet", "@verify"],
          keywords: ["@licenses", "license", "licence", "ugc", "whitelisting", "paid", "media"],
        },
        {
          id: "p30-workspace-api-keys",
          section: "nav",
          label: t("cmdkKeys"),
          subtitle: "@keys · /app/advertiser?tab=ops#workspace-api-keys",
          href: "/app/advertiser?tab=ops#workspace-api-keys",
          prefixes: ["@sec"],
          keywords: ["@keys", "api", "key", "cle", "bearer", "ruv_ak", "rest", "cidr"],
        },
      );
    } else if (user.roles.includes("CREATOR")) {
      list.push({
        id: "p30-ugc-licenses-creator",
        section: "nav",
        label: t("cmdkLicenses"),
        subtitle: "@licenses · /app/creator?tab=monetization#ugc-usage-licenses",
        href: "/app/creator?tab=monetization#ugc-usage-licenses",
        prefixes: ["@wallet", "@verify"],
        keywords: ["@licenses", "license", "licence", "ugc", "whitelisting", "paid", "media"],
      });
    }

    return list;
  }, [user, campaigns, paletteMeta, t, locale, pathname]);

  const filtered = useMemo(() => {
    const base = filterPaletteCommands(commands, query);
    const trimmedLower = query.trim().toLowerCase();
    const isPrefix = PALETTE_PREFIXES.some(
      (p) => trimmedLower === p || trimmedLower.startsWith(`${p} `),
    );
    const isPass30Shortcut = ["@club", "@tax", "@licenses", "@keys", "@booking"].some(
      (s) => trimmedLower === s || trimmedLower.startsWith(`${s} `),
    );
    if (isPrefix || isPass30Shortcut) return base;
    const jump = parseSmartCommandJump(query, user.roles.includes("ADMIN"));
    if (!jump) return base;
    const label =
      jump.kind === "HANDLE"
        ? t("p23CmdJumpProfile").replace("{handle}", jump.label.replace(/^\/?@/, ""))
        : t("p23CmdJumpWatermark").replace("{code}", jump.label);
    const smartItem: PaletteCommand = {
      id: `smart-jump-${jump.kind.toLowerCase()}`,
      section: "contextual",
      label,
      subtitle: jump.href,
      href: jump.href,
      keywords: [query],
    };
    return [smartItem, ...base.filter((item) => item.id !== smartItem.id)];
  }, [commands, query, user.roles, t]);
  const safeIndex = Math.min(activeIndex, Math.max(0, filtered.length - 1));

  function openPalette() {
    setQuery("");
    setActiveIndex(0);
    setRecentIds(readRecentPaletteIds());
    setRecentPages(getRecentPages());
    setOpen(true);
  }

  function selectCommand(cmd: PaletteCommand) {
    setRecentIds(pushRecentPaletteId(cmd.id));
    setOpen(false);
    setQuery("");
    if (cmd.actionId === "TOGGLE_LOCALE") {
      setLocale(locale === "en" ? "fr" : "en");
      showToast(locale === "en" ? "Langue : Français" : "Language: English", "info");
      return;
    }
    if (cmd.actionId === "TOGGLE_PRIVACY_EYE") {
      togglePrivacyEyeStore();
      showToast(t("p18CmdExecutedToast"), "info");
      return;
    }
    if (cmd.actionId === "TOGGLE_BG_PEEK") {
      toggleBgPeekStore();
      showToast(t("ambientBgPeekBtn"), "info");
      return;
    }
    if (cmd.actionId === "SET_AMBIENCE_GALLERY") {
      setAmbientModeStore("gallery");
      showToast(`${t("p27AmbienceHeading")}: ${t("p27AmbienceGallery")}`, "info");
      return;
    }
    if (cmd.actionId === "SET_AMBIENCE_BALANCED") {
      setAmbientModeStore("balanced");
      showToast(`${t("p27AmbienceHeading")}: ${t("p27AmbienceBalanced")}`, "info");
      return;
    }
    if (cmd.actionId === "SET_AMBIENCE_MINIMAL") {
      setAmbientModeStore("minimal");
      showToast(`${t("p27AmbienceHeading")}: ${t("p27AmbienceMinimal")}`, "info");
      return;
    }
    if (cmd.actionId === "TOGGLE_GALLERY_FOCUS") {
      const active = toggleGalleryFocusStore();
      showToast(`${t("p27GalleryFocusLabel")}: ${active ? "ON" : "OFF"}`, "info");
      return;
    }
    if (cmd.actionId === "SET_FROST_LIGHT") {
      setGlassFrostStore("light");
      showToast(`${t("p28FrostTitle")}: ${t("p28FrostLight")}`, "info");
      return;
    }
    if (cmd.actionId === "SET_FROST_SIGNATURE") {
      setGlassFrostStore("signature");
      showToast(`${t("p28FrostTitle")}: ${t("p28FrostSignature")}`, "info");
      return;
    }
    if (cmd.actionId === "SET_FROST_DENSE") {
      setGlassFrostStore("dense");
      showToast(`${t("p28FrostTitle")}: ${t("p28FrostDense")}`, "info");
      return;
    }
    if (cmd.actionId === "SET_LENS_ALL") {
      setWorkspaceLensStore("all");
      showToast(`${t("p28LensLabel")}: ${t("p28LensAll")}`, "info");
      return;
    }
    if (cmd.actionId === "SET_LENS_CREATOR") {
      setWorkspaceLensStore("creator");
      showToast(`${t("p28LensLabel")}: ${t("p28LensCreator")}`, "info");
      return;
    }
    if (cmd.actionId === "SET_LENS_ADVERTISER") {
      setWorkspaceLensStore("advertiser");
      showToast(`${t("p28LensLabel")}: ${t("p28LensAdvertiser")}`, "info");
      return;
    }
    if (cmd.actionId === "SET_LENS_ADMIN") {
      setWorkspaceLensStore("admin");
      showToast(`${t("p28LensLabel")}: ${t("p28LensAdmin")}`, "info");
      return;
    }
    if (cmd.actionId === "TOGGLE_DENSITY") {
      try {
        const cur = normalizeDensity(window.localStorage.getItem("ruvora_density"));
        const next = cur === "comfort" ? "compact" : "comfort";
        window.localStorage.setItem("ruvora_density", next);
        window.dispatchEvent(new Event("ruvora-density-change"));
      } catch {
        // Ignore restricted storage
      }
      showToast(t("p18CmdExecutedToast"), "info");
      return;
    }
    if (cmd.actionId === "TOGGLE_TABLE_COMPACT") {
      const next = toggleTableCompact();
      showToast(next ? t("p25TableCompactLabel") : t("p25TableFullLabel"), "info");
      return;
    }
    if (cmd.actionId === "TOGGLE_SIDEBAR") {
      toggleSidebarCollapsedStore();
      showToast(t("p18CmdExecutedToast"), "info");
      return;
    }
    if (cmd.actionId === "TOGGLE_COCKPIT_MODE") {
      const next = toggleCockpitMode();
      showToast(
        `${t("p23CockpitModeLabel")}: ${t(next === "essential" ? "p23CockpitModeEssential" : "p23CockpitModeFull")}`,
        "info",
      );
      if (pathname !== "/app") {
        router.push("/app");
      }
      return;
    }
    if (cmd.actionId === "TOGGLE_ZEN_MODE") {
      const next = toggleZenMode();
      showToast(t(next ? "p24ZenEnterBtn" : "p24ZenExitBtn"), "info");
      return;
    }
    if (cmd.actionId === "TOGGLE_HIGH_CONTRAST") {
      const enabled = toggleHighContrastPref();
      showToast(t(enabled ? "p22A11yContrastOn" : "p22A11yContrastOff"), "info");
      return;
    }
    if (cmd.actionId === "TOGGLE_FONT_SCALE") {
      const enabled = toggleLargeFontPref();
      showToast(t(enabled ? "p22A11yFontLargeOn" : "p22A11yFontLargeOff"), "info");
      return;
    }
    if (cmd.actionId === "LOCK_ADMIN_SUDO") {
      void api("/security/mfa/lock", {})
        .then(() => {
          showToast(t("p21AdminSudoLockedNotice"), "info");
          router.refresh();
        })
        .catch(() => {
          showToast(t("p18CmdExecutedToast"), "error");
        });
      return;
    }
    if (cmd.actionId === "DOWNLOAD_MONTHLY_ZIP") {
      if (typeof window !== "undefined") {
        const a = document.createElement("a");
        a.href = cmd.href;
        a.download = "";
        a.click();
      }
      showToast(t("p18CmdExecutedToast"), "success");
      return;
    }
    if (cmd.copyValue) {
      const valueToCopy =
        cmd.copyValue.startsWith("/") && typeof window !== "undefined"
          ? `${window.location.origin}${cmd.copyValue}`
          : cmd.copyValue;
      void navigator.clipboard?.writeText(valueToCopy).catch(() => {});
      showToast(`${t("p12ToastCopied")}: ${cmd.label}`, "success");
      return;
    }
    if (cmd.external && typeof window !== "undefined") {
      window.open(cmd.href, "_blank", "noopener,noreferrer");
      return;
    }
    if (typeof window !== "undefined" && cmd.href.startsWith("/app/promote")) {
      const targetUrl = new URL(cmd.href, window.location.origin);
      const tab = targetUrl.searchParams.get("tab");
      const camp = targetUrl.searchParams.get("campaign");
      if (tab || camp) {
        window.dispatchEvent(new CustomEvent("ruvora:promote-tab", { detail: { tab, camp } }));
      }
    }
    if (typeof window !== "undefined" && cmd.href.startsWith("/app/advertiser")) {
      const targetUrl = new URL(cmd.href, window.location.origin);
      const tab = targetUrl.searchParams.get("tab");
      if (tab) {
        window.dispatchEvent(new CustomEvent("ruvora:advertiser-tab", { detail: { tab } }));
      }
    }
    router.push(cmd.href);
  }

  function onInputKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (filtered.length ? (prev + 1) % filtered.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) =>
        filtered.length ? (prev - 1 + filtered.length) % filtered.length : 0,
      );
    } else if (e.key === "Enter" && filtered[safeIndex]) {
      e.preventDefault();
      selectCommand(filtered[safeIndex]!);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
    }
  }

  const grouped = useMemo(() => {
    const sections: { key: string; title: string; items: PaletteCommand[] }[] = [];
    if (!query.trim()) {
      if (recentPages.length > 0) {
        const recentPageCommands: PaletteCommand[] = recentPages.map((pg, idx) => ({
          id: `recent-page-${idx}-${pg.href}`,
          section: "recent",
          label: pg.label,
          subtitle: pg.href,
          href: pg.href,
        }));
        sections.push({
          key: "recent-pages",
          title: t("p25CmdkRecentSection"),
          items: recentPageCommands,
        });
      }
      if (recentIds.length > 0) {
        const byId = new Map(commands.map((c) => [c.id, c]));
        const recentItems = recentIds
          .map((id) => byId.get(id))
          .filter((c): c is PaletteCommand => Boolean(c));
        if (recentItems.length) {
          sections.push({ key: "recent", title: t("p16CmdSectionRecents"), items: recentItems });
        }
      }
    }
    const order: [PaletteCommand["section"], string][] = [
      ["contextual", t("p16CmdSectionContextual")],
      ["action", t("p12CmdSectionActions")],
      ["nav", t("p10CmdSectionNav")],
      ["studio", t("p10CmdSectionStudio")],
      ["pack", t("p12CmdSectionPacks")],
      ["promo", t("p12CmdSectionPromos")],
      ["subid", t("p12CmdSectionSubIds")],
      ["event", t("p19CmdSectionEvents")],
      ["campaign", t("p10CmdSectionCampaigns")],
    ];
    for (const [sec, title] of order) {
      const items = filtered.filter((i) => i.section === sec);
      if (items.length) sections.push({ key: sec, title, items });
    }
    return sections;
  }, [filtered, t, query, recentIds, recentPages, commands]);

  return (
    <>
      <button
        type="button"
        className="cmd-trigger-btn"
        onClick={openPalette}
        aria-label={t("p10CmdTrigger")}
        aria-keyshortcuts="Meta+K Control+K"
      >
        <Search size={14} aria-hidden="true" />
        <span className="cmd-trigger-label">{t("p10CmdTrigger")}</span>
        <kbd>⌘K</kbd>
      </button>

      {open && (
        <div
          className="cmd-backdrop"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div
            className="cmd-palette-modal"
            role="dialog"
            aria-modal="true"
            aria-label={t("p10CmdTitle")}
            data-testid="command-palette-dialog"
          >
            <div className="cmd-search-row">
              <Search size={17} aria-hidden="true" style={{ color: "#edbd89", flexShrink: 0 }} />
              <input
                ref={inputRef}
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveIndex(0);
                }}
                onKeyDown={onInputKeyDown}
                placeholder={t("p10CmdPlaceholder")}
                aria-label={t("p10CmdPlaceholder")}
                data-testid="command-palette-input"
              />
              <button
                type="button"
                className="icon-button"
                aria-label={t("close")}
                onClick={() => setOpen(false)}
              >
                <X size={16} />
              </button>
            </div>

            <div className="p25-cmdk-prefixes" data-testid="cmdk-prefix-chips">
              {PALETTE_PREFIXES.map((prefix) => {
                const isSelected =
                  query.trim().toLowerCase() === prefix ||
                  query.trim().toLowerCase().startsWith(`${prefix} `);
                return (
                  <button
                    key={prefix}
                    type="button"
                    className={`p25-cmdk-prefix-chip ${isSelected ? "is-active" : ""}`}
                    onClick={() => {
                      setQuery(isSelected ? "" : `${prefix} `);
                      setActiveIndex(0);
                      inputRef.current?.focus();
                    }}
                    data-testid={`cmdk-prefix-${prefix.slice(1)}`}
                  >
                    {prefix}
                  </button>
                );
              })}
            </div>

            <div className="cmd-results" role="listbox" aria-label={t("p10CmdTitle")}>
              {filtered.length === 0 ? (
                <p className="field-hint" style={{ padding: "18px 12px", textAlign: "center" }}>
                  {t("p10CmdEmpty")}
                </p>
              ) : (
                grouped.map((group) => (
                  <div key={group.key} data-testid={`cmd-section-${group.key}`}>
                    <div className="cmd-section-label">{group.title}</div>
                    {group.items.map((item) => {
                      const flatIdx = filtered.findIndex((f) => f.id === item.id);
                      const isActive = flatIdx === safeIndex;
                      return (
                        <button
                          key={`${group.key}-${item.id}`}
                          type="button"
                          role="option"
                          aria-selected={isActive}
                          className={`cmd-item ${isActive ? "cmd-item-active" : ""}`}
                          onMouseEnter={() => {
                            if (flatIdx >= 0) setActiveIndex(flatIdx);
                          }}
                          onClick={() => selectCommand(item)}
                        >
                          <span className="cmd-item-main">
                            <strong>{item.label}</strong>
                            {item.subtitle && <small>{item.subtitle}</small>}
                          </span>
                          {item.copyValue ? (
                            <Copy size={14} aria-hidden="true" style={{ flexShrink: 0 }} />
                          ) : (
                            <ArrowUpRight size={14} aria-hidden="true" style={{ flexShrink: 0 }} />
                          )}
                        </button>
                      );
                    })}
                  </div>
                ))
              )}
            </div>

            <div className="cmd-footer">
              <span>{t("p10CmdHintNav")}</span>
              <span>{t("p10CmdHintEnter")}</span>
              <span>{t("p10CmdHintEsc")}</span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
