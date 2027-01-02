"use client";
import dynamic from "next/dynamic";
import Link from "next/link";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, useSyncExternalStore, type ReactNode } from "react";
import {
  LayoutDashboard,
  Fingerprint,
  Aperture,
  Compass,
  Trophy,
  Wallet,
  Activity as ActivityIcon,
  Settings,
  Shield,
  LogOut,
  ArrowUpRight,
  Menu,
  X,
  FlaskConical,
  CircleDollarSign,
  Layers3,
  Zap,
  Users,
  Link2,
  Megaphone,
  Keyboard,
  Rows3,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  PanelLeftClose,
  PanelLeftOpen,
  Printer,
  Eye,
  EyeOff,
  Download,
  ShieldCheck,
  Crown,
} from "lucide-react";
import { useLocale } from "@/i18n/provider";
import { type MessageKey } from "@/i18n/messages";
import { api, minorMoney, ruNumber } from "@/lib/api";
import { useResource } from "@/lib/hooks";
import { type User, type Dashboard, type RuvoraEvent } from "@/lib/types";
import {
  classifyEventLifecycle,
  filterEventsByLifecycle,
  normalizeDensity,
  type EventLifecycleFilter,
  type WorkspaceDensity,
} from "@/lib/pass14";
import { filterByTimeRange, type TimeRangeFilter } from "@/lib/pass15";
import {
  filterSortPaginateLedger,
  type LedgerDirectionFilter,
  type LedgerKindFilter,
  type LedgerSortMode,
} from "@/lib/pass16";
import {
  getSidebarCollapsedServerSnapshot,
  getSidebarCollapsedSnapshot,
  maskSensitiveAmount,
  resolveWorkspaceTabLabelKey,
  subscribeSidebarCollapsed,
  togglePrivacyEyeStore,
  toggleSidebarCollapsedStore,
} from "@/lib/pass17";
import { matchesActivitySystemFilter, type ActivitySystemFilter } from "@/lib/pass20";
import { WalletTaxSummaryTab } from "./pass30-monetization-security-tax-ux";
import {
  AvatarBadge,
  Brand,
  LanguageSwitch,
  Eyebrow,
  Orb,
  ButtonLink,
  Notice,
  Loading,
  Skeleton,
  Empty,
  PwaOfflineBanner,
  Status,
} from "./ui";
import { ProfileForm } from "./auth";
import { AppContext, useDashboard } from "./app-context";
import { ActivityDisputePanel, WalletPayoutsAndStatementPanel } from "./pass05-creator";
import { MobileBottomNav, PwaInstallBanner } from "./pwa-mobile";
import { NotificationPrefsPanel } from "./pass08-retention";
import { ProfileModulesEditor } from "./profile-modules";
import { NotificationsBell } from "./notifications-bell";
import { CommandPalette } from "./pass10-command-palette";
import { OverviewCockpit } from "./pass12-cockpit";
import { WalletBreakdownCharts } from "./pass13-wallet-events";
import { KeyboardShortcutsController } from "./pass13-shortcuts";
import { ReliabilityAndQuests, WalletCyclePanel } from "./pass04-creator";
import { EventsFilterStrip } from "./pass14-public";
import { ActivityOverviewControls, OnboardingChecklistCard } from "./pass15-workspace";
import { MonthlyAccountingZipCard, XpLevelAvatarRing, usePrivacyEye } from "./pass17-visual-ux";
import { StickyContextMiniBar, WalletCryptoProofsPanel } from "./pass21-security-trust-ux";
import { AccessibilityToggles } from "./pass22-a11y-chrome";
import { CockpitAccountHealthStrip } from "./pass22-security-merkle-ux";
import {
  CockpitViewModeSwitch,
  ProofOfLiabilitiesCard,
  useCockpitViewMode,
} from "./pass23-security-pol-ux";
import { HelpTip } from "./pass24-clarity-chrome";
import { WalletAuditPackCard } from "./pass24-security-audit-ux";
import { FilterResetChip, TableCompactToggle, useTableCompactMode } from "./pass25-clarity-ux";
import { WalletPeriodDeltaStrip } from "./pass25-security-audit-ux";
import { ExportsToolsMenu, OperationalSafetyBanner } from "./pass26-calm-ux";
import {
  DisplayAmbiencePopover,
  WeeklyExecutiveBriefCard,
  WorkspaceAmbientStage,
} from "./pass27-ambient-gallery-ux";
import { UserAlertRulesPanel } from "./pass27-alerts-notes-ux";
import { useWorkspaceLens, WorkspaceLensSelector } from "./pass28-public-bento-ux";
import { PersonalDigestScheduleCard } from "./pass28-monetization-ops-ux";
import { VerifiedBrandSeal } from "./pass29-pricing-and-public-ux";

const CreatorInquiriesTab = dynamic(
  () => import("./creator/CreatorInquiriesTab").then((m) => m.CreatorInquiriesTab),
  { loading: () => <Skeleton rows={2} /> },
);
const CreatorAudienceTab = dynamic(
  () => import("./creator/CreatorAudienceTab").then((m) => m.CreatorAudienceTab),
  { loading: () => <Skeleton rows={2} /> },
);
const CreatorMonetizationTab = dynamic(
  () => import("./creator/CreatorMonetizationTab").then((m) => m.CreatorMonetizationTab),
  { loading: () => <Skeleton rows={2} /> },
);
const CreatorAnalyticsTab = dynamic(
  () => import("./creator/CreatorAnalyticsTab").then((m) => m.CreatorAnalyticsTab),
  { loading: () => <Skeleton rows={2} /> },
);
const PromoteHubScreen = dynamic(() => import("./pass06-promote").then((m) => m.PromoteHubScreen), {
  loading: () => <Skeleton rows={3} />,
});
const AdvertiserScreen = dynamic(() => import("./campaigns").then((m) => m.AdvertiserScreen), {
  loading: () => <Skeleton rows={3} />,
});
const OpportunitiesScreen = dynamic(
  () => import("./campaigns").then((m) => m.OpportunitiesScreen),
  { loading: () => <Skeleton rows={3} /> },
);
const EventStudio = dynamic(() => import("./event-studio").then((m) => m.EventStudio), {
  loading: () => <Skeleton rows={2} />,
});
const SecurityScreen = dynamic(() => import("./security").then((m) => m.SecurityScreen), {
  loading: () => <Skeleton rows={2} />,
});
const ReferralsScreen = dynamic(() => import("./growth").then((m) => m.ReferralsScreen), {
  loading: () => <Skeleton rows={2} />,
});

interface NavItem {
  href: string;
  key: MessageKey;
  icon: ReactNode;
  visible: boolean;
  badge?: number;
}

interface NavGroup {
  labelKey: MessageKey;
  items: NavItem[];
}

const DENSITY_EVENT = "ruvora-density-change";

function subscribeDensity(onStoreChange: () => void) {
  if (typeof window === "undefined") return () => {};
  const handler = () => onStoreChange();
  window.addEventListener("storage", handler);
  window.addEventListener(DENSITY_EVENT, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(DENSITY_EVENT, handler);
  };
}

function getDensitySnapshot(): WorkspaceDensity {
  try {
    return normalizeDensity(window.localStorage.getItem("ruvora_density"));
  } catch {
    return "comfort";
  }
}

function getDensityServerSnapshot(): WorkspaceDensity {
  return "comfort";
}

function BreadcrumbTabTrail({ pathname, baseLabel }: { pathname: string; baseLabel: string }) {
  const { t } = useLocale();
  const searchParams = useSearchParams();
  const tabKey = resolveWorkspaceTabLabelKey(pathname, searchParams.get("tab"));
  if (!tabKey) {
    return <span className="breadcrumb-current">{baseLabel}</span>;
  }
  return (
    <>
      <Link href={pathname} className="breadcrumb-root">
        {baseLabel}
      </Link>
      <ChevronRight size={13} aria-hidden="true" />
      <span className="breadcrumb-current" data-testid="breadcrumb-active-tab">
        {t(tabKey as MessageKey)}
      </span>
    </>
  );
}

export function AppShell({
  children,
  user,
  development,
}: {
  children: ReactNode;
  user: User;
  development: boolean;
}) {
  const { t } = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const [menu, setMenu] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const density = useSyncExternalStore(
    subscribeDensity,
    getDensitySnapshot,
    getDensityServerSnapshot,
  );
  const sidebarCollapsed = useSyncExternalStore(
    subscribeSidebarCollapsed,
    getSidebarCollapsedSnapshot,
    getSidebarCollapsedServerSnapshot,
  );
  const privacyHidden = usePrivacyEye();
  const workspaceLens = useWorkspaceLens();
  const resource = useResource<Dashboard>("/dashboard");
  const badges = resource.data?.navBadges;

  function toggleDensity() {
    const next: WorkspaceDensity = density === "comfort" ? "compact" : "comfort";
    try {
      window.localStorage.setItem("ruvora_density", next);
      window.dispatchEvent(new Event(DENSITY_EVENT));
    } catch {
      // Ignore storage access restrictions
    }
  }

  function toggleSidebar() {
    toggleSidebarCollapsedStore();
  }

  const navGroups: NavGroup[] = [
    {
      labelKey: "p11NavGroupCore",
      items: [
        { href: "/app", key: "overview", icon: <LayoutDashboard key="o" />, visible: true },
        {
          href: "/app/opportunities",
          key: "opportunities",
          icon: <Compass key="p" />,
          visible: workspaceLens === "all" || workspaceLens === "creator",
          badge: badges?.pendingInvitations ?? 0,
        },
        { href: "/app/events", key: "navEvents", icon: <Trophy key="e" />, visible: true },
      ],
    },
    {
      labelKey: "p11NavGroupPromote",
      items: [
        {
          href: "/app/promote",
          key: "p6NavPromote",
          icon: <Megaphone key="pr" />,
          visible: workspaceLens === "all" || workspaceLens === "creator",
        },
        {
          href: "/app/creator",
          key: "creatorStudio",
          icon: <Fingerprint key="c" />,
          visible:
            user.roles.includes("CREATOR") &&
            (workspaceLens === "all" || workspaceLens === "creator"),
          badge: badges?.pendingBrandInquiries ?? 0,
        },
        {
          href: "/app/referrals",
          key: "p2Referrals",
          icon: <Users key="rf" />,
          visible: workspaceLens === "all" || workspaceLens === "creator",
        },
        { href: "/app/wallet", key: "rewards", icon: <Wallet key="w" />, visible: true },
        { href: "/app/activity", key: "activity", icon: <ActivityIcon key="r" />, visible: true },
      ],
    },
    {
      labelKey: "p11NavGroupAdvertiser",
      items: [
        {
          href: "/app/advertiser",
          key: "campaignManager",
          icon: <Aperture key="a" />,
          visible:
            user.roles.includes("ADVERTISER") &&
            (workspaceLens === "all" || workspaceLens === "advertiser"),
        },
        {
          href: "/app/event-studio",
          key: "p2EventStudio",
          icon: <Trophy key="es" />,
          visible:
            (user.roles.includes("CREATOR") || user.roles.includes("ADVERTISER")) &&
            (workspaceLens === "all" ||
              workspaceLens === "creator" ||
              workspaceLens === "advertiser"),
        },
      ],
    },
    {
      labelKey: "p11NavGroupAccount",
      items: [
        {
          href: "/app/security",
          key: "p2AccountSecurity",
          icon: <Shield key="sc" />,
          visible: true,
        },
        { href: "/app/settings", key: "settings", icon: <Settings key="s" />, visible: true },
        {
          href: "/admin",
          key: "admin",
          icon: <Shield key="d" />,
          visible:
            user.roles.includes("ADMIN") && (workspaceLens === "all" || workspaceLens === "admin"),
          badge: badges?.pendingAdminReviews ?? 0,
        },
      ],
    },
  ];

  const allNavItems = navGroups.flatMap((g) => g.items);
  const current = allNavItems.find((item) => pathname === item.href)?.key || "overview";

  async function logout() {
    await api("/auth/logout", {});
    router.push("/login");
    router.refresh();
  }
  const activeUser = resource.data?.user ?? user;
  return (
    <AppContext.Provider value={{ data: resource.data, reload: resource.reload }}>
      <div
        className={`app-layout ${sidebarCollapsed ? "is-sidebar-collapsed" : ""}`}
        data-density={density}
      >
        <WorkspaceAmbientStage />
        <aside className={`sidebar ${menu ? "sidebar-open" : ""}`}>
          <div className="sidebar-head-row">
            <Brand compact={sidebarCollapsed} />
            <button
              type="button"
              className="sidebar-rail-toggle"
              onClick={toggleSidebar}
              aria-label={t(sidebarCollapsed ? "p16SidebarExpand" : "p16SidebarCollapse")}
              title={t(sidebarCollapsed ? "p16SidebarExpand" : "p16SidebarCollapse")}
              aria-pressed={sidebarCollapsed}
              data-testid="sidebar-collapse-toggle"
            >
              {sidebarCollapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
            </button>
          </div>
          <WorkspaceLensSelector roles={user.roles} />
          <nav className="side-nav" aria-label={t("menu")}>
            {navGroups.map((group) => {
              const visibleItems = group.items.filter((item) => item.visible);
              if (visibleItems.length === 0) return null;
              return (
                <div key={group.labelKey} className="side-nav-group">
                  <p className="sidebar-group-label">{t(group.labelKey)}</p>
                  {visibleItems.map((item) => (
                    <Link
                      className={pathname === item.href ? "active" : ""}
                      key={item.href}
                      href={item.href}
                      title={t(item.key)}
                      onClick={() => setMenu(false)}
                    >
                      {item.icon}
                      <span className="side-nav-text">{t(item.key)}</span>
                      {typeof item.badge === "number" && item.badge > 0 && (
                        <span className="side-nav-badge">{item.badge}</span>
                      )}
                    </Link>
                  ))}
                </div>
              );
            })}
          </nav>
          <div className="sidebar-bottom">
            <button onClick={logout} title={t("logout")}>
              <LogOut size={16} />
              <span className="sidebar-logout-text">{t("logout")}</span>
            </button>
            <div className="sidebar-profile">
              <XpLevelAvatarRing
                avatarUrl={activeUser.avatarUrl}
                name={activeUser.displayName}
                xp={resource.data?.summary.xp ?? 0}
                size={36}
              />
              <div>
                <strong>{activeUser.displayName}</strong>
                <small>@{activeUser.handle}</small>
              </div>
            </div>
          </div>
        </aside>
        <div className="app-main">
          <header className="app-topbar">
            <button
              className="icon-button mobile-app-menu"
              aria-label={menu ? t("close") : t("menu")}
              aria-expanded={menu}
              onClick={() => setMenu(!menu)}
            >
              {menu ? <X size={19} /> : <Menu size={19} />}
            </button>
            <nav className="app-breadcrumbs" aria-label="Breadcrumb" data-testid="app-breadcrumbs">
              <Link href="/app" className="breadcrumb-root">
                {t("p14BreadcrumbRoot")}
              </Link>
              <ChevronRight size={13} aria-hidden="true" />
              <Suspense fallback={<span className="breadcrumb-current">{t(current)}</span>}>
                <BreadcrumbTabTrail pathname={pathname} baseLabel={t(current)} />
              </Suspense>
            </nav>
            <div className="topbar-actions">
              <CommandPalette
                user={activeUser}
                campaigns={resource.data?.campaigns ?? []}
                paletteMeta={resource.data?.paletteMeta}
              />
              <button
                type="button"
                className={`privacy-eye-btn ${privacyHidden ? "is-active" : ""}`}
                title={t(privacyHidden ? "p17PrivacyEyeShow" : "p17PrivacyEyeHide")}
                aria-label={t(privacyHidden ? "p17PrivacyEyeShow" : "p17PrivacyEyeHide")}
                aria-pressed={privacyHidden}
                data-testid="privacy-eye-toggle"
                onClick={() => togglePrivacyEyeStore()}
              >
                {privacyHidden ? <EyeOff size={14} /> : <Eye size={14} />}
                {privacyHidden && <span>{t("p17PrivacyEyeActiveBadge")}</span>}
              </button>
              <button
                type="button"
                className={`density-toggle-btn ${density === "compact" ? "is-compact" : ""}`}
                title={`${t("p14DensityToggleLabel")} (${t(density === "compact" ? "p14DensityCompact" : "p14DensityComfort")})`}
                aria-label={t("p14DensityToggleLabel")}
                aria-pressed={density === "compact"}
                data-testid="table-density-toggle"
                onClick={toggleDensity}
              >
                <Rows3 size={14} />
              </button>
              <AccessibilityToggles compact />
              <DisplayAmbiencePopover onOpenShortcuts={() => setShortcutsOpen(true)} />
              <button
                type="button"
                className="icon-button shortcuts-trigger-btn"
                title={`${t("p13ShortcutsButton")} (?)`}
                aria-label={t("p13ShortcutsButton")}
                data-testid="shortcuts-help-btn"
                onClick={() => setShortcutsOpen(true)}
              >
                <Keyboard size={15} />
              </button>
              <NotificationsBell
                initialUnread={resource.data?.unreadNotifications ?? 0}
                onChanged={() => void resource.reload()}
              />
              {activeUser.handle && (
                <Link
                  className="topbar-profile-link"
                  href={`/@${activeUser.handle}`}
                  title={t("openProfile")}
                >
                  <span className="topbar-profile-link-text">{t("openProfile")}</span>
                  <ArrowUpRight size={14} />
                </Link>
              )}
              <LanguageSwitch />
            </div>
          </header>
          <main className="app-content" id="main">
            <PwaOfflineBanner />
            <PwaInstallBanner />
            <OperationalSafetyBanner state={resource.data?.safetyBanner} />
            {(development || resource.data?.isDemo) && (
              <div className="dev-banner">
                <FlaskConical size={14} />
                {t("development")}
              </div>
            )}
            {resource.loading ? (
              <Loading />
            ) : resource.error ? (
              <>
                <Notice
                  error
                  message={t(resource.error.status === 401 ? "sessionExpired" : "unavailable")}
                />
                <button className="button" onClick={resource.reload}>
                  {t("retry")}
                </button>
              </>
            ) : (
              children
            )}
          </main>
        </div>
        <MobileBottomNav roles={activeUser.roles} />
        <KeyboardShortcutsController
          openExternal={shortcutsOpen}
          onOpenExternalChange={setShortcutsOpen}
        />
      </div>
    </AppContext.Provider>
  );
}
import { PageTitle, Stats, Stat, ActivityTable, EventCard } from "./workspace-ui";
type OverviewTabKey = "today" | "growth" | "activity";
const OVERVIEW_TABS: readonly OverviewTabKey[] = ["today", "growth", "activity"];

function parseOverviewTab(raw: string | null): OverviewTabKey {
  return raw && (OVERVIEW_TABS as readonly string[]).includes(raw)
    ? (raw as OverviewTabKey)
    : "today";
}

function OverviewScreen({ data, reload }: { data: Dashboard; reload: () => Promise<void> }) {
  const { t } = useLocale();
  const cockpitMode = useCockpitViewMode();
  const [activeTab, setActiveTab] = useState<OverviewTabKey>(() => {
    if (typeof window === "undefined") return "today";
    return parseOverviewTab(new URLSearchParams(window.location.search).get("tab"));
  });

  function switchTab(next: OverviewTabKey) {
    setActiveTab(next);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", next);
      window.history.replaceState(null, "", url.pathname + url.search);
    }
  }

  const planSummary = data.activePlanSummary;
  const hasProCreator = planSummary?.creatorPlan === "CREATOR_PRO";
  const hasPaidWorkspace =
    planSummary?.workspacePlan === "PRO" || planSummary?.workspacePlan === "AGENCY";
  const planPillHref =
    data.user.roles.includes("ADVERTISER") && !hasProCreator
      ? "/app/advertiser?tab=ops"
      : data.user.roles.includes("CREATOR")
        ? "/app/creator?tab=monetization"
        : "/pricing";
  const planPillLabel = hasProCreator
    ? t("p29CockpitPlanPillPro")
    : hasPaidWorkspace
      ? `SaaS ${planSummary?.workspacePlan}`
      : t("p29CockpitPlanPillFree");

  return (
    <>
      <PageTitle
        title={`${t("greeting")} ${data.user.displayName.split(" ")[0]}.`}
        description={t("dashboardIntro")}
      >
        <div style={{ display: "inline-flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
          <Link
            href={planPillHref}
            className="p29-cockpit-plan-pill"
            data-testid="cockpit-plan-status-pill"
          >
            <Crown size={13} aria-hidden="true" />
            <span>{planPillLabel}</span>
          </Link>
          {planSummary?.verifiedBrand && <VerifiedBrandSeal compact />}
          <CockpitViewModeSwitch />
        </div>
      </PageTitle>
      <Stats data={data} />
      <CockpitAccountHealthStrip health={data.cockpit?.healthStrip} />

      {cockpitMode === "essential" ? (
        <div data-testid="cockpit-essential-view">
          <div
            className="p23-safeget-banner"
            style={{ marginBottom: 16 }}
            data-testid="cockpit-essential-banner"
          >
            {t("p23CockpitEssentialBanner")}
          </div>
          {data.cockpit && (
            <OverviewCockpit cockpit={data.cockpit} onReload={() => void reload()} />
          )}
        </div>
      ) : (
        <>
          <nav
            className="promote-tabs creator-tabs"
            role="tablist"
            aria-label={t("overview")}
            data-testid="overview-tabs"
          >
            {(
              [
                { key: "today", label: t("p16OverviewTabToday") },
                { key: "growth", label: t("p16OverviewTabGrowth") },
                { key: "activity", label: t("p16OverviewTabActivity") },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.key}
                className={`promote-tab ${activeTab === tab.key ? "is-active" : ""}`}
                onClick={() => switchTab(tab.key)}
                data-testid={`overview-tab-${tab.key}`}
              >
                {tab.label}
              </button>
            ))}
          </nav>

          {activeTab === "today" && (
            <>
              {data.cockpit && (
                <OverviewCockpit cockpit={data.cockpit} onReload={() => void reload()} />
              )}
              <div className="p27-overview-gallery-grid" data-testid="overview-gallery-grid">
                <div className="p27-overview-side-col">
                  <WeeklyExecutiveBriefCard />
                  <div className="quick-profile">
                    <div className="quick-profile-top">
                      <AvatarBadge
                        avatarUrl={data.user.avatarUrl}
                        name={data.user.displayName}
                        size={44}
                      />
                      <div>
                        <h3>{data.user.displayName}</h3>
                        <p className="handle">@{data.user.handle}</p>
                      </div>
                    </div>
                    <p>{t("linkDescriptionLabel")}</p>
                    <Link className="profile-link" href={`/@${data.user.handle}`}>
                      <span>
                        <Link2 size={16} />@{data.user.handle}
                      </span>
                      <ArrowUpRight size={17} />
                    </Link>
                    <Link className="text-link" href="/app/settings">
                      {t("manageProfile")}
                      <ArrowUpRight size={15} />
                    </Link>
                  </div>
                </div>
                <div className="p27-overview-side-col">
                  <OnboardingChecklistCard
                    roles={data.user.roles}
                    hasAvatar={Boolean(data.user.avatarUrl)}
                    hasBio={Boolean(data.user.bio && data.user.bio.trim().length > 0)}
                    hasLinksOrSocials={Boolean(
                      (data.user.socialLinks && data.user.socialLinks.length > 0) ||
                      (data.user.customLinks && data.user.customLinks.length > 0),
                    )}
                    audienceVerified={data.user.audienceStatus === "VERIFIED"}
                    mfaEnabled={Boolean(data.user.mfaEnabledAt)}
                    hasShareLinks={Boolean(
                      data.cockpit?.checklist.hasTrackedLink || data.activities.length > 0,
                    )}
                    hasCampaigns={data.campaigns.length > 0}
                  />
                </div>
              </div>
            </>
          )}

          {activeTab === "growth" && (
            <>
              <ReliabilityAndQuests data={data} reload={reload} />
              <div className="dashboard-feature" style={{ marginTop: 18 }}>
                <Orb size={300} loading="eager" />
                <Eyebrow>{t("nextStep")}</Eyebrow>
                <h2>{t("nextTitle")}</h2>
                <p>{t("nextDescription")}</p>
                <div className="form-actions">
                  <ButtonLink href="/app/promote" small>
                    {t("p6PromoteCtaOverview")}
                  </ButtonLink>
                  <ButtonLink href="/app/opportunities" small secondary>
                    {t("opportunities")}
                  </ButtonLink>
                </div>
              </div>
            </>
          )}

          {activeTab === "activity" && (
            <>
              <section className="panel">
                <div className="panel-header">
                  <h3>{t("recentActivity")}</h3>
                  <Link href="/app/activity">
                    {t("allActivity")}
                    <ArrowUpRight size={14} />
                  </Link>
                </div>
                <ActivityTable items={data.activities.slice(0, 8)} />
              </section>
              {data.events.length > 0 && (
                <section className="admin-section">
                  <div className="panel-header">
                    <h3>{t("activeEvents")}</h3>
                    <Link href="/app/events">{t("eventLink")}</Link>
                  </div>
                  <div className="campaign-grid">
                    {data.events.map((event) => (
                      <EventCard key={event.id} event={event} />
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </>
      )}
    </>
  );
}
type CreatorTabKey = "inquiries" | "audience" | "monetization" | "analytics";
const CREATOR_TABS: readonly CreatorTabKey[] = [
  "inquiries",
  "audience",
  "monetization",
  "analytics",
];

function parseCreatorTab(raw: string | null): CreatorTabKey {
  return raw && (CREATOR_TABS as readonly string[]).includes(raw)
    ? (raw as CreatorTabKey)
    : "inquiries";
}

function CreatorScreen({ data, reload }: { data: Dashboard; reload: () => Promise<void> }) {
  const { t, locale } = useLocale();
  const [activeTab, setActiveTab] = useState<CreatorTabKey>(() => {
    if (typeof window === "undefined") return "inquiries";
    return parseCreatorTab(new URLSearchParams(window.location.search).get("tab"));
  });

  function switchTab(next: CreatorTabKey) {
    setActiveTab(next);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", next);
      window.history.replaceState(null, "", url.pathname + url.search);
    }
  }

  const creatorRU = data.rewardUnits
    .filter((r) => r.state === "VALIDATED" && r.category === "CREATOR")
    .reduce((sum, r) => sum + BigInt(r._sum.amountMicros || 0), 0n);
  const audienceVerified = data.user.audienceStatus === "VERIFIED";
  const pendingInquiries = data.navBadges?.pendingBrandInquiries ?? 0;

  const tabs: { key: CreatorTabKey; labelKey: MessageKey; badge?: number }[] = [
    { key: "inquiries", labelKey: "p14CreatorTabInquiries", badge: pendingInquiries },
    { key: "audience", labelKey: "p14CreatorTabAudience" },
    { key: "monetization", labelKey: "p14CreatorTabMonetization" },
    { key: "analytics", labelKey: "p14CreatorTabAnalytics" },
  ];

  return (
    <>
      <PageTitle title={t("creatorStudio")} description={t("creatorIntro")}>
        <div className="button-row">
          {data.user.handle && (
            <ButtonLink href={`/media-kit/${encodeURIComponent(data.user.handle)}`} small secondary>
              {t("p14CreatorsOpenMediaKit")}
            </ButtonLink>
          )}
          <ButtonLink href={`/@${data.user.handle}`} small secondary>
            {t("openProfile")}
          </ButtonLink>
        </div>
      </PageTitle>
      <div className="stats-grid">
        <Stat
          label={t("audience")}
          value={data.user.followers.toLocaleString(locale)}
          hint={t(audienceVerified ? "p4AudienceVerifiedBadge" : "selfDeclared")}
          icon={<Users />}
        />
        <Stat
          label={t("creatorRU")}
          value={ruNumber(creatorRU, locale)}
          hint={t("noCashValue")}
          icon={<Layers3 />}
        />
        <Stat label={t("progression")} value={data.summary.xp} hint={t("xpUnit")} icon={<Zap />} />
        <Stat
          label={t("balance")}
          value={minorMoney(data.summary.moneyMinor, locale)}
          hint="EUR"
          icon={<CircleDollarSign />}
        />
      </div>

      <nav
        className="promote-tabs creator-tabs"
        role="tablist"
        aria-label={t("creatorStudio")}
        data-testid="creator-tabs"
      >
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.key}
            className={`promote-tab ${activeTab === tab.key ? "is-active" : ""}`}
            onClick={() => switchTab(tab.key)}
            data-testid={`creator-tab-${tab.key}`}
          >
            <span>{t(tab.labelKey)}</span>
            {typeof tab.badge === "number" && tab.badge > 0 && (
              <span className="side-nav-badge">{tab.badge}</span>
            )}
          </button>
        ))}
      </nav>

      {activeTab === "inquiries" && <CreatorInquiriesTab data={data} reload={reload} />}
      {activeTab === "audience" && <CreatorAudienceTab data={data} reload={reload} />}
      {activeTab === "monetization" && <CreatorMonetizationTab data={data} />}
      {activeTab === "analytics" && <CreatorAnalyticsTab data={data} />}
    </>
  );
}
type WalletTabKey = "overview" | "ledger" | "payouts" | "tax";
const WALLET_TABS: readonly WalletTabKey[] = ["overview", "ledger", "payouts", "tax"];

function parseWalletTab(raw: string | null): WalletTabKey {
  return raw && (WALLET_TABS as readonly string[]).includes(raw)
    ? (raw as WalletTabKey)
    : "overview";
}

function WalletScreen({ data, reload }: { data: Dashboard; reload: () => Promise<void> }) {
  const { t, locale } = useLocale();
  const searchParams = useSearchParams();
  const privacyHidden = usePrivacyEye();
  const { compact: tableCompact } = useTableCompactMode();
  const urlTab = parseWalletTab(searchParams.get("tab"));
  const [userTab, setUserTab] = useState<WalletTabKey | null>(null);
  const activeTab = userTab ?? urlTab;
  const [ledgerQuery, setLedgerQuery] = useState("");
  const [ledgerKind, setLedgerKind] = useState<LedgerKindFilter>("ALL");
  const [ledgerDirection, setLedgerDirection] = useState<LedgerDirectionFilter>("ALL");
  const [ledgerSort, setLedgerSort] = useState<LedgerSortMode>("date_desc");
  const [ledgerPage, setLedgerPage] = useState(1);
  const [ruStateFilter, setRuStateFilter] = useState("ALL");

  const walletActiveFiltersCount =
    (ledgerQuery.trim() ? 1 : 0) +
    (ledgerKind !== "ALL" ? 1 : 0) +
    (ledgerDirection !== "ALL" ? 1 : 0) +
    (ledgerSort !== "date_desc" ? 1 : 0);

  function resetWalletLedgerFilters() {
    setLedgerQuery("");
    setLedgerKind("ALL");
    setLedgerDirection("ALL");
    setLedgerSort("date_desc");
    setLedgerPage(1);
  }

  function switchTab(next: WalletTabKey) {
    setUserTab(next);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", next);
      window.history.replaceState(null, "", url.pathname + url.search);
    }
  }

  const pageSize = activeTab === "ledger" ? 20 : 8;
  const ledgerPaged = filterSortPaginateLedger(data.transactions, {
    query: ledgerQuery,
    kind: ledgerKind,
    direction: ledgerDirection,
    sort: ledgerSort,
    page: ledgerPage,
    pageSize,
  });

  const filteredRu =
    ruStateFilter === "ALL"
      ? data.rewardUnits
      : data.rewardUnits.filter((ru) => ru.state === ruStateFilter);

  const renderLedgerAndRu = () => (
    <>
      <div className="panel">
        <div className="panel-header wallet-filter-head">
          <h3>{t("ledger")}</h3>
          <div className="wallet-filter-controls">
            <TableCompactToggle testId="wallet-table-compact-toggle" />
            <FilterResetChip
              count={walletActiveFiltersCount}
              onReset={resetWalletLedgerFilters}
              testId="wallet-filter-reset-chip"
            />
            <input
              type="search"
              className="wallet-filter-input"
              value={ledgerQuery}
              onChange={(e) => {
                setLedgerQuery(e.target.value);
                setLedgerPage(1);
              }}
              placeholder={t("p13WalletFilterPlaceholder")}
              aria-label={t("p13WalletFilterPlaceholder")}
              data-testid="wallet-ledger-filter"
            />
            <select
              className="wallet-filter-select"
              value={ledgerKind}
              onChange={(e) => {
                setLedgerKind(e.target.value as LedgerKindFilter);
                setLedgerPage(1);
              }}
              aria-label={t("type")}
              data-testid="wallet-ledger-kind-filter"
            >
              <option value="ALL">{t("p16LedgerKindAll")}</option>
              <option value="DISTRIBUTION">{t("p16LedgerKindDistribution")}</option>
              <option value="PRIZE">{t("p16LedgerKindPrize")}</option>
              <option value="DEPOSIT">{t("p16LedgerKindDeposit")}</option>
              <option value="PAYOUT">{t("p16LedgerKindPayout")}</option>
              <option value="OTHER">{t("p16LedgerKindOther")}</option>
            </select>
            <select
              className="wallet-filter-select"
              value={ledgerDirection}
              onChange={(e) => {
                setLedgerDirection(e.target.value as LedgerDirectionFilter);
                setLedgerPage(1);
              }}
              aria-label={t("p18LedgerDirectionAll")}
              data-testid="wallet-ledger-direction-filter"
            >
              <option value="ALL">{t("p18LedgerDirectionAll")}</option>
              <option value="CREDIT">{t("p18LedgerDirectionCredit")}</option>
              <option value="DEBIT">{t("p18LedgerDirectionDebit")}</option>
            </select>
            <select
              className="wallet-filter-select"
              value={ledgerSort}
              onChange={(e) => {
                setLedgerSort(e.target.value as LedgerSortMode);
                setLedgerPage(1);
              }}
              aria-label={t("p14OppSortLabel")}
              data-testid="wallet-ledger-sort"
            >
              <option value="date_desc">{t("p16LedgerSortNewest")}</option>
              <option value="date_asc">{t("p16LedgerSortOldest")}</option>
              <option value="amount_desc">{t("p16LedgerSortAmountDesc")}</option>
              <option value="amount_asc">{t("p16LedgerSortAmountAsc")}</option>
            </select>
          </div>
        </div>
        {!ledgerPaged.items.length ? (
          <Empty />
        ) : (
          <>
            <div
              className={`table-scroll table-wrap--sticky wallet-ledger ${tableCompact ? "p25-table-compact" : ""}`}
            >
              <table>
                <thead>
                  <tr>
                    <th>{t("type")}</th>
                    <th className="col-secondary">{t("date")}</th>
                    <th>{t("amount")}</th>
                    <th className="no-print col-secondary">{t("p18LedgerReceiptBtn")}</th>
                  </tr>
                </thead>
                <tbody>
                  {ledgerPaged.items.map((entry) => (
                    <tr key={entry.id}>
                      <td>
                        <div>
                          <strong>
                            {entry.transaction.kind === "EVENT_PRIZE_SETTLEMENT"
                              ? t("p2PrizeLedger")
                              : entry.transaction.kind === "REVENUE_DISTRIBUTION"
                                ? t("p2DistributionLedger")
                                : entry.transaction.kind === "DEVELOPMENT_DEPOSIT"
                                  ? t("p2DepositLedger")
                                  : entry.transaction.kind === "DEVELOPMENT_REFUND"
                                    ? t("p2RefundLedger")
                                    : entry.transaction.kind === "DEVELOPMENT_CHARGEBACK"
                                      ? t("p2ChargebackLedger")
                                      : entry.transaction.description ||
                                        entry.transaction.kind ||
                                        entry.transaction.reference ||
                                        entry.transaction.id.slice(0, 12)}
                          </strong>
                          <div style={{ marginTop: 4, display: "flex", gap: 6, flexWrap: "wrap" }}>
                            <span className="pill-tag" data-testid="ledger-zerosum-badge">
                              <ShieldCheck size={11} /> {t("p18LedgerZeroSumBadge")}
                            </span>
                            <code style={{ fontSize: "0.72rem", opacity: 0.72 }}>
                              {entry.transaction.id.slice(0, 12)}
                            </code>
                          </div>
                        </div>
                      </td>
                      <td className="col-secondary">
                        {new Date(entry.createdAt).toLocaleDateString(locale)}
                      </td>
                      <td className="number">
                        {maskSensitiveAmount(
                          minorMoney(entry.amountMinor, locale),
                          privacyHidden,
                          "money",
                        )}
                      </td>
                      <td className="no-print col-secondary">
                        <a
                          href={`/api/wallet/ledger/${encodeURIComponent(entry.id)}/receipt`}
                          className="button button-small button-secondary"
                          download
                          data-testid={`ledger-receipt-btn-${entry.id}`}
                        >
                          <Download size={13} /> {t("p18LedgerReceiptBtn")}
                        </a>
                        <a
                          href={`/api/wallet/ledger/${encodeURIComponent(entry.id)}/merkle-proof?download=1`}
                          className="button button-small button-secondary"
                          style={{ marginLeft: 6 }}
                          download
                          data-testid={`ledger-merkle-proof-btn-${entry.id}`}
                        >
                          <ShieldCheck size={13} /> {t("p22MerkleProofBtn")}
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {ledgerPaged.totalPages > 1 && (
              <div className="table-pagination-bar" data-testid="wallet-ledger-pagination">
                <span>
                  {t("p16PaginationPageOf")} {ledgerPaged.page} / {ledgerPaged.totalPages} (
                  {ledgerPaged.totalItems})
                </span>
                <div className="button-row">
                  <button
                    type="button"
                    className="button button-small button-secondary"
                    disabled={ledgerPaged.page <= 1}
                    onClick={() => setLedgerPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft size={14} /> {t("p16PaginationPrev")}
                  </button>
                  <button
                    type="button"
                    className="button button-small button-secondary"
                    disabled={ledgerPaged.page >= ledgerPaged.totalPages}
                    onClick={() => setLedgerPage((p) => Math.min(ledgerPaged.totalPages, p + 1))}
                  >
                    {t("p16PaginationNext")} <ChevronRight size={14} />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
      <div className="panel admin-section">
        <div className="panel-header wallet-filter-head">
          <h3>
            {t("ruEntries")}
            <HelpTip textKey="p24HelpRuVsEur" align="left" />
          </h3>
          <select
            className="wallet-filter-select"
            value={ruStateFilter}
            onChange={(e) => setRuStateFilter(e.target.value)}
            aria-label={t("status")}
            data-testid="wallet-ru-filter"
          >
            <option value="ALL">{t("p13WalletFilterAll")}</option>
            <option value="VALIDATED">{t("statusVALIDATED")}</option>
            <option value="PENDING">{t("statusPENDING")}</option>
            <option value="REVERSED">{t("statusREVERSED")}</option>
          </select>
        </div>
        {!filteredRu.length ? (
          <Empty />
        ) : (
          <div className="table-scroll table-wrap--sticky">
            <table className="p21-stacked-table">
              <thead>
                <tr>
                  <th>{t("type")}</th>
                  <th>{t("status")}</th>
                  <th>{t("amount")}</th>
                </tr>
              </thead>
              <tbody>
                {filteredRu.map((ru, i) => (
                  <tr key={`${ru.category}-${ru.state}-${i}`}>
                    <td data-label={t("type")}>
                      {t(`cat${ru.category}` as MessageKey) || ru.category}
                    </td>
                    <td data-label={t("status")}>
                      <Status value={ru.state} />
                    </td>
                    <td data-label={t("amount")}>
                      {privacyHidden
                        ? "••• RU"
                        : `${ruNumber(ru._sum.amountMicros, locale)} ${t("ruUnit")}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );

  return (
    <>
      <StickyContextMiniBar
        title={t("rewards")}
        subtitle={privacyHidden ? "•••,•• €" : minorMoney(data.summary.moneyMinor, locale)}
      />
      <PageTitle title={t("rewards")} description={t("walletIntro")}>
        <div className="p26-calm-actions no-print">
          <ExportsToolsMenu
            testId="wallet-exports-menu"
            actions={[
              {
                id: "balance-attestation",
                label: t("p21VerifierKindBalanceAttestation"),
                href: "/api/wallet/balance-attestation?download=1",
                download: true,
                badge: "Ed25519",
              },
              {
                id: "audit-pack",
                label: t("p24SchemaAuditPack"),
                href: "/api/wallet/audit-pack?download=1",
                download: true,
                badge: "JSON",
              },
              {
                id: "pol-merkle-sum",
                label: t("p23PolCardTitle"),
                href: "/api/wallet/proof-of-liabilities?download=1",
                download: true,
                badge: "PoL",
              },
              {
                id: "statement-pdf",
                label: t("p5StatementPdfBtn"),
                href: "/api/wallet/statement.pdf",
                download: true,
                badge: "PDF",
              },
              {
                id: "weekly-brief-pdf",
                label: t("p27WeeklyBriefPdfBtn"),
                href: "/api/dashboard/weekly-brief.pdf",
                download: true,
                badge: "PDF",
              },
              {
                id: "weekly-brief-json",
                label: t("p27WeeklyBriefJsonBtn"),
                href: "/api/dashboard/weekly-brief.json?download=1",
                download: true,
                badge: "Ed25519",
              },
              {
                id: "tax-summary-json",
                label: t("taxDownloadJson"),
                href: `/api/wallet/tax-summary.json?year=${new Date().getUTCFullYear()}`,
                download: true,
                badge: "Ed25519",
              },
              {
                id: "tax-summary-zip",
                label: t("taxDownloadZip"),
                href: `/api/wallet/tax-summary.zip?year=${new Date().getUTCFullYear()}`,
                download: true,
                badge: "ZIP",
              },
              {
                id: "verify-receipt",
                label: t("p22VerifyPageTitle"),
                href: "/verify-receipt",
              },
            ]}
          />
          <button
            type="button"
            className="button button-small button-secondary no-print"
            onClick={() => window.print()}
            data-testid="wallet-print-btn"
          >
            <Printer size={14} /> {t("p15PrintViewBtn")}
          </button>
        </div>
      </PageTitle>
      <Stats data={data} />
      <p className="panel-description">{t("walletNote")}</p>

      <nav
        className="promote-tabs creator-tabs"
        role="tablist"
        aria-label={t("rewards")}
        data-testid="wallet-tabs"
      >
        {(
          [
            { key: "overview", label: t("p16WalletTabOverview") },
            { key: "ledger", label: t("p16WalletTabLedger") },
            { key: "payouts", label: t("p16WalletTabPayouts") },
            { key: "tax", label: t("walletTabTax") },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.key}
            className={`promote-tab ${activeTab === tab.key ? "is-active" : ""}`}
            onClick={() => switchTab(tab.key)}
            data-testid={`wallet-tab-${tab.key}`}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      {activeTab === "overview" && (
        <>
          <WalletPeriodDeltaStrip />
          <WalletBreakdownCharts transactions={data.transactions} rewardUnits={data.rewardUnits} />
          <details open className="p27-glass-drawer" data-testid="wallet-crypto-drawer">
            <summary>
              <span className="p27-glass-drawer-summary-left">
                <ShieldCheck size={15} aria-hidden="true" />
                <span>{t("p27WalletCryptoDrawerTitle")}</span>
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                <small className="field-hint">{t("p27WalletCryptoDrawerHint")}</small>
                <ChevronDown size={15} className="p27-glass-drawer-chevron" aria-hidden="true" />
              </span>
            </summary>
            <div className="p27-glass-drawer-body">
              <WalletCryptoProofsPanel />
              <WalletAuditPackCard />
              <ProofOfLiabilitiesCard mode="personal" />
            </div>
          </details>
          {renderLedgerAndRu()}
        </>
      )}

      {activeTab === "ledger" && (
        <>
          <WalletPeriodDeltaStrip />
          <details open className="p27-glass-drawer" data-testid="wallet-crypto-drawer">
            <summary>
              <span className="p27-glass-drawer-summary-left">
                <ShieldCheck size={15} aria-hidden="true" />
                <span>{t("p27WalletCryptoDrawerTitle")}</span>
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                <small className="field-hint">{t("p27WalletCryptoDrawerHint")}</small>
                <ChevronDown size={15} className="p27-glass-drawer-chevron" aria-hidden="true" />
              </span>
            </summary>
            <div className="p27-glass-drawer-body">
              <WalletCryptoProofsPanel />
              <WalletAuditPackCard />
              <ProofOfLiabilitiesCard mode="personal" />
            </div>
          </details>
          {renderLedgerAndRu()}
        </>
      )}

      {activeTab === "payouts" && (
        <>
          <MonthlyAccountingZipCard scope="creator" />
          <WalletCyclePanel data={data} />
          <WalletPayoutsAndStatementPanel
            user={data.user}
            availableMinor={data.summary.moneyMinor}
            onPayoutCreated={() => void reload()}
          />
          <p className="field-hint" style={{ marginTop: 24 }}>
            {t("payoutsUnavailable")}
          </p>
        </>
      )}

      {activeTab === "tax" && <WalletTaxSummaryTab />}
    </>
  );
}
function ActivityScreen({ data }: { data: Dashboard }) {
  const { t } = useLocale();
  const [query, setQuery] = useState("");
  const [stateFilter, setStateFilter] = useState("ALL");
  const [systemFilter, setSystemFilter] = useState<ActivitySystemFilter>("ALL");
  const [range, setRange] = useState<TimeRangeFilter>("all");
  const [sortDir, setSortDir] = useState<"desc" | "asc">("desc");
  const [page, setPage] = useState(1);
  const [nowMs] = useState(() => Date.now());
  const pageSize = 10;

  const rangeFiltered = filterByTimeRange(data.activities, range, (a) => a.createdAt, nowMs);
  const needle = query.trim().toLowerCase();
  const filtered = rangeFiltered
    .filter((item) => {
      if (stateFilter !== "ALL" && item.state !== stateFilter) return false;
      if (!matchesActivitySystemFilter(item, systemFilter)) return false;
      if (!needle) return true;
      const hay = `${item.campaign.name} ${item.type} ${item.state}`.toLowerCase();
      return hay.includes(needle);
    })
    .sort((a, b) =>
      sortDir === "asc"
        ? a.createdAt.localeCompare(b.createdAt)
        : b.createdAt.localeCompare(a.createdAt),
    );

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.max(1, Math.min(totalPages, page));
  const pagedItems = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <>
      <PageTitle title={t("activity")} description={t("activityIntro")}>
        <button
          type="button"
          className="button button-small button-secondary no-print"
          onClick={() => window.print()}
          data-testid="activity-print-btn"
        >
          <Printer size={14} aria-hidden="true" /> {t("p20PrintReportBtn")}
        </button>
      </PageTitle>
      <ActivityOverviewControls
        items={rangeFiltered}
        range={range}
        onRangeChange={(nextRange) => {
          setRange(nextRange);
          setPage(1);
        }}
        statusFilter={stateFilter === "ALL" ? "" : stateFilter}
      />
      <div className="activity-system-pills" data-testid="activity-system-pills">
        {(
          [
            { id: "ALL", label: t("p20ActivityFilterAll"), cls: "" },
            { id: "money", label: t("p20ActivityFilterMoney"), cls: "sys-pill-money" },
            { id: "ru", label: t("p20ActivityFilterRu"), cls: "sys-pill-ru" },
            { id: "xp", label: t("p20ActivityFilterXp"), cls: "sys-pill-xp" },
            { id: "event", label: t("p20ActivityFilterEvent"), cls: "sys-pill-event" },
          ] as const
        ).map((pill) => (
          <button
            key={pill.id}
            type="button"
            className={`pill-btn ${pill.cls} ${systemFilter === pill.id ? "is-active" : ""}`}
            onClick={() => {
              setSystemFilter(pill.id);
              setPage(1);
            }}
            data-testid={`activity-sys-filter-${pill.id.toLowerCase()}`}
          >
            {pill.label}
          </button>
        ))}
      </div>
      <div className="panel">
        <div className="panel-header wallet-filter-head">
          <h3>{t("recentActivity")}</h3>
          <div className="wallet-filter-controls">
            <input
              type="search"
              className="wallet-filter-input"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder={t("p13WalletFilterPlaceholder")}
              aria-label={t("p13WalletFilterPlaceholder")}
              data-testid="activity-search-filter"
            />
            <select
              className="wallet-filter-select"
              value={stateFilter}
              onChange={(e) => {
                setStateFilter(e.target.value);
                setPage(1);
              }}
              aria-label={t("status")}
              data-testid="activity-state-filter"
            >
              <option value="ALL">{t("p13WalletFilterAll")}</option>
              <option value="VALIDATED">{t("statusVALIDATED")}</option>
              <option value="PENDING_VALIDATION">{t("statusPENDING")}</option>
              <option value="REJECTED">{t("statusREJECTED")}</option>
              <option value="REVERSED">{t("statusREVERSED")}</option>
            </select>
            <select
              className="wallet-filter-select"
              value={sortDir}
              onChange={(e) => {
                setSortDir(e.target.value as "desc" | "asc");
                setPage(1);
              }}
              aria-label={t("p14OppSortLabel")}
              data-testid="activity-sort-select"
            >
              <option value="desc">{t("p16ActivitySortNewest")}</option>
              <option value="asc">{t("p16ActivitySortOldest")}</option>
            </select>
          </div>
        </div>
        <ActivityTable items={pagedItems} />
        {totalPages > 1 && (
          <div className="table-pagination-bar" data-testid="activity-pagination">
            <span>
              {t("p16PaginationPageOf")} {safePage} / {totalPages} ({filtered.length})
            </span>
            <div className="button-row">
              <button
                type="button"
                className="button button-small button-secondary"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft size={14} /> {t("p16PaginationPrev")}
              </button>
              <button
                type="button"
                className="button button-small button-secondary"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                {t("p16PaginationNext")} <ChevronRight size={14} />
              </button>
            </div>
          </div>
        )}
      </div>
      <ActivityDisputePanel activities={data.activities} />
    </>
  );
}
function AppEvents() {
  const { t } = useLocale();
  const result = useResource<{ events: RuvoraEvent[] }>("/events");
  const [filter, setFilter] = useState<EventLifecycleFilter>("ALL");
  const [query, setQuery] = useState("");
  const allEvents = result.data?.events ?? [];
  const counts: Record<EventLifecycleFilter, number> = {
    ALL: allEvents.length,
    ACTIVE: allEvents.filter((ev) => classifyEventLifecycle(ev) === "ACTIVE").length,
    UPCOMING: allEvents.filter((ev) => classifyEventLifecycle(ev) === "UPCOMING").length,
    ENDED: allEvents.filter((ev) => classifyEventLifecycle(ev) === "ENDED").length,
  };
  const visible = filterEventsByLifecycle(allEvents, filter, query);
  return (
    <>
      <PageTitle title={t("navEvents")} description={t("eventDescription")} />
      {!result.loading && !result.error && (
        <EventsFilterStrip
          filter={filter}
          onFilterChange={setFilter}
          query={query}
          onQueryChange={setQuery}
          counts={counts}
        />
      )}
      {result.loading ? (
        <Loading />
      ) : result.error ? (
        <Notice error message={t("unavailable")} />
      ) : visible.length ? (
        <div className="events-grid">
          {visible.map((e, idx) => (
            <EventCard key={e.id} event={e} priority={idx === 0} />
          ))}
        </div>
      ) : (
        <Empty>{t("noEvents")}</Empty>
      )}
    </>
  );
}
export function DashboardScreen({
  screen,
  preferredCampaignId,
}: {
  screen: string;
  preferredCampaignId?: string;
}) {
  const { data, reload } = useDashboard();
  const { t } = useLocale();
  if (!data) return null;
  if (screen === "promote") return <PromoteHubScreen onProfileUpdated={() => void reload()} />;
  if (screen === "event-studio") return <EventStudio />;
  if (screen === "security") return <SecurityScreen />;
  if (screen === "referrals") return <ReferralsScreen />;
  if (screen === "creator") return <CreatorScreen data={data} reload={reload} />;
  if (screen === "advertiser") return <AdvertiserScreen data={data} reload={reload} />;
  if (screen === "opportunities")
    return <OpportunitiesScreen preferredCampaignId={preferredCampaignId} />;
  if (screen === "wallet") return <WalletScreen data={data} reload={reload} />;
  if (screen === "events") return <AppEvents />;
  if (screen === "activity") return <ActivityScreen data={data} />;
  if (screen === "settings")
    return (
      <>
        <PageTitle title={t("settings")} description={t("onboardingIntro")} />
        <div className="panel">
          <ProfileForm user={data.user} onSaved={() => void reload()} />
          <ProfileModulesEditor user={data.user} onSaved={() => void reload()} />
        </div>
        <NotificationPrefsPanel />
        <UserAlertRulesPanel />
        <PersonalDigestScheduleCard />
      </>
    );
  return <OverviewScreen data={data} reload={reload} />;
}
