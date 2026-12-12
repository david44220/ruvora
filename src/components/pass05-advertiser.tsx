"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import {
  Building2,
  Download,
  FileText,
  Scale,
  Search,
  Send,
  Sparkles,
  UserCheck,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAction, useResource } from "@/lib/hooks";
import {
  buildAdvertiserUgcCsv,
  evaluateUgcDeliverableCompliance,
  filterAdvertiserUgcItems,
  type PartnershipAvailability,
} from "@/lib/pass18";
import type { Campaign } from "@/lib/types";
import { useLocale } from "@/i18n/provider";
import { Empty, Notice } from "./ui";
import { UgcThreadDrawer } from "./pass10-advertiser-pro";
import { CreatorCompareBarAndModal, type ComparableCreatorItem } from "./pass15-public";
import { PartnershipAvailabilityPill } from "./pass18-clarity-crypto";

export interface WorkspaceOption {
  ownerId: string;
  displayName: string;
  handle: string | null;
  role: string;
  isOwn: boolean;
}

export function WorkspaceSwitcherBar({
  selectedWorkspaceId,
  onSelect,
}: {
  selectedWorkspaceId: string;
  onSelect: (ownerId: string) => void;
}) {
  const { t } = useLocale();
  const { data } = useResource<{ workspaces: WorkspaceOption[] }>("/workspaces");
  const workspaces = data?.workspaces ?? [];
  if (workspaces.length <= 1) return null;

  return (
    <div className="workspace-bar">
      <label>
        <Building2 size={16} aria-hidden="true" />
        <span>{t("p5WorkspaceLabel")}</span>
        <select
          value={selectedWorkspaceId}
          onChange={(e) => onSelect(e.target.value)}
          aria-label={t("p5WorkspaceLabel")}
        >
          {workspaces.map((ws) => (
            <option key={ws.ownerId} value={ws.ownerId}>
              {ws.isOwn
                ? `${ws.displayName} (${t("p5WorkspaceOwn")})`
                : `${ws.displayName} · ${ws.role}`}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

export function MonthlyInvoicePdfBar({ workspaceId }: { workspaceId?: string }) {
  const { t } = useLocale();
  const [period, setPeriod] = useState(() => new Date().toISOString().slice(0, 7));
  const query = workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : "";

  return (
    <section className="panel admin-section">
      <div className="panel-header">
        <h3>{t("p5InvoicePdfTitle")}</h3>
        <FileText size={16} aria-hidden="true" />
      </div>
      <div className="pdf-period-row">
        <input
          type="month"
          value={period}
          onChange={(e) => setPeriod(e.target.value)}
          aria-label={t("p5InvoicePdfTitle")}
        />
        <a
          className="button button-secondary button-small"
          href={`/api/invoices/advertiser/${encodeURIComponent(period)}${query}`}
          download
        >
          <FileText size={14} aria-hidden="true" /> {t("p5InvoicePdfBtn")}
        </a>
      </div>
    </section>
  );
}

interface DirectoryCreator {
  id: string;
  displayName: string;
  handle: string | null;
  bio: string;
  category: string;
  country: string | null;
  city: string | null;
  preferredLanguages: string[];
  followers: number;
  audienceStatus: string;
  platforms: string[];
  partnershipAvailability?: PartnershipAvailability;
  invitedCampaignIds?: string[];
  reliabilityScore: number;
  trustTier: string;
  validatedCount: number;
}

export function CreatorDirectoryPanel({
  campaigns,
  workspaceId,
  shortlists = [],
  onAddToShortlist,
}: {
  campaigns: Campaign[];
  workspaceId?: string;
  shortlists?: { id: string; name: string; items?: { creatorId: string }[] }[];
  onAddToShortlist?: (shortlistId: string, creatorId: string) => Promise<void>;
}) {
  const { t, locale } = useLocale();
  const [city, setCity] = useState("");
  const [country, setCountry] = useState("");
  const [category, setCategory] = useState("");
  const [platform, setPlatform] = useState("");
  const [availability, setAvailability] = useState("");
  const [sort, setSort] = useState<"followers" | "reliability">("followers");
  const [maxFollowers, setMaxFollowers] = useState("");
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [targetShortlistId, setTargetShortlistId] = useState("");
  const [localInvitedIds, setLocalInvitedIds] = useState<Record<string, string[]>>({});
  const [queryPath, setQueryPath] = useState(() =>
    workspaceId
      ? `/directory/creators?workspaceId=${encodeURIComponent(workspaceId)}`
      : "/directory/creators",
  );
  const { data } = useResource<{ items: DirectoryCreator[]; nextCursor: string | null }>(queryPath);
  const [inviteCampaignId, setInviteCampaignId] = useState(() => campaigns[0]?.id ?? "");
  const [compareItems, setCompareItems] = useState<ComparableCreatorItem[]>([]);
  const action = useAction();

  function toggleCompare(creator: DirectoryCreator) {
    const handle = creator.handle || creator.id;
    setCompareItems((prev) => {
      if (prev.some((p) => p.handle === handle)) {
        return prev.filter((p) => p.handle !== handle);
      }
      if (prev.length >= 3) return prev;
      return [
        ...prev,
        {
          id: creator.id,
          handle,
          displayName: creator.displayName,
          category: creator.category,
          country: creator.country,
          followers: creator.followers,
          audienceStatus: creator.audienceStatus,
          platforms: creator.platforms,
        },
      ];
    });
  }

  function runSearch(e: FormEvent) {
    e.preventDefault();
    const params = new URLSearchParams();
    if (city.trim()) params.set("city", city.trim());
    if (country.trim()) params.set("country", country.trim().toUpperCase());
    if (category.trim()) params.set("category", category.trim());
    if (platform.trim()) params.set("platform", platform.trim());
    if (availability) params.set("availability", availability);
    if (sort === "reliability") params.set("sort", "reliability");
    if (maxFollowers.trim()) params.set("maxFollowers", maxFollowers.trim());
    if (verifiedOnly) params.set("verifiedOnly", "true");
    if (workspaceId) params.set("workspaceId", workspaceId);
    const qs = params.toString();
    setQueryPath(qs ? `/directory/creators?${qs}` : "/directory/creators");
  }

  async function inviteCreator(creatorId: string) {
    const targetCamp = inviteCampaignId || campaigns.find((c) => c.state === "ACTIVE")?.id;
    if (!targetCamp) return;
    const qs = workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : "";
    const ok = await action.run(
      () =>
        api(`/campaigns/${targetCamp}/invitations${qs}`, {
          creatorId,
          message: "Direct invitation via Ruvora Creator Directory",
        }),
      t("p5DirectoryInviteSent"),
    );
    if (ok) {
      setLocalInvitedIds((prev) => ({
        ...prev,
        [creatorId]: [...(prev[creatorId] ?? []), targetCamp],
      }));
    }
  }

  const activeCampaigns = campaigns.filter(
    (c) => c.state === "ACTIVE" || c.state === "PENDING_REVIEW",
  );
  const selectedInviteCampId = inviteCampaignId || activeCampaigns[0]?.id || "";
  const activeShortlistId = targetShortlistId || shortlists[0]?.id || "";
  const activeShortlistObj = shortlists.find((sl) => sl.id === activeShortlistId);
  const shortlistedSet = new Set((activeShortlistObj?.items ?? []).map((item) => item.creatorId));

  return (
    <section className="panel admin-section" data-testid="advertiser-directory-v2">
      <div className="panel-header">
        <div>
          <h3>{t("p5DirectoryTitle")}</h3>
          <p className="panel-description">{t("p5DirectorySubtitle")}</p>
        </div>
        <UserCheck size={18} aria-hidden="true" />
      </div>

      <form className="directory-filters" onSubmit={runSearch}>
        <label className="field">
          {t("p18DirCategoryLabel")}
          <input
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="Tech"
            maxLength={40}
            data-testid="adv-dir-category-input"
          />
        </label>
        <label className="field">
          {t("p18DirCountryLabel")}
          <input
            value={country}
            onChange={(e) => setCountry(e.target.value.toUpperCase())}
            placeholder="FR"
            maxLength={2}
            data-testid="adv-dir-country-input"
          />
        </label>
        <label className="field">
          {t("p5DirectoryCity")}
          <input value={city} onChange={(e) => setCity(e.target.value)} placeholder="Paris" />
        </label>
        <label className="field">
          {t("p5DirectoryPlatform")}
          <input
            value={platform}
            onChange={(e) => setPlatform(e.target.value)}
            placeholder="Instagram"
          />
        </label>
        <label className="field">
          {t("p18AvailStatusLabel")}
          <select
            value={availability}
            onChange={(e) => setAvailability(e.target.value)}
            data-testid="adv-dir-availability-select"
          >
            <option value="">{t("p18AvailFilterAll")}</option>
            <option value="OPEN">{t("p18AvailStatusOPEN")}</option>
            <option value="LIMITED">{t("p18AvailStatusLIMITED")}</option>
            <option value="BOOKED">{t("p18AvailStatusBOOKED")}</option>
          </select>
        </label>
        <label className="field">
          {t("p18DirSortLabel")}
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as "followers" | "reliability")}
            data-testid="adv-dir-sort-select"
          >
            <option value="followers">{t("p18DirSortFollowers")}</option>
            <option value="reliability">{t("p18DirSortReliability")}</option>
          </select>
        </label>
        <label className="field">
          {t("p5DirectoryMaxFollowers")}
          <input
            type="number"
            min="10"
            value={maxFollowers}
            onChange={(e) => setMaxFollowers(e.target.value)}
            placeholder="5000"
          />
        </label>
        <label className="checkbox-field">
          <input
            type="checkbox"
            checked={verifiedOnly}
            onChange={(e) => setVerifiedOnly(e.target.checked)}
          />
          {t("p5DirectoryVerifiedOnly")}
        </label>
        <button type="submit" className="button button-secondary button-small">
          <Search size={14} aria-hidden="true" /> {t("p5DirectorySearch")}
        </button>
      </form>

      <div className="directory-selectors-row">
        {activeCampaigns.length > 0 && (
          <label className="field" style={{ maxWidth: 320 }}>
            {t("p5DirectoryInviteBtn")}
            <select
              value={selectedInviteCampId}
              onChange={(e) => setInviteCampaignId(e.target.value)}
            >
              {activeCampaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {shortlists.length > 0 && onAddToShortlist && (
          <label className="field" style={{ maxWidth: 280 }}>
            {t("p13ShortlistsTitle")}
            <select
              value={activeShortlistId}
              onChange={(e) => setTargetShortlistId(e.target.value)}
              data-testid="directory-shortlist-select"
            >
              {shortlists.map((sl) => (
                <option key={sl.id} value={sl.id}>
                  {sl.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {action.notice && <Notice message={action.notice} error={action.failed} />}

      {!data?.items?.length ? (
        <Empty>{t("p5DirectoryEmpty")}</Empty>
      ) : (
        <div className="directory-grid">
          {data.items.map((creator) => {
            const alreadyInvited =
              Boolean(selectedInviteCampId) &&
              ((creator.invitedCampaignIds ?? []).includes(selectedInviteCampId) ||
                (localInvitedIds[creator.id] ?? []).includes(selectedInviteCampId));
            const inShortlist = shortlistedSet.has(creator.id);

            return (
              <article className="directory-card" key={creator.id}>
                <div className="panel-header">
                  <strong>{creator.displayName}</strong>
                  {creator.audienceStatus === "VERIFIED" && (
                    <span className="verified-badge">✓ {t("p4AudienceVerifiedBadge")}</span>
                  )}
                </div>
                <p className="panel-description">
                  @{creator.handle}
                  {creator.country ? ` · ${creator.country}` : ""}
                  {creator.city ? ` · ${creator.city}` : ""} ·{" "}
                  {creator.followers.toLocaleString(locale)} {t("p5FollowersUnit")}
                </p>
                <div
                  className="profile-badge-row"
                  style={{ margin: 0, justifyContent: "flex-start" }}
                >
                  <span className="tag">{creator.category}</span>
                  <span className="tag">
                    {creator.reliabilityScore}% · {creator.trustTier}
                  </span>
                  <PartnershipAvailabilityPill
                    availability={creator.partnershipAvailability}
                    compact
                  />
                  {alreadyInvited && (
                    <span className="verified-badge">{t("p18DirAlreadyInvitedBadge")}</span>
                  )}
                  {inShortlist && <span className="tag">{t("p18DirInShortlistBadge")}</span>}
                  {creator.platforms.slice(0, 3).map((p) => (
                    <span className="tag" key={p}>
                      {p}
                    </span>
                  ))}
                </div>
                <div className="button-row">
                  {activeCampaigns.length > 0 && (
                    <button
                      type="button"
                      className="button button-small"
                      disabled={action.busy || alreadyInvited}
                      onClick={() => void inviteCreator(creator.id)}
                    >
                      <Send size={14} aria-hidden="true" />{" "}
                      {t(alreadyInvited ? "p18DirAlreadyInvitedBadge" : "p5DirectoryInviteBtn")}
                    </button>
                  )}
                  {shortlists.length > 0 && onAddToShortlist && activeShortlistId && (
                    <button
                      type="button"
                      className="button button-small button-secondary"
                      disabled={action.busy || inShortlist}
                      onClick={() => void onAddToShortlist(activeShortlistId, creator.id)}
                      data-testid={`add-creator-shortlist-${creator.handle || creator.id}`}
                    >
                      {t(inShortlist ? "p18DirInShortlistBadge" : "p13ShortlistAddCreator")}
                    </button>
                  )}
                  {creator.handle && (
                    <Link
                      href={`/media-kit/${encodeURIComponent(creator.handle)}`}
                      className="button button-small button-secondary"
                      data-testid={`adv-open-mediakit-${creator.handle}`}
                    >
                      <FileText size={13} />
                      {t("p18DirOpenMediaKit")}
                    </Link>
                  )}
                  <button
                    type="button"
                    className={`pill-btn ${compareItems.some((item) => item.handle === (creator.handle || creator.id)) ? "is-active" : ""}`}
                    onClick={() => toggleCompare(creator)}
                    data-testid={`adv-compare-creator-${creator.handle || creator.id}`}
                  >
                    <Scale size={13} />
                    {compareItems.some((item) => item.handle === (creator.handle || creator.id))
                      ? t("p15CompareAdded")
                      : t("p15CompareAdd")}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
      <CreatorCompareBarAndModal
        selected={compareItems}
        onRemove={(h) => setCompareItems((prev) => prev.filter((item) => item.handle !== h))}
        onClear={() => setCompareItems([])}
        extraAction={(c) =>
          shortlists.length > 0 && onAddToShortlist && activeShortlistId && c.id ? (
            <button
              type="button"
              className="button button-small button-secondary"
              onClick={() => void onAddToShortlist(activeShortlistId, c.id!)}
            >
              {t("p13ShortlistAddCreator")}
            </button>
          ) : null
        }
      />
    </section>
  );
}

interface AdvertiserUgcItem {
  id: string;
  state: string;
  pitch: string;
  draftUrl: string | null;
  publishedUrl: string | null;
  feedback: string | null;
  messageCount?: number;
  campaign: { id: string; name: string };
  creator: { id: string; displayName: string; handle: string | null; followers: number };
}

export function UgcDeliverablesInboxPanel({ workspaceId }: { workspaceId?: string }) {
  const { t } = useLocale();
  const path = workspaceId
    ? `/ugc?scope=advertiser&workspaceId=${encodeURIComponent(workspaceId)}`
    : "/ugc?scope=advertiser";
  const { data, reload } = useResource<{ items: AdvertiserUgcItem[] }>(path);
  const action = useAction();
  const [feedbackMap, setFeedbackMap] = useState<Record<string, string>>({});
  const [ugcQuery, setUgcQuery] = useState("");
  const [ugcState, setUgcState] = useState("ALL");
  const [ugcCampaignId, setUgcCampaignId] = useState("");

  const allItems = data?.items ?? [];
  const campaignOptions = Array.from(
    new Map(allItems.map((i) => [i.campaign.id, i.campaign.name])).entries(),
  );
  const filteredItems = filterAdvertiserUgcItems(allItems, {
    state: ugcState,
    campaignId: ugcCampaignId,
    query: ugcQuery,
  });

  function exportUgcCsv() {
    const csv = buildAdvertiserUgcCsv(filteredItems);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "ruvora-ugc-deliverables.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  async function decide(
    id: string,
    reviewAction: "APPROVE_TO_CREATE" | "REQUEST_REVISION" | "ACCEPT" | "DECLINE",
  ) {
    const qs = workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : "";
    const ok = await action.run(() =>
      api(`/ugc/${id}/review${qs}`, {
        action: reviewAction,
        ...(feedbackMap[id]?.trim() ? { feedback: feedbackMap[id]!.trim() } : {}),
      }),
    );
    if (ok) void reload();
  }

  return (
    <section className="panel admin-section" data-testid="advertiser-ugc-inbox-v2">
      <div className="panel-header">
        <h3>{t("p5UgcInboxTitle")}</h3>
        <div className="button-row">
          {allItems.length > 0 && (
            <button
              type="button"
              className="button button-small button-secondary"
              onClick={exportUgcCsv}
              data-testid="ugc-export-csv-btn"
            >
              <Download size={14} /> {t("p18UgcExportCsvBtn")}
            </button>
          )}
          <Sparkles size={16} aria-hidden="true" />
        </div>
      </div>

      {allItems.length > 0 && (
        <div className="ugc-inbox-toolbar" data-testid="ugc-inbox-toolbar">
          <input
            type="search"
            value={ugcQuery}
            onChange={(e) => setUgcQuery(e.target.value)}
            placeholder={t("p18UgcSearchPlaceholder")}
            aria-label={t("p18UgcSearchPlaceholder")}
            data-testid="ugc-inbox-search"
          />
          <select
            value={ugcState}
            onChange={(e) => setUgcState(e.target.value)}
            aria-label={t("status")}
            data-testid="ugc-inbox-state-filter"
          >
            <option value="ALL">{t("p18UgcFilterStateAll")}</option>
            <option value="APPLIED">APPLIED</option>
            <option value="APPROVED_TO_CREATE">APPROVED_TO_CREATE</option>
            <option value="DRAFT_SUBMITTED">DRAFT_SUBMITTED</option>
            <option value="REVISION_REQUESTED">REVISION_REQUESTED</option>
            <option value="ACCEPTED">ACCEPTED</option>
            <option value="DECLINED">DECLINED</option>
          </select>
          {campaignOptions.length > 1 && (
            <select
              value={ugcCampaignId}
              onChange={(e) => setUgcCampaignId(e.target.value)}
              aria-label={t("p18UgcFilterCampaignAll")}
              data-testid="ugc-inbox-campaign-filter"
            >
              <option value="">{t("p18UgcFilterCampaignAll")}</option>
              {campaignOptions.map(([cid, cname]) => (
                <option key={cid} value={cid}>
                  {cname}
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      {action.notice && <Notice message={action.notice} error={action.failed} />}
      {!filteredItems.length ? (
        <Empty>{t("p5UgcInboxEmpty")}</Empty>
      ) : (
        <div className="list-stack">
          {filteredItems.map((item) => {
            const compliance = evaluateUgcDeliverableCompliance(item);
            return (
              <div className="ugc-row" key={item.id}>
                <div className="panel-header">
                  <strong>
                    {item.campaign.name} — {item.creator.displayName} (@{item.creator.handle})
                  </strong>
                  <div className="button-row">
                    <span className={`tag ${compliance.httpsReady ? "tag-verified" : ""}`}>
                      {t(compliance.httpsReady ? "p18UgcBadgeHttpsOk" : "p18UgcBadgeHttpsMissing")}
                    </span>
                    <span className={`tag ${compliance.disclosureDetected ? "tag-verified" : ""}`}>
                      {t(
                        compliance.disclosureDetected
                          ? "p18UgcBadgeDisclosureOk"
                          : "p18UgcBadgeDisclosureHint",
                      )}
                    </span>
                    <span className="tag">{item.state}</span>
                  </div>
                </div>
                <p className="panel-description">{item.pitch}</p>
                {item.draftUrl && (
                  <a
                    href={item.draftUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-link"
                  >
                    {item.draftUrl}
                  </a>
                )}
                {item.state !== "ACCEPTED" && item.state !== "DECLINED" && (
                  <>
                    <input
                      placeholder={t("p5UgcFeedbackPlaceholder")}
                      value={feedbackMap[item.id] ?? ""}
                      onChange={(e) =>
                        setFeedbackMap((prev) => ({ ...prev, [item.id]: e.target.value }))
                      }
                    />
                    <div className="form-actions">
                      {item.state === "APPLIED" && (
                        <button
                          type="button"
                          className="button button-small"
                          disabled={action.busy}
                          onClick={() => void decide(item.id, "APPROVE_TO_CREATE")}
                        >
                          {t("p5UgcApproveCreate")}
                        </button>
                      )}
                      {item.state === "DRAFT_SUBMITTED" && (
                        <>
                          <button
                            type="button"
                            className="button button-small"
                            disabled={action.busy}
                            onClick={() => void decide(item.id, "ACCEPT")}
                          >
                            {t("p5UgcAcceptDeliverable")}
                          </button>
                          <button
                            type="button"
                            className="button button-secondary button-small"
                            disabled={action.busy}
                            onClick={() => void decide(item.id, "REQUEST_REVISION")}
                          >
                            {t("p5UgcRequestRevision")}
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        className="button button-secondary button-small"
                        disabled={action.busy}
                        onClick={() => void decide(item.id, "DECLINE")}
                      >
                        {t("p5UgcDecline")}
                      </button>
                    </div>
                  </>
                )}
                <UgcThreadDrawer
                  deliverableId={item.id}
                  initialCount={item.messageCount ?? 0}
                  workspaceId={workspaceId}
                />
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
