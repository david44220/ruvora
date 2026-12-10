import { describe, expect, it } from "vitest";
import { pass17En, pass17Fr } from "@/i18n/pass17";
import {
  buildBrandedQrCardSvg,
  buildMonthlyAccountingManifest,
  buildReadyToPasteBioLine,
  buildRoleAdaptiveMobileNav,
  classifyCustomLinkLifecycle,
  computeSessionRemaining,
  computeSnoozedFollowUpDateInput,
  computeXpLevelProgress,
  detectBioChallengeInText,
  evaluateUgcPreflightChecklist,
  filterAndSortBrandInquiries,
  formatBioChallengeTokenFromHex,
  getPrivacyEyeServerSnapshot,
  getSidebarCollapsedServerSnapshot,
  groupEditorialAgendaDays,
  isHttpsDeliverableUrl,
  isInquiryFollowUpOverdue,
  maskSensitiveAmount,
  resolveWorkspaceTabLabelKey,
  serializeDirectoryQuery,
  summarizeCustomLinksLifecycle,
} from "@/lib/pass17";

describe("Pass 17 unit tests: Visual UX, Privacy Eye, XP Ring, QR SVG, Role-Adaptive Mobile Nav, Checklist, Link Lifecycle, Bio Challenge, Calendar V2, CRM V4, URL Sync & Archives", () => {
  it("enforces 100% EN/FR i18n key parity for Pass 17 messages", () => {
    const enKeys = Object.keys(pass17En).sort();
    const frKeys = Object.keys(pass17Fr).sort();
    expect(frKeys).toEqual(enKeys);
    for (const key of enKeys) {
      expect(pass17En[key as keyof typeof pass17En].trim().length).toBeGreaterThan(0);
      expect(pass17Fr[key as keyof typeof pass17Fr].trim().length).toBeGreaterThan(0);
    }
  });

  it("masks EUR and RU values cleanly in Privacy Eye mode and defaults server snapshots to false", () => {
    expect(getPrivacyEyeServerSnapshot()).toBe(false);
    expect(getSidebarCollapsedServerSnapshot()).toBe(false);
    expect(maskSensitiveAmount("1 250,00 €", false, "money")).toBe("1 250,00 €");
    expect(maskSensitiveAmount("1 250,00 €", true, "money")).toBe("•••,•• €");
    expect(maskSensitiveAmount("420.5 RU", false, "ru")).toBe("420.5 RU");
    expect(maskSensitiveAmount("420.5 RU", true, "ru")).toBe("••• RU");
  });

  it("computes exact XP level ring progress aligned with xpLevel(xp) = floor(sqrt(xp / 100)) + 1", () => {
    const l1Zero = computeXpLevelProgress(0);
    expect(l1Zero.level).toBe(1);
    expect(l1Zero.levelFloorXp).toBe(0);
    expect(l1Zero.nextLevelCeilingXp).toBe(100);
    expect(l1Zero.progressPct).toBe(0);
    expect(l1Zero.xpToNextLevel).toBe(100);

    const l1Half = computeXpLevelProgress(50);
    expect(l1Half.level).toBe(1);
    expect(l1Half.progressPct).toBe(50);
    expect(l1Half.xpToNextLevel).toBe(50);

    const l2Start = computeXpLevelProgress(100);
    expect(l2Start.level).toBe(2);
    expect(l2Start.levelFloorXp).toBe(100);
    expect(l2Start.nextLevelCeilingXp).toBe(400);
    expect(l2Start.progressPct).toBe(0);
    expect(l2Start.xpToNextLevel).toBe(300);

    const l2Mid = computeXpLevelProgress(250);
    expect(l2Mid.level).toBe(2);
    expect(l2Mid.progressPct).toBe(50);
    expect(l2Mid.xpToNextLevel).toBe(150);
  });

  it("builds XML-escaped branded Luxury Warm Futurism QR SVG vector cards", () => {
    const svg = buildBrandedQrCardSvg({
      qrViewBox: "0 0 37 37",
      qrSvgPath: "M0 0h1v1z",
      title: 'Mira <Studio> & "Co"',
      subtitleUrl: "https://ruvora.app/@mira",
      badgeText: "RUVORA QR",
    });
    expect(svg.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(svg).toContain('width="640" height="760"');
    expect(svg).toContain("Mira &lt;Studio&gt; &amp; &quot;Co&quot;");
    expect(svg).toContain("ruvora.app/@mira");
    expect(svg).not.toContain("<Studio>");
  });

  it("builds role-adaptive mobile bottom navigation preserving 4 primary tabs + deduplicated More sheet", () => {
    const creatorNav = buildRoleAdaptiveMobileNav(["USER", "CREATOR"]);
    expect(creatorNav.primary.map((r) => r.href)).toEqual([
      "/app",
      "/app/promote",
      "/app/opportunities",
      "/app/wallet",
    ]);
    expect(creatorNav.sheet.some((r) => r.href === "/app/creator")).toBe(true);
    expect(creatorNav.sheet.some((r) => r.href === "/admin")).toBe(false);

    const advOnlyNav = buildRoleAdaptiveMobileNav(["USER", "ADVERTISER"]);
    expect(advOnlyNav.primary.map((r) => r.href)).toEqual([
      "/app",
      "/app/advertiser",
      "/app/event-studio",
      "/app/wallet",
    ]);
    // Zero overlap between primary bar and More sheet
    const primarySet = new Set(advOnlyNav.primary.map((r) => r.href));
    expect(advOnlyNav.sheet.every((r) => !primarySet.has(r.href))).toBe(true);

    const adminNav = buildRoleAdaptiveMobileNav(["USER", "ADMIN"]);
    expect(adminNav.primary).toHaveLength(4);
    expect(adminNav.sheet.some((r) => r.href === "/admin")).toBe(true);
  });

  it("resolves workspace active tab label keys for topbar breadcrumbs", () => {
    expect(resolveWorkspaceTabLabelKey("/app/wallet", "payouts")).toBe("p16WalletTabPayouts");
    expect(resolveWorkspaceTabLabelKey("/app/promote", "STATS")).toBe("p10TabStats");
    expect(resolveWorkspaceTabLabelKey("/app/advertiser", "ops")).toBe("p12AdvTabOps");
    expect(resolveWorkspaceTabLabelKey("/app/wallet", "unknown")).toBeNull();
    expect(resolveWorkspaceTabLabelKey("/unknown", "today")).toBeNull();
  });

  it("evaluates UGC pre-flight deliverable checklist items accurately", () => {
    expect(isHttpsDeliverableUrl("https://instagram.com/reel/abc")).toBe(true);
    expect(isHttpsDeliverableUrl("http://instagram.com/reel/abc")).toBe(false);
    expect(isHttpsDeliverableUrl("not-a-url")).toBe(false);

    const incomplete = evaluateUgcPreflightChecklist({
      draftUrl: "http://example.com/draft",
      noteOrPitch: "Short note",
      hasTrackedLink: false,
    });
    expect(incomplete.allPassed).toBe(false);
    expect(incomplete.passedCount).toBe(0);

    const ready = evaluateUgcPreflightChecklist({
      draftUrl: "https://drive.example.com/reel-v1.mp4",
      noteOrPitch: "60s unboxing reel with #Publicité disclosure at 0:02.",
      hasTrackedLink: true,
    });
    expect(ready.allPassed).toBe(true);
    expect(ready.passedCount).toBe(4);
  });

  it("classifies and summarizes custom link lifecycles (Active, Pinned, Scheduled, Expired, HTTP)", () => {
    const now = new Date("2026-12-10T12:00:00.000Z").getTime();
    const links = [
      { title: "Portfolio", url: "https://mira.design", pinned: true },
      {
        title: "Spring Drop",
        url: "https://mira.design/spring",
        startsAt: "2026-12-20T00:00:00.000Z",
      },
      {
        title: "Black Friday",
        url: "https://mira.design/bf",
        endsAt: "2026-11-30T00:00:00.000Z",
      },
      { title: "Legacy HTTP", url: "http://insecure.example.com" },
      { title: "", url: "" },
    ];
    expect(classifyCustomLinkLifecycle(links[0]!, now)).toBe("PINNED_ACTIVE");
    expect(classifyCustomLinkLifecycle(links[1]!, now)).toBe("SCHEDULED");
    expect(classifyCustomLinkLifecycle(links[2]!, now)).toBe("EXPIRED");
    expect(classifyCustomLinkLifecycle(links[3]!, now)).toBe("INSECURE_HTTP");
    expect(classifyCustomLinkLifecycle(links[4]!, now)).toBe("EMPTY");

    expect(summarizeCustomLinksLifecycle(links, now)).toEqual({
      active: 1,
      scheduled: 1,
      expired: 1,
      insecure: 1,
    });
  });

  it("formats and detects Zero-OAuth deterministic Bio Challenge tokens", () => {
    const code = formatBioChallengeTokenFromHex("a1b2c3d4e5f6");
    expect(code).toBe("ruvora-verify-A1B2C3D4");
    expect(code).toMatch(/^ruvora-verify-[A-F0-9]{8}$/);
    expect(buildReadyToPasteBioLine("@mira", code)).toBe("Ruvora @mira · ruvora-verify-A1B2C3D4");
    expect(detectBioChallengeInText("Creator bio · ruvora-verify-a1b2c3d4!", code)).toBe(true);
    expect(detectBioChallengeInText("Creator bio without token", code)).toBe(false);
  });

  it("groups 14-day editorial agenda items chronologically and excludes out-of-window dates", () => {
    const baseMs = new Date("2026-12-10T10:00:00.000Z").getTime();
    const grouped = groupEditorialAgendaDays(
      [
        {
          id: "2",
          kind: "CRM_FOLLOWUP",
          title: "Follow up Solis",
          dateIso: "2026-12-12T09:00:00.000Z",
          href: "/app/creator",
        },
        {
          id: "1",
          kind: "POST_PLAN",
          title: "IG Reel",
          dateIso: "2026-12-10T18:00:00.000Z",
          href: "/app/promote",
        },
        {
          id: "3",
          kind: "EVENT_DEADLINE",
          title: "Too Far Future",
          dateIso: "2027-02-01T00:00:00.000Z",
          href: "/events",
        },
      ],
      baseMs,
      14,
    );
    expect(grouped.map((g) => g.dateKey)).toEqual(["2026-12-10", "2026-12-12"]);
  });

  it("detects overdue CRM follow-ups, computes +3d/+7d snoozes, and filters/sorts inquiries", () => {
    const now = new Date("2026-12-10T12:00:00.000Z").getTime();
    const items = [
      {
        id: "a",
        brandName: "Atelier Lumière",
        network: "Instagram",
        message: "Winter reel inquiry",
        status: "NEGOTIATING",
        creatorNote: "Waiting on brief",
        followUpAt: "2026-12-08T00:00:00.000Z",
        createdAt: "2026-12-01T10:00:00.000Z",
      },
      {
        id: "b",
        brandName: "Nordic Audio",
        network: "YouTube",
        message: "Dedicated review",
        status: "COMPLETED",
        creatorNote: "Paid",
        followUpAt: "2026-12-05T00:00:00.000Z",
        createdAt: "2026-12-05T10:00:00.000Z",
      },
      {
        id: "c",
        brandName: "Veloce Tech",
        network: "TikTok",
        message: "Launch short",
        status: "NEW",
        creatorNote: "",
        followUpAt: "2026-12-15T00:00:00.000Z",
        createdAt: "2026-12-09T10:00:00.000Z",
      },
    ];

    expect(isInquiryFollowUpOverdue(items[0]!, now)).toBe(true);
    expect(isInquiryFollowUpOverdue(items[1]!, now)).toBe(false); // COMPLETED is never overdue
    expect(isInquiryFollowUpOverdue(items[2]!, now)).toBe(false);

    // Snoozing an overdue date bases on `now`
    expect(computeSnoozedFollowUpDateInput("2026-12-08T00:00:00.000Z", 3, now)).toBe("2026-12-13");
    // Snoozing a future date extends from that future date
    expect(computeSnoozedFollowUpDateInput("2026-12-15T00:00:00.000Z", 7, now)).toBe("2026-12-22");

    const overdueFiltered = filterAndSortBrandInquiries(
      items,
      { status: "ALL", overdueOnly: true },
      now,
    );
    expect(overdueFiltered.map((i) => i.id)).toEqual(["a"]);

    const searched = filterAndSortBrandInquiries(items, { status: "ALL", query: "brief" }, now);
    expect(searched.map((i) => i.id)).toEqual(["a"]);

    const byFollowUp = filterAndSortBrandInquiries(items, { status: "ALL", sort: "followup" }, now);
    expect(byFollowUp.map((i) => i.id)).toEqual(["b", "a", "c"]);
  });

  it("serializes SSR-safe directory URL queries, computes session expiry, and formats SHA-256 manifests", () => {
    expect(
      serializeDirectoryQuery(
        { q: "  audio ", sort: "trust", verified: true, empty: "", off: false },
        { sort: "trust" },
      ),
    ).toBe("q=audio&verified=1");

    const now = new Date("2026-12-10T00:00:00.000Z").getTime();
    expect(computeSessionRemaining("2026-12-09T00:00:00.000Z", now)).toEqual({
      expired: true,
      daysLeft: 0,
      hoursLeft: 0,
    });
    expect(computeSessionRemaining("2026-12-15T06:00:00.000Z", now)).toEqual({
      expired: false,
      daysLeft: 5,
      hoursLeft: 126,
    });

    const manifest = buildMonthlyAccountingManifest({
      period: "2026-12",
      scope: "creator",
      actorLabel: "@mira",
      isDemo: true,
      generatedAtIso: "2026-12-10T12:00:00.000Z",
      files: [{ name: "01-statement-2026-12.pdf", sha256: "abc123", bytes: 2048 }],
    });
    expect(manifest).toContain("DEVELOPMENT / SIMULATED ECONOMIC DATA");
    expect(manifest).toContain("abc123  01-statement-2026-12.pdf  (2048 bytes)");
  });
});
