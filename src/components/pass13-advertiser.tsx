"use client";

import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  BookmarkPlus,
  Check,
  Copy,
  Download,
  Edit3,
  Flame,
  FolderHeart,
  Layers,
  Send,
  Trash2,
  UserMinus,
  Users,
} from "lucide-react";
import { useLocale } from "@/i18n/provider";
import { api, ApiError } from "@/lib/api";
import { errorMessage } from "@/i18n/errors";
import type { Campaign } from "@/lib/types";
import { useToast } from "./toast";
import { AvatarBadge, Empty, Eyebrow, Notice } from "./ui";

export interface ShortlistItemDto {
  id: string;
  creatorId: string;
  note: string;
  createdAt: string;
  creator: {
    id: string;
    displayName: string;
    handle: string | null;
    category: string | null;
    followers: number;
    audienceStatus: string;
    avatarUrl: string | null;
  };
}

export interface CreatorShortlistDto {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  items: ShortlistItemDto[];
}

export interface BudgetPacingDto {
  campaignId: string;
  campaignName: string;
  state: string;
  budgetMinor: string;
  spentMinor: string;
  remainingBudgetMinor: string;
  utilizationPct: number;
  elapsedDays: number;
  remainingDays: number;
  dailyBurnMinor: string;
  idealDailyMinor: string;
  projectedDepletionDate: string | null;
  status: "ON_TRACK" | "UNDER_PACING" | "FAST_BURN" | "DEPLETED" | "COMPLETED";
}

export interface AdvertiserTemplateDto {
  id: string;
  name: string;
  category: string;
  objective: string;
  deliveryMode: string;
  description: string;
  creativeBrief: string;
  unitPriceMinor: string;
  dailyCapMinor: string;
  suggestedBudgetMinor: string;
  targetCountries: string[];
  targetPlatforms: string[];
  minFollowers: number;
  createdAt: string;
}

function formatEurMinor(minorStr: string, locale: "en" | "fr"): string {
  const minor = Number(minorStr || "0");
  return new Intl.NumberFormat(locale === "fr" ? "fr-FR" : "en-US", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 2,
  }).format(minor / 100);
}

/**
 * Agency & Brand Creator Shortlists manager with 1-click bulk campaign invitation.
 */
export function CreatorShortlistsPanel({
  campaigns,
  workspaceId,
  refreshKey = 0,
  onShortlistsLoaded,
}: {
  campaigns: Campaign[];
  workspaceId?: string;
  refreshKey?: number;
  onShortlistsLoaded?: (shortlists: CreatorShortlistDto[]) => void;
}) {
  const { t, locale } = useLocale();
  const { showToast } = useToast();
  const [shortlists, setShortlists] = useState<CreatorShortlistDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [selectedCampaignId, setSelectedCampaignId] = useState("");
  const [inviteMessage, setInviteMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const wsQuery = workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : "";
  const activeCampaigns = campaigns.filter((c) => ["ACTIVE", "DRAFT"].includes(c.state));
  const resolvedCampaignId = selectedCampaignId || activeCampaigns[0]?.id || "";

  async function reload() {
    setLoading(true);
    try {
      const res = await api<{ shortlists: CreatorShortlistDto[] }>(
        `/advertiser/shortlists${wsQuery}`,
      );
      setShortlists(res.shortlists);
      onShortlistsLoaded?.(res.shortlists);
    } catch (ex) {
      setError(errorMessage(ex instanceof ApiError ? ex.code : "REQUEST_FAILED", locale));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    api<{ shortlists: CreatorShortlistDto[] }>(`/advertiser/shortlists${wsQuery}`)
      .then((res) => {
        if (!active) return;
        setShortlists(res.shortlists);
        onShortlistsLoaded?.(res.shortlists);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [wsQuery, refreshKey, onShortlistsLoaded]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await api(`/advertiser/shortlists${wsQuery}`, { name, description });
      setName("");
      setDescription("");
      setNotice(t("p13ShortlistCreated"));
      showToast(t("p13ShortlistCreated"), "success");
      await reload();
    } catch (ex) {
      setError(errorMessage(ex instanceof ApiError ? ex.code : "REQUEST_FAILED", locale));
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdate(id: string) {
    if (!editName.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/advertiser/shortlists/${encodeURIComponent(id)}/update${wsQuery}`, {
        name: editName.trim(),
        description: editDesc.trim(),
      });
      setEditingId(null);
      showToast(t("p14ShortlistUpdatedToast"), "success");
      await reload();
    } catch (ex) {
      setError(errorMessage(ex instanceof ApiError ? ex.code : "REQUEST_FAILED", locale));
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(id: string) {
    setBusy(true);
    setError(null);
    try {
      await api(`/advertiser/shortlists/${encodeURIComponent(id)}/delete${wsQuery}`, {});
      showToast(t("p13ShortlistDeleted"), "info");
      await reload();
    } catch (ex) {
      setError(errorMessage(ex instanceof ApiError ? ex.code : "REQUEST_FAILED", locale));
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveMember(shortlistId: string, creatorId: string) {
    setBusy(true);
    try {
      await api(
        `/advertiser/shortlists/${encodeURIComponent(shortlistId)}/items/${encodeURIComponent(creatorId)}/remove${wsQuery}`,
        {},
      );
      showToast(t("p13ShortlistRemoved"), "info");
      await reload();
    } catch (ex) {
      setError(errorMessage(ex instanceof ApiError ? ex.code : "REQUEST_FAILED", locale));
    } finally {
      setBusy(false);
    }
  }

  async function handleBulkInvite(shortlistId: string) {
    if (!resolvedCampaignId) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api<{ invited: number; skipped: number; total: number }>(
        `/advertiser/shortlists/${encodeURIComponent(shortlistId)}/invite${wsQuery}`,
        { campaignId: resolvedCampaignId, message: inviteMessage },
      );
      const summary = `${t("p13ShortlistBulkInvited")}: ${res.invited}/${res.total}`;
      setNotice(summary);
      showToast(summary, "success");
    } catch (ex) {
      setError(errorMessage(ex instanceof ApiError ? ex.code : "REQUEST_FAILED", locale));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel shortlists-panel" data-testid="advertiser-shortlists-panel">
      <div className="section-head-inline">
        <div>
          <Eyebrow>{t("p13ShortlistsEyebrow")}</Eyebrow>
          <h3>
            <FolderHeart size={17} /> {t("p13ShortlistsTitle")}
          </h3>
          <p className="muted-copy">{t("p13ShortlistsDesc")}</p>
        </div>
        <span className="pill-tag">{shortlists.length}</span>
      </div>

      {notice && <Notice message={notice} />}
      {error && <Notice message={error} error />}

      <form className="shortlist-create-row" onSubmit={handleCreate}>
        <input
          type="text"
          required
          minLength={2}
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t("p13ShortlistNamePlaceholder")}
          data-testid="shortlist-name-input"
        />
        <input
          type="text"
          maxLength={240}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder={t("p13ShortlistDescLabel")}
        />
        <button
          type="submit"
          className="button button-small"
          disabled={busy}
          data-testid="create-shortlist-btn"
        >
          <BookmarkPlus size={15} />
          {t("p13ShortlistCreate")}
        </button>
      </form>

      {activeCampaigns.length > 0 && shortlists.length > 0 && (
        <div className="shortlist-invite-bar">
          <label>
            <span>{t("p13ShortlistBulkInviteTitle")}</span>
            <select
              value={resolvedCampaignId}
              onChange={(e) => setSelectedCampaignId(e.target.value)}
              data-testid="shortlist-campaign-select"
            >
              {activeCampaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <input
            type="text"
            maxLength={300}
            value={inviteMessage}
            onChange={(e) => setInviteMessage(e.target.value)}
            placeholder={t("p13ShortlistBulkInviteTitle")}
          />
        </div>
      )}

      {loading ? (
        <p className="muted-copy">{t("loading")}</p>
      ) : shortlists.length === 0 ? (
        <Empty>{t("p13ShortlistEmpty")}</Empty>
      ) : (
        <div className="shortlists-grid">
          {shortlists.map((list) => (
            <article key={list.id} className="shortlist-card" data-testid={`shortlist-${list.id}`}>
              <div className="shortlist-card-head">
                {editingId === list.id ? (
                  <div className="shortlist-inline-edit">
                    <input
                      type="text"
                      maxLength={80}
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      data-testid={`shortlist-edit-name-${list.id}`}
                    />
                    <input
                      type="text"
                      maxLength={240}
                      value={editDesc}
                      onChange={(e) => setEditDesc(e.target.value)}
                      placeholder={t("p13ShortlistDescLabel")}
                    />
                    <div className="button-row">
                      <button
                        type="button"
                        className="button button-small"
                        disabled={busy}
                        onClick={() => void handleUpdate(list.id)}
                        data-testid={`shortlist-save-edit-${list.id}`}
                      >
                        <Check size={13} />
                        {t("p14ShortlistSaveBtn")}
                      </button>
                      <button
                        type="button"
                        className="button button-small button-secondary"
                        onClick={() => setEditingId(null)}
                      >
                        {t("close")}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div>
                    <strong>{list.name}</strong>
                    {list.description && <p className="muted-copy">{list.description}</p>}
                  </div>
                )}
                <div className="button-row">
                  <span className="pill-tag">
                    <Users size={12} /> {list.items.length} {t("p13ShortlistMembersCount")}
                  </span>
                  <a
                    href={`/api/advertiser/shortlists/${encodeURIComponent(list.id)}/export${wsQuery}`}
                    download
                    className="button button-small button-secondary"
                    title={t("p14ShortlistExportCsv")}
                    data-testid={`export-shortlist-csv-${list.id}`}
                  >
                    <Download size={13} />
                  </a>
                  <button
                    type="button"
                    className="button button-small button-secondary"
                    disabled={busy}
                    onClick={() => {
                      setEditingId(list.id);
                      setEditName(list.name);
                      setEditDesc(list.description);
                    }}
                    aria-label={t("p14ShortlistEditBtn")}
                    data-testid={`edit-shortlist-${list.id}`}
                  >
                    <Edit3 size={13} />
                  </button>
                  <button
                    type="button"
                    className="button button-small button-secondary"
                    disabled={busy}
                    onClick={() => handleDelete(list.id)}
                    aria-label={t("remove")}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>

              {list.items.length > 0 && (
                <ul className="shortlist-members">
                  {list.items.map((item) => (
                    <li key={item.id}>
                      <div className="shortlist-member-meta">
                        <AvatarBadge
                          avatarUrl={item.creator.avatarUrl}
                          name={item.creator.displayName}
                          size={28}
                        />
                        <div>
                          <strong>{item.creator.displayName}</strong>
                          <span>
                            @{item.creator.handle} · {item.creator.followers.toLocaleString()}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="button button-small button-secondary"
                        disabled={busy}
                        onClick={() => handleRemoveMember(list.id, item.creatorId)}
                        aria-label={t("remove")}
                      >
                        <UserMinus size={13} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              {list.items.length > 0 && activeCampaigns.length > 0 && (
                <button
                  type="button"
                  className="button button-small"
                  disabled={busy}
                  onClick={() => handleBulkInvite(list.id)}
                  data-testid={`bulk-invite-shortlist-${list.id}`}
                >
                  <Send size={14} />
                  {t("p13ShortlistBulkInviteBtn")}
                </button>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

/**
 * Campaign Budget Pacing & Burn Forecast panel inside Advertiser Analytics tab.
 */
export function BudgetPacingPanel({
  pacing,
  onJumpToCampaigns,
}: {
  pacing: BudgetPacingDto[];
  onJumpToCampaigns?: () => void;
}) {
  const { t, locale } = useLocale();

  const statusLabel = (status: BudgetPacingDto["status"]) => {
    if (status === "UNDER_PACING") return t("p13PacingStatusUNDER_PACING");
    if (status === "FAST_BURN") return t("p13PacingStatusFAST_BURN");
    if (status === "DEPLETED") return t("p13PacingStatusDEPLETED");
    if (status === "COMPLETED") return t("p13PacingStatusCOMPLETED");
    return t("p13PacingStatusON_TRACK");
  };

  return (
    <section className="panel pacing-panel" data-testid="advertiser-pacing-panel">
      <div className="section-head-inline">
        <div>
          <Eyebrow>{t("p13PacingEyebrow")}</Eyebrow>
          <h3>
            <Flame size={17} /> {t("p13PacingTitle")}
          </h3>
          <p className="muted-copy">{t("p13PacingDesc")}</p>
        </div>
        {onJumpToCampaigns && (
          <button
            type="button"
            className="button button-small button-secondary"
            onClick={onJumpToCampaigns}
          >
            {t("p13PacingTopUpCta")} <ArrowUpRight size={14} />
          </button>
        )}
      </div>

      {!pacing || pacing.length === 0 ? (
        <Empty>{t("p13PacingEmpty")}</Empty>
      ) : (
        <div className="pacing-grid">
          {pacing.map((row) => (
            <article key={row.campaignId} className="pacing-card">
              <div className="pacing-card-head">
                <strong>{row.campaignName}</strong>
                <span className={`pill-tag pacing-status-${row.status.toLowerCase()}`}>
                  {statusLabel(row.status)}
                </span>
              </div>
              <div className="goal-track" aria-hidden="true">
                <div
                  className="goal-fill"
                  style={{ width: `${Math.min(100, Math.max(2, row.utilizationPct))}%` }}
                />
              </div>
              <div className="pacing-metrics">
                <div>
                  <span>{t("p13PacingDailyBurn")}</span>
                  <strong>{formatEurMinor(row.dailyBurnMinor, locale)}</strong>
                </div>
                <div>
                  <span>{t("p13PacingIdealDaily")}</span>
                  <strong>{formatEurMinor(row.idealDailyMinor, locale)}</strong>
                </div>
                <div>
                  <span>{t("p13PacingRemaining")}</span>
                  <strong>{formatEurMinor(row.remainingBudgetMinor, locale)}</strong>
                </div>
                <div>
                  <span>{t("p13PacingDaysLeft")}</span>
                  <strong>{row.remainingDays}d</strong>
                </div>
                <div>
                  <span>{t("p13PacingProjectedEnd")}</span>
                  <strong>
                    {row.projectedDepletionDate
                      ? new Date(row.projectedDepletionDate).toLocaleDateString(
                          locale === "fr" ? "fr-FR" : "en-US",
                        )
                      : t("p13PacingNoDepletion")}
                  </strong>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

/**
 * Personal Reusable Advertiser Campaign Templates panel inside Advertiser Campaigns tab.
 */
export function AdvertiserPersonalTemplatesPanel({
  campaigns,
  workspaceId,
  onApplyTemplate,
}: {
  campaigns: Campaign[];
  workspaceId?: string;
  onApplyTemplate?: (tpl: AdvertiserTemplateDto) => void;
}) {
  const { t, locale } = useLocale();
  const { showToast } = useToast();
  const [templates, setTemplates] = useState<AdvertiserTemplateDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [tplName, setTplName] = useState("");
  const [sourceCampaignId, setSourceCampaignId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const wsQuery = workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : "";
  const resolvedSourceId = sourceCampaignId || campaigns[0]?.id || "";

  async function reload() {
    try {
      const res = await api<{ templates: AdvertiserTemplateDto[] }>(
        `/advertiser/templates${wsQuery}`,
      );
      setTemplates(res.templates);
    } catch {
      // keep existing state
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    api<{ templates: AdvertiserTemplateDto[] }>(`/advertiser/templates${wsQuery}`)
      .then((res) => {
        if (active) setTemplates(res.templates);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [wsQuery]);

  async function handleSaveFromCampaign(e: React.FormEvent) {
    e.preventDefault();
    if (!tplName.trim() || !resolvedSourceId) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/advertiser/templates${wsQuery}`, {
        name: tplName.trim(),
        fromCampaignId: resolvedSourceId,
      });
      setTplName("");
      showToast(t("p13PersonalTplSaved"), "success");
      await reload();
    } catch (ex) {
      setError(errorMessage(ex instanceof ApiError ? ex.code : "REQUEST_FAILED", locale));
    } finally {
      setBusy(false);
    }
  }

  async function handleDuplicate(id: string) {
    setBusy(true);
    setError(null);
    try {
      await api(`/advertiser/templates/${encodeURIComponent(id)}/duplicate${wsQuery}`, {});
      showToast(t("p14TemplateDuplicatedToast"), "success");
      await reload();
    } catch (ex) {
      setError(errorMessage(ex instanceof ApiError ? ex.code : "REQUEST_FAILED", locale));
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(id: string) {
    setBusy(true);
    try {
      await api(`/advertiser/templates/${encodeURIComponent(id)}/delete${wsQuery}`, {});
      showToast(t("p13PersonalTplDeleted"), "info");
      await reload();
    } catch (ex) {
      setError(errorMessage(ex instanceof ApiError ? ex.code : "REQUEST_FAILED", locale));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel personal-templates-panel" data-testid="advertiser-personal-templates">
      <div className="section-head-inline">
        <div>
          <Eyebrow>{t("p13PersonalTplEyebrow")}</Eyebrow>
          <h3>
            <Layers size={17} /> {t("p13PersonalTplTitle")}
          </h3>
          <p className="muted-copy">{t("p13PersonalTplDesc")}</p>
        </div>
        <span className="pill-tag">{templates.length}</span>
      </div>

      {error && <Notice message={error} error />}

      {campaigns.length > 0 && (
        <form className="shortlist-create-row" onSubmit={handleSaveFromCampaign}>
          <input
            type="text"
            required
            minLength={2}
            maxLength={80}
            value={tplName}
            onChange={(e) => setTplName(e.target.value)}
            placeholder={t("p13PersonalTplNamePlaceholder")}
            data-testid="personal-template-name-input"
          />
          <select
            value={resolvedSourceId}
            onChange={(e) => setSourceCampaignId(e.target.value)}
            aria-label={t("p13PersonalTplSaveCurrent")}
          >
            {campaigns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="button button-small"
            disabled={busy}
            data-testid="save-personal-template-btn"
          >
            {t("p13PersonalTplSaveBtn")}
          </button>
        </form>
      )}

      {loading ? (
        <p className="muted-copy">{t("loading")}</p>
      ) : templates.length === 0 ? (
        <Empty>{t("p13PersonalTplEmpty")}</Empty>
      ) : (
        <div className="personal-tpl-grid">
          {templates.map((tpl) => (
            <article key={tpl.id} className="personal-tpl-card">
              <div className="shortlist-card-head">
                <strong>{tpl.name}</strong>
                <span className="pill-tag">{tpl.objective}</span>
              </div>
              <p className="muted-copy">{tpl.description}</p>
              <div className="button-row">
                {onApplyTemplate && (
                  <button
                    type="button"
                    className="button button-small"
                    onClick={() => {
                      onApplyTemplate(tpl);
                      showToast(t("p13PersonalTplApplied"), "success");
                    }}
                    data-testid={`apply-personal-tpl-${tpl.id}`}
                  >
                    {t("p13PersonalTplApply")}
                  </button>
                )}
                <button
                  type="button"
                  className="button button-small button-secondary"
                  disabled={busy}
                  onClick={() => void handleDuplicate(tpl.id)}
                  data-testid={`duplicate-personal-tpl-${tpl.id}`}
                >
                  <Copy size={13} />
                  {t("p14TemplateDuplicateBtn")}
                </button>
                <button
                  type="button"
                  className="button button-small button-secondary"
                  disabled={busy}
                  onClick={() => handleDelete(tpl.id)}
                  aria-label={t("remove")}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
