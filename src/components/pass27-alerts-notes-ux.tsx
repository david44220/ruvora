"use client";

import { useEffect, useState, type FormEvent } from "react";
import { BellRing, MessageSquareText, Pin, Plus, Trash2 } from "lucide-react";
import { useLocale } from "@/i18n/provider";
import { errorMessage } from "@/i18n/errors";
import { api, ApiError } from "@/lib/api";
import {
  maskSensitiveText,
  MAX_USER_ALERT_RULES,
  USER_ALERT_CHANNELS,
  USER_ALERT_METRICS,
  type CampaignTeamNoteView,
  type UserAlertChannel,
  type UserAlertMetric,
  type UserAlertRuleView,
} from "@/lib/pass27";
import { usePrivacyEye } from "./pass17-visual-ux";
import { Empty, Notice } from "./ui";

// ============================================================================
// #6 Custom Threshold Alert Rules Panel (/app/settings#alert-rules-card)
// ============================================================================

export function UserAlertRulesPanel() {
  const { t, locale } = useLocale();
  const [rules, setRules] = useState<UserAlertRuleView[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [metric, setMetric] = useState<UserAlertMetric>("CAMPAIGN_BUDGET_LOW");
  const [thresholdValue, setThresholdValue] = useState("20");
  const [channel, setChannel] = useState<UserAlertChannel>("IN_APP");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ error?: boolean; text: string } | null>(null);
  const [dryRunResults, setDryRunResults] = useState<
    Record<
      string,
      {
        currentValue: number | null;
        thresholdValue: number;
        wouldTriggerNow: boolean;
        cooldownActive: boolean;
      }
    >
  >({});

  useEffect(() => {
    let active = true;
    api<{ items: UserAlertRuleView[] }>("/alerts/rules")
      .then((res) => {
        if (active) setRules(res.items);
      })
      .catch(() => {
        // non-blocking load failure
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  function metricLabel(m: UserAlertMetric): string {
    switch (m) {
      case "CAMPAIGN_BUDGET_LOW":
        return t("p27AlertRuleMetricBudgetLow");
      case "CLICKS_7D_THRESHOLD":
        return t("p27AlertRuleMetricClicks7d");
      case "CONVERSIONS_7D_THRESHOLD":
        return t("p27AlertRuleMetricConversions7d");
      case "EVENT_ENDING_SOON":
        return t("p27AlertRuleMetricEventEnding");
    }
  }

  function channelLabel(c: UserAlertChannel): string {
    return c === "EMAIL_AND_IN_APP" ? t("p27AlertRuleChannelBoth") : t("p27AlertRuleChannelInApp");
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      const created = await api<UserAlertRuleView>("/alerts/rules", {
        name: name.trim(),
        metric,
        thresholdValue: Number(thresholdValue),
        channel,
      });
      setRules((prev) => [created, ...prev]);
      setName("");
      setNotice({ text: t("p27AlertRuleSaved") });
    } catch (err) {
      setNotice({
        error: true,
        text: errorMessage(err instanceof ApiError ? err.code : "REQUEST_FAILED", locale),
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleToggle(rule: UserAlertRuleView) {
    setBusy(true);
    setNotice(null);
    try {
      const updated = await api<UserAlertRuleView>(
        `/alerts/rules/${encodeURIComponent(rule.id)}`,
        { enabled: !rule.enabled },
        "PATCH",
      );
      setRules((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setNotice({ text: t("p27AlertRuleUpdated") });
    } catch (err) {
      setNotice({
        error: true,
        text: errorMessage(err instanceof ApiError ? err.code : "REQUEST_FAILED", locale),
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleDryRun(ruleId: string) {
    setBusy(true);
    setNotice(null);
    try {
      const res = await api<{
        currentValue: number | null;
        thresholdValue: number;
        wouldTriggerNow: boolean;
        cooldownActive: boolean;
      }>(`/alerts/rules/${encodeURIComponent(ruleId)}/dry-run`, {});
      setDryRunResults((prev) => ({ ...prev, [ruleId]: res }));
    } catch (err) {
      setNotice({
        error: true,
        text: errorMessage(err instanceof ApiError ? err.code : "REQUEST_FAILED", locale),
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(ruleId: string) {
    setBusy(true);
    setNotice(null);
    try {
      await api(`/alerts/rules/${encodeURIComponent(ruleId)}`, undefined, "DELETE");
      setRules((prev) => prev.filter((r) => r.id !== ruleId));
      setNotice({ text: t("p27AlertRuleDeleted") });
    } catch (err) {
      setNotice({
        error: true,
        text: errorMessage(err instanceof ApiError ? err.code : "REQUEST_FAILED", locale),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      id="alert-rules-card"
      className="panel admin-section"
      style={{ marginTop: 22 }}
      data-testid="user-alert-rules-panel"
    >
      <div className="panel-header">
        <div>
          <h3 style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <BellRing size={17} aria-hidden="true" />
            <span>{t("p27AlertRulesTitle")}</span>
          </h3>
          <p className="panel-description">{t("p27AlertRulesSubtitle")}</p>
        </div>
        <span className="pill-tag" data-testid="alert-rules-count">
          {t("p27AlertRuleCountLabel")}: {rules.length}/{MAX_USER_ALERT_RULES}
        </span>
      </div>

      {notice && <Notice message={notice.text} error={notice.error} />}

      <form className="p27-alert-rules-form" onSubmit={(e) => void handleCreate(e)}>
        <label className="field">
          <span>{t("p27AlertRuleNameLabel")}</span>
          <input
            type="text"
            minLength={2}
            maxLength={80}
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t("p27AlertRuleNamePlaceholder")}
            data-testid="alert-rule-name-input"
          />
        </label>
        <label className="field">
          <span>{t("p27AlertRuleMetricLabel")}</span>
          <select
            value={metric}
            onChange={(e) => setMetric(e.target.value as UserAlertMetric)}
            data-testid="alert-rule-metric-select"
          >
            {USER_ALERT_METRICS.map((m) => (
              <option key={m} value={m}>
                {metricLabel(m)}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>{t("p27AlertRuleThresholdLabel")}</span>
          <input
            type="number"
            min={1}
            max={1_000_000}
            step={1}
            required
            value={thresholdValue}
            onChange={(e) => setThresholdValue(e.target.value)}
            data-testid="alert-rule-threshold-input"
          />
        </label>
        <label className="field">
          <span>{t("p27AlertRuleChannelLabel")}</span>
          <select
            value={channel}
            onChange={(e) => setChannel(e.target.value as UserAlertChannel)}
            data-testid="alert-rule-channel-select"
          >
            {USER_ALERT_CHANNELS.map((c) => (
              <option key={c} value={c}>
                {channelLabel(c)}
              </option>
            ))}
          </select>
        </label>
        <div style={{ gridColumn: "1 / -1" }}>
          <button
            type="submit"
            className="button button-small"
            disabled={busy || rules.length >= MAX_USER_ALERT_RULES}
            data-testid="alert-rule-submit-btn"
          >
            <Plus size={14} aria-hidden="true" />
            <span>{t("p27AlertRuleCreateBtn")}</span>
          </button>
        </div>
      </form>

      {loading ? (
        <p className="muted-copy">{t("loading")}</p>
      ) : rules.length === 0 ? (
        <Empty>{t("p27AlertRuleEmpty")}</Empty>
      ) : (
        <div className="p27-alert-rule-list" data-testid="alert-rules-list">
          {rules.map((rule) => {
            const dryRes = dryRunResults[rule.id];
            return (
              <div
                key={rule.id}
                className="p27-alert-rule-row"
                data-testid={`alert-rule-row-${rule.id}`}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <strong>{rule.name}</strong>
                    <span
                      className={`pill-tag ${rule.enabled ? "report-status-active" : ""}`}
                      data-testid={`alert-rule-status-${rule.id}`}
                    >
                      {t(rule.enabled ? "p27AlertRuleEnabled" : "p27AlertRulePaused")}
                    </span>
                    <span className="tag">{channelLabel(rule.channel)}</span>
                    <span className="tag" data-testid={`alert-rule-triggers-${rule.id}`}>
                      {t("p28AlertTriggersCount")}: {rule.triggerCount ?? 0}
                    </span>
                  </div>
                  <small className="field-hint" style={{ marginTop: 4 }}>
                    {metricLabel(rule.metric)}: <strong>{rule.thresholdValue}</strong> ·{" "}
                    {rule.lastTriggeredAt
                      ? `${t("p27AlertRuleLastTriggered")}: ${new Date(rule.lastTriggeredAt).toLocaleString(locale)}`
                      : t("p27AlertRuleNeverTriggered")}
                  </small>
                  {dryRes && (
                    <div
                      className="p28-dryrun-result"
                      data-testid={`alert-rule-dryrun-result-${rule.id}`}
                    >
                      <strong>
                        {dryRes.wouldTriggerNow
                          ? t("p28AlertDryRunMatch")
                          : dryRes.cooldownActive
                            ? t("p28AlertDryRunCooldown")
                            : t("p28AlertDryRunNoMatch")}
                      </strong>
                      <span className="field-hint">
                        ({dryRes.currentValue ?? "—"} / {dryRes.thresholdValue} · 0 DB writes)
                      </span>
                    </div>
                  )}
                </div>
                <div className="button-row">
                  <button
                    type="button"
                    className="button button-small button-secondary"
                    disabled={busy}
                    onClick={() => void handleDryRun(rule.id)}
                    data-testid={`alert-rule-dryrun-${rule.id}`}
                  >
                    {t("p28AlertDryRunBtn")}
                  </button>
                  <button
                    type="button"
                    className="button button-small button-secondary"
                    disabled={busy}
                    onClick={() => void handleToggle(rule)}
                    data-testid={`alert-rule-toggle-${rule.id}`}
                  >
                    {t(rule.enabled ? "p27AlertRuleTogglePause" : "p27AlertRuleToggleResume")}
                  </button>
                  <button
                    type="button"
                    className="button button-small button-secondary"
                    disabled={busy}
                    onClick={() => void handleDelete(rule.id)}
                    data-testid={`alert-rule-delete-${rule.id}`}
                  >
                    <Trash2 size={13} aria-hidden="true" />
                    <span>{t("p27AlertRuleDelete")}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

// ============================================================================
// #7 Agency Campaign Team Notes Panel (Mounted inside CampaignCard)
// ============================================================================

export function CampaignTeamNotesPanel({ campaignId }: { campaignId: string }) {
  const { t, locale } = useLocale();
  const privacyHidden = usePrivacyEye();
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [notes, setNotes] = useState<CampaignTeamNoteView[]>([]);
  const [canWrite, setCanWrite] = useState(false);
  const [content, setContent] = useState("");
  const [pinned, setPinned] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ error?: boolean; text: string } | null>(null);

  async function loadNotes() {
    setLoading(true);
    try {
      const res = await api<{ items: CampaignTeamNoteView[]; canWrite: boolean }>(
        `/campaigns/${encodeURIComponent(campaignId)}/team-notes`,
      );
      setNotes(res.items);
      setCanWrite(res.canWrite);
      setLoaded(true);
    } catch (err) {
      setNotice({
        error: true,
        text: errorMessage(err instanceof ApiError ? err.code : "REQUEST_FAILED", locale),
      });
    } finally {
      setLoading(false);
    }
  }

  function togglePanel() {
    const next = !open;
    setOpen(next);
    if (next && !loaded) {
      void loadNotes();
    }
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (content.trim().length < 2) return;
    setBusy(true);
    setNotice(null);
    try {
      await api<CampaignTeamNoteView>(`/campaigns/${encodeURIComponent(campaignId)}/team-notes`, {
        content: content.trim(),
        pinned,
      });
      setContent("");
      setPinned(false);
      setNotice({ text: t("p27TeamNotesCreated") });
      await loadNotes();
    } catch (err) {
      setNotice({
        error: true,
        text: errorMessage(err instanceof ApiError ? err.code : "REQUEST_FAILED", locale),
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleTogglePin(note: CampaignTeamNoteView) {
    setBusy(true);
    setNotice(null);
    try {
      await api<CampaignTeamNoteView>(
        `/campaigns/${encodeURIComponent(campaignId)}/team-notes/${encodeURIComponent(note.id)}`,
        { pinned: !note.pinned },
        "PATCH",
      );
      setNotice({ text: t("p27TeamNotesUpdated") });
      await loadNotes();
    } catch (err) {
      setNotice({
        error: true,
        text: errorMessage(err instanceof ApiError ? err.code : "REQUEST_FAILED", locale),
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(noteId: string) {
    setBusy(true);
    setNotice(null);
    try {
      await api(
        `/campaigns/${encodeURIComponent(campaignId)}/team-notes/${encodeURIComponent(noteId)}`,
        undefined,
        "DELETE",
      );
      setNotes((prev) => prev.filter((n) => n.id !== noteId));
      setNotice({ text: t("p27TeamNotesDeleted") });
    } catch (err) {
      setNotice({
        error: true,
        text: errorMessage(err instanceof ApiError ? err.code : "REQUEST_FAILED", locale),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="p27-team-notes-box" data-testid={`campaign-team-notes-${campaignId}`}>
      <button
        type="button"
        className="button button-small button-secondary"
        onClick={togglePanel}
        aria-expanded={open}
        data-testid={`campaign-team-notes-toggle-${campaignId}`}
      >
        <MessageSquareText size={13} aria-hidden="true" />
        <span>
          {t("p27TeamNotesToggle")} {loaded ? `(${notes.length})` : ""}
        </span>
      </button>

      {open && (
        <div style={{ marginTop: 10 }}>
          <p className="field-hint" style={{ marginBottom: 8 }}>
            {t("p27TeamNotesSubtitle")}
          </p>
          {notice && <Notice message={notice.text} error={notice.error} />}

          {canWrite ? (
            <form
              onSubmit={(e) => void handleCreate(e)}
              className="form-stack"
              style={{ marginTop: 8, gap: 8 }}
            >
              <textarea
                rows={2}
                minLength={2}
                maxLength={500}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder={t("p27TeamNotesPlaceholder")}
                data-testid={`campaign-team-note-input-${campaignId}`}
              />
              <div className="button-row" style={{ justifyContent: "space-between" }}>
                <label className="checkbox-field" style={{ fontSize: 11 }}>
                  <input
                    type="checkbox"
                    checked={pinned}
                    onChange={(e) => setPinned(e.target.checked)}
                    data-testid={`campaign-team-note-pin-chk-${campaignId}`}
                  />
                  <span>{t("p27TeamNotesPinCheckbox")}</span>
                </label>
                <button
                  type="submit"
                  className="button button-small"
                  disabled={busy || content.trim().length < 2}
                  data-testid={`campaign-team-note-submit-${campaignId}`}
                >
                  {t("p27TeamNotesAddBtn")}
                </button>
              </div>
            </form>
          ) : (
            loaded && <p className="field-hint">{t("p27TeamNotesReadOnlyHint")}</p>
          )}

          {loading ? (
            <p className="muted-copy" style={{ marginTop: 8 }}>
              {t("loading")}
            </p>
          ) : notes.length === 0 ? (
            <p className="field-hint" style={{ marginTop: 8 }}>
              {t("p27TeamNotesEmpty")}
            </p>
          ) : (
            <div
              className="p27-team-notes-list"
              data-testid={`campaign-team-notes-list-${campaignId}`}
            >
              {notes.map((note) => (
                <div
                  key={note.id}
                  className={`p27-team-note-item ${note.pinned ? "is-pinned" : ""}`}
                  data-testid={`campaign-team-note-item-${note.id}`}
                >
                  <div className="p27-team-note-meta">
                    <span>
                      <strong>{note.authorDisplayName}</strong>
                      {note.authorHandle ? ` @${note.authorHandle}` : ""} ·{" "}
                      {new Date(note.createdAt).toLocaleString(locale)}
                    </span>
                    <div className="button-row">
                      {note.pinned && (
                        <span className="pill-tag report-status-active">
                          <Pin size={11} aria-hidden="true" /> {t("p27TeamNotesPinnedBadge")}
                        </span>
                      )}
                      {canWrite && (
                        <>
                          <button
                            type="button"
                            className="button button-small button-secondary"
                            disabled={busy}
                            onClick={() => void handleTogglePin(note)}
                            data-testid={`campaign-team-note-pin-btn-${note.id}`}
                          >
                            <Pin size={11} aria-hidden="true" />{" "}
                            {t(note.pinned ? "p27TeamNotesUnpinBtn" : "p27TeamNotesPinBtn")}
                          </button>
                          <button
                            type="button"
                            className="button button-small button-secondary"
                            disabled={busy}
                            onClick={() => void handleDelete(note.id)}
                            data-testid={`campaign-team-note-del-btn-${note.id}`}
                          >
                            <Trash2 size={11} aria-hidden="true" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  <p className="p27-team-note-body">
                    {maskSensitiveText(note.content, privacyHidden, "note")}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
