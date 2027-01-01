"use client";

import { useMemo, useRef, useState, type FormEvent } from "react";
import { Download, Layers3 } from "lucide-react";
import { useLocale } from "@/i18n/provider";
import { api, minorMoney } from "@/lib/api";
import { useAction } from "@/lib/hooks";
import {
  buildDistributionPreviewCsv,
  computeEconomicRulesDiff,
  computeUtcDistributionPeriodPreset,
  type DistributionUtcPreset,
} from "@/lib/pass18";
import { Notice } from "../ui";
import { EconomicRulesDiffInspector } from "../pass18-clarity-crypto";
import { AdminRevenuePnlPanel } from "../pass28-monetization-ops-ux";
import type { AdminData } from "./types";

function DistributionPanel({ reload }: { reload: () => Promise<void> }) {
  const { t, locale } = useLocale();
  const action = useAction();
  const [startAtInput, setStartAtInput] = useState("");
  const [endAtInput, setEndAtInput] = useState("");
  const [preview, setPreview] = useState<{
    distribution: { id: string };
    participantHandles?: Record<string, string>;
    preview: {
      distributedMinor: string;
      marginDecision: {
        grossEligibleRevenueMinor?: string;
        requiredRetainedMinor?: string;
        status?: string;
        reasons?: string[];
      };
      allocations: { userId: string; category?: string; amountMinor: string }[];
    };
  } | null>(null);
  const key = useRef<string | null>(null);

  function applyUtcPreset(preset: DistributionUtcPreset) {
    const computed = computeUtcDistributionPeriodPreset(preset);
    setStartAtInput(computed.startLocalInput);
    setEndAtInput(computed.endLocalInput);
  }

  function exportPreviewCsv() {
    if (!preview) return;
    const csv = buildDistributionPreviewCsv(
      preview.preview.allocations,
      preview.participantHandles ?? {},
    );
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ruvora-distribution-preview-${preview.distribution.id.slice(0, 12)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const result = await action.run(() =>
      api<NonNullable<typeof preview>>("/admin/distributions/preview", {
        startAt: new Date(String(f.get("startAt"))).toISOString(),
        endAt: new Date(String(f.get("endAt"))).toISOString(),
      }),
    );
    if (result) {
      setPreview(result);
      key.current = null;
    }
  }

  async function finalize() {
    if (!preview) return;
    key.current ??= crypto.randomUUID();
    const result = await action.run(
      () =>
        api("/admin/distributions/finalize", {
          previewId: preview.distribution.id,
          idempotencyKey: key.current,
        }),
      t("operationComplete"),
    );
    if (result) {
      setPreview(null);
      await reload();
    }
  }

  const eligibleMinor = preview?.preview.marginDecision.grossEligibleRevenueMinor;
  const retainedMinor =
    eligibleMinor !== undefined && preview
      ? (BigInt(eligibleMinor) - BigInt(preview.preview.distributedMinor)).toString()
      : (preview?.preview.marginDecision.requiredRetainedMinor ?? "0");
  const handlesMap = preview?.participantHandles ?? {};

  return (
    <section className="panel admin-section">
      <div className="panel-header">
        <h3>{t("distribution")}</h3>
        <Layers3 size={20} />
      </div>
      <p className="panel-description">{t("distributionNote")}</p>

      <div className="pill-row" style={{ marginBottom: 12 }} data-testid="admin-dist-utc-presets">
        <button
          type="button"
          className="pill-btn"
          onClick={() => applyUtcPreset("PREVIOUS_MONTH_UTC")}
          data-testid="dist-preset-prev-month"
        >
          {t("p18DistPresetPrevMonth")}
        </button>
        <button
          type="button"
          className="pill-btn"
          onClick={() => applyUtcPreset("LAST_7_DAYS_UTC")}
          data-testid="dist-preset-last-7d"
        >
          {t("p18DistPresetLast7d")}
        </button>
        <button
          type="button"
          className="pill-btn"
          onClick={() => applyUtcPreset("MONTH_TO_DATE_CLOSED_UTC")}
          data-testid="dist-preset-mtd-closed"
        >
          {t("p18DistPresetMtdClosed")}
        </button>
      </div>

      <form onSubmit={submit}>
        <div className="form-grid">
          <label className="field">
            {t("periodStart")}
            <input
              name="startAt"
              type="datetime-local"
              value={startAtInput}
              onChange={(e) => setStartAtInput(e.target.value)}
              required
            />
          </label>
          <label className="field">
            {t("periodEnd")}
            <input
              name="endAt"
              type="datetime-local"
              value={endAtInput}
              onChange={(e) => setEndAtInput(e.target.value)}
              required
            />
          </label>
        </div>
        <div className="form-actions">
          <button className="button button-secondary" disabled={action.busy}>
            {t(action.busy ? "working" : "previewDistribution")}
          </button>
        </div>
      </form>
      {preview && (
        <div className="admin-section">
          <div className="panel-header">
            <h3>{t("distributionPreview")}</h3>
            <button
              type="button"
              className="button button-small button-secondary"
              onClick={exportPreviewCsv}
              data-testid="dist-export-preview-csv-btn"
            >
              <Download size={14} /> {t("p18DistExportCsvBtn")}
            </button>
          </div>
          <div className="campaign-facts">
            <p>
              {t("pool")} <strong>{minorMoney(preview.preview.distributedMinor, locale)}</strong>
            </p>
          </div>
          <dl className="dist-summary-grid">
            {eligibleMinor !== undefined && (
              <div>
                <dt>{t("p2EligibleRevenue")}</dt>
                <dd>{minorMoney(eligibleMinor, locale)}</dd>
              </div>
            )}
            <div>
              <dt>{t("p2RetainedMargin")}</dt>
              <dd>{minorMoney(retainedMinor, locale)}</dd>
            </div>
            {preview.preview.marginDecision.status && (
              <div>
                <dt>{t("p2MarginDecision")}</dt>
                <dd>{preview.preview.marginDecision.status}</dd>
              </div>
            )}
            <div>
              <dt>{t("p2AllocationsCount")}</dt>
              <dd>{preview.preview.allocations.length}</dd>
            </div>
          </dl>
          {preview.preview.allocations.length > 0 && (
            <div className="table-scroll" style={{ marginBottom: 16 }}>
              <table>
                <thead>
                  <tr>
                    <th>{t("p2ParticipantId")}</th>
                    <th>{t("p18DistColHandle")}</th>
                    <th>{t("type")}</th>
                    <th>{t("amount")}</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.preview.allocations.map((row, idx) => (
                    <tr key={`${row.userId}-${row.category ?? idx}`}>
                      <td>{row.userId}</td>
                      <td>{handlesMap[row.userId] ? `@${handlesMap[row.userId]}` : "—"}</td>
                      <td>
                        {row.category ? t(`cat${row.category}` as "catUSER") || row.category : "—"}
                      </td>
                      <td className="number">{minorMoney(row.amountMinor, locale)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="field-hint">{t("p2RawSnapshot")}</p>
          <pre className="data-json">{JSON.stringify(preview.preview, null, 2)}</pre>
          <button className="button" disabled={action.busy} onClick={finalize}>
            {t("finalizeDistribution")}
          </button>
        </div>
      )}
      {action.notice && <Notice message={action.notice} error={action.failed} />}
    </section>
  );
}

function ConfigurationPanel({
  rules,
  reload,
}: {
  rules: AdminData["rules"];
  reload: () => Promise<void>;
}) {
  const { t } = useLocale();
  const action = useAction();
  const baselineJson = useMemo(() => JSON.stringify(rules?.config || {}, null, 2), [rules?.config]);
  const [draftEdit, setDraftEdit] = useState<{ baseVersion: string; text: string } | null>(null);
  const currentVersionKey = rules?.version ?? "__default__";
  const effectiveDraft =
    draftEdit?.baseVersion === currentVersionKey ? draftEdit.text : baselineJson;
  const safety = useMemo(
    () => computeEconomicRulesDiff(rules?.config, effectiveDraft),
    [rules?.config, effectiveDraft],
  );

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const result = await action.run(
      () =>
        api("/admin/rules", {
          version: f.get("version"),
          reason: f.get("reason"),
          config: JSON.parse(effectiveDraft),
        }),
      t("operationComplete"),
    );
    if (result) {
      setDraftEdit(null);
      await reload();
    }
  }

  return (
    <section className="panel admin-section">
      <h3>{t("configuration")}</h3>
      <p className="panel-description">{t("versionedRules")}</p>
      <details open>
        <summary className="text-link">{rules?.version || t("configuration")}</summary>
        <form onSubmit={submit} className="form-stack" style={{ marginTop: 20 }}>
          <label className="field">
            {t("ruleVersion")}
            <input name="version" required minLength={3} maxLength={80} />
          </label>
          <label className="field">
            {t("configuration")}
            <textarea
              className="data-json"
              name="config"
              value={effectiveDraft}
              onChange={(e) =>
                setDraftEdit({ baseVersion: currentVersionKey, text: e.target.value })
              }
              rows={16}
              required
              spellCheck={false}
              data-testid="admin-rules-json-textarea"
            />
          </label>

          <EconomicRulesDiffInspector
            activeConfig={rules?.config}
            draftJson={effectiveDraft}
            onResetDraft={() => setDraftEdit(null)}
          />

          <label className="field">
            {t("reason")}
            <input name="reason" minLength={10} maxLength={500} required />
          </label>
          <div>
            <button
              className="button"
              disabled={action.busy || !safety.canPublish}
              data-testid="admin-rules-publish-btn"
            >
              {t(action.busy ? "working" : "continue")}
            </button>
          </div>
        </form>
      </details>
      {action.notice && <Notice message={action.notice} error={action.failed} />}
    </section>
  );
}

export function AdminEconomyTab({
  data,
  reload,
}: {
  data: AdminData;
  reload: () => Promise<void>;
}) {
  return (
    <div className="admin-tab-panel" data-testid="admin-tab-panel-economy">
      <div className="admin-grid">
        <DistributionPanel reload={reload} />
        <ConfigurationPanel rules={data.rules} reload={reload} />
      </div>
      <AdminRevenuePnlPanel />
    </div>
  );
}
