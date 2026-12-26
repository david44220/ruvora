import "dotenv/config";
import { db } from "../src/server/db";
import { appEnvironment } from "../src/server/environment";
import { getPublicOperationalStatus } from "../src/server/pass20";
import { getPublicSigningKeyDocument } from "../src/server/security/ed25519";
import { extractAdminAllowedCidrs } from "../src/server/security/pass23-primitives";

/**
 * Operator CLI: `pnpm security:audit-report`
 * Generates a consolidated zero-PII security posture telemetry report directly
 * from PostgreSQL without exposing any email, secret, IBAN, or raw token.
 */
async function main() {
  const now = new Date();
  const cutoff24h = new Date(now.getTime() - 24 * 60 * 60_000);
  const cutoff7d = new Date(now.getTime() - 7 * 24 * 60 * 60_000);

  const [
    status,
    signingKey,
    totalUsers,
    mfaUsers,
    passkeyOnlyUsers,
    stepUpUsers,
    adminRows,
    activeStaffSessions,
    activeCanaries,
    trippedCanaries,
    watermarks7d,
    panicLocks24h,
    adminIpBlocks24h,
    canaryTrips24h,
  ] = await Promise.all([
    getPublicOperationalStatus(),
    Promise.resolve(getPublicSigningKeyDocument()),
    db.user.count({ where: { anonymizedAt: null } }),
    db.user.count({ where: { anonymizedAt: null, mfaEnabledAt: { not: null } } }),
    db.user.count({ where: { anonymizedAt: null, passkeyOnlyLogin: true } }),
    db.user.count({ where: { anonymizedAt: null, requireNewDeviceStepUp: true } }),
    db.user.findMany({
      where: { anonymizedAt: null, roles: { has: "ADMIN" } },
      select: { adminAllowedCidrs: true },
    }),
    db.session.count({
      where: { expiresAt: { gt: now }, user: { roles: { has: "ADMIN" }, suspended: false } },
    }),
    db.watchOnlyViewKey.count({ where: { isCanary: true, revokedAt: null } }),
    db.watchOnlyViewKey.count({ where: { isCanary: true, canaryTrippedCount: { gt: 0 } } }),
    db.forensicExportWatermark.count({ where: { createdAt: { gte: cutoff7d } } }),
    db.auditLog.count({
      where: { action: "ACCOUNT_PANIC_LOCKED", createdAt: { gte: cutoff24h } },
    }),
    db.auditLog.count({
      where: { action: "ADMIN_IP_BLOCKED", createdAt: { gte: cutoff24h } },
    }),
    db.auditLog.count({
      where: { action: "CANARY_HONEYTOKEN_TRIPPED", createdAt: { gte: cutoff24h } },
    }),
  ]);

  const adminUsers = adminRows.length;
  const adminWithCidr = adminRows.filter(
    (r) => extractAdminAllowedCidrs(r.adminAllowedCidrs).length > 0,
  ).length;

  const report = {
    schema: "ruvora.security_audit_report.v1",
    generatedAt: now.toISOString(),
    environment: appEnvironment(),
    zeroPiiGuarantee: true,
    operationalStatus: status.status,
    ledgerBalanced: status.ledger.balanced,
    withdrawalsPaused: status.withdrawalsPaused,
    ed25519KeyId: signingKey.keyId,
    merkleCheckpointSequence: status.merkleCheckpoint?.sequence ?? 0,
    proofOfLiabilitiesAccounts: status.proofOfLiabilities.includedAccountsCount,
    adoption: {
      activeUsers: totalUsers,
      mfaEnrolledUsers: mfaUsers,
      passkeyOnlyLockedUsers: passkeyOnlyUsers,
      newDeviceStepUpUsers: stepUpUsers,
      adminAccounts: adminUsers,
      adminAccountsWithCidrAllowlist: adminWithCidr,
      activeStaffSessions,
    },
    zeroTrustTelemetry: {
      activeCanaryHoneytokens: activeCanaries,
      trippedCanaryHoneytokens: trippedCanaries,
      forensicWatermarksIssued7d: watermarks7d,
      panicLocks24h,
      adminIpBlocks24h,
      canaryTrips24h,
    },
  };

  console.log(JSON.stringify(report, null, 2));
  await db.$disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await db.$disconnect();
  process.exit(1);
});
