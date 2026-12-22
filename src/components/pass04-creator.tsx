"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import {
  Award,
  BadgeCheck,
  Check,
  Copy,
  Download,
  QrCode,
  ShieldCheck,
  Sparkles,
  Tag,
} from "lucide-react";
import { useLocale } from "@/i18n/provider";
import type { MessageKey } from "@/i18n/messages";
import { api, minorMoney } from "@/lib/api";
import { useAction, useResource } from "@/lib/hooks";
import { encodeQr } from "@/lib/qr";
import { buildReadyToPasteBioLine, computeXpLevelProgress } from "@/lib/pass17";
import {
  buildCreatorPromoCodesCsv,
  buildPromoCodeTrackedSnippet,
  classifyPromoCodeStatus,
  filterCreatorPromoCodes,
} from "@/lib/pass19";
import type { Dashboard } from "@/lib/types";
import { Eyebrow, Notice, Empty, Loading } from "./ui";
import { PromoCodeRulesEditor } from "./pass10-advertiser-pro";

const PLATFORM_DOMAIN_HINTS: Record<string, readonly string[]> = {
  Instagram: ["instagram.com"],
  TikTok: ["tiktok.com"],
  YouTube: ["youtube.com", "youtu.be"],
  Twitch: ["twitch.tv"],
  X: ["x.com", "twitter.com"],
  Discord: ["discord.gg", "discord.com"],
  Website: [],
};

function checkPlatformDomain(platform: string, rawUrl: string): boolean {
  const allowed = PLATFORM_DOMAIN_HINTS[platform] ?? [];
  if (!allowed.length) return true;
  try {
    const host = new URL(rawUrl.trim()).hostname.toLowerCase();
    return allowed.some((d) => host === d || host.endsWith(`.${d}`));
  } catch {
    return false;
  }
}

interface QuestItem {
  code: string;
  xpAwarded: number;
  titleKey: string;
  descriptionKey: string;
  href: string;
  completed: boolean;
  claimed: boolean;
  claimedAt: string | null;
}

export function ReliabilityAndQuests({
  data,
  reload,
}: {
  data: Dashboard;
  reload: () => Promise<void>;
}) {
  const { t, locale } = useLocale();
  const questsRes = useResource<{ quests: QuestItem[]; totalQuestXp: number }>("/quests");
  const action = useAction();
  const [questFilter, setQuestFilter] = useState<"all" | "todo" | "claimed">("all");
  const rel = data.reliability ?? {
    reliabilityScore: 75,
    tier: "EXPLORER" as const,
    validatedCount: data.summary.validatedActivities,
    rejectedCount: 0,
    reversedCount: 0,
  };

  const xpProg = computeXpLevelProgress(data.summary.xp ?? 0);
  const xpRemaining = xpProg.xpToNextLevel;

  const allQuests = questsRes.data?.quests ?? [];
  const claimedQuests = allQuests.filter((q) => q.claimed);
  const visibleQuests = allQuests.filter((q) => {
    if (questFilter === "todo") return !q.claimed;
    if (questFilter === "claimed") return q.claimed;
    return true;
  });

  async function claim(questCode: string) {
    const res = await action.run(
      () => api("/quests/claim", { questCode }),
      t("p4NotifQuestClaimed"),
    );
    if (res) {
      await Promise.all([questsRes.reload(), reload()]);
    }
  }

  return (
    <>
      <section className="xp-growth-banner" data-testid="xp-level-progress-banner">
        <Eyebrow>{t("p18XpBannerEyebrow")}</Eyebrow>
        <div className="xp-growth-head">
          <div>
            <h3 style={{ margin: 0 }}>
              {t("p18XpBannerLevel").replace("{level}", String(xpProg.level))} ·{" "}
              {xpProg.totalXp.toLocaleString(locale)} XP
            </h3>
            <small className="field-hint">
              {t("p18XpBannerNext")
                .replace("{remaining}", xpRemaining.toLocaleString(locale))
                .replace("{next}", String(xpProg.level + 1))}
            </small>
          </div>
          <span className="xp-pill">{xpProg.progressPct}%</span>
        </div>
        <div className="progress-track" aria-label={t("p18XpBannerEyebrow")}>
          <span style={{ width: `${Math.min(100, Math.max(4, xpProg.progressPct))}%` }} />
        </div>

        <div className="xp-badges-gallery" data-testid="xp-badges-gallery">
          <small className="field-hint" style={{ width: "100%" }}>
            {t("p18BadgesEarnedTitle")} ({claimedQuests.length}/{allQuests.length || 0})
          </small>
          {claimedQuests.length === 0 ? (
            <small className="field-hint">{t("p18BadgesEarnedEmpty")}</small>
          ) : (
            claimedQuests.map((badge) => (
              <span className="verified-badge" key={badge.code}>
                <BadgeCheck size={13} /> {t(badge.titleKey as MessageKey)}
              </span>
            ))
          )}
        </div>
      </section>

      <div className="dashboard-grid pass04-grid">
        <section className="panel trust-tier-card">
          <div className="panel-header">
            <div>
              <Eyebrow>{t("p4ReliabilityTitle")}</Eyebrow>
              <h3>{t(`p4Tier${rel.tier}` as MessageKey)}</h3>
            </div>
            <span className={`tier-pill tier-${rel.tier.toLowerCase()}`}>
              <Award size={14} />
              {rel.reliabilityScore}%
            </span>
          </div>
          <div className="progress-track" aria-label={t("p4ReliabilityScore")}>
            <span style={{ width: `${Math.min(100, Math.max(0, rel.reliabilityScore))}%` }} />
          </div>
          <dl className="mini-metrics">
            <div>
              <dt>{t("p2Validated")}</dt>
              <dd>{rel.validatedCount}</dd>
            </div>
            <div>
              <dt>{t("p2Rejected")}</dt>
              <dd>{rel.rejectedCount}</dd>
            </div>
            <div>
              <dt>{t("statusREVERSED")}</dt>
              <dd>{rel.reversedCount}</dd>
            </div>
          </dl>
          <p className="field-hint">{t("p4ReliabilityHint")}</p>
        </section>

        <section className="panel quests-panel">
          <div className="panel-header">
            <div>
              <Eyebrow>{t("p4QuestsTitle")}</Eyebrow>
              <h3>{t("p4QuestsSubtitle")}</h3>
            </div>
            <Sparkles size={18} />
          </div>
          <div className="pill-row" style={{ marginBottom: 12 }} data-testid="quest-filter-bar">
            {(
              [
                { id: "all", key: "p18QuestFilterAll", count: allQuests.length },
                {
                  id: "todo",
                  key: "p18QuestFilterTodo",
                  count: allQuests.length - claimedQuests.length,
                },
                { id: "claimed", key: "p18QuestFilterClaimed", count: claimedQuests.length },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                className={`pill-btn ${questFilter === f.id ? "is-active" : ""}`}
                onClick={() => setQuestFilter(f.id)}
                data-testid={`quest-filter-${f.id}`}
              >
                <span>{t(f.key)}</span>
                <span className="pill-tag">{f.count}</span>
              </button>
            ))}
          </div>
          {questsRes.loading ? (
            <Loading />
          ) : !visibleQuests.length ? (
            <Empty>{t("noRecords")}</Empty>
          ) : (
            <div className="quest-list">
              {visibleQuests.map((q) => (
                <div className={`quest-row ${q.claimed ? "quest-claimed" : ""}`} key={q.code}>
                  <div className="quest-copy">
                    <strong>{t(q.titleKey as MessageKey)}</strong>
                    <small>{t(q.descriptionKey as MessageKey)}</small>
                  </div>
                  <div className="quest-action">
                    <span className="xp-pill">+{q.xpAwarded} XP</span>
                    {q.claimed ? (
                      <span className="quest-done">
                        <Check size={13} />
                        {t("p4QuestClaimed")}
                      </span>
                    ) : q.completed ? (
                      <button
                        type="button"
                        className="button button-small"
                        disabled={action.busy}
                        onClick={() => void claim(q.code)}
                      >
                        {t("p4QuestClaim")}
                      </button>
                    ) : (
                      <Link className="text-link" href={q.href}>
                        {t("p4QuestInProgress")}
                      </Link>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
          {action.notice && <Notice message={action.notice} error={action.failed} />}
          <p className="field-hint" style={{ marginTop: 12 }}>
            {t("p4QuestXpOnlyNote")}
          </p>
        </section>
      </div>
    </>
  );
}

const PLATFORMS = ["Instagram", "TikTok", "YouTube", "Twitch", "X", "Discord", "Website"] as const;

export function AudienceVerificationCard({
  data,
  reload,
}: {
  data: Dashboard;
  reload: () => Promise<void>;
}) {
  const { t, locale } = useLocale();
  const action = useAction();
  const [platform, setPlatform] = useState<string>(
    data.user.audienceVerifiedPlatform || data.user.socialLinks?.[0]?.platform || "Instagram",
  );
  const [code, setCode] = useState<string>(data.user.audienceVerifyCode || "");
  const [proofUrl, setProofUrl] = useState<string>(data.user.socialLinks?.[0]?.url || "");
  const [followers, setFollowers] = useState<string>(
    String(Math.max(10, data.user.followers || 10)),
  );
  const isVerified = data.user.audienceStatus === "VERIFIED";

  async function begin() {
    const res = await action.run(() =>
      api<{ code: string; platform: string }>("/profile/audience/begin", { platform }),
    );
    if (res) {
      setCode(res.code);
      await reload();
    }
  }

  async function confirm(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const res = await action.run(
      () =>
        api("/profile/audience/confirm", {
          platform,
          proofUrl: proofUrl.trim(),
          declaredFollowers: Number(followers || 10),
        }),
      t("p4AudienceVerifiedSuccess"),
    );
    if (res) await reload();
  }

  return (
    <section className="panel admin-section">
      <div className="panel-header">
        <div>
          <Eyebrow>{t("p4AudienceVerifyTitle")}</Eyebrow>
          <h3>{isVerified ? t("p4AudienceVerifiedBadge") : t("p4AudienceSelfDeclaredBadge")}</h3>
        </div>
        <span className={`tag ${isVerified ? "tag-verified" : ""}`}>
          <BadgeCheck size={14} />
          {isVerified
            ? `${t("p4AudienceVerifiedBadge")}${data.user.audienceVerifiedPlatform ? ` · ${data.user.audienceVerifiedPlatform}` : ""}`
            : t("p4AudienceSelfDeclaredBadge")}
        </span>
      </div>
      <p className="panel-description">{t("p4AudienceVerifyDesc")}</p>
      {isVerified && data.user.audienceVerifiedAt && (
        <p className="field-hint" style={{ marginBottom: 14 }}>
          <ShieldCheck size={14} style={{ verticalAlign: "text-bottom", marginRight: 6 }} />
          {data.user.audienceVerifiedPlatform} ·{" "}
          {new Date(data.user.audienceVerifiedAt).toLocaleDateString(locale)}
        </p>
      )}
      <div className="form-grid" style={{ marginBottom: 16 }}>
        <label className="field">
          {t("p4AudiencePlatformLabel")}
          <select value={platform} onChange={(e) => setPlatform(e.target.value)}>
            {PLATFORMS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </label>
        <div className="field" style={{ justifyContent: "flex-end" }}>
          <button
            type="button"
            className="button button-secondary button-small"
            disabled={action.busy}
            onClick={() => void begin()}
          >
            {t("p4AudienceBeginBtn")}
          </button>
        </div>
      </div>

      {code && (
        <div className="challenge-code-box" data-testid="audience-bio-challenge-box">
          <small>{t("p4AudienceCodeLabel")}</small>
          <div className="share-copy">
            <code>{code}</code>
            <button
              type="button"
              className="icon-button"
              aria-label={t("p2CopyLink")}
              onClick={() =>
                void action.run(() => navigator.clipboard.writeText(code), t("p2CopySuccess"))
              }
            >
              <Copy size={15} />
            </button>
          </div>
          <div style={{ marginTop: 10 }}>
            <small>{t("p17BioLineReadyLabel")}</small>
            <div className="share-copy" style={{ marginTop: 4 }}>
              <code data-testid="ready-bio-line-code">
                {buildReadyToPasteBioLine(data.user.handle, code)}
              </code>
              <button
                type="button"
                className="button button-small button-secondary"
                onClick={() =>
                  void action.run(
                    () =>
                      navigator.clipboard.writeText(
                        buildReadyToPasteBioLine(data.user.handle, code),
                      ),
                    t("p2CopySuccess"),
                  )
                }
                data-testid="copy-ready-bio-line-btn"
              >
                <Copy size={13} /> {t("p17BioLineCopyBtn")}
              </button>
            </div>
          </div>
          <form onSubmit={confirm} className="form-grid" style={{ marginTop: 14 }}>
            <label className="field">
              {t("p4AudienceProofUrlLabel")}
              <input
                type="url"
                required
                pattern="https://.*"
                placeholder="https://www.instagram.com/yourhandle"
                value={proofUrl}
                onChange={(e) => setProofUrl(e.target.value)}
              />
              {proofUrl.trim().startsWith("https://") && (
                <small
                  className="field-hint"
                  style={{
                    color: checkPlatformDomain(platform, proofUrl) ? "#9de0ac" : "#f3a98f",
                  }}
                >
                  {t(
                    checkPlatformDomain(platform, proofUrl)
                      ? "p17BioUrlMatchOk"
                      : "p17BioUrlMatchWarn",
                  )}
                </small>
              )}
            </label>
            <label className="field">
              {t("p4AudienceFollowersLabel")}
              <input
                type="number"
                min="10"
                step="1"
                required
                value={followers}
                onChange={(e) => setFollowers(e.target.value)}
              />
            </label>
            <div className="full-width">
              <button className="button button-small" disabled={action.busy}>
                <BadgeCheck size={16} />
                {t(action.busy ? "working" : "p4AudienceConfirmBtn")}
              </button>
            </div>
          </form>
        </div>
      )}
      {action.notice && <Notice message={action.notice} error={action.failed} />}
      <p className="field-hint" style={{ marginTop: 12 }}>
        {t("p4AudienceHonestNote")}
      </p>
    </section>
  );
}

interface PromoCodeRow {
  id: string;
  code: string;
  discountLabel: string;
  usesCount: number;
  maxUses?: number | null;
  expiresAt?: string | null;
  active?: boolean;
  campaign: {
    id: string;
    name: string;
    objective: string;
    destinationUrl: string;
    state: string;
  };
}

export function PromoQrBox({ url, label }: { url: string; label: string }) {
  let qr: ReturnType<typeof encodeQr> | null = null;
  try {
    qr = encodeQr(url);
  } catch {
    qr = null;
  }
  if (!qr) return null;
  return (
    <div className="mfa-qr promo-qr-box">
      <svg
        width="148"
        height="148"
        viewBox={qr.viewBox}
        role="img"
        aria-label={label}
        shapeRendering="crispEdges"
      >
        <rect width="100%" height="100%" fill="#ffffff" />
        <path d={qr.svgPath} fill="#120f0b" />
      </svg>
    </div>
  );
}

export function CreatorPromoCodesPanel({ handle }: { handle: string | null }) {
  const { t, locale } = useLocale();
  const res = useResource<{ promoCodes: PromoCodeRow[] }>("/promo-codes");
  const action = useAction();
  const [qrId, setQrId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "INACTIVE">("ALL");

  const allPromos = res.data?.promoCodes ?? [];
  const filteredPromos = filterCreatorPromoCodes(allPromos, { status: statusFilter, query });

  function exportCsv() {
    if (!filteredPromos.length) return;
    const csv = buildCreatorPromoCodesCsv(filteredPromos);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "ruvora-creator-promo-codes.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="panel admin-section" data-testid="creator-promo-codes-v2-panel">
      <div className="panel-header">
        <div>
          <Eyebrow>{t("p4PromoCodesTitle")}</Eyebrow>
          <h3>{t("p4PromoCodesDesc")}</h3>
        </div>
        <div className="button-row">
          {filteredPromos.length > 0 && (
            <button
              type="button"
              className="button button-small button-secondary"
              onClick={exportCsv}
              data-testid="creator-promo-export-csv"
            >
              <Download size={14} aria-hidden="true" />
              {t("p19PromoExportCsv")}
            </button>
          )}
          <Tag size={18} />
        </div>
      </div>

      {allPromos.length > 0 && (
        <div className="p19-filter-toolbar">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("p19PromoSearchPlaceholder")}
            data-testid="creator-promo-search"
          />
          {(
            [
              { id: "ALL" as const, label: t("p19PromoFilterAll") },
              { id: "ACTIVE" as const, label: t("p19PromoFilterActive") },
              { id: "INACTIVE" as const, label: t("p19PromoFilterInactive") },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              className={`p19-focus-pill ${statusFilter === f.id ? "is-active" : ""}`}
              onClick={() => setStatusFilter(f.id)}
              data-testid={`creator-promo-filter-${f.id.toLowerCase()}`}
            >
              {f.label}
            </button>
          ))}
        </div>
      )}

      {res.loading ? (
        <Loading />
      ) : !filteredPromos.length ? (
        <Empty>{t("noRecords")}</Empty>
      ) : (
        <div className="metric-card-list">
          {filteredPromos.map((p) => {
            const shareUrl =
              typeof window !== "undefined"
                ? `${window.location.origin}/@${handle || "ruvora"}?promo=${encodeURIComponent(p.code)}`
                : `https://ruvora.app/@${handle || "ruvora"}`;
            const showQr = qrId === p.id;
            const health = classifyPromoCodeStatus(p);
            const healthLabel =
              health === "EXPIRED"
                ? t("p19PromoStatusExpired")
                : health === "CAPPED"
                  ? t("p19PromoStatusCapped")
                  : t("p19PromoStatusActive");
            return (
              <article className="metric-card promo-card" key={p.id}>
                <div className="panel-header" style={{ marginBottom: 6 }}>
                  <h4>{p.campaign.name}</h4>
                  <span className={`tag ${health === "ACTIVE" ? "tag-verified" : "p19-tag-warn"}`}>
                    {healthLabel}
                  </span>
                </div>
                <div className="share-copy" style={{ marginBlock: 10 }}>
                  <code>{p.code}</code>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={t("p2CopyLink")}
                    onClick={() =>
                      void action.run(
                        () => navigator.clipboard.writeText(p.code),
                        t("p4PromoCopied"),
                      )
                    }
                  >
                    <Copy size={15} />
                  </button>
                </div>
                <p className="field-hint">
                  {t("p4PromoUses")}: <strong>{p.usesCount}</strong>
                </p>
                <PromoCodeRulesEditor promo={p} onUpdated={res.reload} />
                <div className="form-actions" style={{ marginTop: 10 }}>
                  <button
                    type="button"
                    className="button button-small button-secondary"
                    onClick={() =>
                      void action.run(
                        () =>
                          navigator.clipboard.writeText(
                            buildPromoCodeTrackedSnippet(p.code, shareUrl, locale),
                          ),
                        t("p19PromoCodeAndLinkCopied"),
                      )
                    }
                    data-testid={`promo-copy-code-and-link-${p.code}`}
                  >
                    <Copy size={14} aria-hidden="true" />
                    {t("p19PromoCopyCodeAndLink")}
                  </button>
                  <button
                    type="button"
                    className="button button-small button-secondary"
                    onClick={() => setQrId(showQr ? null : p.id)}
                  >
                    <QrCode size={14} />
                    {t(showQr ? "p4HideQr" : "p4ShowQr")}
                  </button>
                </div>
                {showQr && <PromoQrBox url={shareUrl} label={p.code} />}
              </article>
            );
          })}
        </div>
      )}
      {action.notice && <Notice message={action.notice} error={action.failed} />}
    </section>
  );
}

export function WalletCyclePanel({ data }: { data: Dashboard }) {
  const { t, locale } = useLocale();
  const threshold = BigInt(data.walletMeta?.microPayoutThresholdMinor ?? "500");
  const balanceMinor = BigInt(data.summary.moneyMinor || "0");
  const pct =
    threshold > 0n ? Math.min(100, Math.max(0, Number((balanceMinor * 100n) / threshold))) : 0;
  return (
    <section className="panel admin-section">
      <div className="panel-header">
        <div>
          <Eyebrow>{t("p4WalletCycleTitle")}</Eyebrow>
          <h3>{t("p4WalletCycleDesc")}</h3>
        </div>
        <a className="button button-small button-secondary" href="/api/wallet/export" download>
          <Download size={15} />
          {t("p4WalletExportCsv")}
        </a>
      </div>
      <dl className="dist-summary-grid">
        <div>
          <dt>{t("p4WalletThreshold")}</dt>
          <dd>{minorMoney(threshold.toString(), locale)}</dd>
        </div>
        <div>
          <dt>{t("balance")}</dt>
          <dd>{minorMoney(balanceMinor.toString(), locale)}</dd>
        </div>
        <div>
          <dt>{t("p4WalletLastCycle")}</dt>
          <dd style={{ fontSize: 15 }}>
            {data.walletMeta?.lastDistributionAt
              ? new Date(data.walletMeta.lastDistributionAt).toLocaleDateString(locale)
              : t("p4WalletNoCycle")}
          </dd>
        </div>
        <div>
          <dt>{t("status")}</dt>
          <dd style={{ fontSize: 14 }}>{pct}%</dd>
        </div>
      </dl>
      <div className="progress-track">
        <span style={{ width: `${pct}%` }} />
      </div>
      <p className="field-hint" style={{ marginTop: 12 }}>
        {t("p4WalletPayoutStatus")}
      </p>
    </section>
  );
}
