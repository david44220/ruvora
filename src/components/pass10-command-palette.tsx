"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Search, X } from "lucide-react";
import { useLocale } from "@/i18n/provider";
import { filterPaletteCommands, type PaletteCommand } from "@/lib/command-palette";
import type { Campaign, User } from "@/lib/types";

export function CommandPalette({ user, campaigns }: { user: User; campaigns: Campaign[] }) {
  const { t } = useLocale();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    function onKeyDown(e: globalThis.KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => {
          const next = !prev;
          if (next) {
            setQuery("");
            setActiveIndex(0);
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
        keywords: ["dashboard", "accueil", "home"],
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
        keywords: ["profile", "theme", "notifications", "parametres"],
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
        keywords: ["mediakit", "promo", "embed", "audience"],
      });
    }
    if (user.roles.includes("ADVERTISER")) {
      list.push({
        id: "nav-advertiser",
        section: "nav",
        label: t("campaignManager"),
        subtitle: "/app/advertiser",
        href: "/app/advertiser",
        keywords: ["annonceur", "agence", "topup", "budget", "webhook", "audit", "pdf"],
      });
    }
    if (user.roles.includes("CREATOR") || user.roles.includes("ADVERTISER")) {
      list.push({
        id: "nav-event-studio",
        section: "nav",
        label: t("p2EventStudio"),
        subtitle: "/app/event-studio",
        href: "/app/event-studio",
        keywords: ["sponsor", "prize"],
      });
    }
    if (user.roles.includes("ADMIN")) {
      list.push({
        id: "nav-admin",
        section: "nav",
        label: t("admin"),
        subtitle: "/admin",
        href: "/admin",
        keywords: ["moderation", "review", "distribution"],
      });
    }
    if (user.handle) {
      list.push({
        id: "nav-public-profile",
        section: "nav",
        label: `${t("openProfile")} (@${user.handle})`,
        subtitle: `/@${user.handle}`,
        href: `/@${user.handle}`,
        keywords: ["bio", "link", "public", user.handle],
      });
    }

    // 4 Promotion Studio deep-links
    list.push(
      {
        id: "studio-tab-studio",
        section: "studio",
        label: `${t("p6NavPromote")} · ${t("p10TabStudio")}`,
        subtitle: "/app/promote?tab=studio",
        href: "/app/promote?tab=studio",
        keywords: ["carousel", "reels", "shorts", "tiktok", "story", "qr"],
      },
      {
        id: "studio-tab-packs",
        section: "studio",
        label: `${t("p6NavPromote")} · ${t("p10TabPacks")}`,
        subtitle: "/app/promote?tab=packs",
        href: "/app/promote?tab=packs",
        keywords: ["collection", "vitrine", "showcase", "vanity", "bridge"],
      },
      {
        id: "studio-tab-audience",
        section: "studio",
        label: `${t("p6NavPromote")} · ${t("p10TabAudience")}`,
        subtitle: "/app/promote?tab=audience",
        href: "/app/promote?tab=audience",
        keywords: ["newsletter", "subscribers", "planner", "ics", "streak", "badges"],
      },
      {
        id: "studio-tab-stats",
        section: "studio",
        label: `${t("p6NavPromote")} · ${t("p10TabStats")}`,
        subtitle: "/app/promote?tab=stats",
        href: "/app/promote?tab=stats",
        keywords: ["analytics", "clicks", "liens", "stats"],
      },
    );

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

    return list;
  }, [user, campaigns, t]);

  const filtered = useMemo(() => filterPaletteCommands(commands, query), [commands, query]);
  const safeIndex = Math.min(activeIndex, Math.max(0, filtered.length - 1));

  function openPalette() {
    setQuery("");
    setActiveIndex(0);
    setOpen(true);
  }

  function selectCommand(cmd: PaletteCommand) {
    setOpen(false);
    setQuery("");
    if (typeof window !== "undefined" && cmd.href.startsWith("/app/promote")) {
      const targetUrl = new URL(cmd.href, window.location.origin);
      const tab = targetUrl.searchParams.get("tab");
      const camp = targetUrl.searchParams.get("campaign");
      if (tab || camp) {
        window.dispatchEvent(new CustomEvent("ruvora:promote-tab", { detail: { tab, camp } }));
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
    const sections: { key: PaletteCommand["section"]; title: string; items: PaletteCommand[] }[] =
      [];
    const order: [PaletteCommand["section"], string][] = [
      ["nav", t("p10CmdSectionNav")],
      ["studio", t("p10CmdSectionStudio")],
      ["campaign", t("p10CmdSectionCampaigns")],
    ];
    for (const [sec, title] of order) {
      const items = filtered.filter((i) => i.section === sec);
      if (items.length) sections.push({ key: sec, title, items });
    }
    return sections;
  }, [filtered, t]);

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

            <div className="cmd-results" role="listbox" aria-label={t("p10CmdTitle")}>
              {filtered.length === 0 ? (
                <p className="field-hint" style={{ padding: "18px 12px", textAlign: "center" }}>
                  {t("p10CmdEmpty")}
                </p>
              ) : (
                grouped.map((group) => (
                  <div key={group.key}>
                    <div className="cmd-section-label">{group.title}</div>
                    {group.items.map((item) => {
                      const flatIdx = filtered.findIndex((f) => f.id === item.id);
                      const isActive = flatIdx === safeIndex;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          role="option"
                          aria-selected={isActive}
                          className={`cmd-item ${isActive ? "cmd-item-active" : ""}`}
                          onMouseEnter={() => setActiveIndex(flatIdx)}
                          onClick={() => selectCommand(item)}
                        >
                          <span className="cmd-item-main">
                            <strong>{item.label}</strong>
                            {item.subtitle && <small>{item.subtitle}</small>}
                          </span>
                          <ArrowUpRight size={14} aria-hidden="true" style={{ flexShrink: 0 }} />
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
