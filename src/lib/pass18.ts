import { z } from "zod";
import { hasLegalDisclosure } from "./pass16";
import { computeXpLevelProgress } from "./pass17";
import { slugifyCollectionTitle } from "./collections";
import { extractEd25519Signature, type Ed25519SignatureBlock } from "./pass21";

// ============================================================================
// 1. Creator Partnership Availability Status (Zero-PII Public Editorial Badge)
// ============================================================================

export const PARTNERSHIP_AVAILABILITY_STATUSES = ["OPEN", "LIMITED", "BOOKED"] as const;
export type PartnershipAvailabilityStatus = (typeof PARTNERSHIP_AVAILABILITY_STATUSES)[number];

export interface PartnershipAvailability {
  status: PartnershipAvailabilityStatus;
  nextAvailableMonth: string | null;
  note: string;
}

const EMAIL_PII_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;

export const partnershipAvailabilitySchema = z
  .object({
    status: z.enum(PARTNERSHIP_AVAILABILITY_STATUSES).default("OPEN"),
    nextAvailableMonth: z
      .union([z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), z.literal(""), z.null()])
      .optional()
      .transform((v) => (v && v.length === 7 ? v : null)),
    note: z
      .string()
      .trim()
      .max(80)
      .optional()
      .default("")
      .refine(
        (val) => !EMAIL_PII_PATTERN.test(val),
        "Do not place private email addresses in public availability notes.",
      ),
  })
  .strict();

export function normalizePartnershipAvailability(raw: unknown): PartnershipAvailability {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { status: "OPEN", nextAvailableMonth: null, note: "" };
  }
  const parsed = partnershipAvailabilitySchema.safeParse(raw);
  if (!parsed.success) {
    return { status: "OPEN", nextAvailableMonth: null, note: "" };
  }
  return {
    status: parsed.data.status,
    nextAvailableMonth: parsed.data.nextAvailableMonth ?? null,
    note: parsed.data.note ?? "",
  };
}

// ============================================================================
// 2. Visual /embed/[handle] Widget Configurator Snippet Builder
// ============================================================================

export const EMBED_WIDGET_THEMES = ["obsidian", "champagne", "light"] as const;
export type EmbedWidgetTheme = (typeof EMBED_WIDGET_THEMES)[number];

export interface ProfileEmbedConfigInput {
  origin: string;
  handle: string;
  theme: EmbedWidgetTheme;
  maxOffers: number;
  showPacks: boolean;
  autoHeight: boolean;
}

export interface ProfileEmbedConfigOutput {
  embedPath: string;
  embedUrl: string;
  heightPx: number;
  iframeSnippet: string;
}

export function buildProfileEmbedConfig(input: ProfileEmbedConfigInput): ProfileEmbedConfigOutput {
  const cleanHandle = input.handle
    .trim()
    .replace(/^@/, "")
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "");
  const safeOffers = Math.max(0, Math.min(3, Math.trunc(input.maxOffers)));
  const theme: EmbedWidgetTheme = EMBED_WIDGET_THEMES.includes(input.theme)
    ? input.theme
    : "obsidian";
  const params = new URLSearchParams();
  if (theme !== "obsidian") params.set("theme", theme);
  params.set("limit", String(safeOffers));
  if (input.showPacks) params.set("packs", "1");

  const qs = params.toString();
  const embedPath = `/embed/${encodeURIComponent(cleanHandle)}${qs ? `?${qs}` : ""}`;
  const cleanOrigin = input.origin.replace(/\/+$/, "");
  const embedUrl = cleanOrigin ? `${cleanOrigin}${embedPath}` : embedPath;

  const baseHeight = 225;
  const offersHeight = safeOffers * 46;
  const packsHeight = input.showPacks ? 54 : 0;
  const heightPx = input.autoHeight ? baseHeight + offersHeight + packsHeight : 280;

  const safeTitle = `Ruvora @${cleanHandle}`.replace(/"/g, "");
  const iframeSnippet = `<iframe src="${embedUrl}" width="100%" height="${heightPx}" style="max-width:460px;border:0;border-radius:18px;overflow:hidden" loading="lazy" title="${safeTitle}"></iframe>`;

  return { embedPath, embedUrl, heightPx, iframeSnippet };
}

// ============================================================================
// 3. Verifiable Zero-Sum Ledger Receipt & Offline WebCrypto SHA-256 Verifier
// ============================================================================

export interface CanonicalLedgerReceiptPayload {
  schema: "ruvora.ledger_receipt.v1";
  environment: "DEVELOPMENT_SIMULATED" | "PRODUCTION";
  simulatedNotice: string | null;
  transactionId: string;
  kind: string;
  description: string;
  reference: string | null;
  currency: "EUR";
  createdAt: string;
  entriesCount: number;
  totalDebitMinor: string;
  totalCreditMinor: string;
  netSumMinor: "0";
  balanced: true;
  actorEntry: {
    entryId: string;
    accountKind: string;
    signedAmountMinor: string;
  };
  entriesSummary: {
    index: number;
    accountKind: string;
    signedAmountMinor: string;
  }[];
}

export interface SignedLedgerReceiptEnvelope {
  payload: CanonicalLedgerReceiptPayload;
  canonicalPayloadSha256: string;
  signature?: Ed25519SignatureBlock;
  rawFileNotice: string;
}

/**
 * Deterministic recursive key-sorted JSON stringifier so both Node crypto and
 * browser WebCrypto compute the exact same SHA-256 digest over a structured payload.
 */
export function canonicalizeJson(value: unknown): string {
  if (value === null || value === undefined) return "null";
  if (typeof value === "bigint") return JSON.stringify(value.toString());
  if (typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalizeJson(item)).join(",")}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalizeJson(obj[k])}`).join(",")}}`;
}

export function normalizeSha256Hex(raw: string): string | null {
  const cleaned = raw.trim().toLowerCase();
  return /^[a-f0-9]{64}$/.test(cleaned) ? cleaned : null;
}

export interface ParsedVerifiableArtifact {
  kind:
    | "LEDGER_RECEIPT_V1"
    | "LEDGER_SOLVENCY_PROOF_V1"
    | "LEDGER_MERKLE_CHECKPOINT_V1"
    | "LEDGER_MERKLE_PROOF_V1"
    | "POL_MERKLE_SUM_V1"
    | "CREATOR_PERFORMANCE_ATTESTATION_V1"
    | "MEMBER_AUDIT_PACK_V1"
    | "TRANSPARENCY_BUNDLE_V1"
    | "BACKUP_ATTESTATION_V1"
    | "USER_DOSSIER_360_V1"
    | "AUDIT_CHAIN_PROOF_V1"
    | "DOCUMENT_ANCHOR_V1"
    | "WEEKLY_BRIEF_V1"
    | "COMMERCE_RECEIPT_V1"
    | "PARTNERSHIP_AGREEMENT_V1"
    | "REVENUE_PNL_REPORT_V1"
    | "DEAL_ESCROW_SETTLEMENT_V1"
    | "UGC_USAGE_LICENSE_V1"
    | "ANNUAL_TAX_SUMMARY_V1"
    | "VIEW_KEY_PORTFOLIO_V1"
    | "BALANCE_ATTESTATION_V1"
    | "RECEIPTS_BUNDLE_V1"
    | "GOVERNANCE_CHANGELOG_V1"
    | "CAMPAIGN_KIT_MANIFEST_V1"
    | "EVENT_SETTLEMENT_PROOF_V1"
    | "EVENT_KIT_MANIFEST_V1"
    | "GDPR_EXPORT_V2"
    | "RAW_BYTES";
  canonicalTextToHash: string | null;
  embeddedSha256: string | null;
  ed25519Signature?: Ed25519SignatureBlock | null;
  merkleProof?: {
    leafIndex: number;
    leafCanonical: string;
    expectedLeafHash?: string;
    rootHash: string;
    steps: { position: "left" | "right"; hash: string }[];
  } | null;
  merkleSumProof?: {
    accountCommitment: string;
    leafBalanceMinor: string;
    expectedLeafHash?: string;
    rootHash: string;
    totalLiabilitiesMinor: string;
    includedAccountsCount: number;
    steps: { position: "left" | "right"; siblingHash: string; siblingSumMinor: string }[];
  } | null;
  auditChainProof?: {
    genesisHash: string;
    entryCount: number;
    chainHeadHash: string;
    entries: {
      sequence: number;
      createdAt: string;
      action: string;
      actorPseudonym: string;
      targetRef: string;
      previousHash: string;
      entryHash: string;
    }[];
  } | null;
  documentAnchor?: {
    anchorId: string;
    label: string;
    category: string;
    fileName: string;
    fileSizeBytes: string;
    documentSha256: string;
    anchoredAt: string;
  } | null;
  zeroSumVerified: boolean | null;
  reserveConservedVerified?: boolean | null;
  environmentLabel: string | null;
  summaryLabel: string | null;
}

/**
 * Inspects an uploaded/pasted JSON receipt, solvency proof, balance attestation, receipts bundle,
 * governance changelog, settlement proof, GDPR export, or kit manifest so the browser WebCrypto
 * verifier can validate SHA-256, Ed25519 detached signature AND accounting invariants offline.
 */
export function inspectVerifiableJsonArtifact(rawText: string): ParsedVerifiableArtifact {
  try {
    const parsed = JSON.parse(rawText) as Record<string, unknown>;
    const ed25519Signature = extractEd25519Signature(parsed);

    if (
      parsed &&
      typeof parsed === "object" &&
      parsed.payload &&
      typeof parsed.payload === "object" &&
      (parsed.payload as Record<string, unknown>).schema === "ruvora.ledger_receipt.v1"
    ) {
      const payload = parsed.payload as CanonicalLedgerReceiptPayload;
      const embedded =
        typeof parsed.canonicalPayloadSha256 === "string"
          ? normalizeSha256Hex(parsed.canonicalPayloadSha256)
          : null;
      let sum = 0n;
      let validEntries =
        Array.isArray(payload.entriesSummary) && payload.entriesSummary.length >= 2;
      if (validEntries) {
        for (const item of payload.entriesSummary) {
          try {
            sum += BigInt(item.signedAmountMinor);
          } catch {
            validEntries = false;
          }
        }
      }
      return {
        kind: "LEDGER_RECEIPT_V1",
        canonicalTextToHash: canonicalizeJson(payload),
        embeddedSha256: embedded,
        ed25519Signature,
        zeroSumVerified: validEntries && sum === 0n && payload.netSumMinor === "0",
        environmentLabel: payload.environment ?? null,
        summaryLabel: `${payload.kind} · ${payload.transactionId}`,
      };
    }

    if (
      parsed &&
      typeof parsed === "object" &&
      parsed.payload &&
      typeof parsed.payload === "object" &&
      (parsed.payload as Record<string, unknown>).schema === "ruvora.ledger_solvency_proof.v1"
    ) {
      const payload = parsed.payload as Record<string, unknown>;
      const embedded =
        typeof parsed.canonicalPayloadSha256 === "string"
          ? normalizeSha256Hex(parsed.canonicalPayloadSha256)
          : null;
      let sum = 0n;
      let validClasses = false;
      try {
        const classes = Array.isArray(payload.accountClasses)
          ? (payload.accountClasses as { netMinor?: string }[])
          : [];
        validClasses = true;
        for (const cls of classes) {
          sum += BigInt(String(cls.netMinor ?? "0"));
        }
      } catch {
        validClasses = false;
      }
      const zeroSumOk =
        validClasses &&
        sum === 0n &&
        payload.netSumMinor === "0" &&
        payload.unbalancedTransactions === 0 &&
        payload.balanced === true;
      return {
        kind: "LEDGER_SOLVENCY_PROOF_V1",
        canonicalTextToHash: canonicalizeJson(payload),
        embeddedSha256: embedded,
        ed25519Signature,
        zeroSumVerified: zeroSumOk,
        environmentLabel: typeof payload.environment === "string" ? payload.environment : null,
        summaryLabel: `Ledger Solvency · ${String(payload.transactionCount ?? 0)} tx`,
      };
    }

    if (
      parsed &&
      typeof parsed === "object" &&
      parsed.payload &&
      typeof parsed.payload === "object" &&
      (parsed.payload as Record<string, unknown>).schema === "ruvora.balance_attestation.v1"
    ) {
      const payload = parsed.payload as Record<string, unknown>;
      const embedded =
        typeof parsed.canonicalPayloadSha256 === "string"
          ? normalizeSha256Hex(parsed.canonicalPayloadSha256)
          : null;
      const handle =
        typeof payload.holderHandle === "string" && payload.holderHandle
          ? `@${payload.holderHandle}`
          : "holder";
      return {
        kind: "BALANCE_ATTESTATION_V1",
        canonicalTextToHash: canonicalizeJson(payload),
        embeddedSha256: embedded,
        ed25519Signature,
        zeroSumVerified: null,
        environmentLabel: typeof payload.environment === "string" ? payload.environment : null,
        summaryLabel: `Balance Attestation · ${handle} (${String(payload.ledgerEntriesCount ?? 0)} entries)`,
      };
    }

    if (
      parsed &&
      typeof parsed === "object" &&
      parsed.payload &&
      typeof parsed.payload === "object" &&
      (parsed.payload as Record<string, unknown>).schema === "ruvora.receipts_bundle.v1"
    ) {
      const payload = parsed.payload as Record<string, unknown>;
      const embedded =
        typeof parsed.canonicalPayloadSha256 === "string"
          ? normalizeSha256Hex(parsed.canonicalPayloadSha256)
          : null;
      let allZero = false;
      try {
        const receipts = Array.isArray(payload.receipts)
          ? (payload.receipts as {
              netSumMinor?: string;
              actorSignedAmountMinor?: string;
              entriesCount?: number;
            }[])
          : [];
        let signedSum = 0n;
        allZero =
          payload.allTransactionsZeroSum === true && receipts.length === payload.receiptCount;
        for (const r of receipts) {
          if (r.netSumMinor !== "0" || Number(r.entriesCount ?? 0) < 2) {
            allZero = false;
          }
          signedSum += BigInt(String(r.actorSignedAmountMinor ?? "0"));
        }
        if (signedSum.toString() !== String(payload.netSignedMinor ?? "")) {
          allZero = false;
        }
      } catch {
        allZero = false;
      }
      return {
        kind: "RECEIPTS_BUNDLE_V1",
        canonicalTextToHash: canonicalizeJson(payload),
        embeddedSha256: embedded,
        ed25519Signature,
        zeroSumVerified: allZero,
        environmentLabel: typeof payload.environment === "string" ? payload.environment : null,
        summaryLabel: `Receipts Bundle · ${String(payload.receiptCount ?? 0)} receipts`,
      };
    }

    if (
      parsed &&
      typeof parsed === "object" &&
      parsed.payload &&
      typeof parsed.payload === "object" &&
      (parsed.payload as Record<string, unknown>).schema === "ruvora.governance_changelog.v1"
    ) {
      const payload = parsed.payload as Record<string, unknown>;
      const embedded =
        typeof parsed.canonicalPayloadSha256 === "string"
          ? normalizeSha256Hex(parsed.canonicalPayloadSha256)
          : null;
      return {
        kind: "GOVERNANCE_CHANGELOG_V1",
        canonicalTextToHash: canonicalizeJson(payload),
        embeddedSha256: embedded,
        ed25519Signature,
        zeroSumVerified: null,
        environmentLabel: typeof payload.environment === "string" ? payload.environment : null,
        summaryLabel: `Governance Changelog · ${String(payload.rulesCount ?? 0)} versions`,
      };
    }

    if (
      parsed &&
      typeof parsed === "object" &&
      parsed.schema === "ruvora.ledger_merkle_checkpoint.v1" &&
      parsed.payload &&
      typeof parsed.payload === "object"
    ) {
      const payload = parsed.payload as Record<string, unknown>;
      const embedded =
        typeof parsed.canonicalPayloadSha256 === "string"
          ? normalizeSha256Hex(parsed.canonicalPayloadSha256)
          : null;
      return {
        kind: "LEDGER_MERKLE_CHECKPOINT_V1",
        canonicalTextToHash: canonicalizeJson(payload),
        embeddedSha256: embedded,
        ed25519Signature,
        zeroSumVerified: payload.ledgerZeroSumVerified === true,
        environmentLabel: null,
        summaryLabel: `Merkle Checkpoint #${String(payload.sequence ?? 0)} · ${String(payload.entryCount ?? 0)} entries`,
      };
    }

    if (
      parsed &&
      typeof parsed === "object" &&
      parsed.schema === "ruvora.ledger_merkle_proof.v1" &&
      parsed.payload &&
      typeof parsed.payload === "object"
    ) {
      const payload = parsed.payload as Record<string, unknown>;
      const embedded =
        typeof parsed.canonicalPayloadSha256 === "string"
          ? normalizeSha256Hex(parsed.canonicalPayloadSha256)
          : null;
      const rawSteps = Array.isArray(payload.steps) ? payload.steps : [];
      const steps = rawSteps
        .filter(
          (s): s is { position: "left" | "right"; hash: string } =>
            Boolean(s) &&
            typeof s === "object" &&
            ((s as Record<string, unknown>).position === "left" ||
              (s as Record<string, unknown>).position === "right") &&
            typeof (s as Record<string, unknown>).hash === "string",
        )
        .map((s) => ({ position: s.position, hash: s.hash }));
      const merkleProof =
        typeof payload.leafCanonical === "string" && typeof payload.rootHash === "string"
          ? {
              leafIndex: typeof payload.leafIndex === "number" ? payload.leafIndex : 0,
              leafCanonical: payload.leafCanonical,
              expectedLeafHash: typeof payload.leafHash === "string" ? payload.leafHash : undefined,
              rootHash: payload.rootHash,
              steps,
            }
          : null;
      return {
        kind: "LEDGER_MERKLE_PROOF_V1",
        canonicalTextToHash: canonicalizeJson(payload),
        embeddedSha256: embedded,
        ed25519Signature,
        merkleProof,
        zeroSumVerified: null,
        environmentLabel: null,
        summaryLabel: `Merkle Inclusion Proof · Checkpoint #${String(payload.checkpointSequence ?? 0)} · ${steps.length} steps`,
      };
    }

    if (
      parsed &&
      typeof parsed === "object" &&
      parsed.schema === "ruvora.view_key_portfolio.v1" &&
      parsed.payload &&
      typeof parsed.payload === "object"
    ) {
      const payload = parsed.payload as Record<string, unknown>;
      const embedded =
        typeof parsed.canonicalPayloadSha256 === "string"
          ? normalizeSha256Hex(parsed.canonicalPayloadSha256)
          : null;
      const handle =
        typeof payload.handle === "string" && payload.handle ? `@${payload.handle}` : "view-key";
      return {
        kind: "VIEW_KEY_PORTFOLIO_V1",
        canonicalTextToHash: canonicalizeJson(payload),
        embeddedSha256: embedded,
        ed25519Signature,
        zeroSumVerified: null,
        environmentLabel: null,
        summaryLabel: `Watch-Only Portfolio · ${handle} (${String(payload.totalLedgerEntries ?? 0)} entries)`,
      };
    }

    if (
      parsed &&
      typeof parsed === "object" &&
      parsed.payload &&
      typeof parsed.payload === "object" &&
      (parsed.schema === "ruvora.pol_merkle_sum.v1" ||
        (parsed.payload as Record<string, unknown>).schema === "ruvora.pol_merkle_sum.v1")
    ) {
      const payload = parsed.payload as Record<string, unknown>;
      const embedded =
        typeof parsed.canonicalPayloadSha256 === "string"
          ? normalizeSha256Hex(parsed.canonicalPayloadSha256)
          : null;
      const stepsRaw = Array.isArray(payload.steps) ? payload.steps : [];
      const steps = stepsRaw
        .filter(
          (s): s is { position: "left" | "right"; siblingHash: string; siblingSumMinor: string } =>
            Boolean(
              s &&
              typeof s === "object" &&
              ((s as Record<string, unknown>).position === "left" ||
                (s as Record<string, unknown>).position === "right") &&
              typeof (s as Record<string, unknown>).siblingHash === "string" &&
              typeof (s as Record<string, unknown>).siblingSumMinor === "string",
            ),
        )
        .map((s) => ({
          position: s.position,
          siblingHash: s.siblingHash,
          siblingSumMinor: s.siblingSumMinor,
        }));

      return {
        kind: "POL_MERKLE_SUM_V1",
        canonicalTextToHash: canonicalizeJson(payload),
        embeddedSha256: embedded,
        ed25519Signature,
        merkleSumProof:
          typeof payload.accountCommitment === "string" &&
          typeof payload.leafBalanceMinor === "string" &&
          typeof payload.rootHash === "string" &&
          typeof payload.totalLiabilitiesMinor === "string"
            ? {
                accountCommitment: payload.accountCommitment,
                leafBalanceMinor: payload.leafBalanceMinor,
                expectedLeafHash:
                  typeof payload.leafHash === "string" ? payload.leafHash : undefined,
                rootHash: payload.rootHash,
                totalLiabilitiesMinor: payload.totalLiabilitiesMinor,
                includedAccountsCount: Number(payload.includedAccountsCount ?? 0),
                steps,
              }
            : null,
        zeroSumVerified: null,
        environmentLabel: typeof payload.environment === "string" ? payload.environment : null,
        summaryLabel: `Proof of Liabilities Merkle-Sum · ${String(payload.includedAccountsCount ?? 0)} accounts`,
      };
    }

    if (
      parsed &&
      typeof parsed === "object" &&
      parsed.payload &&
      typeof parsed.payload === "object" &&
      (parsed.schema === "ruvora.creator_performance_attestation.v1" ||
        (parsed.payload as Record<string, unknown>).schema ===
          "ruvora.creator_performance_attestation.v1")
    ) {
      const payload = parsed.payload as Record<string, unknown>;
      const embedded =
        typeof parsed.canonicalPayloadSha256 === "string"
          ? normalizeSha256Hex(parsed.canonicalPayloadSha256)
          : null;
      const handle =
        typeof payload.creatorHandle === "string" && payload.creatorHandle
          ? `@${payload.creatorHandle}`
          : String(payload.accountPseudonym ?? "creator");
      return {
        kind: "CREATOR_PERFORMANCE_ATTESTATION_V1",
        canonicalTextToHash: canonicalizeJson(payload),
        embeddedSha256: embedded,
        ed25519Signature,
        zeroSumVerified: null,
        environmentLabel: typeof payload.environment === "string" ? payload.environment : null,
        summaryLabel: `Creator Performance · ${handle} (Trust ${String(payload.trustScore ?? 0)}/100)`,
      };
    }

    if (
      parsed &&
      typeof parsed === "object" &&
      parsed.payload &&
      typeof parsed.payload === "object" &&
      (parsed.schema === "ruvora.member_audit_pack.v1" ||
        (parsed.payload as Record<string, unknown>).schema === "ruvora.member_audit_pack.v1")
    ) {
      const payload = parsed.payload as Record<string, unknown>;
      const embedded =
        typeof parsed.canonicalPayloadSha256 === "string"
          ? normalizeSha256Hex(parsed.canonicalPayloadSha256)
          : null;
      let balanceIdentityOk = false;
      try {
        const opening = BigInt(String(payload.openingBalanceMinor ?? ""));
        const delta = BigInt(String(payload.periodNetDeltaMinor ?? ""));
        const closing = BigInt(String(payload.closingBalanceMinor ?? ""));
        balanceIdentityOk = opening + delta === closing && payload.balanceIdentityVerified === true;
      } catch {
        balanceIdentityOk = false;
      }
      const pol =
        payload.proofOfLiabilities && typeof payload.proofOfLiabilities === "object"
          ? (payload.proofOfLiabilities as Record<string, unknown>)
          : null;
      const stepsRaw = pol && Array.isArray(pol.steps) ? pol.steps : [];
      const steps = stepsRaw
        .filter(
          (s): s is { position: "left" | "right"; siblingHash: string; siblingSumMinor: string } =>
            Boolean(
              s &&
              typeof s === "object" &&
              ((s as Record<string, unknown>).position === "left" ||
                (s as Record<string, unknown>).position === "right") &&
              typeof (s as Record<string, unknown>).siblingHash === "string" &&
              typeof (s as Record<string, unknown>).siblingSumMinor === "string",
            ),
        )
        .map((s) => ({
          position: s.position,
          siblingHash: s.siblingHash,
          siblingSumMinor: s.siblingSumMinor,
        }));
      const handle =
        typeof payload.holderHandle === "string" && payload.holderHandle
          ? `@${payload.holderHandle}`
          : String(payload.holderPseudonym ?? "member");
      return {
        kind: "MEMBER_AUDIT_PACK_V1",
        canonicalTextToHash: canonicalizeJson(payload),
        embeddedSha256: embedded,
        ed25519Signature,
        merkleSumProof:
          pol &&
          typeof pol.accountCommitment === "string" &&
          typeof pol.leafBalanceMinor === "string" &&
          typeof pol.rootHash === "string" &&
          typeof pol.totalLiabilitiesMinor === "string"
            ? {
                accountCommitment: pol.accountCommitment,
                leafBalanceMinor: pol.leafBalanceMinor,
                expectedLeafHash: typeof pol.leafHash === "string" ? pol.leafHash : undefined,
                rootHash: pol.rootHash,
                totalLiabilitiesMinor: pol.totalLiabilitiesMinor,
                includedAccountsCount: Number(pol.includedAccountsCount ?? 0),
                steps,
              }
            : null,
        zeroSumVerified: balanceIdentityOk,
        environmentLabel: typeof payload.environment === "string" ? payload.environment : null,
        summaryLabel: `Member Audit Pack · ${handle} (${String(payload.entriesCount ?? 0)} entries)`,
      };
    }

    if (
      parsed &&
      typeof parsed === "object" &&
      parsed.payload &&
      typeof parsed.payload === "object" &&
      (parsed.schema === "ruvora.transparency_bundle.v1" ||
        (parsed.payload as Record<string, unknown>).schema === "ruvora.transparency_bundle.v1")
    ) {
      const payload = parsed.payload as Record<string, unknown>;
      const embedded =
        typeof parsed.canonicalPayloadSha256 === "string"
          ? normalizeSha256Hex(parsed.canonicalPayloadSha256)
          : null;
      const solvency =
        payload.solvency && typeof payload.solvency === "object"
          ? (payload.solvency as Record<string, unknown>)
          : null;
      const checkpoint =
        payload.merkleCheckpoint && typeof payload.merkleCheckpoint === "object"
          ? (payload.merkleCheckpoint as Record<string, unknown>)
          : null;
      const zeroSumOk = Boolean(
        solvency &&
        solvency.balanced === true &&
        solvency.netSumMinor === "0" &&
        solvency.unbalancedTransactions === 0 &&
        checkpoint &&
        checkpoint.ledgerZeroSumVerified === true,
      );
      return {
        kind: "TRANSPARENCY_BUNDLE_V1",
        canonicalTextToHash: canonicalizeJson(payload),
        embeddedSha256: embedded,
        ed25519Signature,
        zeroSumVerified: zeroSumOk,
        environmentLabel: typeof payload.environment === "string" ? payload.environment : null,
        summaryLabel: `Transparency Bundle · Checkpoint #${String(checkpoint?.sequence ?? 0)}`,
      };
    }

    if (
      parsed &&
      typeof parsed === "object" &&
      parsed.payload &&
      typeof parsed.payload === "object" &&
      (parsed.schema === "ruvora.backup_attestation.v1" ||
        (parsed.payload as Record<string, unknown>).schema === "ruvora.backup_attestation.v1")
    ) {
      const payload = parsed.payload as Record<string, unknown>;
      const embedded =
        typeof parsed.canonicalPayloadSha256 === "string"
          ? normalizeSha256Hex(parsed.canonicalPayloadSha256)
          : null;
      const zeroSumOk = Boolean(
        payload.ledgerBalanced === true &&
        payload.ledgerNetSumMinor === "0" &&
        payload.ledgerUnbalancedTransactions === 0 &&
        payload.zeroPiiGuarantee === true,
      );
      return {
        kind: "BACKUP_ATTESTATION_V1",
        canonicalTextToHash: canonicalizeJson(payload),
        embeddedSha256: embedded,
        ed25519Signature,
        zeroSumVerified: zeroSumOk,
        environmentLabel: typeof payload.environment === "string" ? payload.environment : null,
        summaryLabel: `Backup & Schema Attestation · ${String(payload.prismaMigrationsCount ?? 0)} migrations`,
      };
    }

    if (
      parsed &&
      typeof parsed === "object" &&
      parsed.payload &&
      typeof parsed.payload === "object" &&
      (parsed.schema === "ruvora.user_dossier_360.v1" ||
        (parsed.payload as Record<string, unknown>).schema === "ruvora.user_dossier_360.v1")
    ) {
      const payload = parsed.payload as Record<string, unknown>;
      const embedded =
        typeof parsed.canonicalPayloadSha256 === "string"
          ? normalizeSha256Hex(parsed.canonicalPayloadSha256)
          : null;
      const acc =
        payload.account && typeof payload.account === "object"
          ? (payload.account as Record<string, unknown>)
          : null;
      const handle =
        acc && typeof acc.handle === "string" && acc.handle
          ? `@${acc.handle}`
          : String(acc?.id ?? "user");
      return {
        kind: "USER_DOSSIER_360_V1",
        canonicalTextToHash: canonicalizeJson(payload),
        embeddedSha256: embedded,
        ed25519Signature,
        zeroSumVerified: null,
        environmentLabel: typeof payload.environment === "string" ? payload.environment : null,
        summaryLabel: `Staff User 360° Dossier · ${handle}`,
      };
    }

    if (
      parsed &&
      typeof parsed === "object" &&
      parsed.payload &&
      typeof parsed.payload === "object" &&
      (parsed.schema === "ruvora.audit_chain_proof.v1" ||
        (parsed.payload as Record<string, unknown>).schema === "ruvora.audit_chain_proof.v1")
    ) {
      const payload = parsed.payload as Record<string, unknown>;
      const embedded =
        typeof parsed.canonicalPayloadSha256 === "string"
          ? normalizeSha256Hex(parsed.canonicalPayloadSha256)
          : null;
      const entriesRaw = Array.isArray(payload.entries) ? payload.entries : [];
      const entries = entriesRaw
        .filter(
          (
            e,
          ): e is {
            sequence: number;
            createdAt: string;
            action: string;
            actorPseudonym: string;
            targetRef: string;
            previousHash: string;
            entryHash: string;
          } =>
            Boolean(
              e &&
              typeof e === "object" &&
              typeof (e as Record<string, unknown>).sequence === "number" &&
              typeof (e as Record<string, unknown>).createdAt === "string" &&
              typeof (e as Record<string, unknown>).action === "string" &&
              typeof (e as Record<string, unknown>).actorPseudonym === "string" &&
              typeof (e as Record<string, unknown>).targetRef === "string" &&
              typeof (e as Record<string, unknown>).previousHash === "string" &&
              typeof (e as Record<string, unknown>).entryHash === "string",
            ),
        )
        .map((e) => ({
          sequence: e.sequence,
          createdAt: e.createdAt,
          action: e.action,
          actorPseudonym: e.actorPseudonym,
          targetRef: e.targetRef,
          previousHash: e.previousHash,
          entryHash: e.entryHash,
        }));
      return {
        kind: "AUDIT_CHAIN_PROOF_V1",
        canonicalTextToHash: canonicalizeJson(payload),
        embeddedSha256: embedded,
        ed25519Signature,
        auditChainProof:
          typeof payload.genesisHash === "string" && typeof payload.chainHeadHash === "string"
            ? {
                genesisHash: payload.genesisHash,
                entryCount: Number(payload.entryCount ?? entries.length),
                chainHeadHash: payload.chainHeadHash,
                entries,
              }
            : null,
        zeroSumVerified: null,
        environmentLabel: typeof payload.environment === "string" ? payload.environment : null,
        summaryLabel: `Signed Audit Chain Proof · ${String(payload.entryCount ?? entries.length)} links`,
      };
    }

    if (
      parsed &&
      typeof parsed === "object" &&
      parsed.payload &&
      typeof parsed.payload === "object" &&
      (parsed.schema === "ruvora.document_anchor.v1" ||
        (parsed.payload as Record<string, unknown>).schema === "ruvora.document_anchor.v1")
    ) {
      const payload = parsed.payload as Record<string, unknown>;
      const embedded =
        typeof parsed.canonicalPayloadSha256 === "string"
          ? normalizeSha256Hex(parsed.canonicalPayloadSha256)
          : null;
      const docSha =
        typeof payload.documentSha256 === "string"
          ? normalizeSha256Hex(payload.documentSha256)
          : null;
      return {
        kind: "DOCUMENT_ANCHOR_V1",
        canonicalTextToHash: canonicalizeJson(payload),
        embeddedSha256: embedded,
        ed25519Signature,
        documentAnchor:
          docSha && typeof payload.fileName === "string"
            ? {
                anchorId: String(payload.anchorId ?? ""),
                label: String(payload.label ?? payload.fileName),
                category: String(payload.category ?? "CONTRACT"),
                fileName: payload.fileName,
                fileSizeBytes: String(payload.fileSizeBytes ?? "0"),
                documentSha256: docSha,
                anchoredAt: String(payload.anchoredAt ?? ""),
              }
            : null,
        zeroSumVerified: null,
        environmentLabel: typeof payload.environment === "string" ? payload.environment : null,
        summaryLabel: `Zero-Upload Document Anchor · ${String(payload.label ?? payload.fileName ?? "document")}`,
      };
    }

    if (
      parsed &&
      typeof parsed === "object" &&
      parsed.payload &&
      typeof parsed.payload === "object" &&
      (parsed.schema === "ruvora.weekly_brief.v1" ||
        (parsed.payload as Record<string, unknown>).schema === "ruvora.weekly_brief.v1")
    ) {
      const payload = parsed.payload as Record<string, unknown>;
      const embedded =
        typeof parsed.canonicalPayloadSha256 === "string"
          ? normalizeSha256Hex(parsed.canonicalPayloadSha256)
          : null;
      return {
        kind: "WEEKLY_BRIEF_V1",
        canonicalTextToHash: canonicalizeJson(payload),
        embeddedSha256: embedded,
        ed25519Signature,
        zeroSumVerified: null,
        environmentLabel: typeof payload.environment === "string" ? payload.environment : null,
        summaryLabel: `Signed Weekly Brief · ${String(payload.periodStart ?? "").slice(0, 10)} → ${String(payload.periodEnd ?? "").slice(0, 10)}`,
      };
    }

    if (
      parsed &&
      typeof parsed === "object" &&
      parsed.payload &&
      typeof parsed.payload === "object" &&
      (parsed.schema === "ruvora.commerce_receipt.v1" ||
        (parsed.payload as Record<string, unknown>).schema === "ruvora.commerce_receipt.v1")
    ) {
      const payload = parsed.payload as Record<string, unknown>;
      const embedded =
        typeof parsed.canonicalPayloadSha256 === "string"
          ? normalizeSha256Hex(parsed.canonicalPayloadSha256)
          : null;
      let zeroSumOk = false;
      try {
        const gross = BigInt(String(payload.grossMinor ?? ""));
        const fee = BigInt(String(payload.platformFeeMinor ?? ""));
        const net = BigInt(String(payload.creatorNetMinor ?? ""));
        const splitOk = gross > 0n && fee >= 0n && net > 0n && fee + net === gross;
        const entries = Array.isArray(payload.entriesSummary)
          ? (payload.entriesSummary as { signedAmountMinor?: string }[])
          : [];
        const entriesSum = entries.reduce(
          (acc, entry) => acc + BigInt(String(entry.signedAmountMinor ?? "0")),
          0n,
        );
        zeroSumOk = splitOk && entries.length >= 2 && entriesSum === 0n;
      } catch {
        zeroSumOk = false;
      }
      return {
        kind: "COMMERCE_RECEIPT_V1",
        canonicalTextToHash: canonicalizeJson(payload),
        embeddedSha256: embedded,
        ed25519Signature,
        zeroSumVerified: zeroSumOk,
        environmentLabel: typeof payload.environment === "string" ? payload.environment : null,
        summaryLabel: `Creator Commerce Receipt · ${String(payload.commerceKind ?? "SALE")} · @${String(payload.creatorHandle ?? "")}`,
      };
    }

    if (
      parsed &&
      typeof parsed === "object" &&
      parsed.payload &&
      typeof parsed.payload === "object" &&
      (parsed.schema === "ruvora.partnership_agreement.v1" ||
        (parsed.payload as Record<string, unknown>).schema === "ruvora.partnership_agreement.v1")
    ) {
      const payload = parsed.payload as Record<string, unknown>;
      const embedded =
        typeof parsed.canonicalPayloadSha256 === "string"
          ? normalizeSha256Hex(parsed.canonicalPayloadSha256)
          : null;
      return {
        kind: "PARTNERSHIP_AGREEMENT_V1",
        canonicalTextToHash: canonicalizeJson(payload),
        embeddedSha256: embedded,
        ed25519Signature,
        zeroSumVerified: null,
        environmentLabel: typeof payload.environment === "string" ? payload.environment : null,
        summaryLabel: `Signed Deal Room Agreement · ${String(payload.title ?? payload.agreementId ?? "")} (${String(payload.status ?? "DRAFT")})`,
      };
    }

    if (
      parsed &&
      typeof parsed === "object" &&
      parsed.payload &&
      typeof parsed.payload === "object" &&
      (parsed.schema === "ruvora.revenue_pnl_report.v1" ||
        (parsed.payload as Record<string, unknown>).schema === "ruvora.revenue_pnl_report.v1")
    ) {
      const payload = parsed.payload as Record<string, unknown>;
      const embedded =
        typeof parsed.canonicalPayloadSha256 === "string"
          ? normalizeSha256Hex(parsed.canonicalPayloadSha256)
          : null;
      let conserved = false;
      try {
        const total = BigInt(String(payload.totalPlatformRevenueMinor ?? ""));
        const origins = Array.isArray(payload.origins)
          ? (payload.origins as { amountMinor?: string }[])
          : [];
        const sumOrigins = origins.reduce(
          (acc, row) => acc + BigInt(String(row.amountMinor ?? "0")),
          0n,
        );
        conserved = total >= 0n && sumOrigins === total;
      } catch {
        conserved = false;
      }
      return {
        kind: "REVENUE_PNL_REPORT_V1",
        canonicalTextToHash: canonicalizeJson(payload),
        embeddedSha256: embedded,
        ed25519Signature,
        zeroSumVerified: null,
        reserveConservedVerified: conserved,
        environmentLabel: typeof payload.environment === "string" ? payload.environment : null,
        summaryLabel: `Admin Revenue & Margin P&L · ${String(payload.totalEntriesCount ?? 0)} entries`,
      };
    }

    if (
      parsed &&
      typeof parsed === "object" &&
      parsed.payload &&
      typeof parsed.payload === "object" &&
      (parsed.schema === "ruvora.deal_escrow_settlement.v1" ||
        (parsed.payload as Record<string, unknown>).schema === "ruvora.deal_escrow_settlement.v1")
    ) {
      const payload = parsed.payload as Record<string, unknown>;
      const embedded =
        typeof parsed.canonicalPayloadSha256 === "string"
          ? normalizeSha256Hex(parsed.canonicalPayloadSha256)
          : null;
      let zeroSumOk = false;
      try {
        const gross = BigInt(String(payload.grossMinor ?? ""));
        const fee = BigInt(String(payload.platformFeeMinor ?? "0"));
        const net = BigInt(String(payload.creatorNetMinor ?? "0"));
        const status = String(payload.status ?? "");
        const splitOk =
          status === "REFUNDED"
            ? gross > 0n
            : gross > 0n && fee >= 0n && net > 0n && fee + net === gross;
        const entries = Array.isArray(payload.entriesSummary)
          ? (payload.entriesSummary as { signedAmountMinor?: string }[])
          : [];
        const entriesSum = entries.reduce(
          (acc, row) => acc + BigInt(String(row.signedAmountMinor ?? "0")),
          0n,
        );
        const zeroRuXp = payload.zeroRuMinted === true && payload.zeroXpMinted === true;
        zeroSumOk = splitOk && zeroRuXp && entries.length >= 2 && entriesSum === 0n;
      } catch {
        zeroSumOk = false;
      }
      return {
        kind: "DEAL_ESCROW_SETTLEMENT_V1",
        canonicalTextToHash: canonicalizeJson(payload),
        embeddedSha256: embedded,
        ed25519Signature,
        zeroSumVerified: zeroSumOk,
        environmentLabel: typeof payload.environment === "string" ? payload.environment : null,
        summaryLabel: `Deal Room Escrow · ${String(payload.status ?? "SETTLED")} · @${String(payload.creatorHandle ?? "")}`,
      };
    }

    if (
      parsed &&
      typeof parsed === "object" &&
      parsed.payload &&
      typeof parsed.payload === "object" &&
      (parsed.schema === "ruvora.ugc_usage_license.v1" ||
        (parsed.payload as Record<string, unknown>).schema === "ruvora.ugc_usage_license.v1")
    ) {
      const payload = parsed.payload as Record<string, unknown>;
      const embedded =
        typeof parsed.canonicalPayloadSha256 === "string"
          ? normalizeSha256Hex(parsed.canonicalPayloadSha256)
          : null;
      let zeroSumOk = false;
      try {
        const gross = BigInt(String(payload.grossMinor ?? ""));
        const fee = BigInt(String(payload.platformFeeMinor ?? "0"));
        const net = BigInt(String(payload.creatorNetMinor ?? "0"));
        const splitOk = gross > 0n && fee >= 0n && net > 0n && fee + net === gross;
        const entries = Array.isArray(payload.entriesSummary)
          ? (payload.entriesSummary as { signedAmountMinor?: string }[])
          : [];
        const entriesSum = entries.reduce(
          (acc, row) => acc + BigInt(String(row.signedAmountMinor ?? "0")),
          0n,
        );
        const zeroRuXp = payload.zeroRuMinted === true && payload.zeroXpMinted === true;
        zeroSumOk = splitOk && zeroRuXp && entries.length >= 2 && entriesSum === 0n;
      } catch {
        zeroSumOk = false;
      }
      return {
        kind: "UGC_USAGE_LICENSE_V1",
        canonicalTextToHash: canonicalizeJson(payload),
        embeddedSha256: embedded,
        ed25519Signature,
        zeroSumVerified: zeroSumOk,
        environmentLabel: typeof payload.environment === "string" ? payload.environment : null,
        summaryLabel: `UGC Usage License · ${String(payload.assetTitle ?? payload.licenseId ?? "")} (${String(payload.durationDays ?? 0)}d)`,
      };
    }

    if (
      parsed &&
      typeof parsed === "object" &&
      parsed.payload &&
      typeof parsed.payload === "object" &&
      (parsed.schema === "ruvora.annual_tax_summary.v1" ||
        (parsed.payload as Record<string, unknown>).schema === "ruvora.annual_tax_summary.v1")
    ) {
      const payload = parsed.payload as Record<string, unknown>;
      const embedded =
        typeof parsed.canonicalPayloadSha256 === "string"
          ? normalizeSha256Hex(parsed.canonicalPayloadSha256)
          : null;
      let conserved = false;
      try {
        const total = BigInt(String(payload.totalGrossCreditsMinor ?? ""));
        const categories = Array.isArray(payload.categories)
          ? (payload.categories as { amountMinor?: string }[])
          : [];
        const sumCats = categories.reduce(
          (acc, row) => acc + BigInt(String(row.amountMinor ?? "0")),
          0n,
        );
        conserved = total >= 0n && sumCats === total && payload.nonTaxAdviceDisclaimer === true;
      } catch {
        conserved = false;
      }
      return {
        kind: "ANNUAL_TAX_SUMMARY_V1",
        canonicalTextToHash: canonicalizeJson(payload),
        embeddedSha256: embedded,
        ed25519Signature,
        zeroSumVerified: null,
        reserveConservedVerified: conserved,
        environmentLabel: typeof payload.environment === "string" ? payload.environment : null,
        summaryLabel: `Annual Tax Summary ${String(payload.taxYear ?? "")} · @${String(payload.holderHandle ?? "")}`,
      };
    }

    if (
      parsed &&
      typeof parsed === "object" &&
      parsed.payload &&
      typeof parsed.payload === "object" &&
      (parsed.payload as Record<string, unknown>).schema === "ruvora.event_settlement_proof.v1"
    ) {
      const payload = parsed.payload as Record<string, unknown>;
      const embedded =
        typeof parsed.canonicalPayloadSha256 === "string"
          ? normalizeSha256Hex(parsed.canonicalPayloadSha256)
          : null;
      let conserved = false;
      try {
        const funded = BigInt(String(payload.fundedMinor ?? ""));
        const awarded = BigInt(String(payload.awardedMinor ?? ""));
        const refund = BigInt(String(payload.refundMinor ?? ""));
        const allocs = Array.isArray(payload.allocations)
          ? (payload.allocations as { amountMinor?: string }[])
          : [];
        const allocSum = allocs.reduce((acc, a) => acc + BigInt(String(a.amountMinor ?? "0")), 0n);
        conserved =
          funded >= 0n &&
          awarded >= 0n &&
          refund >= 0n &&
          allocSum === awarded &&
          awarded + refund === funded;
      } catch {
        conserved = false;
      }
      return {
        kind: "EVENT_SETTLEMENT_PROOF_V1",
        canonicalTextToHash: canonicalizeJson(payload),
        embeddedSha256: embedded,
        ed25519Signature,
        zeroSumVerified: null,
        reserveConservedVerified: conserved,
        environmentLabel: typeof payload.environment === "string" ? payload.environment : null,
        summaryLabel:
          typeof payload.eventTitle === "string"
            ? `${payload.eventTitle} (${String(payload.eventSlug ?? "")})`
            : "Event Settlement Proof",
      };
    }

    if (
      parsed &&
      typeof parsed === "object" &&
      parsed.manifest &&
      typeof parsed.manifest === "object" &&
      ((parsed.manifest as Record<string, unknown>).schema === "ruvora.campaign_kit_manifest.v1" ||
        (parsed.manifest as Record<string, unknown>).schema === "ruvora.event_kit_manifest.v1")
    ) {
      const manifest = parsed.manifest as Record<string, unknown>;
      const isEventKit = manifest.schema === "ruvora.event_kit_manifest.v1";
      const embedded =
        typeof parsed.manifestSha256 === "string"
          ? normalizeSha256Hex(parsed.manifestSha256)
          : null;
      return {
        kind: isEventKit ? "EVENT_KIT_MANIFEST_V1" : "CAMPAIGN_KIT_MANIFEST_V1",
        canonicalTextToHash: canonicalizeJson(manifest),
        embeddedSha256: embedded,
        ed25519Signature,
        zeroSumVerified: null,
        environmentLabel: typeof manifest.environment === "string" ? manifest.environment : null,
        summaryLabel: isEventKit
          ? typeof manifest.eventTitle === "string"
            ? manifest.eventTitle
            : "Event Kit"
          : typeof manifest.campaignName === "string"
            ? manifest.campaignName
            : "Campaign Kit",
      };
    }

    if (
      parsed &&
      typeof parsed === "object" &&
      parsed.integrity &&
      typeof parsed.integrity === "object" &&
      ((parsed.integrity as Record<string, unknown>).schema === "ruvora.gdpr_export.v2" ||
        parsed.schemaVersion === "ruvora.gdpr_export.v2")
    ) {
      const integrity = parsed.integrity as Record<string, unknown>;
      const embedded =
        typeof integrity.canonicalPayloadSha256 === "string"
          ? normalizeSha256Hex(integrity.canonicalPayloadSha256)
          : null;
      const bodyWithoutIntegrity: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(parsed)) {
        if (k !== "integrity") bodyWithoutIntegrity[k] = v;
      }
      const counts =
        integrity.recordCounts && typeof integrity.recordCounts === "object"
          ? Object.values(integrity.recordCounts as Record<string, unknown>).reduce<number>(
              (acc, n) => acc + (typeof n === "number" ? n : 0),
              0,
            )
          : null;
      return {
        kind: "GDPR_EXPORT_V2",
        canonicalTextToHash: canonicalizeJson(bodyWithoutIntegrity),
        embeddedSha256: embedded,
        ed25519Signature,
        zeroSumVerified: null,
        environmentLabel: null,
        summaryLabel:
          counts !== null ? `GDPR Art. 20 V2 · ${counts} records` : "GDPR Art. 20 Export V2",
      };
    }
  } catch {
    // Non-JSON raw file bytes fallback
  }

  return {
    kind: "RAW_BYTES",
    canonicalTextToHash: null,
    embeddedSha256: null,
    ed25519Signature: null,
    zeroSumVerified: null,
    environmentLabel: null,
    summaryLabel: null,
  };
}

// ============================================================================
// 4. Admin Economic Rules Visual Diff & Safety Check
// ============================================================================

export interface RulesDiffEntry {
  path: string;
  kind: "changed" | "added" | "removed";
  before: string;
  after: string;
}

export interface RulesSafetyValidation {
  validJson: boolean;
  parseError: string | null;
  diffs: RulesDiffEntry[];
  errors: string[];
  warnings: string[];
  categoryWeightSumBps: number | null;
  canPublish: boolean;
}

function flattenConfigLeaves(
  value: unknown,
  prefix = "",
  out: Map<string, string> = new Map(),
): Map<string, string> {
  if (value === null || value === undefined || typeof value !== "object") {
    out.set(prefix || "(root)", JSON.stringify(value));
    return out;
  }
  if (Array.isArray(value)) {
    out.set(prefix || "(root)", JSON.stringify(value));
    return out;
  }
  const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
    a.localeCompare(b),
  );
  if (entries.length === 0) {
    out.set(prefix || "(root)", "{}");
    return out;
  }
  for (const [k, v] of entries) {
    const nextPath = prefix ? `${prefix}.${k}` : k;
    flattenConfigLeaves(v, nextPath, out);
  }
  return out;
}

export function computeEconomicRulesDiff(
  activeConfig: unknown,
  draftJsonText: string,
): RulesSafetyValidation {
  let draftParsed: unknown;
  try {
    draftParsed = JSON.parse(draftJsonText);
  } catch (err) {
    return {
      validJson: false,
      parseError: err instanceof Error ? err.message : "Invalid JSON",
      diffs: [],
      errors: ["INVALID_JSON"],
      warnings: [],
      categoryWeightSumBps: null,
      canPublish: false,
    };
  }

  if (!draftParsed || typeof draftParsed !== "object" || Array.isArray(draftParsed)) {
    return {
      validJson: false,
      parseError: "Root economic configuration must be a JSON object.",
      diffs: [],
      errors: ["ROOT_NOT_OBJECT"],
      warnings: [],
      categoryWeightSumBps: null,
      canPublish: false,
    };
  }

  const beforeMap = flattenConfigLeaves(activeConfig ?? {});
  const afterMap = flattenConfigLeaves(draftParsed);
  const allKeys = Array.from(new Set([...beforeMap.keys(), ...afterMap.keys()])).sort();

  const diffs: RulesDiffEntry[] = [];
  for (const key of allKeys) {
    const b = beforeMap.get(key);
    const a = afterMap.get(key);
    if (b === undefined && a !== undefined) {
      diffs.push({ path: key, kind: "added", before: "—", after: a });
    } else if (b !== undefined && a === undefined) {
      diffs.push({ path: key, kind: "removed", before: b, after: "—" });
    } else if (b !== a && b !== undefined && a !== undefined) {
      diffs.push({ path: key, kind: "changed", before: b, after: a });
    }
  }

  const errors: string[] = [];
  const warnings: string[] = [];
  let categoryWeightSumBps: number | null = null;

  const root = draftParsed as Record<string, unknown>;
  const dist =
    root.distribution && typeof root.distribution === "object"
      ? (root.distribution as Record<string, unknown>)
      : null;
  const margin =
    root.margin && typeof root.margin === "object"
      ? (root.margin as Record<string, unknown>)
      : null;

  if (!dist) {
    errors.push("MISSING_DISTRIBUTION_SECTION");
  } else {
    if (
      typeof dist.poolBps === "number" &&
      (!Number.isInteger(dist.poolBps) || dist.poolBps < 0 || dist.poolBps > 10_000)
    ) {
      errors.push("INVALID_POOL_BPS");
    }
    if (dist.categoryWeightsBps && typeof dist.categoryWeightsBps === "object") {
      const weights = Object.values(dist.categoryWeightsBps as Record<string, unknown>);
      if (weights.every((w) => typeof w === "number" && Number.isInteger(w) && w >= 0)) {
        categoryWeightSumBps = (weights as number[]).reduce((acc, v) => acc + v, 0);
        if (categoryWeightSumBps !== 10_000) {
          errors.push("CATEGORY_WEIGHTS_MUST_SUM_10000");
        }
      } else {
        errors.push("INVALID_CATEGORY_WEIGHT_VALUES");
      }
    } else {
      errors.push("MISSING_CATEGORY_WEIGHTS");
    }
  }

  if (!margin) {
    errors.push("MISSING_MARGIN_SECTION");
  } else if (
    typeof margin.minimumRetainedBps === "number" &&
    (!Number.isInteger(margin.minimumRetainedBps) ||
      margin.minimumRetainedBps < 0 ||
      margin.minimumRetainedBps > 10_000)
  ) {
    errors.push("INVALID_RETAINED_BPS");
  }

  if (
    dist &&
    margin &&
    typeof dist.poolBps === "number" &&
    typeof margin.minimumRetainedBps === "number" &&
    dist.poolBps + margin.minimumRetainedBps > 10_000
  ) {
    warnings.push("POOL_PLUS_MARGIN_EXCEEDS_10000_GOVERNOR_WILL_CLAMP");
  }

  if (diffs.length === 0) {
    warnings.push("NO_CHANGES_DETECTED");
  }

  return {
    validJson: true,
    parseError: null,
    diffs,
    errors,
    warnings,
    categoryWeightSumBps,
    canPublish: errors.length === 0,
  };
}

// ============================================================================
// 5. Pack 1-Click Duplication & Offer Reordering (/c/[handle]/[slug])
// ============================================================================

export function movePickedCampaignOrder(
  pickedIds: ReadonlyArray<string>,
  index: number,
  direction: "up" | "down",
): string[] {
  const next = [...pickedIds];
  const target = direction === "up" ? index - 1 : index + 1;
  if (index < 0 || index >= next.length || target < 0 || target >= next.length) {
    return next;
  }
  const tmp = next[index]!;
  next[index] = next[target]!;
  next[target] = tmp;
  return next;
}

export function buildDuplicatedPackDraft(
  source: {
    slug: string;
    title: string;
    description: string;
    theme: string;
    items: ReadonlyArray<{ campaignId: string; creatorNote: string }>;
  },
  existingSlugs: ReadonlyArray<string>,
  locale: "en" | "fr",
): {
  title: string;
  slug: string;
  description: string;
  theme: string;
  published: false;
  pickedIds: string[];
  notesByCampaign: Record<string, string>;
} {
  const suffixLabel = locale === "fr" ? " (Copie)" : " (Copy)";
  const trimmedBaseTitle = source.title.trim().slice(0, Math.max(2, 70 - suffixLabel.length));
  const title = `${trimmedBaseTitle}${suffixLabel}`;

  const taken = new Set(existingSlugs.map((s) => s.toLowerCase()));
  const baseSlug = slugifyCollectionTitle(source.slug || source.title).slice(0, 32) || "pack";
  let candidate = `${baseSlug}-copie`.slice(0, 40).replace(/-+$/, "");
  if (locale === "en") {
    candidate = `${baseSlug}-copy`.slice(0, 40).replace(/-+$/, "");
  }
  let counter = 2;
  while (taken.has(candidate) && counter <= 50) {
    const tag = locale === "fr" ? `-copie-${counter}` : `-copy-${counter}`;
    candidate = `${baseSlug.slice(0, Math.max(3, 40 - tag.length))}${tag}`;
    counter += 1;
  }

  const pickedIds: string[] = [];
  const notesByCampaign: Record<string, string> = {};
  for (const item of source.items) {
    if (!pickedIds.includes(item.campaignId)) {
      pickedIds.push(item.campaignId);
      notesByCampaign[item.campaignId] = item.creatorNote ?? "";
    }
  }

  return {
    title,
    slug: candidate,
    description: source.description ?? "",
    theme: source.theme || "obsidian",
    published: false,
    pickedIds,
    notesByCampaign,
  };
}

// ============================================================================
// 6. Public 4-System Separation Pedagogical Simulator (/economy)
// ============================================================================

export interface FourSystemsSimulationInput {
  validatedActivitiesCount: number;
  unitCostMinor: bigint;
  creatorRuPerActivityMicros: bigint;
  userRuPerActivityMicros: bigint;
  xpPerActivity: number;
  eventPointsPerActivity: number;
  enrolledInActiveEvent: boolean;
}

export interface FourSystemsSimulationOutput {
  validatedActivitiesCount: number;
  moneySystem: {
    escrowBilledMinor: bigint;
    directCreatorInstantCashMinor: 0n;
  };
  ruSystem: {
    creatorRuMicros: bigint;
    userRuMicros: bigint;
    fixedEuroExchangeRate: null;
  };
  xpSystem: {
    xpEarned: number;
    projectedLevel: number;
    convertibleToMoney: false;
  };
  eventSystem: {
    eventPointsEarned: number;
    convertibleToMoney: false;
  };
  nonContractual: true;
  crossConversionAllowed: false;
}

export function simulateFourSystemsSeparation(
  input: FourSystemsSimulationInput,
): FourSystemsSimulationOutput {
  const count = Math.max(0, Math.min(10_000, Math.trunc(input.validatedActivitiesCount)));
  const countBig = BigInt(count);
  const xpEarned = count * Math.max(0, Math.trunc(input.xpPerActivity));
  const xpProgress = computeXpLevelProgress(xpEarned);

  return {
    validatedActivitiesCount: count,
    moneySystem: {
      escrowBilledMinor: input.unitCostMinor * countBig,
      directCreatorInstantCashMinor: 0n,
    },
    ruSystem: {
      creatorRuMicros: input.creatorRuPerActivityMicros * countBig,
      userRuMicros: input.userRuPerActivityMicros * countBig,
      fixedEuroExchangeRate: null,
    },
    xpSystem: {
      xpEarned,
      projectedLevel: xpProgress.level,
      convertibleToMoney: false,
    },
    eventSystem: {
      eventPointsEarned: input.enrolledInActiveEvent
        ? count * Math.max(0, Math.trunc(input.eventPointsPerActivity))
        : 0,
      convertibleToMoney: false,
    },
    nonContractual: true,
    crossConversionAllowed: false,
  };
}

// ============================================================================
// 7. Advertiser UGC Inbox V2, Campaigns Filter & Anti-Injection CSV Helpers
// ============================================================================

export function csvSafeCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

export interface UgcFilterableItem {
  id: string;
  state: string;
  pitch: string;
  draftUrl: string | null;
  publishedUrl: string | null;
  feedback: string | null;
  campaign: { id: string; name: string };
  creator: { id: string; displayName: string; handle: string | null; followers: number };
}

export function evaluateUgcDeliverableCompliance(item: {
  pitch: string;
  draftUrl: string | null;
  publishedUrl: string | null;
}): {
  httpsReady: boolean;
  disclosureDetected: boolean;
} {
  const candidateUrl = (item.publishedUrl || item.draftUrl || "").trim();
  const httpsReady = candidateUrl.length > 0 && /^https:\/\//i.test(candidateUrl);
  const disclosureDetected = hasLegalDisclosure(item.pitch || "");
  return { httpsReady, disclosureDetected };
}

export function filterAdvertiserUgcItems<T extends UgcFilterableItem>(
  items: ReadonlyArray<T>,
  filters: { state: string; campaignId: string; query: string },
): T[] {
  const needle = filters.query.trim().toLowerCase();
  return items.filter((item) => {
    if (filters.state && filters.state !== "ALL" && item.state !== filters.state) {
      return false;
    }
    if (filters.campaignId && item.campaign.id !== filters.campaignId) {
      return false;
    }
    if (!needle) return true;
    const hay =
      `${item.campaign.name} ${item.creator.displayName} @${item.creator.handle ?? ""} ${item.pitch} ${item.state}`.toLowerCase();
    return hay.includes(needle);
  });
}

export function buildAdvertiserUgcCsv(items: ReadonlyArray<UgcFilterableItem>): string {
  const header = [
    "deliverable_id",
    "campaign_name",
    "creator_handle",
    "creator_name",
    "followers",
    "state",
    "https_url_ready",
    "disclosure_in_pitch",
    "draft_url",
    "published_url",
    "pitch",
  ].join(",");

  const rows = items.map((item) => {
    const compliance = evaluateUgcDeliverableCompliance(item);
    return [
      csvSafeCell(item.id),
      csvSafeCell(item.campaign.name),
      csvSafeCell(item.creator.handle ? `@${item.creator.handle}` : ""),
      csvSafeCell(item.creator.displayName),
      csvSafeCell(item.creator.followers),
      csvSafeCell(item.state),
      csvSafeCell(compliance.httpsReady ? "YES" : "NO"),
      csvSafeCell(compliance.disclosureDetected ? "YES" : "NO"),
      csvSafeCell(item.draftUrl ?? ""),
      csvSafeCell(item.publishedUrl ?? ""),
      csvSafeCell(item.pitch),
    ].join(",");
  });

  return [header, ...rows].join("\n");
}

export function filterAdvertiserCampaigns<
  T extends { name: string; description?: string; objective?: string; state: string },
>(campaigns: ReadonlyArray<T>, filters: { state: string; query: string }): T[] {
  const needle = filters.query.trim().toLowerCase();
  return campaigns.filter((c) => {
    if (filters.state && filters.state !== "ALL" && c.state !== filters.state) {
      return false;
    }
    if (!needle) return true;
    const hay = `${c.name} ${c.description ?? ""} ${c.objective ?? ""} ${c.state}`.toLowerCase();
    return hay.includes(needle);
  });
}

// ============================================================================
// 8. Admin Distribution UTC Period Presets & Preview CSV Export
// ============================================================================

export type DistributionUtcPreset =
  "PREVIOUS_MONTH_UTC" | "LAST_7_DAYS_UTC" | "MONTH_TO_DATE_CLOSED_UTC";

function toDatetimeLocalValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function computeUtcDistributionPeriodPreset(
  preset: DistributionUtcPreset,
  now: Date = new Date(),
): {
  startIso: string;
  endIso: string;
  startLocalInput: string;
  endLocalInput: string;
} {
  let start: Date;
  let end: Date;

  if (preset === "PREVIOUS_MONTH_UTC") {
    const y = now.getUTCFullYear();
    const m = now.getUTCMonth();
    start = new Date(Date.UTC(y, m - 1, 1, 0, 0, 0, 0));
    end = new Date(Date.UTC(y, m, 1, 0, 0, 0, 0));
  } else if (preset === "MONTH_TO_DATE_CLOSED_UTC") {
    const y = now.getUTCFullYear();
    const m = now.getUTCMonth();
    start = new Date(Date.UTC(y, m, 1, 0, 0, 0, 0));
    end = new Date(Math.max(start.getTime() + 60_000, now.getTime() - 60_000));
  } else {
    end = new Date(now.getTime() - 60_000);
    start = new Date(end.getTime() - 7 * 24 * 60 * 60_000);
  }

  return {
    startIso: start.toISOString(),
    endIso: end.toISOString(),
    startLocalInput: toDatetimeLocalValue(start),
    endLocalInput: toDatetimeLocalValue(end),
  };
}

export function buildDistributionPreviewCsv(
  allocations: ReadonlyArray<{ userId: string; category?: string; amountMinor: string }>,
  handlesById: Record<string, string> = {},
): string {
  const header = ["participant_id", "handle", "category", "amount_minor_eur", "currency"].join(",");
  const rows = allocations.map((row) =>
    [
      csvSafeCell(row.userId),
      csvSafeCell(handlesById[row.userId] ? `@${handlesById[row.userId]}` : ""),
      csvSafeCell(row.category ?? ""),
      csvSafeCell(row.amountMinor),
      "EUR",
    ].join(","),
  );
  return [header, ...rows].join("\n");
}
