"use client";

import { useState, useSyncExternalStore } from "react";
import {
  Archive,
  BadgeCheck,
  CheckCircle2,
  Circle,
  Download,
  ExternalLink,
  ShieldCheck,
} from "lucide-react";
import { useLocale } from "@/i18n/provider";
import type { MessageKey } from "@/i18n/messages";
import { useResource } from "@/lib/hooks";
import {
  computeXpLevelProgress,
  evaluateUgcPreflightChecklist,
  getPrivacyEyeServerSnapshot,
  getPrivacyEyeSnapshot,
  subscribePrivacyEye,
  type UgcPreflightCheckId,
} from "@/lib/pass17";
import { AvatarBadge, Empty, Eyebrow } from "./ui";

export function usePrivacyEye(): boolean {
  return useSyncExternalStore(
    subscribePrivacyEye,
    getPrivacyEyeSnapshot,
    getPrivacyEyeServerSnapshot,
  );
}

/**
 * Circular SVG XP level progress ring wrapping AvatarBadge (strictly XP progression, 0 EUR / 0 RU).
 */
export function XpLevelAvatarRing({
  avatarUrl,
  name,
  xp,
  size = 64,
}: {
  avatarUrl?: string | null;
  name: string;
  xp: number;
  size?: number;
}) {
  const { t } = useLocale();
  const progress = computeXpLevelProgress(xp);
  const outer = size + 12;
  const stroke = 2.6;
  const radius = (outer - stroke * 2) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress.progressPct / 100);

  const label = t("p17XpRingLabel")
    .replace("{level}", String(progress.level))
    .replace("{pct}", String(progress.progressPct))
    .replace("{next}", String(progress.level + 1));

  return (
    <div
      className="xp-avatar-ring-wrap"
      style={{ width: outer, height: outer }}
      title={`${label} (${t("p17XpRingNextHint").replace("{xp}", String(progress.xpToNextLevel))})`}
      data-testid="xp-level-avatar-ring"
    >
      <svg
        width={outer}
        height={outer}
        viewBox={`0 0 ${outer} ${outer}`}
        className="xp-avatar-ring-svg"
        aria-hidden="true"
      >
        <circle
          cx={outer / 2}
          cy={outer / 2}
          r={radius}
          fill="none"
          stroke="rgba(244, 240, 232, 0.12)"
          strokeWidth={stroke}
        />
        <circle
          cx={outer / 2}
          cy={outer / 2}
          r={radius}
          fill="none"
          stroke="#8bd49c"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference.toFixed(2)}
          strokeDashoffset={dashOffset.toFixed(2)}
        />
      </svg>
      <AvatarBadge avatarUrl={avatarUrl} name={name} size={size} />
      <span className="xp-avatar-level-chip" aria-label={label}>
        L{progress.level}
      </span>
    </div>
  );
}

/**
 * 1-Click Monthly Accounting & Audit .ZIP Archive card (%PDF-1.4 + CSV ledger + CSV activities + SHA-256 manifest).
 */
export function MonthlyAccountingZipCard({
  scope,
  workspaceId,
}: {
  scope: "creator" | "advertiser";
  workspaceId?: string;
}) {
  const { t } = useLocale();
  const [period, setPeriod] = useState(() => new Date().toISOString().slice(0, 7));
  const sp = new URLSearchParams({ period, scope });
  if (workspaceId) sp.set("workspaceId", workspaceId);
  const href = `/api/accounting/monthly-zip?${sp.toString()}`;

  return (
    <section
      className="panel admin-section monthly-zip-card"
      data-testid="monthly-accounting-zip-card"
    >
      <div className="panel-header">
        <div>
          <Eyebrow>{t("p17ZipEyebrow")}</Eyebrow>
          <h3>{t(scope === "advertiser" ? "p17ZipTitleAdvertiser" : "p17ZipTitleCreator")}</h3>
          <p className="panel-description">{t("p17ZipDesc")}</p>
        </div>
        <Archive size={18} aria-hidden="true" />
      </div>
      <div className="pdf-period-row">
        <input
          type="month"
          value={period}
          onChange={(e) => setPeriod(e.target.value)}
          aria-label={t("p17ZipEyebrow")}
          data-testid="monthly-zip-period-input"
        />
        <a
          className="button button-small"
          href={href}
          download
          data-testid="download-monthly-zip-btn"
        >
          <Download size={14} aria-hidden="true" /> {t("p17ZipDownloadBtn")}
        </a>
      </div>
    </section>
  );
}

/**
 * Interactive Pre-Flight UGC Deliverable Checklist (non-blocking advisory validation, 0 EUR / 0 RU).
 */
export function UgcPreflightChecklistCard({
  draftUrl,
  publishedUrl,
  noteOrPitch,
  hasTrackedLink,
}: {
  draftUrl: string;
  publishedUrl?: string | null;
  noteOrPitch: string;
  hasTrackedLink: boolean;
}) {
  const { t } = useLocale();
  const result = evaluateUgcPreflightChecklist({
    draftUrl,
    publishedUrl,
    noteOrPitch,
    hasTrackedLink,
  });

  const labelById: Record<UgcPreflightCheckId, MessageKey> = {
    httpsUrl: "p17UgcCheckHttps",
    disclosure: "p17UgcCheckDisclosure",
    trackedLink: "p17UgcCheckTracked",
    contextNote: "p17UgcCheckNote",
  };

  return (
    <div className="ugc-preflight-box full-width" data-testid="ugc-preflight-checklist">
      <div className="disclosure-assistant-head">
        <strong>{t("p17UgcPreflightTitle")}</strong>
        <span
          className={`pill-tag ${result.allPassed ? "disclosure-badge-ok" : "disclosure-badge-warn"}`}
        >
          {result.passedCount}/{result.totalCount} ·{" "}
          {t(result.allPassed ? "p17UgcPreflightReady" : "p17UgcPreflightPending")}
        </span>
      </div>
      <ul className="ugc-preflight-grid">
        {result.checks.map((c) => (
          <li key={c.id} className={c.passed ? "is-ok" : ""}>
            {c.passed ? <CheckCircle2 size={14} /> : <Circle size={14} />}
            <span>{t(labelById[c.id])}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

interface AdminBioSnapshotItem {
  id: string;
  userId: string;
  handle: string | null;
  displayName: string;
  audienceStatus: string;
  platform: string;
  handleUrl: string;
  declaredFollowers: number;
  provenance: string;
  verifiedAt: string;
  expectedBioToken: string;
}

/**
 * Admin Moderation Audit panel for Zero-OAuth Bio Challenge Audience Verifications.
 */
export function AdminBioVerificationAuditPanel() {
  const { t, locale } = useLocale();
  const res = useResource<{ snapshots: AdminBioSnapshotItem[] }>("/admin/audience-verifications");
  const snapshots = res.data?.snapshots ?? [];

  return (
    <section
      className="panel admin-section"
      data-testid="admin-bio-verification-audit"
      style={{ marginTop: 18 }}
    >
      <div className="panel-header">
        <div>
          <h3>
            <ShieldCheck size={17} style={{ display: "inline", marginRight: 6 }} />
            {t("p17AdminBioAuditTitle")}
          </h3>
          <p className="panel-description">{t("p17AdminBioAuditDesc")}</p>
        </div>
        <span className="pill-tag">{snapshots.length}</span>
      </div>

      {snapshots.length === 0 ? (
        <Empty>{t("p17AdminBioAuditEmpty")}</Empty>
      ) : (
        <div className="list-stack">
          {snapshots.slice(0, 12).map((snap) => (
            <article key={snap.id} className="review-card">
              <div className="panel-header">
                <strong>
                  {snap.displayName}
                  {snap.handle ? ` (@${snap.handle})` : ""} · {snap.platform}
                </strong>
                <span className="tag tag-verified">
                  <BadgeCheck size={13} /> {snap.provenance}
                </span>
              </div>
              <p className="panel-description">
                {snap.declaredFollowers.toLocaleString(locale)} {t("followers")} ·{" "}
                {new Date(snap.verifiedAt).toLocaleString(locale)}
              </p>
              <div className="button-row" style={{ marginTop: 6 }}>
                <span className="pill-tag">
                  {t("p17AdminBioExpectedCode")}: <code>{snap.expectedBioToken}</code>
                </span>
                <a
                  href={snap.handleUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-link"
                >
                  {snap.handleUrl} <ExternalLink size={13} />
                </a>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
