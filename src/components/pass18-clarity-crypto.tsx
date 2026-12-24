"use client";

import { useMemo, useRef, useState, type ChangeEvent } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  CircleDollarSign,
  Code2,
  Copy,
  Eye,
  EyeOff,
  FileCheck2,
  FlaskConical,
  Layers3,
  RotateCcw,
  ShieldCheck,
  Trophy,
  XCircle,
  Zap,
} from "lucide-react";
import { useLocale } from "@/i18n/provider";
import type { MessageKey } from "@/i18n/messages";
import { minorMoney, ruNumber } from "@/lib/api";
import { verifyEd25519SignatureWebCrypto, type Ed25519VerifyStatus } from "@/lib/pass21";
import {
  buildProfileEmbedConfig,
  computeEconomicRulesDiff,
  EMBED_WIDGET_THEMES,
  inspectVerifiableJsonArtifact,
  normalizePartnershipAvailability,
  normalizeSha256Hex,
  simulateFourSystemsSeparation,
  type EmbedWidgetTheme,
  type PartnershipAvailability,
} from "@/lib/pass18";
import { Eyebrow } from "./ui";
import { useToast } from "./toast";

// ============================================================================
// 1. Creator Partnership Availability Pill (Zero-PII Public Editorial Badge)
// ============================================================================

export function PartnershipAvailabilityPill({
  availability,
  showNote = false,
  compact = false,
}: {
  availability?: PartnershipAvailability | unknown | null;
  showNote?: boolean;
  compact?: boolean;
}) {
  const { t } = useLocale();
  const norm = normalizePartnershipAvailability(availability);
  const labelKey: MessageKey =
    norm.status === "LIMITED"
      ? "p18AvailStatusLIMITED"
      : norm.status === "BOOKED"
        ? "p18AvailStatusBOOKED"
        : "p18AvailStatusOPEN";

  return (
    <span
      className={`avail-pill avail-${norm.status.toLowerCase()} ${compact ? "is-compact" : ""}`}
      data-testid="partnership-availability-pill"
      data-status={norm.status}
    >
      <span className="avail-dot" aria-hidden="true" />
      <span>{t(labelKey)}</span>
      {norm.nextAvailableMonth && (
        <small className="avail-month">
          · {t("p18AvailNextSlotBadge").replace("{month}", norm.nextAvailableMonth)}
        </small>
      )}
      {showNote && norm.note && <small className="avail-note">· {norm.note}</small>}
    </span>
  );
}

// ============================================================================
// 2. Interactive Visual /embed/[handle] Widget Configurator
// ============================================================================

export function InteractiveProfileEmbedConfigurator({ handle }: { handle: string | null }) {
  const { t } = useLocale();
  const { showToast } = useToast();
  const [theme, setTheme] = useState<EmbedWidgetTheme>("obsidian");
  const [maxOffers, setMaxOffers] = useState(2);
  const [showPacks, setShowPacks] = useState(true);
  const [autoHeight, setAutoHeight] = useState(true);
  const [showPreview, setShowPreview] = useState(false);
  const [copied, setCopied] = useState(false);

  if (!handle) return null;

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const cfg = buildProfileEmbedConfig({
    origin,
    handle,
    theme,
    maxOffers,
    showPacks,
    autoHeight,
  });

  async function copySnippet() {
    try {
      await navigator.clipboard.writeText(cfg.iframeSnippet);
      setCopied(true);
      showToast(t("p5EmbedCopied"), "success");
      setTimeout(() => setCopied(false), 2400);
    } catch {
      // Restricted clipboard context fallback
    }
  }

  return (
    <section className="panel admin-section" data-testid="profile-embed-configurator">
      <div className="panel-header">
        <div>
          <h3>{t("p18EmbedConfigTitle")}</h3>
          <p className="panel-description">{t("p18EmbedConfigSubtitle")}</p>
        </div>
        <Code2 size={18} aria-hidden="true" />
      </div>

      <div className="embed-config-grid">
        <div className="field">
          <span>{t("p9CollectionThemeLabel")}</span>
          <div className="pill-row">
            {EMBED_WIDGET_THEMES.map((th) => {
              const labelKey: MessageKey =
                th === "champagne"
                  ? "p18EmbedThemeChampagne"
                  : th === "light"
                    ? "p18EmbedThemeLight"
                    : "p18EmbedThemeObsidian";
              return (
                <button
                  key={th}
                  type="button"
                  className={`pill-btn ${theme === th ? "is-active" : ""}`}
                  onClick={() => setTheme(th)}
                  data-testid={`embed-cfg-theme-${th}`}
                >
                  {t(labelKey)}
                </button>
              );
            })}
          </div>
        </div>

        <label className="field">
          <span>
            {t("p18EmbedMaxOffersLabel")}: <strong>{maxOffers}</strong>
          </span>
          <input
            type="range"
            min={0}
            max={3}
            step={1}
            value={maxOffers}
            onChange={(e) => setMaxOffers(Number(e.target.value))}
            data-testid="embed-cfg-max-offers"
          />
        </label>

        <div className="embed-config-checks">
          <label className="checkbox-field">
            <input
              type="checkbox"
              checked={showPacks}
              onChange={(e) => setShowPacks(e.target.checked)}
              data-testid="embed-cfg-show-packs"
            />
            <span>{t("p18EmbedShowPacksLabel")}</span>
          </label>
          <label className="checkbox-field">
            <input
              type="checkbox"
              checked={autoHeight}
              onChange={(e) => setAutoHeight(e.target.checked)}
            />
            <span>{t("p18EmbedAutoHeightLabel")}</span>
          </label>
        </div>
      </div>

      <pre className="snippet-code" data-testid="embed-cfg-snippet">
        {cfg.iframeSnippet}
      </pre>

      <div className="form-actions">
        <button
          type="button"
          className="button button-small"
          onClick={() => void copySnippet()}
          data-testid="embed-cfg-copy-btn"
        >
          {copied ? <Check size={14} /> : <Copy size={14} />}
          {copied ? t("p5EmbedCopied") : t("p5EmbedCopySnippet")}
        </button>
        <button
          type="button"
          className="button button-small button-secondary"
          onClick={() => setShowPreview((v) => !v)}
          data-testid="embed-cfg-preview-toggle"
        >
          {showPreview ? <EyeOff size={14} /> : <Eye size={14} />}
          {t(showPreview ? "p18EmbedLiveToggleHide" : "p18EmbedLiveToggleShow")}
        </button>
        <a className="text-link" href={cfg.embedPath} target="_blank" rel="noopener noreferrer">
          {t("p5EmbedPreview")} <ArrowUpRight size={14} aria-hidden="true" />
        </a>
      </div>

      {showPreview && (
        <div className="embed-live-preview-box" style={{ marginTop: 14 }}>
          <iframe
            src={cfg.embedPath}
            title={`Ruvora @${handle}`}
            className="embed-live-iframe"
            style={{ height: cfg.heightPx, maxWidth: 460 }}
            loading="lazy"
          />
        </div>
      )}
    </section>
  );
}

// ============================================================================
// 3. Browser-Only WebCrypto Offline SHA-256 Receipt & Archive Verifier
// ============================================================================

async function webCryptoSha256Hex(bytes: Uint8Array): Promise<string> {
  const buf = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buf).set(bytes);
  const digest = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function OfflineSha256VerifierCard() {
  const { t } = useLocale();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [computedSha256, setComputedSha256] = useState<string | null>(null);
  const [expectedInput, setExpectedInput] = useState("");
  const [ed25519Result, setEd25519Result] = useState<{
    status: Ed25519VerifyStatus;
    keyId: string;
  } | null>(null);
  const [artifactMeta, setArtifactMeta] = useState<{
    kind: string;
    zeroSumVerified: boolean | null;
    reserveConservedVerified?: boolean | null;
    environmentLabel: string | null;
    summaryLabel: string | null;
  } | null>(null);

  async function handleFileSelect(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setEd25519Result(null);
    const rawBuffer = await file.arrayBuffer();
    const rawBytes = new Uint8Array(rawBuffer);

    const isLikelyJson = file.name.toLowerCase().endsWith(".json") || file.type.includes("json");
    if (isLikelyJson && rawBytes.byteLength <= 2_000_000) {
      const text = new TextDecoder("utf-8").decode(rawBytes);
      const inspected = inspectVerifiableJsonArtifact(text);
      if (inspected.canonicalTextToHash) {
        const canonicalBytes = new TextEncoder().encode(inspected.canonicalTextToHash);
        const hash = await webCryptoSha256Hex(canonicalBytes);
        setComputedSha256(hash);
        if (inspected.embeddedSha256) {
          setExpectedInput(inspected.embeddedSha256);
        }
        if (inspected.ed25519Signature) {
          const verified = await verifyEd25519SignatureWebCrypto(
            inspected.canonicalTextToHash,
            inspected.ed25519Signature,
          );
          setEd25519Result(verified);
        }
        setArtifactMeta({
          kind: inspected.kind,
          zeroSumVerified: inspected.zeroSumVerified,
          reserveConservedVerified: inspected.reserveConservedVerified ?? null,
          environmentLabel: inspected.environmentLabel,
          summaryLabel: inspected.summaryLabel,
        });
        return;
      }
    }

    const hash = await webCryptoSha256Hex(rawBytes);
    setComputedSha256(hash);
    setArtifactMeta({
      kind: "RAW_BYTES",
      zeroSumVerified: null,
      reserveConservedVerified: null,
      environmentLabel: null,
      summaryLabel: `${file.name} (${rawBytes.byteLength.toLocaleString()} bytes)`,
    });
  }

  function resetVerifier() {
    setFileName(null);
    setComputedSha256(null);
    setExpectedInput("");
    setEd25519Result(null);
    setArtifactMeta(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  const normalizedExpected = normalizeSha256Hex(expectedInput);
  const hasComparison = Boolean(computedSha256 && normalizedExpected);
  const isMatch = Boolean(hasComparison && computedSha256 === normalizedExpected);

  return (
    <section className="wrap" id="sha256-verifier" style={{ marginBottom: 28 }}>
      <div className="panel sha256-verifier-card" data-testid="offline-sha256-verifier">
        <div className="panel-header">
          <div>
            <Eyebrow>{t("p18VerifierEyebrow")}</Eyebrow>
            <h2>{t("p18VerifierTitle")}</h2>
            <p className="muted-copy">{t("p18VerifierSubtitle")}</p>
          </div>
          <FileCheck2 size={22} className="accent-icon" aria-hidden="true" />
        </div>

        <div className="verifier-controls-grid">
          <label className="field">
            <span>{t("p18VerifierFileLabel")}</span>
            <input
              ref={inputRef}
              type="file"
              accept=".json,.zip,.txt,.csv,.pdf,application/json,application/zip"
              onChange={(e) => void handleFileSelect(e)}
              data-testid="sha256-verifier-file-input"
            />
          </label>
          <label className="field">
            <span>{t("p18VerifierExpectedLabel")}</span>
            <input
              type="text"
              value={expectedInput}
              onChange={(e) => setExpectedInput(e.target.value)}
              placeholder={t("p18VerifierExpectedPlaceholder")}
              spellCheck={false}
              maxLength={80}
              className="mono-input"
              data-testid="sha256-verifier-expected-input"
            />
          </label>
        </div>

        {computedSha256 && (
          <div className="verifier-result-box" data-testid="sha256-verifier-result">
            <div className="verifier-digest-row">
              <span className="field-hint">{t("p18VerifierComputedLabel")}</span>
              <code className="verifier-hash-code" data-testid="sha256-computed-value">
                {computedSha256}
              </code>
            </div>

            <div className="button-row" style={{ marginTop: 10 }}>
              {fileName && <span className="tag">{artifactMeta?.summaryLabel || fileName}</span>}
              {artifactMeta?.environmentLabel === "DEVELOPMENT_SIMULATED" && (
                <span className="dev-banner compact">
                  <FlaskConical size={13} /> DEVELOPMENT / SIMULATED
                </span>
              )}
              {artifactMeta?.zeroSumVerified === true && (
                <span className="pill-tag report-status-active" data-testid="sha256-zerosum-ok">
                  <ShieldCheck size={13} /> {t("p18VerifierZeroSumOk")}
                </span>
              )}
              {artifactMeta?.reserveConservedVerified === true && (
                <span
                  className="pill-tag report-status-active"
                  data-testid="sha256-reserve-conserved-ok"
                >
                  <ShieldCheck size={13} /> {t("p19VerifierReserveConservedOk")}
                </span>
              )}
              {artifactMeta?.kind === "GDPR_EXPORT_V2" && (
                <span className="pill-tag report-status-active" data-testid="sha256-gdpr-v2-ok">
                  <ShieldCheck size={13} /> {t("p19VerifierGdprExportOk")}
                </span>
              )}
              {artifactMeta?.kind === "LEDGER_SOLVENCY_PROOF_V1" && (
                <span
                  className={`pill-tag ${artifactMeta.zeroSumVerified ? "report-status-active" : "report-status-revoked"}`}
                  data-testid="sha256-solvency-v1-ok"
                >
                  <ShieldCheck size={13} />{" "}
                  {t(
                    artifactMeta.zeroSumVerified
                      ? "p20SolvencyProofVerified"
                      : "p20SolvencyProofInvalid",
                  )}
                </span>
              )}
              {artifactMeta?.kind === "BALANCE_ATTESTATION_V1" && (
                <span
                  className="pill-tag report-status-active"
                  data-testid="sha256-balance-attestation-ok"
                >
                  <ShieldCheck size={13} /> {t("p21VerifierKindBalanceAttestation")}
                </span>
              )}
              {artifactMeta?.kind === "RECEIPTS_BUNDLE_V1" && (
                <span
                  className={`pill-tag ${artifactMeta.zeroSumVerified ? "report-status-active" : "report-status-revoked"}`}
                  data-testid="sha256-receipts-bundle-ok"
                >
                  <ShieldCheck size={13} /> {t("p21VerifierKindReceiptsBundle")}
                </span>
              )}
              {artifactMeta?.kind === "GOVERNANCE_CHANGELOG_V1" && (
                <span
                  className="pill-tag report-status-active"
                  data-testid="sha256-governance-changelog-ok"
                >
                  <ShieldCheck size={13} /> {t("p21VerifierKindGovernanceChangelog")}
                </span>
              )}
              {hasComparison && (
                <span
                  className={`pill-tag ${isMatch ? "report-status-active" : "report-status-revoked"}`}
                  data-testid="sha256-match-badge"
                >
                  {isMatch ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                  {t(isMatch ? "p18VerifierMatchValid" : "p18VerifierMatchInvalid")}
                </span>
              )}
              {ed25519Result && (
                <span
                  className={`pill-tag ${
                    ed25519Result.status === "VERIFIED"
                      ? "report-status-active"
                      : ed25519Result.status === "INVALID"
                        ? "report-status-revoked"
                        : ""
                  }`}
                  data-testid="ed25519-verify-badge"
                  data-status={ed25519Result.status}
                >
                  {ed25519Result.status === "VERIFIED" ? (
                    <CheckCircle2 size={14} />
                  ) : (
                    <XCircle size={14} />
                  )}
                  {t(
                    ed25519Result.status === "VERIFIED"
                      ? "p21Ed25519VerifiedBadge"
                      : ed25519Result.status === "INVALID"
                        ? "p21Ed25519InvalidBadge"
                        : "p21Ed25519UnsupportedBadge",
                  )}{" "}
                  · <span className="mono">{ed25519Result.keyId}</span>
                </span>
              )}
              <button
                type="button"
                className="button button-small button-secondary"
                onClick={resetVerifier}
              >
                <RotateCcw size={13} /> {t("p18VerifierClearBtn")}
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

// ============================================================================
// 4. Public 4-System Separation Pedagogical Explorer (/economy)
// ============================================================================

export function FourSystemsSeparationExplorerCard() {
  const { t, locale } = useLocale();
  const [activitiesCount, setActivitiesCount] = useState(25);
  const [enrolledInEvent, setEnrolledInEvent] = useState(true);

  const sim = useMemo(
    () =>
      simulateFourSystemsSeparation({
        validatedActivitiesCount: activitiesCount,
        unitCostMinor: 120n,
        creatorRuPerActivityMicros: 400_000n,
        userRuPerActivityMicros: 200_000n,
        xpPerActivity: 15,
        eventPointsPerActivity: 10,
        enrolledInActiveEvent: enrolledInEvent,
      }),
    [activitiesCount, enrolledInEvent],
  );

  return (
    <section className="wrap" style={{ marginBottom: 28 }}>
      <div className="panel" data-testid="economy-four-systems-simulator">
        <Eyebrow>{t("p18FourSysEyebrow")}</Eyebrow>
        <h2>{t("p18FourSysTitle")}</h2>
        <p className="muted-copy" style={{ marginBottom: 16 }}>
          {t("p18FourSysSubtitle")}
        </p>

        <div className="economy-sim-controls" style={{ marginBottom: 18 }}>
          <label className="field">
            <span>
              {t("p18FourSysActivitiesLabel")}: <strong>{sim.validatedActivitiesCount}</strong>
            </span>
            <input
              type="range"
              min={1}
              max={250}
              step={1}
              value={activitiesCount}
              onChange={(e) => setActivitiesCount(Number(e.target.value))}
              data-testid="four-sys-activities-range"
            />
          </label>
          <label className="checkbox-field" style={{ alignSelf: "end", paddingBottom: 8 }}>
            <input
              type="checkbox"
              checked={enrolledInEvent}
              onChange={(e) => setEnrolledInEvent(e.target.checked)}
              data-testid="four-sys-event-checkbox"
            />
            <span>{t("p18FourSysEventToggle")}</span>
          </label>
        </div>

        <div className="four-sys-sim-grid">
          <article className="stat-card system-money">
            <div className="stat-top">
              <span>{t("p17SystemBadgeMoney")}</span>
              <CircleDollarSign size={17} />
            </div>
            <strong>{minorMoney(sim.moneySystem.escrowBilledMinor.toString(), locale)}</strong>
            <small>{t("p18FourSysCardMoneyNote")}</small>
          </article>

          <article className="stat-card system-ru">
            <div className="stat-top">
              <span>{t("p17SystemBadgeRu")}</span>
              <Layers3 size={17} />
            </div>
            <strong>
              {ruNumber(sim.ruSystem.creatorRuMicros, locale)} {t("ruUnit")}
            </strong>
            <small>{t("p18FourSysCardRuNote")}</small>
          </article>

          <article className="stat-card system-xp">
            <div className="stat-top">
              <span>{t("p17SystemBadgeXp")}</span>
              <Zap size={17} />
            </div>
            <strong>
              +{sim.xpSystem.xpEarned.toLocaleString(locale)} XP · Lv.{sim.xpSystem.projectedLevel}
            </strong>
            <small>{t("p18FourSysCardXpNote")}</small>
          </article>

          <article className="stat-card system-event">
            <div className="stat-top">
              <span>{t("p17SystemBadgeEvent")}</span>
              <Trophy size={17} />
            </div>
            <strong>
              +{sim.eventSystem.eventPointsEarned.toLocaleString(locale)} {t("epUnit")}
            </strong>
            <small>{t("p18FourSysCardEventNote")}</small>
          </article>
        </div>

        <p className="field-hint" style={{ marginTop: 14 }}>
          {t("p18FourSysDisclaimer")}
        </p>
      </div>
    </section>
  );
}

// ============================================================================
// 5. Admin Economic Rules Visual Diff & Pre-Publish Safety Inspector
// ============================================================================

export function EconomicRulesDiffInspector({
  activeConfig,
  draftJson,
  onResetDraft,
}: {
  activeConfig: unknown;
  draftJson: string;
  onResetDraft: () => void;
}) {
  const { t } = useLocale();
  const check = useMemo(
    () => computeEconomicRulesDiff(activeConfig, draftJson),
    [activeConfig, draftJson],
  );

  return (
    <div className="rules-diff-inspector" data-testid="admin-rules-diff-inspector">
      <div className="rules-diff-head">
        <div>
          <strong>{t("p18RulesDiffTitle")}</strong>
          <p className="field-hint" style={{ margin: 0 }}>
            {check.diffs.length === 0
              ? t("p18RulesDiffNoChanges")
              : t("p18RulesDiffChangedCount").replace("{count}", String(check.diffs.length))}
          </p>
        </div>
        <div className="button-row">
          {check.canPublish ? (
            <span className="pill-tag report-status-active" data-testid="rules-safety-badge">
              <CheckCircle2 size={13} /> {t("p18RulesSafetyValid")}
            </span>
          ) : (
            <span className="pill-tag report-status-revoked" data-testid="rules-safety-badge">
              <AlertTriangle size={13} />
              {!check.validJson
                ? t("p18RulesSafetyInvalidJson")
                : check.errors.includes("CATEGORY_WEIGHTS_MUST_SUM_10000")
                  ? t("p18RulesSafetyWeightsError").replace(
                      "{sum}",
                      String(check.categoryWeightSumBps ?? 0),
                    )
                  : t("p18RulesSafetySchemaError")}
            </span>
          )}
          {check.diffs.length > 0 && (
            <button
              type="button"
              className="button button-small button-secondary"
              onClick={onResetDraft}
              data-testid="rules-reset-draft-btn"
            >
              <RotateCcw size={13} /> {t("p18RulesResetDraftBtn")}
            </button>
          )}
        </div>
      </div>

      {check.warnings.includes("POOL_PLUS_MARGIN_EXCEEDS_10000_GOVERNOR_WILL_CLAMP") && (
        <p className="field-hint" style={{ color: "var(--gold)", marginTop: 8 }}>
          {t("p18RulesSafetyGovernorWarn")}
        </p>
      )}

      {check.diffs.length > 0 && (
        <div className="table-scroll" style={{ marginTop: 10 }}>
          <table className="rules-diff-table" data-testid="rules-diff-table">
            <thead>
              <tr>
                <th>{t("p18RulesDiffColPath")}</th>
                <th>{t("p18RulesDiffColActive")}</th>
                <th>{t("p18RulesDiffColDraft")}</th>
              </tr>
            </thead>
            <tbody>
              {check.diffs.map((entry) => (
                <tr key={entry.path} className={`diff-row-${entry.kind}`}>
                  <td>
                    <code>{entry.path}</code>
                  </td>
                  <td className="diff-cell-before">
                    <code>{entry.before}</code>
                  </td>
                  <td className="diff-cell-after">
                    <code>{entry.after}</code>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
