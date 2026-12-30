"use client";

import { useEffect, useState } from "react";
import {
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  FileCheck2,
  FileLock2,
  Fingerprint,
  FlaskConical,
  Link2,
  ShieldCheck,
  Trash2,
  XCircle,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useLocale } from "@/i18n/provider";
import { errorMessage } from "@/i18n/errors";
import {
  ADMIN_POLICY_DRY_RUN_KINDS,
  DOCUMENT_ANCHOR_CATEGORIES,
  sha256BytesWebCrypto,
  type AdminPolicyDryRunKind,
  type AdminPolicyDryRunResult,
  type DocumentAnchorCategory,
  type DocumentAnchorView,
  type EventPreflightResult,
} from "@/lib/pass26";
import { HelpTip } from "./pass24-clarity-chrome";
import { SignalGlyph } from "./pass26-calm-ux";
import { maskSensitiveText } from "@/lib/pass27";
import { usePrivacyEye } from "./pass17-visual-ux";

// ============================================================================
// #3 Ed25519 SHA-256 Key Pinning Fingerprint Bar (#pubkey-fp-copy)
// ============================================================================

export function KeyPinningFingerprintBar({
  fingerprintSha256,
  keyId,
}: {
  fingerprintSha256?: string | null;
  keyId?: string | null;
}) {
  const { t } = useLocale();
  const [fp, setFp] = useState<string>(fingerprintSha256 ?? "");
  const [resolvedKeyId, setResolvedKeyId] = useState<string>(keyId ?? "");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (fingerprintSha256) return;
    let active = true;
    void fetch("/.well-known/ruvora-signing-key.json", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((doc: { publicKeyFingerprintSha256?: string; keyId?: string } | null) => {
        if (!active || !doc) return;
        if (doc.publicKeyFingerprintSha256) setFp(doc.publicKeyFingerprintSha256);
        if (doc.keyId) setResolvedKeyId(doc.keyId);
      })
      .catch(() => {
        // offline fallback
      });
    return () => {
      active = false;
    };
  }, [fingerprintSha256]);

  const effectiveFp = fingerprintSha256 || fp;
  const effectiveKeyId = keyId || resolvedKeyId;
  if (!effectiveFp) return null;

  async function copyFp() {
    try {
      await navigator.clipboard.writeText(effectiveFp);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard denial
    }
  }

  return (
    <div className="p26-key-pin-bar" data-testid="pubkey-fingerprint-bar">
      <div style={{ minWidth: 0, flex: "1 1 240px" }}>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: "0.4rem",
            fontSize: "0.78rem",
            marginBottom: "0.2rem",
          }}
        >
          <Fingerprint size={14} aria-hidden="true" />
          <strong>{t("p26KeyPinLabel")}</strong>
          {effectiveKeyId && (
            <span className="badge" style={{ whiteSpace: "nowrap" }}>
              {effectiveKeyId}
            </span>
          )}
          <HelpTip textKey="p26KeyPinTip" align="left" />
        </div>
        <code className="p26-mono-fp" data-testid="pubkey-fingerprint-value">
          {effectiveFp}
        </code>
      </div>
      <button
        id="pubkey-fp-copy"
        type="button"
        className="button button-secondary button-small"
        onClick={() => void copyFp()}
        data-testid="pubkey-fp-copy"
      >
        {copied ? <ClipboardCheck size={14} /> : <Copy size={14} />}
        <span>{copied ? t("p26KeyPinCopied") : t("p26KeyPinCopy")}</span>
      </button>
    </div>
  );
}

// ============================================================================
// #6 Zero-Upload Document Anchor Card (100% Browser WebCrypto SHA-256)
// ============================================================================

export function ZeroUploadDocumentAnchorCard({
  initialAnchors,
}: {
  initialAnchors?: DocumentAnchorView[];
} = {}) {
  const { locale, t } = useLocale();
  const [anchors, setAnchors] = useState<DocumentAnchorView[]>(initialAnchors ?? []);
  const [label, setLabel] = useState("");
  const [category, setCategory] = useState<DocumentAnchorCategory>("CONTRACT");
  const [note, setNote] = useState("");
  const [fileName, setFileName] = useState("");
  const [fileSizeBytes, setFileSizeBytes] = useState<number>(0);
  const [sha256Hex, setSha256Hex] = useState("");
  const [hashing, setHashing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    if (initialAnchors !== undefined) return;
    let active = true;
    void api<{ items: DocumentAnchorView[] }>("/security/document-anchors")
      .then((res) => {
        if (active) setAnchors(res.items);
      })
      .catch(() => {
        // ignore initial load error
      });
    return () => {
      active = false;
    };
  }, [initialAnchors]);

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setHashing(true);
    setNotice(null);
    try {
      const buf = await file.arrayBuffer();
      const digest = await sha256BytesWebCrypto(new Uint8Array(buf));
      setFileName(file.name);
      setFileSizeBytes(file.size);
      setSha256Hex(digest);
      if (!label.trim()) {
        setLabel(file.name.replace(/\.[^.]+$/, "").slice(0, 80) || file.name.slice(0, 80));
      }
    } catch {
      setNotice({ kind: "err", text: errorMessage("INTERNAL_ERROR", locale) });
    } finally {
      setHashing(false);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!sha256Hex || !fileName) return;
    setBusy(true);
    setNotice(null);
    try {
      const created = await api<DocumentAnchorView>("/security/document-anchors", {
        label: label.trim() || fileName,
        category,
        fileName,
        fileSizeBytes,
        sha256Hex,
        note: note.trim(),
      });
      setAnchors((prev) => [created, ...prev]);
      setLabel("");
      setNote("");
      setFileName("");
      setFileSizeBytes(0);
      setSha256Hex("");
      setNotice({ kind: "ok", text: t("p26AnchorCreatedMsg") });
    } catch (err) {
      setNotice({
        kind: "err",
        text:
          err instanceof ApiError
            ? errorMessage(err.code, locale)
            : errorMessage("INTERNAL_ERROR", locale),
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(id: string) {
    setBusy(true);
    setNotice(null);
    try {
      await api(`/security/document-anchors/${encodeURIComponent(id)}`, undefined, "DELETE");
      setAnchors((prev) => prev.filter((a) => a.id !== id));
      setNotice({ kind: "ok", text: t("p26AnchorDeletedMsg") });
    } catch (err) {
      setNotice({
        kind: "err",
        text:
          err instanceof ApiError
            ? errorMessage(err.code, locale)
            : errorMessage("INTERNAL_ERROR", locale),
      });
    } finally {
      setBusy(false);
    }
  }

  const categoryLabel = (cat: DocumentAnchorCategory) => {
    switch (cat) {
      case "CONTRACT":
        return t("p26AnchorCatContract");
      case "BRIEF":
        return t("p26AnchorCatBrief");
      case "DELIVERABLE":
        return t("p26AnchorCatDeliverable");
      case "EVIDENCE":
        return t("p26AnchorCatEvidence");
      case "RECEIPT":
        return t("p26AnchorCatReceipt");
    }
  };

  return (
    <section id="document-anchor-card" className="p25-card" data-testid="document-anchor-card">
      <div className="p25-card-head">
        <h3>
          <FileLock2 size={16} aria-hidden="true" />
          <span>{t("p26AnchorTitle")}</span>
          <HelpTip textKey="p26AnchorTip" align="left" />
        </h3>
        <SignalGlyph severity="ok" label={`${anchors.length}/50`} />
      </div>

      {notice && (
        <p
          role="status"
          className={notice.kind === "err" ? "p25-check-fail" : "p25-check-ok"}
          style={{ fontSize: "0.84rem", marginBottom: "0.55rem" }}
        >
          {notice.text}
        </p>
      )}

      <form onSubmit={handleCreate} className="p25-form-grid">
        <div className="p26-dropzone-local">
          <label htmlFor="p26-anchor-file-input" className="field-hint">
            {t("p26AnchorDropLabel")}
          </label>
          <input
            id="p26-anchor-file-input"
            type="file"
            onChange={(e) => void handleFileSelect(e)}
            data-testid="anchor-local-file-input"
          />
          {hashing && <span className="field-hint">WebCrypto SHA-256…</span>}
          {sha256Hex && (
            <code className="p26-mono-fp" data-testid="anchor-computed-sha256">
              {fileName} ({fileSizeBytes} B) · {sha256Hex}
            </code>
          )}
        </div>

        <input
          type="text"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder={t("p26AnchorLabelPlaceholder")}
          maxLength={120}
          required
          data-testid="anchor-label-input"
        />

        <label>
          <span className="field-hint">{t("p26AnchorCategoryLabel")}</span>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as DocumentAnchorCategory)}
            data-testid="anchor-category-select"
          >
            {DOCUMENT_ANCHOR_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {categoryLabel(cat)}
              </option>
            ))}
          </select>
        </label>

        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={t("p26AnchorNotePlaceholder")}
          maxLength={240}
          data-testid="anchor-note-input"
        />

        <div className="p25-inline-actions" style={{ marginTop: 0 }}>
          <button
            type="submit"
            className="button button-primary button-small"
            disabled={busy || hashing || !sha256Hex}
            data-testid="anchor-submit-btn"
          >
            {t("p26AnchorCreateBtn")}
          </button>
        </div>
      </form>

      {anchors.length === 0 ? (
        <p className="field-hint" style={{ marginTop: "0.65rem" }}>
          {t("p26AnchorEmpty")}
        </p>
      ) : (
        <ul className="p25-check-list" data-testid="document-anchors-list">
          {anchors.slice(0, 8).map((a) => (
            <li key={a.id} className="p25-check-row">
              <div style={{ minWidth: 0 }}>
                <strong>{a.label}</strong>{" "}
                <span className="badge">{categoryLabel(a.category)}</span>
                <div className="p26-mono-fp" style={{ fontSize: "0.72rem" }}>
                  {a.fileName} · {a.sha256Hex.slice(0, 24)}…
                </div>
              </div>
              <div className="p25-inline-actions" style={{ marginTop: 0 }}>
                <a
                  href={`/api/security/document-anchors/${encodeURIComponent(a.id)}/certificate.json?download=1`}
                  className="button button-secondary button-small"
                  download
                  data-testid={`anchor-cert-${a.id}`}
                >
                  <Download size={13} aria-hidden="true" />
                  <span>{t("p26AnchorCertBtn")}</span>
                </a>
                <button
                  type="button"
                  className="button button-secondary button-small"
                  disabled={busy}
                  onClick={() => void handleDelete(a.id)}
                  data-testid={`anchor-del-${a.id}`}
                >
                  <Trash2 size={13} aria-hidden="true" />
                  <span>{t("p26AnchorDeleteBtn")}</span>
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ============================================================================
// #4 Signed Audit Chain Proof + #5 Read-Only Policy Dry-Run (/admin?tab=audit)
// ============================================================================

export function AdminAuditChainAndDryRunPanel() {
  const { locale, t } = useLocale();
  const [policyKind, setPolicyKind] = useState<AdminPolicyDryRunKind>("BLOCK_DOMAIN");
  const [domain, setDomain] = useState("phishing-probe.example");
  const [cap, setCap] = useState(3);
  const [result, setResult] = useState<AdminPolicyDryRunResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleDryRun(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const payload =
        policyKind === "BLOCK_DOMAIN"
          ? { policyKind, domain: domain.trim() }
          : policyKind === "WITHDRAWAL_STRUCTURING"
            ? { policyKind, structuringMaxPerHour: cap, windowMinutes: 60 }
            : { policyKind };
      const res = await api<AdminPolicyDryRunResult>("/admin/security/policy-dry-run", payload);
      setResult(res);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? errorMessage(err.code, locale)
          : errorMessage("INTERNAL_ERROR", locale),
      );
    } finally {
      setBusy(false);
    }
  }

  const kindLabel = (k: AdminPolicyDryRunKind) => {
    switch (k) {
      case "BLOCK_DOMAIN":
        return t("p26PolicyKindBlockDomain");
      case "WITHDRAWAL_STRUCTURING":
        return t("p26PolicyKindStructuring");
      case "MEMBER_IP_ENFORCEMENT":
        return t("p26PolicyKindMemberIp");
      case "CIRCUIT_BREAKER_TRIP":
        return t("p26PolicyKindBreaker");
    }
  };

  const impactLabel = (level: AdminPolicyDryRunResult["impactLevel"]) => {
    switch (level) {
      case "HIGH":
        return t("p26PolicyDryRunImpactHigh");
      case "MEDIUM":
        return t("p26PolicyDryRunImpactMedium");
      case "LOW":
        return t("p26PolicyDryRunImpactLow");
    }
  };

  const findingLabel = (code: string) => {
    switch (code) {
      case "MATCHING_ACTIVE_OR_PENDING_CAMPAIGNS":
        return t("p26DryRunFindingCampaigns");
      case "MATCHING_CREATOR_PROFILES":
        return t("p26DryRunFindingProfiles");
      case "ALREADY_IN_BLOCKLIST":
        return t("p26DryRunFindingBlocklist");
      case "ACCOUNTS_EXCEEDING_CAP_IN_WINDOW":
        return t("p26DryRunFindingExceedingCap");
      case "RECENT_PAYOUT_REQUESTS_IN_WINDOW":
        return t("p26DryRunFindingRecentPayouts");
      case "ACTIVE_SESSIONS_TOTAL":
        return t("p26DryRunFindingActiveSessions");
      case "ACCOUNTS_WITH_MEMBER_CIDR":
        return t("p26DryRunFindingMemberCidr");
      case "CONCURRENT_IP_JUMPS_24H":
        return t("p26DryRunFindingIpJumps24h");
      case "OPEN_PAYOUT_REQUESTS_PAUSED":
        return t("p26DryRunFindingOpenPayouts");
      case "VERIFIED_ACCOUNTS_AFFECTED":
        return t("p26DryRunFindingVerifiedAccounts");
      case "CIRCUIT_BREAKER_ALREADY_ACTIVE":
        return t("p26DryRunFindingBreakerActive");
      default:
        return code;
    }
  };

  return (
    <div className="p25-grid-2" style={{ marginTop: "1rem" }}>
      <section
        id="admin-audit-chain-proof-card"
        className="p25-card"
        data-testid="admin-audit-chain-proof-card"
      >
        <div className="p25-card-head">
          <h3>
            <Link2 size={16} aria-hidden="true" />
            <span>{t("p26AuditChainTitle")}</span>
            <HelpTip textKey="p26AuditChainTip" align="left" />
          </h3>
          <SignalGlyph severity="ok" label="Ed25519" />
        </div>
        <div className="p25-inline-actions" style={{ marginTop: 0 }}>
          <a
            href="/api/admin/audit/chain-proof.json?download=1"
            className="button button-secondary button-small"
            download
            data-testid="admin-audit-chain-download-btn"
          >
            <Download size={14} aria-hidden="true" />
            <span>{t("p26AuditChainDownload")}</span>
          </a>
        </div>
        <KeyPinningFingerprintBar />
      </section>

      <section
        id="admin-policy-dry-run-card"
        className="p25-card"
        data-testid="admin-policy-dry-run-card"
      >
        <div className="p25-card-head">
          <h3>
            <FlaskConical size={16} aria-hidden="true" />
            <span>{t("p26PolicyDryRunTitle")}</span>
            <HelpTip textKey="p26PolicyDryRunTip" align="right" />
          </h3>
          <SignalGlyph severity="info" label={t("p26PolicyDryRunZeroWrites")} />
        </div>

        <form onSubmit={handleDryRun} className="p25-form-grid">
          <label>
            <span className="field-hint">{t("p26PolicyDryRunKindLabel")}</span>
            <select
              value={policyKind}
              onChange={(e) => setPolicyKind(e.target.value as AdminPolicyDryRunKind)}
              data-testid="admin-dry-run-kind-select"
            >
              {ADMIN_POLICY_DRY_RUN_KINDS.map((k) => (
                <option key={k} value={k}>
                  {kindLabel(k)}
                </option>
              ))}
            </select>
          </label>

          {policyKind === "BLOCK_DOMAIN" && (
            <input
              type="text"
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              placeholder={t("p26PolicyDryRunDomainPlaceholder")}
              required
              data-testid="admin-dry-run-domain-input"
            />
          )}

          {policyKind === "WITHDRAWAL_STRUCTURING" && (
            <label>
              <span className="field-hint">{t("p26PolicyDryRunCapLabel")}</span>
              <input
                type="number"
                min={1}
                max={20}
                value={cap}
                onChange={(e) => setCap(Number(e.target.value))}
                data-testid="admin-dry-run-cap-input"
              />
            </label>
          )}

          <div className="p25-inline-actions" style={{ marginTop: 0 }}>
            <button
              type="submit"
              className="button button-secondary button-small"
              disabled={busy}
              data-testid="admin-dry-run-submit-btn"
            >
              {t("p26PolicyDryRunRunBtn")}
            </button>
            {result && (
              <SignalGlyph
                severity={
                  result.impactLevel === "HIGH"
                    ? "blocked"
                    : result.impactLevel === "MEDIUM"
                      ? "warn"
                      : "ok"
                }
                label={`${t("p26PolicyDryRunImpact")}: ${impactLabel(result.impactLevel)}`}
                testId="admin-dry-run-impact-badge"
              />
            )}
          </div>
        </form>

        {error && (
          <p
            role="alert"
            className="p25-check-fail"
            style={{ fontSize: "0.82rem", marginTop: "0.5rem" }}
          >
            {error}
          </p>
        )}

        {result && (
          <ul className="p25-check-list" data-testid="admin-dry-run-findings">
            {result.findings.map((f) => (
              <li key={f.code} className="p25-check-row">
                <span>{findingLabel(f.code)}</span>
                <SignalGlyph severity={f.severity} label={String(f.count)} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

// ============================================================================
// #9 Agency Workspace Executive Multi-Campaign Digest (/app/advertiser?tab=ops)
// ============================================================================

export function WorkspaceExecutiveDigestCard({ workspaceId }: { workspaceId?: string | null }) {
  const { t } = useLocale();
  const wsParam = encodeURIComponent(workspaceId || "self");

  return (
    <section
      id="workspace-executive-digest-card"
      className="p25-card"
      data-testid="workspace-executive-digest-card"
    >
      <div className="p25-card-head">
        <h3>
          <FileCheck2 size={16} aria-hidden="true" />
          <span>{t("p26DigestTitle")}</span>
          <HelpTip textKey="p26DigestTip" align="left" />
        </h3>
        <SignalGlyph severity="ok" label="0 PII" />
      </div>
      <div className="p25-inline-actions" style={{ marginTop: 0 }}>
        <a
          href={`/api/workspaces/${wsParam}/executive-digest.pdf`}
          className="button button-primary button-small"
          download
          data-testid="workspace-executive-digest-pdf-btn"
        >
          <Download size={14} aria-hidden="true" />
          <span>{t("p26DigestPdfBtn")}</span>
        </a>
        <a
          href={`/api/workspaces/${wsParam}/executive-digest.csv`}
          className="button button-secondary button-small"
          download
          data-testid="workspace-executive-digest-csv-btn"
        >
          <Download size={14} aria-hidden="true" />
          <span>{t("p26DigestCsvBtn")}</span>
        </a>
      </div>
    </section>
  );
}

// ============================================================================
// #10 Sponsored Event Pre-Flight & Integrity Readiness (/app/event-studio)
// ============================================================================

export function EventPreflightReadinessCard({
  title,
  summary,
  rulesText,
  startAt,
  endAt,
  reserveMinor,
  tiersBps,
}: {
  title: string;
  summary: string;
  rulesText: string;
  startAt: string;
  endAt: string;
  reserveMinor: string;
  tiersBps: number[];
}) {
  const { locale, t } = useLocale();
  const [result, setResult] = useState<EventPreflightResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function runPreflight() {
    setBusy(true);
    setError(null);
    try {
      const res = await api<EventPreflightResult>("/events/preflight", {
        title,
        summary,
        rulesText,
        startAt,
        endAt,
        reserveMinor,
        tiersBps,
      });
      setResult(res);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? errorMessage(err.code, locale)
          : errorMessage("INTERNAL_ERROR", locale),
      );
    } finally {
      setBusy(false);
    }
  }

  const checkLabel = (id: EventPreflightResult["checks"][number]["id"]) => {
    switch (id) {
      case "datesCoherent":
        return t("p26EventCheckDates");
      case "tiersSum10000Bps":
        return t("p26EventCheckTiers");
      case "escrowCovered":
        return t("p26EventCheckEscrow");
      case "urlsSafeAndNotBlocked":
        return t("p26EventCheckUrl");
      case "twoMfaApproversAvailable":
        return t("p26EventCheckApprovers");
      case "rulesAndTitleComplete":
        return t("p26EventCheckRules");
    }
  };

  return (
    <section
      id="event-preflight-readiness-card"
      className="p25-card"
      style={{ marginTop: "0.9rem" }}
      data-testid="event-preflight-readiness-card"
    >
      <div className="p25-card-head">
        <h3>
          <ShieldCheck size={16} aria-hidden="true" />
          <span>{t("p26EventPreflightTitle")}</span>
          <HelpTip textKey="p26EventPreflightTip" align="left" />
        </h3>
        {result && (
          <span className="p26-preflight-score" data-testid="event-preflight-score">
            <span>{result.score}/100</span>
            <SignalGlyph
              severity={
                result.grade === "READY" ? "ok" : result.grade === "ATTENTION" ? "warn" : "blocked"
              }
              label={
                result.grade === "READY"
                  ? t("p26EventPreflightGradeReady")
                  : result.grade === "ATTENTION"
                    ? t("p26EventPreflightGradeAttention")
                    : t("p26EventPreflightGradeBlocked")
              }
            />
          </span>
        )}
      </div>

      <div className="p25-inline-actions" style={{ marginTop: 0 }}>
        <button
          type="button"
          className="button button-secondary button-small"
          disabled={busy}
          onClick={() => void runPreflight()}
          data-testid="event-preflight-run-btn"
        >
          {t("p26EventPreflightRunBtn")}
        </button>
      </div>

      {error && (
        <p
          role="alert"
          className="p25-check-fail"
          style={{ fontSize: "0.82rem", marginTop: "0.5rem" }}
        >
          {error}
        </p>
      )}

      {result && (
        <ul className="p25-check-list" data-testid="event-preflight-checks">
          {result.checks.map((c) => (
            <li key={c.id} className="p25-check-row">
              <span>{checkLabel(c.id)}</span>
              <span className={c.passed ? "p25-check-ok" : "p25-check-fail"}>
                {c.passed ? <CheckCircle2 size={15} /> : <XCircle size={15} />}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ============================================================================
// #8 Saved Offer Private Note Inline Editor (/app/opportunities)
// ============================================================================

export function SavedOfferPrivateNoteEditor({
  campaignId,
  initialNote,
  onSaved,
}: {
  campaignId: string;
  initialNote: string;
  onSaved?: (nextNote: string) => void;
}) {
  const { locale, t } = useLocale();
  const privacyHidden = usePrivacyEye();
  const [value, setValue] = useState(initialNote);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  async function saveNote() {
    setBusy(true);
    setStatus(null);
    try {
      const res = await api<{ privateNote: string }>(
        `/saved-campaigns/${encodeURIComponent(campaignId)}/note`,
        { privateNote: value.trim() },
        "PATCH",
      );
      setValue(res.privateNote);
      onSaved?.(res.privateNote);
      setStatus(t("p26SavedNoteSavedMsg"));
    } catch (err) {
      setStatus(
        err instanceof ApiError
          ? errorMessage(err.code, locale)
          : errorMessage("INTERNAL_ERROR", locale),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="p26-saved-note-row" data-testid={`saved-note-editor-${campaignId}`}>
      {privacyHidden && value.trim().length > 0 ? (
        <span className="field-hint" data-testid={`saved-note-masked-${campaignId}`}>
          {maskSensitiveText(value, true, "note")}
        </span>
      ) : (
        <input
          type="text"
          maxLength={300}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={t("p26SavedNotePlaceholder")}
          data-testid={`saved-note-input-${campaignId}`}
        />
      )}
      <button
        type="button"
        className="button button-secondary button-small"
        disabled={busy || privacyHidden}
        onClick={() => void saveNote()}
        data-testid={`saved-note-save-${campaignId}`}
      >
        {t("p26SavedNoteSaveBtn")}
      </button>
      {status && (
        <span role="status" className="field-hint" style={{ fontSize: "0.78rem" }}>
          {status}
        </span>
      )}
    </div>
  );
}
