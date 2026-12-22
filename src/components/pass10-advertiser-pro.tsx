"use client";

import { useState, type FormEvent } from "react";
import {
  Download,
  MessageSquare,
  PlusCircle,
  Send,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";
import { useLocale } from "@/i18n/provider";
import { api, minorMoney } from "@/lib/api";
import { useAction, useResource } from "@/lib/hooks";
import { filterWorkspaceAuditItems } from "@/lib/pass19";
import { Empty, Loading, Notice } from "./ui";

export function CampaignTopUpBox({
  campaignId,
  workspaceId,
  fundingEnabled,
  onToppedUp,
}: {
  campaignId: string;
  workspaceId?: string;
  fundingEnabled: boolean;
  onToppedUp: () => Promise<void>;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [amountEur, setAmountEur] = useState("25.00");
  const [source, setSource] = useState<"AVAILABLE" | "DEVELOPMENT">(
    fundingEnabled ? "DEVELOPMENT" : "AVAILABLE",
  );
  const action = useAction();

  async function submitTopUp(e: FormEvent) {
    e.preventDefault();
    const numeric = Number.parseFloat(amountEur.replace(",", "."));
    if (!Number.isFinite(numeric) || numeric <= 0) return;
    const amountMinor = Math.round(numeric * 100);
    if (amountMinor <= 0) return;
    const wsQuery = workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : "";
    const ok = await action.run(
      () =>
        api(`/campaigns/${campaignId}/top-up${wsQuery}`, {
          amountMinor,
          source,
          idempotencyKey: `topup_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`,
        }),
      t("p10TopUpSuccess"),
    );
    if (ok) {
      await onToppedUp();
    }
  }

  return (
    <div style={{ marginTop: 10 }}>
      <button
        type="button"
        className="button button-small button-secondary"
        onClick={() => setOpen((prev) => !prev)}
      >
        <PlusCircle size={14} aria-hidden="true" />
        {t("p10TopUpBtn")}
      </button>

      {open && (
        <form className="topup-panel" onSubmit={submitTopUp}>
          <h4>{t("p10TopUpTitle")}</h4>
          <div className="form-grid">
            <label className="field">
              {t("p10TopUpAmountLabel")}
              <input
                type="number"
                min="1"
                step="0.50"
                required
                value={amountEur}
                onChange={(e) => setAmountEur(e.target.value)}
              />
            </label>
            <label className="field">
              {t("p10TopUpSourceLabel")}
              <select
                value={source}
                onChange={(e) => setSource(e.target.value as "AVAILABLE" | "DEVELOPMENT")}
              >
                <option value="AVAILABLE">{t("p10TopUpSourceAvailable")}</option>
                {fundingEnabled && <option value="DEVELOPMENT">{t("p10TopUpSourceDev")}</option>}
              </select>
            </label>
          </div>
          <p className="field-hint" style={{ margin: 0 }}>
            {t("p10TopUpZeroRuNote")}
          </p>
          <div className="form-actions">
            <button type="submit" className="button button-small" disabled={action.busy}>
              {t(action.busy ? "working" : "p10TopUpSubmit")}
            </button>
          </div>
          {action.notice && <Notice message={action.notice} error={action.failed} />}
        </form>
      )}
    </div>
  );
}

interface UgcMessageItem {
  id: string;
  authorRole: "CREATOR" | "ADVERTISER";
  authorDisplayName: string;
  authorHandle: string | null;
  body: string;
  createdAt: string;
  isMine: boolean;
}

export function UgcThreadDrawer({
  deliverableId,
  initialCount = 0,
  workspaceId,
}: {
  deliverableId: string;
  initialCount?: number;
  workspaceId?: string;
}) {
  const { t, locale } = useLocale();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<UgcMessageItem[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [draft, setDraft] = useState("");
  const action = useAction();

  const wsQuery = workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : "";

  async function toggleThread() {
    const next = !open;
    setOpen(next);
    if (next && messages === null) {
      setLoading(true);
      try {
        const res = await api<{ messages: UgcMessageItem[] }>(
          `/ugc/${deliverableId}/messages${wsQuery}`,
        );
        setMessages(res.messages);
      } catch {
        setMessages([]);
      } finally {
        setLoading(false);
      }
    }
  }

  async function sendMessage(e: FormEvent) {
    e.preventDefault();
    const clean = draft.trim();
    if (!clean) return;
    const res = await action.run<{ message: UgcMessageItem }>(
      () => api(`/ugc/${deliverableId}/messages${wsQuery}`, { body: clean }),
      t("p10UgcThreadSent"),
    );
    if (res?.message) {
      setMessages((prev) => [...(prev ?? []), res.message]);
      setDraft("");
    }
  }

  const displayCount = messages ? messages.length : initialCount;

  return (
    <div className="ugc-thread-wrap">
      <div className="form-actions" style={{ marginTop: 0 }}>
        <button
          type="button"
          className="button button-small button-secondary ugc-thread-toggle"
          onClick={() => void toggleThread()}
          aria-expanded={open}
        >
          <MessageSquare size={14} aria-hidden="true" />
          {open ? t("p10UgcThreadClose") : `${t("p10UgcThreadBtn")} (${displayCount})`}
        </button>
      </div>

      {open && (
        <div className="ugc-thread-body">
          {loading ? (
            <Loading />
          ) : !messages || messages.length === 0 ? (
            <p className="field-hint" style={{ margin: "4px 0 8px" }}>
              {t("p10UgcThreadEmpty")}
            </p>
          ) : (
            <div className="ugc-thread-list">
              {messages.map((msg) => (
                <div key={msg.id} className={`ugc-msg ${msg.isMine ? "ugc-msg-mine" : ""}`}>
                  <div className="ugc-msg-meta">
                    <span>
                      <strong>{msg.authorDisplayName}</strong>
                      {msg.authorHandle ? ` (@${msg.authorHandle})` : ""} ·{" "}
                      <span className="tag">
                        {msg.authorRole === "CREATOR"
                          ? t("p10UgcThreadRoleCreator")
                          : t("p10UgcThreadRoleAdvertiser")}
                      </span>
                    </span>
                    <time dateTime={msg.createdAt}>
                      {new Date(msg.createdAt).toLocaleString(locale, {
                        dateStyle: "short",
                        timeStyle: "short",
                      })}
                    </time>
                  </div>
                  <p className="ugc-msg-body">{msg.body}</p>
                </div>
              ))}
            </div>
          )}

          <form className="ugc-thread-form" onSubmit={sendMessage}>
            <input
              type="text"
              maxLength={1000}
              required
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={t("p10UgcThreadPlaceholder")}
              aria-label={t("p10UgcThreadPlaceholder")}
            />
            <button type="submit" className="button button-small" disabled={action.busy}>
              <Send size={13} aria-hidden="true" />
              {t("p10UgcThreadSend")}
            </button>
          </form>
          <p className="field-hint" style={{ margin: "4px 0 0" }}>
            {t("p10UgcThreadZeroNote")}
          </p>
          {action.notice && <Notice message={action.notice} error={action.failed} />}
        </div>
      )}
    </div>
  );
}

export interface PromoCodeRuleTarget {
  id: string;
  code: string;
  usesCount: number;
  maxUses?: number | null;
  expiresAt?: string | null;
  active?: boolean;
}

export function PromoCodeRulesEditor({
  promo,
  onUpdated,
}: {
  promo: PromoCodeRuleTarget;
  onUpdated: () => Promise<void>;
}) {
  const { t, locale } = useLocale();
  const [open, setOpen] = useState(false);
  const [maxUses, setMaxUses] = useState<string>(promo.maxUses ? String(promo.maxUses) : "");
  const [expiresAt, setExpiresAt] = useState<string>(() =>
    promo.expiresAt ? new Date(promo.expiresAt).toISOString().slice(0, 16) : "",
  );
  const [active, setActive] = useState<boolean>(promo.active ?? true);
  const [nowMs] = useState<number>(() => Date.now());
  const action = useAction();

  const isExpired = Boolean(promo.expiresAt && new Date(promo.expiresAt).getTime() <= nowMs);
  const isCapped = Boolean(promo.maxUses && promo.usesCount >= promo.maxUses);

  async function saveRules(e: FormEvent) {
    e.preventDefault();
    const parsedCap = maxUses.trim() ? Number.parseInt(maxUses.trim(), 10) : null;
    if (parsedCap !== null && (!Number.isFinite(parsedCap) || parsedCap < 1)) return;
    const parsedExp = expiresAt.trim() ? new Date(expiresAt.trim()).toISOString() : null;
    const ok = await action.run(
      () =>
        api(`/promo-codes/${promo.id}/rules`, {
          maxUses: parsedCap,
          expiresAt: parsedExp,
          active,
        }),
      t("p10PromoRulesSaved"),
    );
    if (ok) {
      await onUpdated();
    }
  }

  return (
    <div>
      <div className="promo-rules-badges">
        <span className={`tag ${isCapped ? "tag-warn" : ""}`}>
          {t("p10PromoCapLabel")}: {promo.usesCount} /{" "}
          {promo.maxUses ? promo.maxUses : t("p10PromoUnlimited")}
        </span>
        {promo.expiresAt ? (
          <span className={`tag ${isExpired ? "tag-warn" : ""}`}>
            {isExpired
              ? t("p10PromoExpiredBadge")
              : `${t("p10PromoExpiresPrefix")} ${new Date(promo.expiresAt).toLocaleDateString(locale)}`}
          </span>
        ) : (
          <span className="tag">{t("p10PromoNoExpiry")}</span>
        )}
        {isCapped && <span className="tag tag-warn">{t("p10PromoCapReachedBadge")}</span>}
      </div>

      <div className="form-actions" style={{ marginTop: 8 }}>
        <button
          type="button"
          className="button button-small button-secondary"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
        >
          <SlidersHorizontal size={13} aria-hidden="true" />
          {t("p10PromoRulesToggle")}
        </button>
      </div>

      {open && (
        <form className="promo-rules-form" onSubmit={saveRules}>
          <label className="field">
            {t("p10PromoMaxUsesLabel")}
            <input
              type="number"
              min="1"
              max="100000"
              placeholder={t("p10PromoUnlimited")}
              value={maxUses}
              onChange={(e) => setMaxUses(e.target.value)}
            />
          </label>
          <label className="field">
            {t("p10PromoExpiresAtLabel")}
            <input
              type="datetime-local"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
            />
          </label>
          <label className="checkbox-field">
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
            {t("p10PromoActiveLabel")}
          </label>
          <button type="submit" className="button button-small" disabled={action.busy}>
            {t(action.busy ? "working" : "p10PromoRulesSave")}
          </button>
          {action.notice && <Notice message={action.notice} error={action.failed} />}
        </form>
      )}
    </div>
  );
}

interface WorkspaceAuditItem {
  id: string;
  action: string;
  targetId: string;
  createdAt: string;
  actor: { displayName: string; handle: string | null } | null;
  meta: Record<string, string | number | boolean>;
}

const AUDIT_FILTERS = [
  ["all", "p10AuditFilterAll"],
  ["campaigns", "p10AuditFilterCampaigns"],
  ["billing", "p10AuditFilterBilling"],
  ["ugc", "p10AuditFilterUgc"],
  ["team", "p10AuditFilterTeam"],
] as const;

export function WorkspaceAuditLogPanel({ workspaceId }: { workspaceId?: string }) {
  const { t, locale } = useLocale();
  const [category, setCategory] = useState<string>("all");
  const [memberQuery, setMemberQuery] = useState("");
  const [actionQuery, setActionQuery] = useState("");
  const qs = new URLSearchParams();
  if (workspaceId) qs.set("workspaceId", workspaceId);
  if (category !== "all") qs.set("category", category);
  const path = `/advertiser/team/audit${qs.toString() ? `?${qs.toString()}` : ""}`;
  const { data, loading } = useResource<{
    workspaceRole: string;
    items: WorkspaceAuditItem[];
  }>(path);

  const visibleItems = filterWorkspaceAuditItems(data?.items ?? [], {
    memberQuery,
    actionQuery,
  });

  const exportQs = new URLSearchParams();
  if (category !== "all") exportQs.set("category", category);
  if (memberQuery.trim()) exportQs.set("member", memberQuery.trim());
  if (actionQuery.trim()) exportQs.set("action", actionQuery.trim());
  const exportHref = workspaceId
    ? `/api/workspaces/${encodeURIComponent(workspaceId)}/audit/export${exportQs.toString() ? `?${exportQs.toString()}` : ""}`
    : `/api/advertiser/team/audit/export${exportQs.toString() ? `?${exportQs.toString()}` : ""}`;
  const canExportAudit = data?.workspaceRole === "OWNER" || data?.workspaceRole === "ADMIN";

  return (
    <section
      className="panel admin-section workspace-audit-panel"
      data-testid="workspace-audit-v2-panel"
    >
      <div className="panel-header">
        <div>
          <h2>{t("p10AuditTitle")}</h2>
          <p className="panel-description">{t("p10AuditSubtitle")}</p>
        </div>
        <div className="button-row">
          {canExportAudit && (
            <a
              href={exportHref}
              className="button button-small button-secondary"
              download
              data-testid="workspace-audit-export-csv"
            >
              <Download size={14} aria-hidden="true" />
              {t("p19WsAuditExportCsvBtn")}
            </a>
          )}
          <ShieldCheck size={18} aria-hidden="true" />
        </div>
      </div>

      <div className="audit-filter-strip" role="group" aria-label={t("p10AuditTitle")}>
        {AUDIT_FILTERS.map(([key, labelKey]) => (
          <button
            key={key}
            type="button"
            className={`chip-toggle ${category === key ? "chip-active" : ""}`}
            aria-pressed={category === key}
            onClick={() => setCategory(key)}
          >
            {t(labelKey)}
          </button>
        ))}
      </div>

      <div className="p19-filter-toolbar">
        <input
          type="search"
          value={memberQuery}
          onChange={(e) => setMemberQuery(e.target.value)}
          placeholder={t("p19WsAuditMemberFilterPlaceholder")}
          data-testid="workspace-audit-member-filter"
        />
        <input
          type="search"
          value={actionQuery}
          onChange={(e) => setActionQuery(e.target.value)}
          placeholder={t("p19WsAuditActionFilterPlaceholder")}
          data-testid="workspace-audit-action-filter"
        />
      </div>

      {loading ? (
        <Loading />
      ) : !visibleItems.length ? (
        <Empty>{t("p10AuditEmpty")}</Empty>
      ) : (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>{t("p10AuditColDate")}</th>
                <th>{t("p10AuditColActor")}</th>
                <th>{t("p10AuditColAction")}</th>
                <th>{t("p10AuditColTarget")}</th>
              </tr>
            </thead>
            <tbody>
              {visibleItems.map((row) => {
                const summaryParts: string[] = [];
                if (typeof row.meta.campaignName === "string") {
                  summaryParts.push(row.meta.campaignName);
                }
                if (typeof row.meta.amountMinor === "string") {
                  summaryParts.push(minorMoney(row.meta.amountMinor, locale));
                }
                if (typeof row.meta.code === "string") {
                  summaryParts.push(row.meta.code);
                }
                if (typeof row.meta.role === "string") {
                  summaryParts.push(row.meta.role);
                }
                if (typeof row.meta.keyPrefix === "string") {
                  summaryParts.push(`${row.meta.keyPrefix}…`);
                }
                if (typeof row.meta.authorRole === "string") {
                  summaryParts.push(row.meta.authorRole);
                }
                return (
                  <tr key={row.id}>
                    <td style={{ whiteSpace: "nowrap" }}>
                      {new Date(row.createdAt).toLocaleString(locale, {
                        dateStyle: "short",
                        timeStyle: "short",
                      })}
                    </td>
                    <td>
                      {row.actor ? (
                        <>
                          <strong>{row.actor.displayName}</strong>
                          {row.actor.handle ? ` (@${row.actor.handle})` : ""}
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>
                      <span className="tag">{row.action}</span>
                    </td>
                    <td>
                      {summaryParts.length > 0
                        ? summaryParts.join(" · ")
                        : row.targetId.slice(0, 14)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
