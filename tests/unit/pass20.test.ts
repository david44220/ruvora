import { randomBytes } from "node:crypto";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it } from "vitest";
import { proxy } from "@/proxy";
import { isDisallowedHost, safeUrl } from "@/server/validation";
import { openSecret, sealSecret, validatePreviousEncryptionKeys } from "@/server/security/crypto";
import { canonicalizeJson, inspectVerifiableJsonArtifact } from "@/lib/pass18";
import {
  buildEventCompareCsv,
  buildProfileBackupJson,
  classifyAdminAuditCategory,
  computeCampaignBurnGuardrail,
  computeMfaWindowRemaining,
  computePayoutCooldownState,
  evaluatePasswordStrength,
  evaluateWebhookReplayWindow,
  filterAdminOpsWebhooks,
  matchesActivitySystemFilter,
  parseAndDiffProfileBackup,
  parseEventCompareSlugs,
  parseWebhookSignatureHeader,
} from "@/lib/pass20";
import { evaluatePreflightChecks } from "@/lib/preflight";
import { pass20En, pass20Fr } from "@/i18n/pass20";

const origPrimary = process.env.SECURITY_ENCRYPTION_KEY;
const origPrevious = process.env.SECURITY_PREVIOUS_ENCRYPTION_KEYS;

afterEach(() => {
  if (origPrimary === undefined) delete process.env.SECURITY_ENCRYPTION_KEY;
  else process.env.SECURITY_ENCRYPTION_KEY = origPrimary;
  if (origPrevious === undefined) delete process.env.SECURITY_PREVIOUS_ENCRYPTION_KEYS;
  else process.env.SECURITY_PREVIOUS_ENCRYPTION_KEYS = origPrevious;
});

describe("Pass 20 — Bank-Grade Security Hardening & Zero-Trust Controls", () => {
  it("enforces Zero-Trust COOP/CORP/Permissions-Policy on app pages while keeping /embed/* and /share-card/* cross-origin safe", () => {
    const appRes = proxy(new NextRequest("http://localhost:3000/app/security"));
    expect(appRes.headers.get("Cross-Origin-Opener-Policy")).toBe("same-origin");
    expect(appRes.headers.get("Cross-Origin-Resource-Policy")).toBe("same-origin");
    expect(appRes.headers.get("X-Frame-Options")).toBe("DENY");
    expect(appRes.headers.get("Permissions-Policy")).toContain("payment=()");
    expect(appRes.headers.get("Permissions-Policy")).toContain("usb=()");

    const embedRes = proxy(new NextRequest("http://localhost:3000/embed/mira"));
    expect(embedRes.headers.get("Cross-Origin-Resource-Policy")).toBe("cross-origin");
    expect(embedRes.headers.get("Cross-Origin-Opener-Policy")).toBe("unsafe-none");
    expect(embedRes.headers.get("Content-Security-Policy")).toContain("frame-ancestors *");

    const cardRes = proxy(new NextRequest("http://localhost:3000/share-card/profile/mira"));
    expect(cardRes.headers.get("Cross-Origin-Resource-Policy")).toBe("cross-origin");
  });

  it("blocks all private, loopback, metadata, multicast, and IPv4-mapped IPv6 SSRF hosts in validation.ts", () => {
    const blockedHosts = [
      "localhost",
      "api.localhost",
      "service.internal",
      "printer.local",
      "router.home.arpa",
      "box.lan",
      "metadata.google.internal",
      "127.0.0.1",
      "10.0.0.1",
      "172.16.5.10",
      "192.168.1.1",
      "169.254.169.254",
      "100.64.0.1",
      "0.0.0.0",
      "192.0.2.1",
      "198.18.0.1",
      "224.0.0.1",
      "255.255.255.255",
      "::1",
      "::",
      "fe80::1",
      "fc00::1",
      "fd12:3456::1",
      "ff02::1",
      "::ffff:127.0.0.1",
      "::ffff:169.254.169.254",
      "::ffff:172.16.0.1",
      "::ffff:100.64.0.1",
      "::ffff:7f00:1", // hex IPv4-mapped 127.0.0.1
      "::ffff:a9fe:a9fe", // hex IPv4-mapped 169.254.169.254
    ];
    for (const h of blockedHosts) {
      expect(isDisallowedHost(h), `Expected host to be blocked: ${h}`).toBe(true);
    }
    expect(safeUrl.safeParse("https://example.com/campaign").success).toBe(true);
    expect(safeUrl.safeParse("http://example.com/campaign").success).toBe(false);
    expect(safeUrl.safeParse("https://[::ffff:169.254.169.254]/latest/meta-data/").success).toBe(
      false,
    );
    expect(safeUrl.safeParse("https://user:pass@example.com/").success).toBe(false);
  });

  it("supports zero-downtime AES-256-GCM key rotation via SECURITY_PREVIOUS_ENCRYPTION_KEYS fail-closed", () => {
    const keyV1 = randomBytes(32).toString("base64");
    const keyV2 = randomBytes(32).toString("base64");

    process.env.SECURITY_ENCRYPTION_KEY = keyV1;
    delete process.env.SECURITY_PREVIOUS_ENCRYPTION_KEYS;
    const oldBox = sealSecret("totp-secret-payload", "mfa:user-1");

    // Rotate active key to keyV2 while keeping keyV1 in SECURITY_PREVIOUS_ENCRYPTION_KEYS
    process.env.SECURITY_ENCRYPTION_KEY = keyV2;
    process.env.SECURITY_PREVIOUS_ENCRYPTION_KEYS = keyV1;
    expect(validatePreviousEncryptionKeys()).toHaveLength(1);
    expect(openSecret(oldBox, "mfa:user-1")).toBe("totp-secret-payload");
    // AAD context mismatch still fails closed
    expect(() => openSecret(oldBox, "mfa:user-2")).toThrow();

    // New encryptions always use primary keyV2 (decryptable without keyV1)
    const newBox = sealSecret("fresh-secret", "mfa:user-1");
    delete process.env.SECURITY_PREVIOUS_ENCRYPTION_KEYS;
    expect(openSecret(newBox, "mfa:user-1")).toBe("fresh-secret");
    expect(() => openSecret(oldBox, "mfa:user-1")).toThrow();

    // Malformed rotation key fails closed
    process.env.SECURITY_PREVIOUS_ENCRYPTION_KEYS = "not-a-valid-32-byte-key";
    expect(() => validatePreviousEncryptionKeys()).toThrow();

    const preflightBad = evaluatePreflightChecks({
      APP_ENV: "production",
      DATABASE_URL: "postgresql://u:p@db.example.com:5432/ruvora",
      APP_URL: "https://ruvora.example.com",
      SECURITY_ENCRYPTION_KEY: keyV2,
      SECURITY_PREVIOUS_ENCRYPTION_KEYS: "bad",
    });
    expect(preflightBad.checks.find((c) => c.id === "previous_encryption_keys")?.status).toBe(
      "FAIL",
    );
  });

  it("computes Anti-ATO 60-minute payout cooldown and Admin 15-minute MFA countdown deterministically", () => {
    const now = Date.parse("2026-12-23T12:00:00.000Z");
    const active = computePayoutCooldownState(
      { action: "PASSWORD_CHANGED", createdAt: new Date(now - 15 * 60_000) },
      now,
    );
    expect(active.active).toBe(true);
    expect(active.remainingMinutes).toBe(45);
    expect(active.triggerAction).toBe("PASSWORD_CHANGED");

    const expired = computePayoutCooldownState(
      { action: "PASSWORD_RESET", createdAt: new Date(now - 61 * 60_000) },
      now,
    );
    expect(expired.active).toBe(false);
    expect(expired.remainingMinutes).toBe(0);

    const mfa = computeMfaWindowRemaining(new Date(now + 125_000).toISOString(), now);
    expect(mfa.active).toBe(true);
    expect(mfa.formattedMmSs).toBe("02:05");
    expect(computeMfaWindowRemaining(new Date(now - 1000).toISOString(), now).active).toBe(false);
  });

  it("inspects ruvora.ledger_solvency_proof.v1 and detects both balanced proofs and tampered totals", () => {
    const payload = {
      schema: "ruvora.ledger_solvency_proof.v1",
      environment: "DEVELOPMENT_SIMULATED",
      checkedAt: "2026-12-23T12:00:00.000Z",
      currency: "EUR",
      transactionCount: 12,
      entryCount: 24,
      unbalancedTransactions: 0,
      netSumMinor: "0",
      balanced: true,
      accountClasses: [
        { accountType: "EXTERNAL_CLEARING", accountCount: 1, netMinor: "-10000" },
        { accountType: "ADVERTISER_AVAILABLE", accountCount: 1, netMinor: "10000" },
      ],
      disclaimer: "Development simulated",
    };
    const fakeHash = "a".repeat(64);
    const parsed = inspectVerifiableJsonArtifact(
      JSON.stringify({ payload, canonicalPayloadSha256: fakeHash }),
    );
    expect(parsed.kind).toBe("LEDGER_SOLVENCY_PROOF_V1");
    expect(parsed.zeroSumVerified).toBe(true);
    expect(parsed.canonicalTextToHash).toBe(canonicalizeJson(payload));
    expect(parsed.embeddedSha256).toBe(fakeHash);

    const tampered = inspectVerifiableJsonArtifact(
      JSON.stringify({
        payload: {
          ...payload,
          accountClasses: [
            { accountType: "EXTERNAL_CLEARING", accountCount: 1, netMinor: "-10000" },
            { accountType: "ADVERTISER_AVAILABLE", accountCount: 1, netMinor: "9999" },
          ],
        },
        canonicalPayloadSha256: fakeHash,
      }),
    );
    expect(tampered.zeroSumVerified).toBe(false);
  });

  it("evaluates password strength, BigInt campaign burn-rate guardrails, and webhook HMAC signatures", () => {
    expect(evaluatePasswordStrength("").tier).toBe("EMPTY");
    expect(evaluatePasswordStrength("short").tier).toBe("WEAK");
    expect(evaluatePasswordStrength("abcdefghijkl").tier).toBe("WEAK");
    expect(evaluatePasswordStrength("Abcdefgh1234").tier).toBe("GOOD");
    expect(evaluatePasswordStrength("Ruvora#2026!Secure").tier).toBe("STRONG");

    const healthy = computeCampaignBurnGuardrail({
      budgetMinor: "10000",
      spentMinor: "2000",
      dailyBudgetMinor: "1000",
      createdAtIso: "2026-12-21T00:00:00.000Z",
      nowMs: Date.parse("2026-12-23T00:00:00.000Z"),
    });
    expect(healthy.severity).toBe("HEALTHY");
    expect(healthy.utilizationPct).toBe(20);
    expect(healthy.remainingMinor).toBe("8000");

    const warn80 = computeCampaignBurnGuardrail({
      budgetMinor: "10000",
      spentMinor: "8200",
      dailyBudgetMinor: "1000",
    });
    expect(warn80.severity).toBe("WARNING_80");

    const crit95 = computeCampaignBurnGuardrail({
      budgetMinor: "10000",
      spentMinor: "9600",
      dailyBudgetMinor: "1000",
    });
    expect(crit95.severity).toBe("CRITICAL_95");

    const sig = parseWebhookSignatureHeader(`t=1766500000,v1=${"f".repeat(64)}`);
    expect(sig.validFormat).toBe(true);
    expect(sig.timestampSec).toBe(1766500000);
    expect(evaluateWebhookReplayWindow(1766500000, 1766500100).withinWindow).toBe(true);
    expect(evaluateWebhookReplayWindow(1766500000, 1766500900).withinWindow).toBe(false);
  });

  it("validates portable profile backups, event comparator OWASP CSV, admin/activity filters, and EN/FR parity", () => {
    const draft = {
      bio: "Design creator",
      category: "Design",
      profileTheme: "obsidian" as const,
      socialLinks: [{ platform: "YouTube", url: "https://youtube.com/@mira", followers: 5000 }],
      customLinks: [{ title: "Portfolio", url: "https://mira.example.com", pinned: true }],
      spotlightBanner: null,
      serviceOffers: [],
      partnershipAvailability: {
        status: "OPEN" as const,
        nextAvailableMonth: "2027-01",
        note: "Design collabs",
      },
    };
    const backup = buildProfileBackupJson(draft);
    expect(backup.schema).toBe("ruvora.profile_backup.v1");

    const diffOk = parseAndDiffProfileBackup(
      JSON.stringify({ ...backup, profile: { ...backup.profile, profileTheme: "champagne" } }),
      draft,
    );
    expect(diffOk.ok).toBe(true);
    if (diffOk.ok) {
      expect(diffOk.diffs.find((d) => d.field === "profileTheme")?.changed).toBe(true);
    }

    // Rejects accidental private email PII in partnershipAvailability note
    const badPii = parseAndDiffProfileBackup(
      JSON.stringify({
        ...backup,
        profile: {
          ...backup.profile,
          partnershipAvailability: { status: "OPEN", note: "Contact secret@private.test" },
        },
      }),
      draft,
    );
    expect(badPii.ok).toBe(false);

    // Event comparator slug parsing + OWASP CSV neutralization
    expect(
      parseEventCompareSlugs("creator-rush,summer-cup,INVALID!,creator-rush,third,fourth"),
    ).toEqual(["creator-rush", "summer-cup", "third"]);
    const csv = buildEventCompareCsv(
      [
        {
          id: "e1",
          slug: "creator-rush",
          title: '=HYPERLINK("http://evil")',
          description: "",
          state: "ACTIVE",
          isDemo: true,
          prizeBudgetMinor: "50000",
          startAt: "2026-12-01T00:00:00.000Z",
          endAt: "2026-12-31T00:00:00.000Z",
          configuration: { rewardTiers: [{ fromRank: 1, toRank: 1, shareBps: 10000 }] },
          _count: { memberships: 4 },
        },
      ],
      "fr",
    );
    expect(csv).toContain("'=HYPERLINK");

    // Admin Ops & Audit & Activity 4-system filters
    expect(
      filterAdminOpsWebhooks(
        [
          { attempts: 2, lastErrorCode: "E1" },
          { attempts: 5, lastErrorCode: "E2" },
        ],
        "DEAD_LETTER",
      ),
    ).toHaveLength(1);
    expect(classifyAdminAuditCategory("MFA_RECOVERY_CODES_REGENERATED")).toBe("SECURITY");
    expect(classifyAdminAuditCategory("PAYOUT_SETTLED")).toBe("FINANCE");
    expect(classifyAdminAuditCategory("CAMPAIGN_REVIEWED")).toBe("MODERATION");
    expect(matchesActivitySystemFilter({ state: "VALIDATED", type: "CLICK" }, "money")).toBe(true);
    expect(matchesActivitySystemFilter({ state: "REJECTED", type: "CLICK" }, "ru")).toBe(false);

    // EN/FR dictionary strict key parity
    expect(Object.keys(pass20En).sort()).toEqual(Object.keys(pass20Fr).sort());
  });
});
