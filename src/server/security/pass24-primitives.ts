import { createHash } from "node:crypto";
import { assert } from "../errors";
import { isDisallowedHost } from "../validation";
import {
  classifyAuditSeverity,
  effectiveIdleTimeoutMinutes,
  formatCefAuditLine,
  formatNdjsonAuditLine,
  validateUrlPreflightPure,
  type SiemAuditEventInput,
  type UrlPreflightResult,
} from "../../lib/pass24";

export const SESSION_TOUCH_THROTTLE_MS = 60_000;

/**
 * Checks whether a session's sliding idle timeout has elapsed.
 * Admin sessions are strictly capped at 120 minutes regardless of preference.
 */
export function isSessionIdleExpired(
  lastActiveAt: Date,
  configuredMinutes: number | null | undefined,
  roles: readonly string[],
  nowMs = Date.now(),
): { expired: boolean; effectiveMinutes: number } {
  const effectiveMinutes = effectiveIdleTimeoutMinutes(configuredMinutes, roles);
  const idleMs = nowMs - lastActiveAt.getTime();
  return {
    expired: idleMs > effectiveMinutes * 60_000,
    effectiveMinutes,
  };
}

/**
 * Prevents deleting the last passkey when Passkey-Only Sign-In Lock is active (anti-self-lockout).
 */
export function assertPasskeyDeletableWithLock(
  passkeyOnlyLogin: boolean,
  remainingPasskeysCount: number,
): void {
  if (passkeyOnlyLogin && remainingPasskeysCount <= 1) {
    assert(
      false,
      "LAST_PASSKEY_LOCKED",
      "Disable Passkey-Only Sign-In Lock or register another passkey before deleting your last passkey.",
      409,
    );
  }
}

export function pseudonymizeAuditActor(actorId: string | null | undefined): string | null {
  if (!actorId) return null;
  const h = createHash("sha256").update(`ruvora:siem-actor:${actorId}`).digest("hex").slice(0, 12);
  return `usr_${h}`;
}

/**
 * Builds a zero-PII summary string from AuditLog details JSON (strips emails, secrets, tokens).
 */
export function buildSafeSiemSummary(details: unknown): string {
  if (!details || typeof details !== "object" || Array.isArray(details)) return "";
  const forbiddenKeys = /email|password|secret|token|iban|ciphertext|phrase|code/i;
  const parts: string[] = [];
  for (const [k, v] of Object.entries(details as Record<string, unknown>)) {
    if (forbiddenKeys.test(k)) continue;
    if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
      const val = String(v);
      if (/@/.test(val)) continue;
      parts.push(`${k}=${val.slice(0, 64)}`);
    }
    if (parts.length >= 6) break;
  }
  return parts.join("; ");
}

export function auditRowToSiemInput(row: {
  id: string;
  actorId: string | null;
  action: string;
  targetId: string | null;
  details: unknown;
  createdAt: Date;
}): SiemAuditEventInput {
  return {
    id: row.id,
    createdAtIso: row.createdAt.toISOString(),
    action: row.action,
    actorPseudonym: pseudonymizeAuditActor(row.actorId),
    targetId: row.targetId ? row.targetId.slice(0, 64) : null,
    severity: classifyAuditSeverity(row.action),
    summary: buildSafeSiemSummary(row.details),
  };
}

export function formatAuditRowsAsSiem(
  rows: {
    id: string;
    actorId: string | null;
    action: string;
    targetId: string | null;
    details: unknown;
    createdAt: Date;
  }[],
  format: "ndjson" | "cef",
): string {
  const lines = rows.map((row) => {
    const ev = auditRowToSiemInput(row);
    return format === "cef" ? formatCefAuditLine(ev) : formatNdjsonAuditLine(ev);
  });
  return lines.join("\n") + (lines.length ? "\n" : "");
}

/**
 * Stateless Zero-SSRF URL Pre-Flight check combining pure UX scoring with
 * server-authoritative `isDisallowedHost` IPv4/IPv6/hex-mapped SSRF guard.
 * Performs ZERO outbound HTTP requests.
 */
export function runStatelessUrlPreflight(rawUrl: string): UrlPreflightResult {
  const base = validateUrlPreflightPure(rawUrl);
  if (base.hostname && isDisallowedHost(base.hostname)) {
    return {
      ...base,
      valid: false,
      normalizedUrl: null,
      score: Math.min(base.score, 30),
      checks: base.checks.map((c) => (c.id === "publicHost" ? { ...c, passed: false } : c)),
      rejectionReason: "PRIVATE_OR_LOCAL_HOST_BLOCKED",
    };
  }
  return base;
}
