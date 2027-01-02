import { createHash, randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { ZodError } from "zod";
import { EconomicError } from "../domains/economy/shared";
import { db } from "./db";
import { AppError, assert } from "./errors";
import {
  assertOrigin,
  changePassword,
  clientIp,
  getCurrentUser,
  limitRate,
  loginInteractive,
  logout,
  publicUser,
  register,
  requireUser,
  sessionCookieName,
} from "./auth";
import {
  getCreatorLinkClickStats,
  getPublicProfile,
  recordProfileLinkClick,
  saveProfile,
  saveProfileModules,
} from "./profiles";
import {
  createCampaign,
  duplicateCampaign,
  estimateCampaignAudience,
  fundCampaign,
  listCampaigns,
  reviewCampaign,
  submitCampaign,
  topUpCampaign,
  transitionCampaign,
} from "./campaigns";
import { reviewActivity, reverseActivity, submitActivity } from "./activities";
import {
  getEvent,
  joinEvent,
  listEvents,
  listManagedEvents,
  createEvent,
  reviewEvent,
  transitionEvent,
  fundEventPrize,
  disqualifyEventParticipant,
} from "./events";
import { commitDistribution, createDistributionPreview } from "./distributions";
import { getAdmin, getDashboard, setAccountHold, updateEconomicRules } from "./views";
import { z } from "zod";
import {
  ATTRIBUTION_COOKIE,
  VISITOR_COOKIE,
  startAttribution,
  bindAttribution,
  createShareLink,
  customizeShareLink,
} from "./attribution";
import { getCreatorAnalytics, getAdvertiserAnalytics, getGrowthAnalytics } from "./analytics";
import { createEventSettlementPreview, finalizeEventSettlement } from "./event-settlement";
import {
  beginMfaEnrollment,
  confirmMfaEnrollment,
  stepUp,
  recoverMfa,
  regenerateRecoveryCodes,
  lockAdminMfaSession,
  securityStatus,
  revokeSessions,
  revokeOtherSessions,
  listPersonalSecurityActivity,
  requireAdminMfaSession,
  requireFreshMfa,
} from "./security/mfa";
import {
  requestEmailVerification,
  requestPasswordReset,
  redeemEmailVerification,
  redeemPasswordReset,
  developmentMailbox,
} from "./security/email";
import { requestApproval, reviewApproval, listApprovals } from "./security/approvals";
import {
  depositAdvertiserBalance,
  refundAdvertiserDeposit,
  paymentSummary,
} from "./providers/payments";
import { listWebhookEvents, retryWebhook } from "./webhooks";
import { isDevelopment, validateRuntimeEnvironment } from "./environment";
import { safeReturnTo } from "../lib/navigation";
import { listQuests, claimQuest } from "./quests";
import { listNotifications, markNotificationsRead } from "./notifications";
import { beginAudienceVerification, confirmAudienceVerification } from "./audience-verify";
import { createPromoCode, listCreatorPromoCodes, updatePromoCodeRules } from "./promo-codes";
import {
  getAdvertiserIntegration,
  rotateAdvertiserIntegrationKey,
  triggerDevTestConversion,
  listAdvertiserWebhookEvents,
  sendSignedWebhookPing,
  listWorkspaceMembers,
  addWorkspaceMember,
  removeWorkspaceMember,
} from "./integrations";
import { exportAdvertiserAnalyticsCsv, streamWalletCsv } from "./export";
import { listAccessibleWorkspaces, listWorkspaceAuditLogs } from "./workspaces";
import { listPayoutRequests, requestPayout, reviewPayout, updateUserKycStatus } from "./payouts";
import { fileActivityDispute, listActivityDisputes, resolveActivityDispute } from "./disputes";
import { listUserEvidence } from "./evidence";
import {
  applyUgcBrief,
  listCreatorInvitations,
  listUgcDeliverables,
  listUgcMessages,
  postUgcMessage,
  respondCampaignInvitation,
  reviewUgcDeliverable,
  searchCreatorDirectory,
  sendCampaignInvitation,
  submitUgcDraft,
} from "./directory-ugc";
import { anonymizeUserAccount, exportUserGdprData } from "./gdpr";
import {
  beginPasskeyAuthentication,
  beginPasskeyRegistration,
  completePasskeyLogin,
  confirmPasskeyRegistration,
  deleteUserPasskey,
  listUserPasskeys,
  renameUserPasskey,
  verifyPasskeyAssertion,
} from "./security/passkeys";
import { logError, logWarn } from "./logger";
import {
  archiveShareLink,
  createBatchSubIdLinks,
  exportSubIdAnalyticsCsv,
  getPromoteHub,
  getReferralFunnel,
  quickStartPromote,
  recordSocialShareTelemetry,
  removeShowcaseItem,
  upsertShowcaseItem,
} from "./social-promote";
import {
  estimatePublicReachBudget,
  getExploreMarketplace,
  getLandingShowcase,
  getPublicCreatorsDirectory,
  getPublicDeals,
} from "./explore";
import { getPublicCampaignOffer } from "./offers";
import {
  createPostPlan,
  deletePostPlan,
  getNotificationPreferences,
  getPostPlanIcs,
  getPublicOptInLeaderboard,
  listPostPlans,
  queueWeeklyDigestForUser,
  updateNotificationPreferences,
  updatePostPlan,
} from "./retention";
import {
  deleteCreatorCollection,
  getPublicCollection,
  listCreatorCollections,
  upsertCreatorCollection,
} from "./collections";
import {
  cancelScheduledBroadcast,
  confirmAudienceSubscription,
  deleteAudienceSubscriber,
  exportCreatorAudienceCsv,
  listCreatorAudienceBroadcasts,
  listCreatorAudienceSubscribers,
  sendCreatorAudienceBroadcast,
  subscribeToCreatorAudience,
  unsubscribeAudience,
} from "./audience-capture";
import { listSavedCampaigns, toggleSavedCampaign } from "./saved-campaigns";
import { getAdminOpsHealth, retryFailedMailOutbox } from "./ops-health";
import { deleteUserAvatar } from "./avatars";
import {
  exportBrandInquiriesCsv,
  listCreatorBrandInquiries,
  schedulePostPlanFromInquiry,
  submitBrandInquiry,
  updateBrandInquiryStatus,
} from "./brand-inquiries";
import { claimGoalMilestoneXp, getCreatorGoalProgress, upsertCreatorGoal } from "./goals";
import { getPublicEventIcs } from "./events";
import {
  addCreatorToShortlist,
  bulkInviteShortlistToCampaign,
  createCreatorShortlist,
  deleteAdvertiserTemplate,
  deleteCreatorShortlist,
  duplicateAdvertiserTemplate,
  exportCreatorShortlistCsv,
  listAdvertiserTemplates,
  listCreatorShortlists,
  removeCreatorFromShortlist,
  saveAdvertiserTemplate,
  updateCreatorShortlist,
} from "./shortlists";
import {
  createCampaignShareReport,
  getPublicCampaignShareReport,
  listCampaignShareReports,
  revokeCampaignShareReport,
} from "./campaign-reports";
import {
  checkPublicHandleAvailability,
  createSavedOpportunityFilter,
  deleteSavedOpportunityFilter,
  exportActivityCsv,
  exportAdminAuditCsv,
  exportEventLeaderboardCsv,
  exportReferralsCsv,
  getAdvertiserCohortsAnalytics,
  getPublicPacksDirectory,
  getPublicTrustMetrics,
  listSavedOpportunityFilters,
} from "./pass15";
import {
  exportUnifiedEditorialCalendarIcs,
  generatePublicProfileVcard,
  getUnifiedEditorialCalendar,
} from "./pass16";
import { exportPersonalSecurityActivity, listAdminAudienceVerifications } from "./pass17";
import { exportVerifiableLedgerReceipt } from "./pass18";
import { exportEventSettlementProof, exportWorkspaceAuditCsv } from "./pass19";
import { exportPublicLedgerSolvencyProof, getPublicOperationalStatus } from "./pass20";
import {
  adminClearPanicLock,
  exportPersonalBalanceAttestation,
  exportPublicGovernanceChangelog,
  exportWalletReceiptsBundle,
  getAdminThreatRadar,
  toggleWithdrawalsCircuitBreaker,
  triggerAccountPanicLock,
} from "./pass21";
import {
  addSavedPayoutDestination,
  cancelPendingGuardRelaxation,
  clearAntiPhishingPhrase,
  createWatchOnlyViewKey,
  exportLedgerEntryMerkleProof,
  getAntiPhishingStatus,
  getOrCreatePublicMerkleCheckpoint,
  getSessionPolicy,
  getWithdrawalGuard,
  listSavedPayoutDestinations,
  listWatchOnlyViewKeys,
  revokeSavedPayoutDestination,
  revokeWatchOnlyViewKey,
  setAntiPhishingPhrase,
  updateSessionPolicy,
  updateWithdrawalGuard,
  userAgentDigest,
} from "./pass22";
import {
  adminLookupForensicWatermark,
  executeEmergencyNotMeLock,
  exportCreatorPerformanceAttestation,
  exportPersonalProofOfLiabilities,
  exportSecurityGuardUnlockIcs,
  getAdminIpAllowlist,
  getDeviceStepUpOverview,
  getPublicProofOfLiabilitiesRoot,
  inspectEmergencyActionToken,
  revokeTrustedDevice,
  updateAdminIpAllowlist,
  updateDeviceStepUpPolicy,
  verifyDeviceStepUpChallenge,
} from "./pass23";
import { assertAdminIpAllowed, stampForensicWatermark } from "./security/pass23-primitives";
import {
  evaluateUrlPreflightRequest,
  exportAdminAuditSiem,
  exportMemberAuditPackJson,
  exportMemberAuditPackPdf,
  exportPublicTransparencyBundle,
  getPasskeyLockAndIdlePolicy,
  listActiveStaffSessions,
  listMutedCampaignIds,
  muteCampaignForUser,
  retryFailedMailOutboxByPurpose,
  revokeStaffSession,
  runMfaReadinessDrill,
  unmuteCampaignForUser,
  updatePasskeyOnlyLogin,
  updateSessionIdleTimeout,
} from "./pass24";
import { assertMemberIpAllowed } from "./security/pass25-primitives";
import {
  activateTravelLock,
  addBlockedDomain,
  deleteBlockedDomain,
  exportAdminBackupAttestationJson,
  exportAdminUserDossierJson,
  exportAdminUserDossierPdf,
  exportColdRecoveryKitPdf,
  getAccountClosurePreflight,
  getMemberIpAllowlist,
  getTravelLockStatus,
  getWalletPeriodDelta,
  liftTravelLock,
  listBlockedDomains,
  revokeSelectedSessions,
  simulateWithdrawalGuard,
  updateMemberIpAllowlist,
} from "./pass25";
import { buildDigestEtagJsonResponse } from "./security/pass26-primitives";
import {
  createDocumentAnchor,
  deleteDocumentAnchor,
  evaluateServerEventPreflight,
  exportAdminAuditChainProof,
  exportDisputeTranscriptPdf,
  exportDocumentAnchorCertificate,
  exportSavedCampaignsCsv,
  exportWorkspaceExecutiveDigestCsv,
  exportWorkspaceExecutiveDigestPdf,
  listDocumentAnchors,
  simulateAdminSecurityPolicy,
  updateSavedCampaignNote,
} from "./pass26";
import {
  createCampaignTeamNote,
  createUserAlertRule,
  deleteCampaignTeamNote,
  deleteUserAlertRule,
  exportWeeklyBriefJson,
  exportWeeklyBriefPdf,
  listCampaignTeamNotes,
  listUserAlertRules,
  updateCampaignTeamNote,
  updateUserAlertRule,
} from "./pass27";
import {
  brandCounterSignAgreement,
  createCreatorStoreProduct,
  creatorSignInquiryAgreement,
  deleteCreatorStoreProduct,
  dryRunUserAlertRule,
  exportInquiryAgreementJson,
  exportStoreOrderReceipt,
  exportSupportTipReceipt,
  generateInquiryAgreementPdf,
  generateWorkspaceSubscriptionInvoicePdf,
  getAdminRevenuePnlReport,
  getInquiryAgreement,
  getPersonalDigestSchedule,
  getPublicCreatorStorefront,
  getWorkspaceSubscription,
  listActiveFeaturedCampaigns,
  listCreatorStoreManager,
  moderateCreatorSupportTip,
  precheckUgcDeliverable,
  purchaseCampaignFeaturedBoost,
  purchaseCampaignPriorityReview,
  purchaseCreatorStoreProduct,
  purchaseEventPriorityReview,
  sendCreatorSupportTip,
  updateCreatorStoreProduct,
  updatePersonalDigestSchedule,
  updateWorkspaceDigestSchedule,
  updateWorkspaceSubscription,
  upsertInquiryAgreement,
} from "./pass28";
import {
  applyWorkspaceVerifiedBadge,
  createCreatorStorePromoCode,
  deleteCreatorStorePromoCode,
  exportDealEscrowReceipt,
  fundPartnershipEscrow,
  generateCreatorSubscriptionInvoicePdf,
  getCreatorSpotlightStatus,
  getCreatorSubscription,
  getPublicPricingOverview,
  getWorkspaceVerifiedBadge,
  inviteEventCoHost,
  listAdminPendingVerifiedBadges,
  listCreatorStorePromoCodes,
  listDealEscrows,
  listEventCoHosts,
  listMyEventCoHostInvites,
  purchaseCreatorSpotlightBoost,
  respondEventCoHostInvite,
  reviewWorkspaceVerifiedBadge,
  revokeEventCoHost,
  settlePartnershipEscrow,
  submitEscrowDeliverable,
  updateCreatorStorePromoCode,
  updateCreatorSubscription,
  validatePublicStorePromoCode,
} from "./pass29";
import {
  cancelCreatorClubSubscription,
  cancelEmailChangeByToken,
  cancelMyPendingEmailChange,
  configureEscrowMilestones,
  confirmAntiHijackEmailChange,
  createCreatorBookingSlot,
  createCreatorClubTier,
  createCreatorStoreBundle,
  createMediaKitAccessLink,
  createUgcUsageLicense,
  createWorkspaceApiKey,
  exportAnnualTaxSummaryJson,
  exportClubSubscriptionReceiptJson,
  exportUgcLicenseJson,
  generateAnnualTaxSummaryPdf,
  generateAnnualTaxSummaryZip,
  generateUgcLicensePdf,
  getAnnualTaxSummary,
  getPendingEmailChange,
  getPublicCreatorClub,
  inspectPublicMediaKitAccess,
  listAdminEscrowDisputes,
  listCreatorBookingSlots,
  listCreatorClubManager,
  listCreatorStoreBundles,
  listMediaKitAccessLinks,
  listPublicBookingSlots,
  listUgcUsageLicenses,
  listUserTermsConsents,
  listWorkspaceApiKeys,
  openDealEscrowDispute,
  purchaseCreatorStoreBundle,
  requestAntiHijackEmailChange,
  requestBookingSlot,
  reviewAdminEscrowDispute,
  revokeMediaKitAccessLink,
  revokeWorkspaceApiKey,
  settleEscrowMilestone,
  submitMilestoneDeliverable,
  subscribeToCreatorClubTier,
  toggleCreatorClubTier,
  toggleCreatorStoreBundle,
  unlockPublicMediaKitAccess,
  updateCreatorBookingSlot,
} from "./pass30";
export async function readJson(request: Request): Promise<unknown> {
  assert(
    request.headers.get("content-type")?.split(";")[0] === "application/json",
    "JSON_REQUIRED",
    "Send application/json.",
    415,
  );
  const reader = request.body?.getReader();
  if (!reader) return {};
  let length = 0;
  const chunks: Uint8Array[] = [];
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    length += chunk.value.byteLength;
    if (length > 32768) {
      await reader.cancel();
      throw new AppError("BODY_TOO_LARGE", "Request exceeds 32 KB.", 413);
    }
    chunks.push(chunk.value);
  }
  const joined = Buffer.concat(chunks);
  try {
    return joined.length ? JSON.parse(joined.toString("utf8")) : {};
  } catch {
    throw new AppError("INVALID_JSON", "Request body is not valid JSON.");
  }
}
export function response(value: unknown, requestId: string, status = 200) {
  return new NextResponse(
    JSON.stringify(value, (_, item) => (typeof item === "bigint" ? item.toString() : item)),
    {
      status,
      headers: {
        "content-type": "application/json",
        "cache-control": "no-store, private",
        pragma: "no-cache",
        "x-content-type-options": "nosniff",
        "cross-origin-resource-policy": "same-origin",
        "x-request-id": requestId,
      },
    },
  );
}
function csvResponse(csv: string, filename: string, requestId: string, watermarkCode?: string) {
  return new NextResponse(csv, {
    status: 200,
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${filename}"`,
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "x-request-id": requestId,
      ...(watermarkCode ? { "x-ruvora-watermark": watermarkCode } : {}),
    },
  });
}
export async function handleApi(request: NextRequest, path: string[]) {
  const requestId = randomUUID();
  const route = path.join("/");
  const ip = clientIp(request);
  const tokens = {
    attributionToken: request.cookies.get(ATTRIBUTION_COOKIE)?.value,
    visitorToken: request.cookies.get(VISITOR_COOKIE)?.value,
  };
  const cookieName = sessionCookieName();
  const sessionToken =
    request.cookies.get(cookieName)?.value ?? request.cookies.get("ruvora_session")?.value;
  try {
    if (route !== "health") validateRuntimeEnvironment();
    if (request.method === "GET") {
      if (path[0] === "admin") {
        const adminCandidate = await requireUser();
        await assertAdminIpAllowed(adminCandidate, ip);
      }
      if (
        sessionToken &&
        [
          "dashboard",
          "security",
          "wallet",
          "payouts",
          "disputes",
          "evidence",
          "analytics",
          "advertiser",
          "creator",
          "promote",
          "opportunities",
          "campaigns",
          "invitations",
          "ugc",
          "workspaces",
          "quests",
          "notifications",
          "directory",
          "saved-campaigns",
          "alerts",
          "admin",
        ].includes(path[0] ?? "") &&
        !route.startsWith("security/emergency-lock/")
      ) {
        const memberCandidate = await getCurrentUser();
        if (memberCandidate) {
          await assertMemberIpAllowed(memberCandidate, ip);
        }
      }
      if (route === "health") return response({ status: "ok", service: "ruvora" }, requestId);
      if (route === "ready") {
        await db.$queryRaw`SELECT 1`;
        if (!isDevelopment())
          assert(
            (await db.ledgerTransaction.count({ where: { isDemo: true } })) === 0 &&
              (await db.user.count({ where: { isDemo: true } })) === 0,
            "DEMO_PRODUCTION_BLOCKED",
            "A production database must not contain development seed records.",
            503,
          );
        const configured = await db.economicRule.count({ where: { active: true } });
        assert(configured > 0, "NOT_READY", "Economic policy configuration is required.", 503);
        return response(
          { status: "ready", database: "connected", policy: "configured" },
          requestId,
        );
      }
      if (route === "session") {
        const user = await getCurrentUser();
        return response({ user: user ? publicUser(user) : null }, requestId);
      }
      if (route === "explore") {
        await limitRate("explore-ip", ip, 120, 60);
        const sp = request.nextUrl.searchParams;
        return response(
          await getExploreMarketplace({
            q: sp.get("q") || undefined,
            objective: sp.get("objective") || undefined,
            platform: sp.get("platform") || undefined,
            country: sp.get("country") || undefined,
            category: sp.get("category") || undefined,
          }),
          requestId,
        );
      }
      if (route === "deals") {
        await limitRate("deals-ip", ip, 120, 60);
        const sp = request.nextUrl.searchParams;
        return response(
          await getPublicDeals({
            q: sp.get("q") || undefined,
            category: sp.get("category") || undefined,
            platform: sp.get("platform") || undefined,
          }),
          requestId,
        );
      }
      if (route === "creators") {
        await limitRate("creators-dir-ip", ip, 120, 60);
        const sp = request.nextUrl.searchParams;
        return response(
          await getPublicCreatorsDirectory({
            q: sp.get("q") || undefined,
            category: sp.get("category") || undefined,
            country: sp.get("country") || undefined,
            platform: sp.get("platform") || undefined,
            availability: sp.get("availability") || undefined,
            verified: sp.get("verified") || undefined,
            openToBrands: sp.get("openToBrands") || undefined,
            hasRateCard: sp.get("hasRateCard") || undefined,
            pro: sp.get("pro") || undefined,
            store: sp.get("store") || undefined,
            sponsored: sp.get("sponsored") || undefined,
            sort: sp.get("sort") || undefined,
          }),
          requestId,
        );
      }
      if (route === "public/reach-estimator") {
        await limitRate("reach-est-ip", ip, 120, 60);
        const sp = request.nextUrl.searchParams;
        return response(
          await estimatePublicReachBudget({
            country: sp.get("country") || undefined,
            category: sp.get("category") || undefined,
            platform: sp.get("platform") || undefined,
            verifiedOnly: sp.get("verifiedOnly") || undefined,
            objective: sp.get("objective") || undefined,
            budgetMinor: sp.get("budgetMinor") || undefined,
            unitCostMinor: sp.get("unitCostMinor") || undefined,
          }),
          requestId,
        );
      }
      if (path[0] === "public" && path[1] === "reports" && path.length === 3) {
        await limitRate("public-report-ip", ip, 90, 60);
        return response(await getPublicCampaignShareReport(path[2]!), requestId);
      }
      if (route === "public/trust-metrics") {
        await limitRate("trust-metrics-ip", ip, 120, 60);
        return response(await getPublicTrustMetrics(), requestId);
      }
      if (route === "public/economy/solvency-proof") {
        await limitRate("solvency-proof-ip", ip, 90, 60);
        const proof = await exportPublicLedgerSolvencyProof();
        const download = request.nextUrl.searchParams.get("download") === "1";
        const etagSeedHex = createHash("sha256")
          .update(
            `solvency:${proof.payload.transactionCount}:${proof.payload.entryCount}:${proof.payload.netSumMinor}:${proof.payload.unbalancedTransactions}`,
          )
          .digest("hex");
        return buildDigestEtagJsonResponse({
          bodyText: JSON.stringify(proof, null, 2),
          ifNoneMatch: download ? null : request.headers.get("if-none-match"),
          etagSeedHex,
          cacheControl: "no-store, private",
          extraHeaders: {
            pragma: "no-cache",
            "cross-origin-resource-policy": "same-origin",
            "x-canonical-payload-sha256": proof.canonicalPayloadSha256,
            "x-ruvora-signature-ed25519": proof.signature.signatureBase64Url,
            "x-request-id": requestId,
            ...(download
              ? {
                  "content-disposition": `attachment; filename="ruvora-ledger-solvency-proof-${proof.payload.checkedAt.slice(0, 10)}.json"`,
                }
              : {}),
          },
        });
      }
      if (route === "public/economy/governance-changelog") {
        await limitRate("governance-changelog-ip", ip, 90, 60);
        const changelog = await exportPublicGovernanceChangelog();
        const download = request.nextUrl.searchParams.get("download") === "1";
        return new NextResponse(changelog.body, {
          status: 200,
          headers: {
            "content-type": "application/json; charset=utf-8",
            "cache-control": "no-store, private",
            pragma: "no-cache",
            "x-content-type-options": "nosniff",
            "cross-origin-resource-policy": "same-origin",
            "x-canonical-payload-sha256": changelog.canonicalPayloadSha256,
            "x-ruvora-signature-ed25519": changelog.ed25519Signature,
            "x-request-id": requestId,
            ...(download
              ? {
                  "content-disposition": `attachment; filename="${changelog.filename}"`,
                }
              : {}),
          },
        });
      }
      if (route === "public/economy/merkle-checkpoint") {
        await limitRate("merkle-checkpoint-ip", ip, 90, 60);
        const checkpoint = await getOrCreatePublicMerkleCheckpoint();
        const download = request.nextUrl.searchParams.get("download") === "1";
        return buildDigestEtagJsonResponse({
          bodyText: JSON.stringify(checkpoint, null, 2),
          ifNoneMatch: download ? null : request.headers.get("if-none-match"),
          etagSeedHex: checkpoint.canonicalPayloadSha256,
          cacheControl: "no-store, private",
          extraHeaders: {
            pragma: "no-cache",
            "cross-origin-resource-policy": "same-origin",
            "x-canonical-payload-sha256": checkpoint.canonicalPayloadSha256,
            "x-ruvora-signature-ed25519": checkpoint.signature.signatureBase64Url,
            "x-request-id": requestId,
            ...(download
              ? {
                  "content-disposition": `attachment; filename="ruvora-merkle-checkpoint-seq-${checkpoint.payload.sequence}.json"`,
                }
              : {}),
          },
        });
      }
      if (route === "public/economy/pol-root") {
        await limitRate("pol-root-ip", ip, 90, 60);
        return response(await getPublicProofOfLiabilitiesRoot(), requestId);
      }
      if (path[0] === "public" && path[1] === "security-alert" && path.length === 3) {
        await limitRate("sec-alert-inspect-ip", ip, 60, 60);
        // Safe-GET: 100% read-only inspection (zero state mutation on GET!)
        return response(await inspectEmergencyActionToken(path[2]!), requestId);
      }
      if (route === "public/status") {
        await limitRate("public-status-ip", ip, 120, 60);
        const statusSnap = await getPublicOperationalStatus();
        const download = request.nextUrl.searchParams.get("download") === "1";
        const etagSeedHex = createHash("sha256")
          .update(
            `status:${statusSnap.status}:${statusSnap.ledger.balanced}:${statusSnap.ledger.netSumMinor}:${statusSnap.ledger.transactionCount}:${statusSnap.withdrawalsPaused}`,
          )
          .digest("hex");
        return buildDigestEtagJsonResponse({
          bodyText: JSON.stringify(statusSnap, null, 2),
          ifNoneMatch: download ? null : request.headers.get("if-none-match"),
          etagSeedHex,
          cacheControl: "no-store, private",
          extraHeaders: {
            pragma: "no-cache",
            "cross-origin-resource-policy": "same-origin",
            "x-canonical-payload-sha256": statusSnap.integrity.canonicalPayloadSha256,
            ...(statusSnap.signature?.signatureBase64Url
              ? { "x-ruvora-signature-ed25519": statusSnap.signature.signatureBase64Url }
              : {}),
            "x-request-id": requestId,
            ...(download
              ? {
                  "content-disposition": `attachment; filename="ruvora-system-status-${statusSnap.checkedAt.slice(0, 10)}.json"`,
                }
              : {}),
          },
        });
      }
      if (route === "public/transparency-bundle.json") {
        await limitRate("public-transparency-ip", ip, 60, 60);
        const bundle = await exportPublicTransparencyBundle();
        const download = request.nextUrl.searchParams.get("download") === "1";
        const etagSeedHex = createHash("sha256")
          .update(
            `transparency:${bundle.envelope.payload.systemStatus.operational}:${bundle.envelope.payload.solvency.netSumMinor}:${bundle.envelope.payload.merkleCheckpoint.rootHash}:${bundle.envelope.payload.proofOfLiabilitiesRoot?.rootHash ?? "none"}`,
          )
          .digest("hex");
        return buildDigestEtagJsonResponse({
          bodyText: bundle.body,
          ifNoneMatch: download ? null : request.headers.get("if-none-match"),
          etagSeedHex,
          cacheControl: "public, max-age=30, must-revalidate",
          extraHeaders: {
            "x-canonical-payload-sha256": bundle.canonicalPayloadSha256,
            "x-ruvora-signature-ed25519": bundle.signatureEd25519,
            "x-request-id": requestId,
            ...(download
              ? { "content-disposition": `attachment; filename="${bundle.filename}"` }
              : {}),
          },
        });
      }
      if (route === "public/packs") {
        await limitRate("public-packs-ip", ip, 120, 60);
        const sp = request.nextUrl.searchParams;
        return response(
          await getPublicPacksDirectory({
            q: sp.get("q") || undefined,
            category: sp.get("category") || undefined,
            creator: sp.get("creator") || undefined,
            verified: sp.get("verified") || undefined,
            sort: sp.get("sort") || undefined,
          }),
          requestId,
        );
      }
      if (route === "public/handle-available") {
        const sp = request.nextUrl.searchParams;
        const user = await getCurrentUser();
        return response(
          await checkPublicHandleAvailability(sp.get("handle") || "", ip, user?.id),
          requestId,
        );
      }
      if (
        path[0] === "public" &&
        path[1] === "profiles" &&
        path.length === 4 &&
        path[3] === "vcard"
      ) {
        const { filename, vcard } = await generatePublicProfileVcard(path[2]!, ip);
        return new NextResponse(vcard, {
          status: 200,
          headers: {
            "content-type": "text/vcard; charset=utf-8",
            "content-disposition": `attachment; filename="${filename}"`,
            "cache-control": "public, max-age=300",
            "x-content-type-options": "nosniff",
            "x-request-id": requestId,
          },
        });
      }
      if (route === "creator/calendar") {
        return response(await getUnifiedEditorialCalendar(await requireUser()), requestId);
      }
      if (route === "creator/calendar/ics") {
        const { filename, ics } = await exportUnifiedEditorialCalendarIcs(await requireUser());
        return new NextResponse(ics, {
          status: 200,
          headers: {
            "content-type": "text/calendar; charset=utf-8",
            "content-disposition": `attachment; filename="${filename}"`,
            "cache-control": "no-store",
            "x-content-type-options": "nosniff",
            "x-request-id": requestId,
          },
        });
      }
      if (route === "opportunities/filters") {
        return response(await listSavedOpportunityFilters(await requireUser()), requestId);
      }
      if (route === "referrals/export") {
        const { filename, csv } = await exportReferralsCsv(
          await requireUser(),
          request.nextUrl.searchParams.get("range"),
        );
        return csvResponse(csv, filename, requestId);
      }
      if (route === "activity/export") {
        const sp = request.nextUrl.searchParams;
        const { filename, csv } = await exportActivityCsv(
          await requireUser(),
          sp.get("range"),
          sp.get("status"),
        );
        return csvResponse(csv, filename, requestId);
      }
      if (
        path[0] === "events" &&
        path.length === 4 &&
        path[2] === "leaderboard" &&
        path[3] === "export"
      ) {
        const { filename, csv } = await exportEventLeaderboardCsv(await requireUser(), path[1]!);
        return csvResponse(csv, filename, requestId);
      }
      if (route === "admin/audit/export") {
        const adminUser = await requireUser();
        if (!isDevelopment()) await requireAdminMfaSession(adminUser, sessionToken);
        const sp = request.nextUrl.searchParams;
        const { filename, csv } = await exportAdminAuditCsv(adminUser, {
          action: sp.get("action") || undefined,
          from: sp.get("from") || undefined,
          to: sp.get("to") || undefined,
        });
        const csvSha = createHash("sha256").update(csv, "utf8").digest("hex");
        const wm = await stampForensicWatermark(adminUser.id, "ADMIN_AUDIT_CSV", csvSha);
        return csvResponse(csv, filename, requestId, wm.code);
      }
      if (route === "landing/showcase") {
        await limitRate("showcase-ip", ip, 120, 60);
        return response(await getLandingShowcase(), requestId);
      }
      if (route === "profiles/link-clicks")
        return response(await getCreatorLinkClickStats(await requireUser()), requestId);
      if (path[0] === "profiles" && path.length === 2)
        return response(await getPublicProfile(path[1]!), requestId);
      if (route === "payments/account") {
        const data = await paymentSummary(await requireUser());
        return response({ ...data, development: data.developmentFundingAvailable }, requestId);
      }
      if (route === "admin/webhooks") {
        const user = await requireUser();
        if (!isDevelopment()) await requireAdminMfaSession(user, sessionToken);
        return response(await listWebhookEvents(user), requestId);
      }
      if (route === "events/manage")
        return response(await listManagedEvents(await requireUser()), requestId);
      if (route === "security") {
        const user = await requireUser();
        const [
          secStatus,
          travelLock,
          memberIpAllowlist,
          anchorsRes,
          activityRes,
          emailChangeRes,
          termsConsentsRes,
        ] = await Promise.all([
          securityStatus(user, sessionToken),
          getTravelLockStatus(user),
          getMemberIpAllowlist(user, ip),
          listDocumentAnchors(user),
          listPersonalSecurityActivity(user, { highRiskOnly: false }),
          getPendingEmailChange(user),
          listUserTermsConsents(user),
        ]);
        return response(
          {
            ...secStatus,
            travelLock,
            memberIpAllowlist,
            documentAnchors: anchorsRes.items,
            activityEvents: activityRes.events,
            pendingEmailChange: emailChangeRes.pending,
            termsConsents: termsConsentsRes.records,
            development: isDevelopment(),
          },
          requestId,
        );
      }
      if (route === "security/activity") {
        const highRiskOnly = request.nextUrl.searchParams.get("severity") === "HIGH";
        return response(
          await listPersonalSecurityActivity(await requireUser(), { highRiskOnly }),
          requestId,
        );
      }
      if (route === "security/activity/export") {
        await limitRate("sec-export-ip", ip, 20, 60);
        const rawFmt = request.nextUrl.searchParams.get("format");
        const fmt = rawFmt === "json" ? "json" : "csv";
        const actor = await requireUser();
        const exported = await exportPersonalSecurityActivity(actor, fmt);
        const wm = await stampForensicWatermark(
          actor.id,
          "SECURITY_ACTIVITY_EXPORT",
          exported.sha256,
          {
            format: fmt,
          },
        );
        return new NextResponse(exported.body, {
          status: 200,
          headers: {
            "content-type": exported.contentType,
            "content-disposition": `attachment; filename="${exported.filename}"`,
            "cache-control": "private, no-store",
            "x-content-type-options": "nosniff",
            "x-content-sha256": exported.sha256,
            "x-ruvora-watermark": wm.code,
            "x-request-id": requestId,
          },
        });
      }
      if (
        path[0] === "wallet" &&
        path[1] === "ledger" &&
        path.length === 4 &&
        path[3] === "receipt"
      ) {
        await limitRate("ledger-receipt-ip", ip, 30, 60);
        const actor = await requireUser();
        const receipt = await exportVerifiableLedgerReceipt(actor, path[2]!);
        const wm = await stampForensicWatermark(
          actor.id,
          "LEDGER_RECEIPT",
          receipt.canonicalPayloadSha256,
          { entryId: path[2]! },
        );
        return new NextResponse(receipt.body, {
          status: 200,
          headers: {
            "content-type": "application/json; charset=utf-8",
            "content-disposition": `attachment; filename="${receipt.filename}"`,
            "cache-control": "private, no-store",
            pragma: "no-cache",
            "x-content-type-options": "nosniff",
            "x-content-sha256": receipt.rawBodySha256,
            "x-canonical-payload-sha256": receipt.canonicalPayloadSha256,
            "x-ruvora-signature-ed25519": receipt.ed25519Signature,
            "x-ruvora-watermark": wm.code,
            "x-request-id": requestId,
          },
        });
      }
      if (
        path[0] === "wallet" &&
        path[1] === "ledger" &&
        path.length === 4 &&
        path[3] === "merkle-proof"
      ) {
        await limitRate("merkle-proof-ip", ip, 30, 60);
        const actor = await requireUser();
        const proof = await exportLedgerEntryMerkleProof(actor, path[2]!);
        const wm = await stampForensicWatermark(
          actor.id,
          "MERKLE_PROOF",
          proof.canonicalPayloadSha256,
          { entryId: path[2]! },
        );
        const download = request.nextUrl.searchParams.get("download") === "1";
        return new NextResponse(JSON.stringify(proof, null, 2), {
          status: 200,
          headers: {
            "content-type": "application/json; charset=utf-8",
            "cache-control": "private, no-store",
            pragma: "no-cache",
            "x-content-type-options": "nosniff",
            "x-canonical-payload-sha256": proof.canonicalPayloadSha256,
            "x-ruvora-signature-ed25519": proof.signature.signatureBase64Url,
            "x-ruvora-watermark": wm.code,
            "x-request-id": requestId,
            ...(download
              ? {
                  "content-disposition": `attachment; filename="ruvora-merkle-proof-${path[2]}.json"`,
                }
              : {}),
          },
        });
      }
      if (route === "security/pass22-state") {
        const user = await requireUser();
        const [antiPhishing, sessionPolicy, viewKeys] = await Promise.all([
          getAntiPhishingStatus(user),
          getSessionPolicy(user),
          listWatchOnlyViewKeys(user),
        ]);
        return response({ antiPhishing, sessionPolicy, viewKeys }, requestId);
      }
      if (route === "security/device-stepup") {
        const user = await requireUser();
        return response(
          await getDeviceStepUpOverview(user, ip, request.headers.get("user-agent")),
          requestId,
        );
      }
      if (route === "wallet/guard") {
        const user = await requireUser();
        const [guard, destinations] = await Promise.all([
          getWithdrawalGuard(user),
          listSavedPayoutDestinations(user),
        ]);
        return response({ guard, destinations }, requestId);
      }
      if (route === "wallet/guard/unlock.ics") {
        await limitRate("wallet-guard-ics-ip", ip, 30, 60);
        const actor = await requireUser();
        const exported = await exportSecurityGuardUnlockIcs(actor);
        return new NextResponse(exported.ics, {
          status: 200,
          headers: {
            "content-type": "text/calendar; charset=utf-8",
            "content-disposition": `attachment; filename="${exported.filename}"`,
            "cache-control": "private, no-store",
            "x-content-type-options": "nosniff",
            "x-request-id": requestId,
          },
        });
      }
      if (route === "wallet/proof-of-liabilities") {
        await limitRate("wallet-pol-ip", ip, 30, 60);
        const actor = await requireUser();
        const pol = await exportPersonalProofOfLiabilities(actor);
        const wm = await stampForensicWatermark(
          actor.id,
          "PROOF_OF_LIABILITIES",
          pol.canonicalPayloadSha256,
        );
        const download = request.nextUrl.searchParams.get("download") === "1";
        return new NextResponse(pol.body, {
          status: 200,
          headers: {
            "content-type": "application/json; charset=utf-8",
            "cache-control": "private, no-store",
            pragma: "no-cache",
            "x-content-type-options": "nosniff",
            "x-canonical-payload-sha256": pol.canonicalPayloadSha256,
            "x-ruvora-signature-ed25519": pol.ed25519Signature,
            "x-ruvora-watermark": wm.code,
            "x-request-id": requestId,
            ...(download
              ? { "content-disposition": `attachment; filename="${pol.filename}"` }
              : {}),
          },
        });
      }
      if (route === "creator/performance-attestation") {
        await limitRate("creator-perf-att-ip", ip, 30, 60);
        const actor = await requireUser();
        const att = await exportCreatorPerformanceAttestation(actor);
        const wm = await stampForensicWatermark(
          actor.id,
          "CREATOR_PERFORMANCE_ATTESTATION",
          att.canonicalPayloadSha256,
        );
        const download = request.nextUrl.searchParams.get("download") === "1";
        return new NextResponse(att.body, {
          status: 200,
          headers: {
            "content-type": "application/json; charset=utf-8",
            "cache-control": "private, no-store",
            pragma: "no-cache",
            "x-content-type-options": "nosniff",
            "x-canonical-payload-sha256": att.canonicalPayloadSha256,
            "x-ruvora-signature-ed25519": att.ed25519Signature,
            "x-ruvora-watermark": wm.code,
            "x-request-id": requestId,
            ...(download
              ? { "content-disposition": `attachment; filename="${att.filename}"` }
              : {}),
          },
        });
      }
      if (route === "wallet/balance-attestation") {
        await limitRate("wallet-attestation-ip", ip, 30, 60);
        const actor = await requireUser();
        const att = await exportPersonalBalanceAttestation(actor);
        const wm = await stampForensicWatermark(
          actor.id,
          "BALANCE_ATTESTATION",
          att.canonicalPayloadSha256,
        );
        const download = request.nextUrl.searchParams.get("download") === "1";
        return new NextResponse(att.body, {
          status: 200,
          headers: {
            "content-type": "application/json; charset=utf-8",
            "cache-control": "private, no-store",
            pragma: "no-cache",
            "x-content-type-options": "nosniff",
            "x-canonical-payload-sha256": att.canonicalPayloadSha256,
            "x-ruvora-signature-ed25519": att.ed25519Signature,
            "x-ruvora-watermark": wm.code,
            "x-request-id": requestId,
            ...(download
              ? { "content-disposition": `attachment; filename="${att.filename}"` }
              : {}),
          },
        });
      }
      if (route === "wallet/receipts-bundle") {
        await limitRate("wallet-receipts-bundle-ip", ip, 20, 60);
        const sp = request.nextUrl.searchParams;
        const actor = await requireUser();
        const bundle = await exportWalletReceiptsBundle(actor, {
          from: sp.get("from") || undefined,
          to: sp.get("to") || undefined,
        });
        const wm = await stampForensicWatermark(
          actor.id,
          "RECEIPTS_BUNDLE",
          bundle.canonicalPayloadSha256,
        );
        const download = sp.get("download") === "1";
        return new NextResponse(bundle.body, {
          status: 200,
          headers: {
            "content-type": "application/json; charset=utf-8",
            "cache-control": "private, no-store",
            pragma: "no-cache",
            "x-content-type-options": "nosniff",
            "x-canonical-payload-sha256": bundle.canonicalPayloadSha256,
            "x-ruvora-signature-ed25519": bundle.ed25519Signature,
            "x-ruvora-watermark": wm.code,
            "x-request-id": requestId,
            ...(download
              ? { "content-disposition": `attachment; filename="${bundle.filename}"` }
              : {}),
          },
        });
      }
      if (route === "admin/threat-radar") {
        const adminUser = await requireUser();
        if (!isDevelopment()) await requireAdminMfaSession(adminUser, sessionToken);
        return response(
          await getAdminThreatRadar(
            adminUser,
            request.nextUrl.searchParams.get("window") || undefined,
          ),
          requestId,
        );
      }
      if (route === "admin/ip-allowlist") {
        const adminUser = await requireUser();
        if (!isDevelopment()) await requireAdminMfaSession(adminUser, sessionToken);
        return response(await getAdminIpAllowlist(adminUser, ip), requestId);
      }
      if (route === "admin/watermarks/lookup") {
        const adminUser = await requireUser();
        if (!isDevelopment()) await requireAdminMfaSession(adminUser, sessionToken);
        return response(
          await adminLookupForensicWatermark(
            adminUser,
            request.nextUrl.searchParams.get("code") || "",
          ),
          requestId,
        );
      }
      if (route === "admin/audience-verifications") {
        const adminUser = await requireUser();
        if (!isDevelopment()) await requireAdminMfaSession(adminUser, sessionToken);
        return response(await listAdminAudienceVerifications(adminUser), requestId);
      }
      if (route === "security/passkey-lock")
        return response(await getPasskeyLockAndIdlePolicy(await requireUser()), requestId);
      if (route === "opportunities/muted")
        return response({ mutedIds: await listMutedCampaignIds(await requireUser()) }, requestId);
      if (route === "wallet/audit-pack.json") {
        const actor = await requireUser();
        const sp = request.nextUrl.searchParams;
        const pack = await exportMemberAuditPackJson(actor, {
          from: sp.get("from") || undefined,
          to: sp.get("to") || undefined,
        });
        const download = sp.get("download") === "1";
        return new NextResponse(pack.body, {
          status: 200,
          headers: {
            "content-type": "application/json; charset=utf-8",
            "cache-control": "private, no-store",
            pragma: "no-cache",
            "x-content-type-options": "nosniff",
            "x-canonical-payload-sha256": pack.canonicalPayloadSha256,
            "x-ruvora-signature-ed25519": pack.signatureEd25519,
            "x-ruvora-watermark": pack.watermarkCode,
            "x-request-id": requestId,
            ...(download
              ? { "content-disposition": `attachment; filename="${pack.filename}"` }
              : {}),
          },
        });
      }
      if (route === "wallet/audit-pack.pdf") {
        const actor = await requireUser();
        const sp = request.nextUrl.searchParams;
        const pdf = await exportMemberAuditPackPdf(actor, {
          from: sp.get("from") || undefined,
          to: sp.get("to") || undefined,
        });
        return new NextResponse(new Uint8Array(pdf.buffer), {
          status: 200,
          headers: {
            "content-type": "application/pdf",
            "content-disposition": `attachment; filename="${pdf.filename}"`,
            "cache-control": "private, no-store",
            pragma: "no-cache",
            "x-content-type-options": "nosniff",
            "x-content-sha256": pdf.sha256,
            "x-ruvora-watermark": pdf.watermarkCode,
            "x-request-id": requestId,
          },
        });
      }
      if (route === "admin/exports/audit.jsonl" || route === "admin/exports/audit.cef") {
        const adminUser = await requireUser();
        const sp = request.nextUrl.searchParams;
        const fmt = route.endsWith(".cef") ? "cef" : "ndjson";
        const exported = await exportAdminAuditSiem(adminUser, sessionToken, fmt, {
          from: sp.get("from") || undefined,
          to: sp.get("to") || undefined,
          limit: sp.get("limit") || undefined,
        });
        return new NextResponse(exported.body, {
          status: 200,
          headers: {
            "content-type": exported.contentType,
            "content-disposition": `attachment; filename="${exported.filename}"`,
            "cache-control": "private, no-store",
            pragma: "no-cache",
            "x-content-type-options": "nosniff",
            "x-content-sha256": exported.sha256,
            "x-ruvora-signature-ed25519": exported.signatureEd25519,
            "x-ruvora-watermark": exported.watermarkCode,
            "x-request-id": requestId,
          },
        });
      }
      if (route === "admin/staff-sessions") {
        const adminUser = await requireUser();
        return response(await listActiveStaffSessions(adminUser, sessionToken), requestId);
      }
      if (route === "security/travel-lock")
        return response(await getTravelLockStatus(await requireUser()), requestId);
      if (route === "security/ip-allowlist")
        return response(await getMemberIpAllowlist(await requireUser(), ip), requestId);
      if (route === "security/closure-check")
        return response(await getAccountClosurePreflight(await requireUser()), requestId);
      if (route === "security/recovery-kit.pdf") {
        const actor = await requireUser();
        const pdf = await exportColdRecoveryKitPdf(actor);
        return new NextResponse(new Uint8Array(pdf.buffer), {
          status: 200,
          headers: {
            "content-type": "application/pdf",
            "content-disposition": `attachment; filename="${pdf.filename}"`,
            "cache-control": "private, no-store",
            pragma: "no-cache",
            "x-content-type-options": "nosniff",
            "x-content-sha256": pdf.sha256,
            "x-ruvora-watermark": pdf.watermarkCode,
            "x-request-id": requestId,
          },
        });
      }
      if (route === "wallet/period-delta")
        return response(await getWalletPeriodDelta(await requireUser()), requestId);
      if (route === "admin/blocked-domains") {
        const adminUser = await requireUser();
        if (!isDevelopment()) await requireAdminMfaSession(adminUser, sessionToken);
        return response({ items: await listBlockedDomains(adminUser) }, requestId);
      }
      if (route === "admin/backup-attestation.json") {
        const adminUser = await requireUser();
        const att = await exportAdminBackupAttestationJson(adminUser, sessionToken);
        const download = request.nextUrl.searchParams.get("download") === "1";
        return new NextResponse(JSON.stringify(att.envelope, null, 2), {
          status: 200,
          headers: {
            "content-type": "application/json; charset=utf-8",
            "cache-control": "private, no-store",
            pragma: "no-cache",
            "x-content-type-options": "nosniff",
            "x-canonical-payload-sha256": att.canonicalPayloadSha256,
            "x-ruvora-signature-ed25519": att.signatureEd25519,
            "x-ruvora-key-id": att.ed25519KeyId,
            "x-ruvora-watermark": att.watermarkCode,
            "x-request-id": requestId,
            ...(download
              ? {
                  "content-disposition": `attachment; filename="ruvora-backup-attestation-${att.envelope.payload.generatedAt.slice(0, 10)}.json"`,
                }
              : {}),
          },
        });
      }
      if (
        path[0] === "admin" &&
        path[1] === "users" &&
        path.length === 4 &&
        path[3] === "dossier.json"
      ) {
        const adminUser = await requireUser();
        const dossier = await exportAdminUserDossierJson(adminUser, sessionToken, path[2]!);
        const download = request.nextUrl.searchParams.get("download") === "1";
        return new NextResponse(JSON.stringify(dossier.envelope, null, 2), {
          status: 200,
          headers: {
            "content-type": "application/json; charset=utf-8",
            "cache-control": "private, no-store",
            pragma: "no-cache",
            "x-content-type-options": "nosniff",
            "x-canonical-payload-sha256": dossier.canonicalPayloadSha256,
            "x-ruvora-signature-ed25519": dossier.signatureEd25519,
            "x-ruvora-key-id": dossier.ed25519KeyId,
            "x-ruvora-watermark": dossier.watermarkCode,
            "x-request-id": requestId,
            ...(download
              ? {
                  "content-disposition": `attachment; filename="ruvora-dossier-${dossier.envelope.payload.account.handle || dossier.envelope.payload.account.id.slice(0, 10)}.json"`,
                }
              : {}),
          },
        });
      }
      if (
        path[0] === "admin" &&
        path[1] === "users" &&
        path.length === 4 &&
        path[3] === "dossier.pdf"
      ) {
        const adminUser = await requireUser();
        const pdf = await exportAdminUserDossierPdf(adminUser, sessionToken, path[2]!);
        return new NextResponse(new Uint8Array(pdf.buffer), {
          status: 200,
          headers: {
            "content-type": "application/pdf",
            "content-disposition": `attachment; filename="${pdf.filename}"`,
            "cache-control": "private, no-store",
            pragma: "no-cache",
            "x-content-type-options": "nosniff",
            "x-content-sha256": pdf.sha256,
            "x-ruvora-watermark": pdf.watermarkCode,
            "x-request-id": requestId,
          },
        });
      }
      if (route === "admin/audit/chain-proof.json") {
        const adminUser = await requireUser();
        const proof = await exportAdminAuditChainProof(adminUser, sessionToken);
        const download = request.nextUrl.searchParams.get("download") === "1";
        return new NextResponse(proof.body, {
          status: 200,
          headers: {
            "content-type": "application/json; charset=utf-8",
            "cache-control": "private, no-store",
            pragma: "no-cache",
            "x-content-type-options": "nosniff",
            "x-canonical-payload-sha256": proof.canonicalPayloadSha256,
            "x-ruvora-signature-ed25519": proof.signatureEd25519,
            "x-ruvora-key-id": proof.ed25519KeyId,
            "x-ruvora-watermark": proof.watermarkCode,
            "x-request-id": requestId,
            ...(download
              ? {
                  "content-disposition": `attachment; filename="ruvora-audit-chain-proof-${proof.envelope.payload.generatedAt.slice(0, 10)}.json"`,
                }
              : {}),
          },
        });
      }
      if (route === "security/document-anchors")
        return response(await listDocumentAnchors(await requireUser()), requestId);
      if (
        path[0] === "security" &&
        path[1] === "document-anchors" &&
        path.length === 4 &&
        path[3] === "certificate.json"
      ) {
        const actor = await requireUser();
        const cert = await exportDocumentAnchorCertificate(actor, path[2]!);
        const download = request.nextUrl.searchParams.get("download") === "1";
        return new NextResponse(cert.body, {
          status: 200,
          headers: {
            "content-type": "application/json; charset=utf-8",
            "cache-control": "private, no-store",
            pragma: "no-cache",
            "x-content-type-options": "nosniff",
            "x-canonical-payload-sha256": cert.canonicalPayloadSha256,
            "x-ruvora-signature-ed25519": cert.signatureEd25519,
            "x-ruvora-key-id": cert.ed25519KeyId,
            "x-ruvora-watermark": cert.watermarkCode,
            "x-request-id": requestId,
            ...(download
              ? { "content-disposition": `attachment; filename="${cert.filename}"` }
              : {}),
          },
        });
      }
      if (path[0] === "disputes" && path.length === 3 && path[2] === "transcript.pdf") {
        const actor = await requireUser();
        const pdf = await exportDisputeTranscriptPdf(actor, path[1]!);
        return new NextResponse(new Uint8Array(pdf.buffer), {
          status: 200,
          headers: {
            "content-type": "application/pdf",
            "content-disposition": `attachment; filename="${pdf.filename}"`,
            "cache-control": "private, no-store",
            pragma: "no-cache",
            "x-content-type-options": "nosniff",
            "x-content-sha256": pdf.sha256,
            "x-ruvora-watermark": pdf.watermarkCode,
            "x-ruvora-internal-redacted": pdf.internalFieldsRedacted ? "true" : "false",
            "x-request-id": requestId,
          },
        });
      }
      if (route === "saved-campaigns/export.csv") {
        const actor = await requireUser();
        const exp = await exportSavedCampaignsCsv(actor);
        return new NextResponse(exp.csv, {
          status: 200,
          headers: {
            "content-type": "text/csv; charset=utf-8",
            "content-disposition": `attachment; filename="${exp.filename}"`,
            "cache-control": "private, no-store",
            pragma: "no-cache",
            "x-content-type-options": "nosniff",
            "x-content-sha256": exp.sha256,
            "x-ruvora-watermark": exp.watermarkCode,
            "x-request-id": requestId,
          },
        });
      }
      if (path[0] === "workspaces" && path.length === 3 && path[2] === "executive-digest.pdf") {
        const actor = await requireUser();
        const wsId = path[1] === "self" ? null : path[1]!;
        const pdf = await exportWorkspaceExecutiveDigestPdf(actor, wsId);
        return new NextResponse(new Uint8Array(pdf.buffer), {
          status: 200,
          headers: {
            "content-type": "application/pdf",
            "content-disposition": `attachment; filename="${pdf.filename}"`,
            "cache-control": "private, no-store",
            pragma: "no-cache",
            "x-content-type-options": "nosniff",
            "x-content-sha256": pdf.sha256,
            "x-ruvora-watermark": pdf.watermarkCode,
            "x-request-id": requestId,
          },
        });
      }
      if (path[0] === "workspaces" && path.length === 3 && path[2] === "executive-digest.csv") {
        const actor = await requireUser();
        const wsId = path[1] === "self" ? null : path[1]!;
        const exp = await exportWorkspaceExecutiveDigestCsv(actor, wsId);
        return new NextResponse(exp.csv, {
          status: 200,
          headers: {
            "content-type": "text/csv; charset=utf-8",
            "content-disposition": `attachment; filename="${exp.filename}"`,
            "cache-control": "private, no-store",
            pragma: "no-cache",
            "x-content-type-options": "nosniff",
            "x-content-sha256": exp.sha256,
            "x-ruvora-watermark": exp.watermarkCode,
            "x-request-id": requestId,
          },
        });
      }
      if (route === "alerts/rules") {
        const actor = await requireUser();
        return response(await listUserAlertRules(actor), requestId);
      }
      if (path[0] === "campaigns" && path.length === 3 && path[2] === "team-notes") {
        const actor = await requireUser();
        return response(await listCampaignTeamNotes(actor, path[1]!), requestId);
      }
      if (route === "dashboard/weekly-brief.json") {
        const actor = await requireUser();
        const brief = await exportWeeklyBriefJson(actor);
        const asDownload = request.nextUrl.searchParams.get("download") === "1";
        return new NextResponse(brief.body, {
          status: 200,
          headers: {
            "content-type": "application/json; charset=utf-8",
            ...(asDownload
              ? { "content-disposition": `attachment; filename="ruvora-weekly-brief.json"` }
              : {}),
            "cache-control": "private, no-store",
            pragma: "no-cache",
            "x-content-type-options": "nosniff",
            "x-canonical-payload-sha256": brief.canonicalPayloadSha256,
            "x-ruvora-signature-ed25519": brief.signatureEd25519,
            "x-ruvora-ed25519-key-id": brief.ed25519KeyId,
            "x-ruvora-watermark": brief.watermarkCode,
            "x-request-id": requestId,
          },
        });
      }
      if (route === "dashboard/weekly-brief.pdf") {
        const actor = await requireUser();
        const pdf = await exportWeeklyBriefPdf(actor);
        return new NextResponse(new Uint8Array(pdf.buffer), {
          status: 200,
          headers: {
            "content-type": "application/pdf",
            "content-disposition": `attachment; filename="${pdf.filename}"`,
            "cache-control": "private, no-store",
            pragma: "no-cache",
            "x-content-type-options": "nosniff",
            "x-content-sha256": pdf.sha256,
            "x-ruvora-watermark": pdf.watermarkCode,
            "x-request-id": requestId,
          },
        });
      }
      if (route === "security/mailbox")
        return response(await developmentMailbox(await requireUser()), requestId);
      if (route === "admin/approvals") {
        const user = await requireUser();
        if (!isDevelopment()) await requireAdminMfaSession(user, sessionToken);
        return response(await listApprovals(user), requestId);
      }
      const workspaceId =
        request.nextUrl.searchParams.get("workspaceId") ||
        request.headers.get("x-ruvora-workspace") ||
        undefined;
      const cursor = request.nextUrl.searchParams.get("cursor") || undefined;
      const limitParam = request.nextUrl.searchParams.get("limit");
      const limit = limitParam ? Number.parseInt(limitParam, 10) || undefined : undefined;

      if (route === "analytics/creator")
        return response(await getCreatorAnalytics(await requireUser()), requestId);
      if (route === "analytics/advertiser") {
        const daysParam = request.nextUrl.searchParams.get("days");
        const daysNum = daysParam ? Number.parseInt(daysParam, 10) : undefined;
        return response(
          await getAdvertiserAnalytics(
            await requireUser(),
            workspaceId,
            daysNum === 7 || daysNum === 30 || daysNum === 90 ? daysNum : undefined,
          ),
          requestId,
        );
      }
      if (route === "advertiser/analytics/cohorts") {
        return response(
          await getAdvertiserCohortsAnalytics(await requireUser(), workspaceId),
          requestId,
        );
      }
      if (route === "analytics/advertiser/export") {
        const csv = await exportAdvertiserAnalyticsCsv(await requireUser(), workspaceId);
        return csvResponse(csv, "ruvora-advertiser-analytics.csv", requestId);
      }
      if (route === "wallet/export") {
        const user = await requireUser();
        const wm = await stampForensicWatermark(user.id, "WALLET_CSV");
        return new NextResponse(streamWalletCsv(user), {
          status: 200,
          headers: {
            "content-type": "text/csv; charset=utf-8",
            "content-disposition": 'attachment; filename="ruvora-wallet-statement.csv"',
            "cache-control": "no-store",
            "x-content-type-options": "nosniff",
            "x-ruvora-watermark": wm.code,
            "x-request-id": requestId,
          },
        });
      }
      if (route === "workspaces")
        return response(
          { workspaces: await listAccessibleWorkspaces(await requireUser()) },
          requestId,
        );
      if (route === "quests") return response(await listQuests(await requireUser()), requestId);
      if (path[0] === "offers" && path.length === 2)
        return response(await getPublicCampaignOffer(path[1]!), requestId);
      if (path[0] === "collections" && path.length === 3) {
        await limitRate("public-collection-ip", ip, 120, 60);
        return response(await getPublicCollection(path[1]!, path[2]!), requestId);
      }
      if (route === "leaderboard")
        return response({ entries: await getPublicOptInLeaderboard() }, requestId);
      if (route === "promote/hub")
        return response(await getPromoteHub(await requireUser()), requestId);
      if (route === "promote/collections")
        return response(await listCreatorCollections(await requireUser()), requestId);
      if (route === "promote/audience")
        return response(await listCreatorAudienceSubscribers(await requireUser()), requestId);
      if (route === "promote/audience/export") {
        const csv = await exportCreatorAudienceCsv(await requireUser());
        return csvResponse(csv, "ruvora-audience-subscribers.csv", requestId);
      }
      if (route === "promote/subid-export") {
        const csv = await exportSubIdAnalyticsCsv(await requireUser());
        return csvResponse(csv, "ruvora-subid-analytics.csv", requestId);
      }
      if (route === "creator/inquiries") {
        return response(await listCreatorBrandInquiries(await requireUser()), requestId);
      }
      if (route === "creator/inquiries/export") {
        const csv = await exportBrandInquiriesCsv(await requireUser());
        return csvResponse(csv, "ruvora-brand-inquiries.csv", requestId);
      }
      if (route === "advertiser/shortlists") {
        return response(await listCreatorShortlists(await requireUser(), workspaceId), requestId);
      }
      if (
        path[0] === "advertiser" &&
        path[1] === "shortlists" &&
        path.length === 4 &&
        path[3] === "export"
      ) {
        const { filename, csv } = await exportCreatorShortlistCsv(
          await requireUser(),
          path[2]!,
          workspaceId,
        );
        return csvResponse(csv, filename, requestId);
      }
      if (route === "advertiser/templates") {
        return response(await listAdvertiserTemplates(await requireUser(), workspaceId), requestId);
      }
      if (route === "advertiser/reports") {
        return response(
          await listCampaignShareReports(await requireUser(), workspaceId),
          requestId,
        );
      }
      if (route === "creator/goals") {
        return response(await getCreatorGoalProgress((await requireUser()).id), requestId);
      }
      if (route === "saved-campaigns")
        return response(await listSavedCampaigns(await requireUser()), requestId);
      if (route === "promote/plans")
        return response(await listPostPlans(await requireUser()), requestId);
      if (path[0] === "promote" && path[1] === "plans" && path.length === 4 && path[3] === "ics") {
        const ics = await getPostPlanIcs(await requireUser(), path[2]!);
        return new NextResponse(ics.content, {
          status: 200,
          headers: {
            "content-type": "text/calendar; charset=utf-8",
            "content-disposition": `attachment; filename="${ics.filename}"`,
            "cache-control": "no-store",
            "x-content-type-options": "nosniff",
            "x-request-id": requestId,
          },
        });
      }
      if (route === "referrals/funnel")
        return response(await getReferralFunnel(await requireUser()), requestId);
      if (route === "notifications")
        return response(await listNotifications(await requireUser(), { cursor, limit }), requestId);
      if (route === "notifications/preferences")
        return response(await getNotificationPreferences(await requireUser()), requestId);
      if (route === "promo-codes")
        return response(await listCreatorPromoCodes(await requireUser()), requestId);
      if (route === "advertiser/integrations")
        return response(
          await getAdvertiserIntegration(await requireUser(), workspaceId),
          requestId,
        );
      if (route === "advertiser/integrations/events")
        return response(
          await listAdvertiserWebhookEvents(await requireUser(), workspaceId),
          requestId,
        );
      if (route === "advertiser/team")
        return response(await listWorkspaceMembers(await requireUser()), requestId);
      if (route === "advertiser/team/audit")
        return response(
          await listWorkspaceAuditLogs(await requireUser(), workspaceId, {
            category: request.nextUrl.searchParams.get("category") || undefined,
            limit,
          }),
          requestId,
        );
      if (
        route === "advertiser/team/audit/export" ||
        (path[0] === "workspaces" &&
          path.length === 4 &&
          path[2] === "audit" &&
          path[3] === "export")
      ) {
        await limitRate("ws-audit-export-ip", ip, 20, 60);
        const actor = await requireUser();
        const targetWorkspaceId = path[0] === "workspaces" ? path[1]! : workspaceId;
        const exported = await exportWorkspaceAuditCsv(actor, targetWorkspaceId, {
          category: request.nextUrl.searchParams.get("category") || undefined,
          memberQuery: request.nextUrl.searchParams.get("member") || undefined,
          actionQuery: request.nextUrl.searchParams.get("action") || undefined,
        });
        const wm = await stampForensicWatermark(actor.id, "WORKSPACE_AUDIT_CSV", exported.sha256);
        return new NextResponse(exported.csv, {
          status: 200,
          headers: {
            "content-type": "text/csv; charset=utf-8",
            "content-disposition": `attachment; filename="${exported.filename}"`,
            "cache-control": "private, no-store",
            "x-content-type-options": "nosniff",
            "x-content-sha256": exported.sha256,
            "x-ruvora-watermark": wm.code,
            "x-request-id": requestId,
          },
        });
      }
      if (route === "payouts") {
        const user = await requireUser();
        const scope = request.nextUrl.searchParams.get("scope") === "admin" ? "admin" : "self";
        return response(await listPayoutRequests(user, { scope, cursor, limit }), requestId);
      }
      if (route === "disputes") {
        const user = await requireUser();
        const scope = request.nextUrl.searchParams.get("scope") === "admin" ? "admin" : "self";
        return response(await listActivityDisputes(user, { scope, cursor, limit }), requestId);
      }
      if (route === "evidence")
        return response({ items: await listUserEvidence(await requireUser()) }, requestId);
      if (route === "directory/creators") {
        const user = await requireUser();
        const sp = request.nextUrl.searchParams;
        const num = (k: string) => {
          const v = sp.get(k);
          return v && /^\d+$/.test(v) ? Number(v) : undefined;
        };
        const rawSort = sp.get("sort");
        return response(
          await searchCreatorDirectory(user, {
            city: sp.get("city") || undefined,
            country: sp.get("country") || undefined,
            language: sp.get("language") || undefined,
            platform: sp.get("platform") || undefined,
            category: sp.get("category") || undefined,
            availability: sp.get("availability") || undefined,
            sort: rawSort === "reliability" ? "reliability" : "followers",
            campaignId: sp.get("campaignId") || undefined,
            minFollowers: num("minFollowers"),
            maxFollowers: num("maxFollowers"),
            verifiedOnly: sp.get("verifiedOnly") === "true",
            minReliability: num("minReliability"),
            cursor,
            limit,
            workspaceId,
          }),
          requestId,
        );
      }
      if (route === "invitations")
        return response({ items: await listCreatorInvitations(await requireUser()) }, requestId);
      if (route === "ugc") {
        const scope =
          request.nextUrl.searchParams.get("scope") === "advertiser" ? "advertiser" : "creator";
        return response(
          { items: await listUgcDeliverables(await requireUser(), { scope, workspaceId }) },
          requestId,
        );
      }
      if (path[0] === "ugc" && path.length === 3 && path[2] === "messages")
        return response(
          await listUgcMessages(await requireUser(), path[1]!, workspaceId),
          requestId,
        );
      if (route === "security/gdpr/export") {
        const actor = await requireUser();
        const payload = await exportUserGdprData(actor);
        const canonicalSha =
          (payload as { integrity?: { canonicalPayloadSha256?: string } }).integrity
            ?.canonicalPayloadSha256 ?? "";
        const wm = await stampForensicWatermark(actor.id, "GDPR_DATA_EXPORT", canonicalSha || null);
        return new NextResponse(JSON.stringify(payload, null, 2), {
          status: 200,
          headers: {
            "content-type": "application/json; charset=utf-8",
            "content-disposition": 'attachment; filename="ruvora-gdpr-data-export.json"',
            "cache-control": "private, no-store",
            "x-content-type-options": "nosniff",
            "x-canonical-payload-sha256": canonicalSha,
            "x-ruvora-watermark": wm.code,
            "x-request-id": requestId,
          },
        });
      }
      if (route === "security/passkeys")
        return response({ items: await listUserPasskeys(await requireUser()) }, requestId);
      if (route === "admin/growth") {
        const user = await requireUser();
        if (!isDevelopment()) await requireAdminMfaSession(user, sessionToken);
        return response(await getGrowthAnalytics(user), requestId);
      }
      if (route === "admin/ops-health") {
        const user = await requireUser();
        if (!isDevelopment()) await requireAdminMfaSession(user, sessionToken);
        return response(await getAdminOpsHealth(user), requestId);
      }
      if (route === "promote/audience/broadcasts") {
        return response(await listCreatorAudienceBroadcasts(await requireUser()), requestId);
      }
      if (route === "events") return response(await listEvents(), requestId);
      if (path[0] === "events" && path.length === 3 && path[2] === "ics") {
        const ics = await getPublicEventIcs(path[1]!);
        return new NextResponse(ics.content, {
          status: 200,
          headers: {
            "content-type": "text/calendar; charset=utf-8",
            "content-disposition": `attachment; filename="${ics.filename}"`,
            "cache-control": "public, max-age=300",
            "x-content-type-options": "nosniff",
            "x-request-id": requestId,
          },
        });
      }
      if (path[0] === "events" && path.length === 3 && path[2] === "settlement-proof") {
        await limitRate("event-settlement-proof-ip", ip, 40, 60);
        const proof = await exportEventSettlementProof(path[1]!, await getCurrentUser());
        return new NextResponse(JSON.stringify(proof.envelope, null, 2), {
          status: 200,
          headers: {
            "content-type": "application/json; charset=utf-8",
            "content-disposition": `attachment; filename="${proof.filename}"`,
            "cache-control": "no-store",
            "x-content-type-options": "nosniff",
            "x-canonical-payload-sha256": proof.canonicalPayloadSha256,
            "x-ruvora-signature-ed25519": proof.ed25519Signature,
            "x-request-id": requestId,
          },
        });
      }
      if (path[0] === "events" && path.length === 2)
        return response(await getEvent(path[1]!, await getCurrentUser()), requestId);
      if (route === "campaigns")
        return response(
          await listCampaigns(await getCurrentUser(), {
            forCreator: request.nextUrl.searchParams.get("forCreator") === "true",
            objective: request.nextUrl.searchParams.get("objective") || undefined,
            category: request.nextUrl.searchParams.get("category") || undefined,
            workspaceId,
            cursor,
            limit,
            userAgent: request.headers.get("user-agent"),
            acceptLanguage: request.headers.get("accept-language"),
          }),
          requestId,
        );
      if (route === "dashboard")
        return response(await getDashboard(await requireUser()), requestId);
      if (route === "campaigns/featured") {
        await limitRate("featured-list-ip", ip, 120, 60);
        return response(await listActiveFeaturedCampaigns(), requestId);
      }
      if (
        path[0] === "public" &&
        path[1] === "profiles" &&
        path.length === 4 &&
        path[3] === "store"
      ) {
        await limitRate("public-store-ip", ip, 120, 60);
        return response(
          await getPublicCreatorStorefront(path[2]!, await getCurrentUser()),
          requestId,
        );
      }
      if (path[0] === "workspaces" && path.length === 3 && path[2] === "subscription") {
        const targetWs = path[1] === "self" ? workspaceId : path[1];
        return response(await getWorkspaceSubscription(await requireUser(), targetWs), requestId);
      }
      if (
        path[0] === "workspaces" &&
        path.length === 4 &&
        path[2] === "subscription" &&
        path[3] === "invoice.pdf"
      ) {
        const targetWs = path[1] === "self" ? workspaceId : path[1];
        const pdf = await generateWorkspaceSubscriptionInvoicePdf(await requireUser(), targetWs);
        return new NextResponse(new Uint8Array(pdf.buffer), {
          status: 200,
          headers: {
            "content-type": "application/pdf",
            "content-disposition": `attachment; filename="${pdf.filename}"`,
            "cache-control": "private, no-store",
            "x-content-type-options": "nosniff",
            "x-content-sha256": pdf.sha256,
            "x-ruvora-watermark": pdf.watermarkCode,
            "x-request-id": requestId,
          },
        });
      }
      if (route === "creator/store/products" || route === "creator/support") {
        return response(await listCreatorStoreManager(await requireUser()), requestId);
      }
      if (
        path[0] === "store" &&
        path[1] === "orders" &&
        path.length === 4 &&
        path[3] === "receipt.json"
      ) {
        const receipt = await exportStoreOrderReceipt(await requireUser(), path[2]!);
        return new NextResponse(JSON.stringify(receipt.envelope, null, 2), {
          status: 200,
          headers: {
            "content-type": "application/json; charset=utf-8",
            "content-disposition": `attachment; filename="${receipt.filename}"`,
            "cache-control": "private, no-store",
            "x-content-type-options": "nosniff",
            "x-canonical-payload-sha256": receipt.canonicalPayloadSha256,
            "x-ruvora-signature-ed25519": receipt.ed25519Signature,
            "x-ruvora-watermark": receipt.watermarkCode,
            "x-request-id": requestId,
          },
        });
      }
      if (
        path[0] === "support" &&
        path[1] === "tips" &&
        path.length === 4 &&
        path[3] === "receipt.json"
      ) {
        const receipt = await exportSupportTipReceipt(await requireUser(), path[2]!);
        return new NextResponse(JSON.stringify(receipt.envelope, null, 2), {
          status: 200,
          headers: {
            "content-type": "application/json; charset=utf-8",
            "content-disposition": `attachment; filename="${receipt.filename}"`,
            "cache-control": "private, no-store",
            "x-content-type-options": "nosniff",
            "x-canonical-payload-sha256": receipt.canonicalPayloadSha256,
            "x-ruvora-signature-ed25519": receipt.ed25519Signature,
            "x-ruvora-watermark": receipt.watermarkCode,
            "x-request-id": requestId,
          },
        });
      }
      if (
        path[0] === "creator" &&
        path[1] === "inquiries" &&
        path.length === 4 &&
        path[3] === "agreement"
      ) {
        return response(await getInquiryAgreement(await requireUser(), path[2]!), requestId);
      }
      if (
        path[0] === "creator" &&
        path[1] === "inquiries" &&
        path.length === 4 &&
        path[3] === "agreement.json"
      ) {
        const exported = await exportInquiryAgreementJson(await requireUser(), path[2]!);
        return new NextResponse(JSON.stringify(exported.envelope, null, 2), {
          status: 200,
          headers: {
            "content-type": "application/json; charset=utf-8",
            "content-disposition": `attachment; filename="${exported.filename}"`,
            "cache-control": "private, no-store",
            "x-content-type-options": "nosniff",
            "x-canonical-payload-sha256": exported.canonicalPayloadSha256,
            "x-ruvora-signature-ed25519": exported.ed25519Signature,
            "x-ruvora-watermark": exported.watermarkCode,
            "x-request-id": requestId,
          },
        });
      }
      if (
        path[0] === "creator" &&
        path[1] === "inquiries" &&
        path.length === 4 &&
        path[3] === "agreement.pdf"
      ) {
        const pdf = await generateInquiryAgreementPdf(await requireUser(), path[2]!);
        return new NextResponse(new Uint8Array(pdf.buffer), {
          status: 200,
          headers: {
            "content-type": "application/pdf",
            "content-disposition": `attachment; filename="${pdf.filename}"`,
            "cache-control": "private, no-store",
            "x-content-type-options": "nosniff",
            "x-content-sha256": pdf.sha256,
            "x-ruvora-watermark": pdf.watermarkCode,
            "x-request-id": requestId,
          },
        });
      }
      if (route === "pricing") {
        await limitRate("pricing-pub-ip", ip, 120, 60);
        return response(await getPublicPricingOverview(), requestId);
      }
      if (
        path[0] === "public" &&
        path[1] === "profiles" &&
        path.length === 5 &&
        path[3] === "store" &&
        path[4] === "validate-promo"
      ) {
        await limitRate("public-store-promo-ip", ip, 60, 60);
        const productId = request.nextUrl.searchParams.get("productId") || "";
        const code = request.nextUrl.searchParams.get("code") || "";
        return response(await validatePublicStorePromoCode(path[2]!, productId, code), requestId);
      }
      if (route === "creator/subscription") {
        return response(await getCreatorSubscription(await requireUser()), requestId);
      }
      if (route === "creator/subscription/invoice.pdf") {
        const pdf = await generateCreatorSubscriptionInvoicePdf(await requireUser());
        return new NextResponse(new Uint8Array(pdf.buffer), {
          status: 200,
          headers: {
            "content-type": "application/pdf",
            "content-disposition": `attachment; filename="${pdf.filename}"`,
            "cache-control": "private, no-store",
            "x-content-type-options": "nosniff",
            "x-content-sha256": pdf.sha256,
            "x-ruvora-watermark": pdf.watermarkCode,
            "x-request-id": requestId,
          },
        });
      }
      if (route === "creator/spotlight") {
        return response(await getCreatorSpotlightStatus(await requireUser()), requestId);
      }
      if (route === "creator/store/promos") {
        return response(await listCreatorStorePromoCodes(await requireUser()), requestId);
      }
      if (route === "creator/co-hosts") {
        return response(await listMyEventCoHostInvites(await requireUser()), requestId);
      }
      if (route === "deal-room/escrows") {
        const scopeRaw = request.nextUrl.searchParams.get("scope");
        const scope = scopeRaw === "creator" ? "creator" : "brand";
        return response(await listDealEscrows(await requireUser(), scope, workspaceId), requestId);
      }
      if (
        path[0] === "deal-room" &&
        path[1] === "escrows" &&
        path.length === 4 &&
        path[3] === "receipt.json"
      ) {
        const receipt = await exportDealEscrowReceipt(await requireUser(), path[2]!);
        return new NextResponse(JSON.stringify(receipt.envelope, null, 2), {
          status: 200,
          headers: {
            "content-type": "application/json; charset=utf-8",
            "content-disposition": `attachment; filename="${receipt.filename}"`,
            "cache-control": "private, no-store",
            "x-content-type-options": "nosniff",
            "x-canonical-payload-sha256": receipt.canonicalPayloadSha256,
            "x-ruvora-signature-ed25519": receipt.ed25519Signature,
            "x-ruvora-watermark": receipt.watermarkCode,
            "x-request-id": requestId,
          },
        });
      }
      if (path[0] === "workspaces" && path.length === 3 && path[2] === "verified-badge") {
        const targetWs = path[1] === "self" ? workspaceId : path[1];
        return response(await getWorkspaceVerifiedBadge(await requireUser(), targetWs), requestId);
      }
      if (route === "admin/kyb/badges") {
        return response(
          await listAdminPendingVerifiedBadges(await requireUser(), sessionToken),
          requestId,
        );
      }
      if (path[0] === "events" && path.length === 3 && path[2] === "co-hosts") {
        return response(await listEventCoHosts(await requireUser(), path[1]!), requestId);
      }
      if (route === "settings/digest-schedule") {
        return response(await getPersonalDigestSchedule(await requireUser()), requestId);
      }
      if (route === "admin/economy/revenue-pnl") {
        const user = await requireUser();
        const fmtRaw = request.nextUrl.searchParams.get("format");
        const format =
          fmtRaw === "csv"
            ? "csv"
            : fmtRaw === "signed"
              ? "signed"
              : fmtRaw === "svg"
                ? "svg"
                : "json";
        const report = await getAdminRevenuePnlReport(user, sessionToken, format);
        if (report.format === "svg") {
          return new NextResponse(report.svg, {
            status: 200,
            headers: {
              "content-type": "image/svg+xml; charset=utf-8",
              "content-disposition": `attachment; filename="${report.filename}"`,
              "content-security-policy": "sandbox",
              "cache-control": "private, no-store",
              "x-content-type-options": "nosniff",
              "x-content-sha256": report.sha256,
              "x-ruvora-watermark": report.watermarkCode,
              "x-request-id": requestId,
            },
          });
        }
        if (report.format === "csv") {
          return new NextResponse(report.csv, {
            status: 200,
            headers: {
              "content-type": "text/csv; charset=utf-8",
              "content-disposition": `attachment; filename="${report.filename}"`,
              "cache-control": "private, no-store",
              "x-content-type-options": "nosniff",
              "x-content-sha256": report.sha256,
              "x-ruvora-watermark": report.watermarkCode,
              "x-request-id": requestId,
            },
          });
        }
        if (report.format === "signed") {
          return new NextResponse(JSON.stringify(report.envelope, null, 2), {
            status: 200,
            headers: {
              "content-type": "application/json; charset=utf-8",
              "content-disposition": `attachment; filename="${report.filename}"`,
              "cache-control": "private, no-store",
              "x-content-type-options": "nosniff",
              "x-canonical-payload-sha256": report.canonicalPayloadSha256,
              "x-ruvora-signature-ed25519": report.ed25519Signature,
              "x-ruvora-watermark": report.watermarkCode,
              "x-request-id": requestId,
            },
          });
        }
        return response(report, requestId);
      }
      if (
        path[0] === "public" &&
        path[1] === "profiles" &&
        path.length === 4 &&
        path[3] === "club"
      ) {
        await limitRate("public-club-ip", ip, 120, 60);
        return response(await getPublicCreatorClub(path[2]!, await getCurrentUser()), requestId);
      }
      if (
        path[0] === "public" &&
        path[1] === "profiles" &&
        path.length === 4 &&
        path[3] === "booking-slots"
      ) {
        await limitRate("public-booking-ip", ip, 120, 60);
        return response(await listPublicBookingSlots(path[2]!), requestId);
      }
      if (
        path[0] === "public" &&
        path[1] === "media-kit" &&
        path.length === 4 &&
        path[3] === "access"
      ) {
        await limitRate("public-mk-access-ip", ip, 60, 60);
        const token = request.nextUrl.searchParams.get("token") ?? "";
        return response(await inspectPublicMediaKitAccess(path[2]!, token), requestId);
      }
      if (route === "creator/club") {
        return response(await listCreatorClubManager(await requireUser()), requestId);
      }
      if (
        path[0] === "creator" &&
        path[1] === "club" &&
        path[2] === "subscriptions" &&
        path.length === 5 &&
        path[4] === "receipt.json"
      ) {
        const receipt = await exportClubSubscriptionReceiptJson(await requireUser(), path[3]!);
        return new NextResponse(receipt.body, {
          status: 200,
          headers: {
            "content-type": "application/json; charset=utf-8",
            "content-disposition": `attachment; filename="${receipt.filename}"`,
            "cache-control": "private, no-store",
            "x-content-type-options": "nosniff",
            "x-canonical-payload-sha256": receipt.canonicalPayloadSha256,
            "x-ruvora-watermark": receipt.watermarkCode,
            "x-request-id": requestId,
          },
        });
      }
      if (route === "creator/store/bundles") {
        return response(await listCreatorStoreBundles(await requireUser()), requestId);
      }
      if (route === "creator/booking-slots") {
        return response(await listCreatorBookingSlots(await requireUser()), requestId);
      }
      if (route === "creator/media-kit/links") {
        return response(await listMediaKitAccessLinks(await requireUser()), requestId);
      }
      if (route === "deal-room/ugc-licenses") {
        const scope = request.nextUrl.searchParams.get("scope") === "creator" ? "creator" : "brand";
        return response(
          await listUgcUsageLicenses(await requireUser(), scope, workspaceId),
          requestId,
        );
      }
      if (
        path[0] === "deal-room" &&
        path[1] === "ugc-licenses" &&
        path.length === 4 &&
        path[3] === "certificate.json"
      ) {
        const cert = await exportUgcLicenseJson(await requireUser(), path[2]!);
        return new NextResponse(cert.body, {
          status: 200,
          headers: {
            "content-type": "application/json; charset=utf-8",
            "content-disposition": `attachment; filename="${cert.filename}"`,
            "cache-control": "private, no-store",
            "x-content-type-options": "nosniff",
            "x-canonical-payload-sha256": cert.canonicalPayloadSha256,
            "x-ruvora-watermark": cert.watermarkCode,
            "x-request-id": requestId,
          },
        });
      }
      if (
        path[0] === "deal-room" &&
        path[1] === "ugc-licenses" &&
        path.length === 4 &&
        path[3] === "certificate.pdf"
      ) {
        const pdf = await generateUgcLicensePdf(await requireUser(), path[2]!);
        return new NextResponse(new Uint8Array(pdf.buffer), {
          status: 200,
          headers: {
            "content-type": "application/pdf",
            "content-disposition": `attachment; filename="${pdf.filename}"`,
            "cache-control": "private, no-store",
            "x-content-type-options": "nosniff",
            "x-content-sha256": pdf.sha256,
            "x-ruvora-watermark": pdf.watermarkCode,
            "x-request-id": requestId,
          },
        });
      }
      if (route === "wallet/tax-summary") {
        const year = request.nextUrl.searchParams.get("year");
        return response(await getAnnualTaxSummary(await requireUser(), year), requestId);
      }
      if (route === "wallet/tax-summary.json") {
        const year = request.nextUrl.searchParams.get("year");
        const doc = await exportAnnualTaxSummaryJson(await requireUser(), year);
        return new NextResponse(doc.body, {
          status: 200,
          headers: {
            "content-type": "application/json; charset=utf-8",
            "content-disposition": `attachment; filename="${doc.filename}"`,
            "cache-control": "private, no-store",
            "x-content-type-options": "nosniff",
            "x-canonical-payload-sha256": doc.canonicalPayloadSha256,
            "x-ruvora-watermark": doc.watermarkCode,
            "x-request-id": requestId,
          },
        });
      }
      if (route === "wallet/tax-summary.pdf") {
        const year = request.nextUrl.searchParams.get("year");
        const pdf = await generateAnnualTaxSummaryPdf(await requireUser(), year);
        return new NextResponse(new Uint8Array(pdf.buffer), {
          status: 200,
          headers: {
            "content-type": "application/pdf",
            "content-disposition": `attachment; filename="${pdf.filename}"`,
            "cache-control": "private, no-store",
            "x-content-type-options": "nosniff",
            "x-content-sha256": pdf.sha256,
            "x-ruvora-watermark": pdf.watermarkCode,
            "x-request-id": requestId,
          },
        });
      }
      if (route === "wallet/tax-summary.zip") {
        const year = request.nextUrl.searchParams.get("year");
        const zip = await generateAnnualTaxSummaryZip(await requireUser(), year);
        return new NextResponse(new Uint8Array(zip.buffer), {
          status: 200,
          headers: {
            "content-type": "application/zip",
            "content-disposition": `attachment; filename="${zip.filename}"`,
            "cache-control": "private, no-store",
            "x-content-type-options": "nosniff",
            "x-content-sha256": zip.sha256,
            "x-ruvora-watermark": zip.watermarkCode,
            "x-request-id": requestId,
          },
        });
      }
      if (route === "security/email-change") {
        return response(await getPendingEmailChange(await requireUser()), requestId);
      }
      if (route === "security/terms-consents") {
        return response(await listUserTermsConsents(await requireUser()), requestId);
      }
      if (path[0] === "workspaces" && path.length === 3 && path[2] === "api-keys") {
        const targetWs = path[1] === "self" ? workspaceId : path[1];
        return response(await listWorkspaceApiKeys(await requireUser(), targetWs), requestId);
      }
      if (route === "admin/escrow-disputes") {
        const admin = await requireUser();
        await assertAdminIpAllowed(admin, ip);
        return response(await listAdminEscrowDisputes(admin), requestId);
      }
      if (route === "admin") {
        const user = await requireUser();
        if (!isDevelopment()) await requireAdminMfaSession(user, sessionToken);
        return response(await getAdmin(user), requestId);
      }
    }
    if (request.method === "POST") {
      assertOrigin(request);
      const input = await readJson(request);
      const workspaceId =
        request.nextUrl.searchParams.get("workspaceId") ||
        request.headers.get("x-ruvora-workspace") ||
        undefined;
      if (path[0] === "profiles" && path.length === 3 && path[2] === "link-click") {
        await limitRate("profile-link-click-ip", ip, 120, 60);
        return response(await recordProfileLinkClick(path[1]!, input), requestId);
      }
      if (path[0] === "profiles" && path.length === 3 && path[2] === "inquiries") {
        return response(await submitBrandInquiry(path[1]!, input, ip), requestId, 201);
      }
      if (route === "public/agreements/sign") {
        return response(await brandCounterSignAgreement(input, ip), requestId);
      }
      if (
        path[0] === "public" &&
        path[1] === "profiles" &&
        path.length === 6 &&
        path[3] === "booking-slots" &&
        path[5] === "request"
      ) {
        return response(await requestBookingSlot(path[2]!, path[4]!, input, ip), requestId, 201);
      }
      if (
        path[0] === "public" &&
        path[1] === "media-kit" &&
        path.length === 4 &&
        path[3] === "unlock"
      ) {
        return response(await unlockPublicMediaKitAccess(path[2]!, input, ip), requestId);
      }
      if (route === "auth/email-change/confirm") {
        const parsed = z
          .object({ token: z.string().min(16).max(128) })
          .strict()
          .parse(input);
        return response(await confirmAntiHijackEmailChange(parsed.token, sessionToken), requestId);
      }
      if (route === "auth/email-change/cancel") {
        const parsed = z
          .object({ token: z.string().min(16).max(128) })
          .strict()
          .parse(input);
        return response(await cancelEmailChangeByToken(parsed.token), requestId);
      }
      if (path[0] === "audience" && path.length === 3 && path[2] === "subscribe") {
        return response(await subscribeToCreatorAudience(path[1]!, input, ip), requestId, 201);
      }
      if (route === "audience/confirm") {
        return response(await confirmAudienceSubscription(input), requestId);
      }
      if (route === "audience/unsubscribe") {
        return response(await unsubscribeAudience(input), requestId);
      }
      if (route === "attribution/start") {
        await limitRate("attribution-start-ip", ip, 120, 60);
        const { slug } = z
          .object({ slug: z.string().min(12).max(64) })
          .strict()
          .parse(input);
        const started = await startAttribution(slug, tokens, await getCurrentUser());
        const output = response({ ok: true, redirectTo: started.redirectTo }, requestId);
        for (const [name, value] of [
          [ATTRIBUTION_COOKIE, started.attributionToken],
          [VISITOR_COOKIE, started.visitorToken],
        ])
          output.cookies.set(name!, value!, {
            httpOnly: true,
            secure: !isDevelopment(),
            sameSite: "lax",
            path: "/",
            expires: started.expiresAt,
          });
        return output;
      }
      if (route === "security/password/request")
        return response(await requestPasswordReset(input, ip), requestId);
      if (route === "security/password/reset")
        return response(await redeemPasswordReset(input), requestId);
      if (route === "security/email/redeem")
        return response(await redeemEmailVerification(input), requestId);
      if (route === "security/passkeys/auth/begin")
        return response(await beginPasskeyAuthentication(await getCurrentUser()), requestId);
      if (route === "auth/passkey/begin") {
        await limitRate("passkey-login-begin", ip, 20, 900);
        return response(await beginPasskeyAuthentication(null), requestId);
      }
      if (route === "auth/passkey/verify") {
        const result = await completePasskeyLogin(input, ip, request.headers.get("user-agent"));
        const output = response(
          {
            user: result.user,
            returnTo: safeReturnTo(request.cookies.get("ruvora_return")?.value),
          },
          requestId,
          200,
        );
        output.cookies.set(cookieName, result.session.token, {
          httpOnly: true,
          secure: !isDevelopment(),
          sameSite: "lax",
          path: "/",
          expires: result.session.expiresAt,
        });
        return output;
      }
      if (
        path[0] === "public" &&
        path[1] === "security-alert" &&
        path.length === 4 &&
        path[3] === "lock"
      ) {
        const locked = await executeEmergencyNotMeLock(path[2]!, ip);
        const output = response(locked, requestId, 200);
        output.cookies.set(cookieName, "", {
          httpOnly: true,
          secure: !isDevelopment(),
          sameSite: "lax",
          path: "/",
          maxAge: 0,
        });
        return output;
      }
      if (route === "auth/device-challenge/verify") {
        const ua = request.headers.get("user-agent");
        const result = await verifyDeviceStepUpChallenge(input, ip, ua);
        const output = response(
          {
            user: result.user,
            returnTo: safeReturnTo(request.cookies.get("ruvora_return")?.value),
          },
          requestId,
          200,
        );
        output.cookies.set(cookieName, result.session.token, {
          httpOnly: true,
          secure: !isDevelopment(),
          sameSite: "lax",
          path: "/",
          expires: result.session.expiresAt,
        });
        const fresh = await db.user.findUniqueOrThrow({ where: { id: result.user.id } });
        try {
          await bindAttribution(fresh, tokens, { registration: false });
        } catch (error) {
          if (!(error instanceof AppError)) throw error;
          output.cookies.delete(ATTRIBUTION_COOKIE);
          output.cookies.delete(VISITOR_COOKIE);
        }
        return output;
      }
      if (route === "auth/register" || route === "auth/login") {
        const ua = request.headers.get("user-agent");
        const registered = route === "auth/register";
        const authResult = registered
          ? { requiresDeviceStepUp: false as const, ...(await register(input, ip, ua)) }
          : await loginInteractive(input, ip, ua);
        if (authResult.requiresDeviceStepUp) {
          return response(authResult, requestId, 200);
        }
        const output = response(
          {
            user: authResult.user,
            returnTo: safeReturnTo(request.cookies.get("ruvora_return")?.value),
          },
          requestId,
          registered ? 201 : 200,
        );
        output.cookies.set(cookieName, authResult.session.token, {
          httpOnly: true,
          secure: !isDevelopment(),
          sameSite: "lax",
          path: "/",
          expires: authResult.session.expiresAt,
        });
        const fresh = await db.user.findUniqueOrThrow({ where: { id: authResult.user.id } });
        try {
          await bindAttribution(fresh, tokens, { registration: registered });
        } catch (error) {
          if (!(error instanceof AppError)) throw error;
          output.cookies.delete(ATTRIBUTION_COOKIE);
          output.cookies.delete(VISITOR_COOKIE);
          if (registered) await bindAttribution(fresh, undefined, { registration: true });
        }
        return output;
      }
      if (route === "auth/logout") {
        await logout(sessionToken);
        const output = response({ ok: true }, requestId);
        output.cookies.set(cookieName, "", {
          httpOnly: true,
          secure: !isDevelopment(),
          sameSite: "lax",
          path: "/",
          maxAge: 0,
        });
        return output;
      }
      const user = await requireUser();
      await assertMemberIpAllowed(user, ip);
      if (path[0] === "admin") {
        await assertAdminIpAllowed(user, ip);
      }
      if (route === "payments/deposit")
        return response(await depositAdvertiserBalance(user, input), requestId);
      if (route === "payments/refund")
        return response(await refundAdvertiserDeposit(user, input), requestId);
      if (path[0] === "admin" && path[1] === "webhooks" && path.length === 4 && path[3] === "retry")
        return response(await retryWebhook(user, sessionToken, path[2]!, input), requestId);
      if (
        path[0] === "admin" &&
        path[1] === "mail-outbox" &&
        path.length === 4 &&
        path[3] === "retry"
      )
        return response(await retryFailedMailOutbox(user, sessionToken, path[2]!), requestId);
      if (route === "shares") return response(await createShareLink(user, input), requestId, 201);
      if (route === "shares/batch") {
        await limitRate("shares-batch", user.id, 30, 900);
        return response(await createBatchSubIdLinks(user, input), requestId, 201);
      }
      if (path[0] === "shares" && path.length === 3 && path[2] === "archive") {
        return response(await archiveShareLink(user, path[1]!), requestId);
      }
      if (route === "share-links/customize") {
        await limitRate("share-customize", user.id, 30, 900);
        return response(await customizeShareLink(user, input), requestId);
      }
      if (route === "promote/quickstart")
        return response(await quickStartPromote(user, input), requestId);
      if (route === "promote/showcase")
        return response(await upsertShowcaseItem(user, input), requestId, 201);
      if (route === "promote/showcase/remove")
        return response(await removeShowcaseItem(user, input), requestId);
      if (route === "promote/track-share")
        return response(await recordSocialShareTelemetry(user, input), requestId);
      if (route === "promote/plans")
        return response(await createPostPlan(user, input), requestId, 201);
      if (path[0] === "promote" && path[1] === "plans" && path.length === 4 && path[3] === "update")
        return response(await updatePostPlan(user, path[2]!, input), requestId);
      if (path[0] === "promote" && path[1] === "plans" && path.length === 4 && path[3] === "delete")
        return response(await deletePostPlan(user, path[2]!), requestId);
      if (route === "promote/collections")
        return response(await upsertCreatorCollection(user, input), requestId, 201);
      if (
        path[0] === "promote" &&
        path[1] === "collections" &&
        path.length === 4 &&
        path[3] === "delete"
      )
        return response(await deleteCreatorCollection(user, path[2]!), requestId);
      if (route === "promote/audience/broadcasts")
        return response(await sendCreatorAudienceBroadcast(user, input), requestId, 201);
      if (
        path[0] === "promote" &&
        path[1] === "audience" &&
        path[2] === "broadcasts" &&
        path.length === 5 &&
        path[4] === "cancel"
      )
        return response(await cancelScheduledBroadcast(user, path[3]!), requestId);
      if (
        path[0] === "promote" &&
        path[1] === "audience" &&
        path.length === 4 &&
        path[3] === "delete"
      )
        return response(await deleteAudienceSubscriber(user, path[2]!), requestId);
      if (route === "saved-campaigns/toggle")
        return response(await toggleSavedCampaign(user, input), requestId);
      if (route === "profile/avatar/delete")
        return response(await deleteUserAvatar(user), requestId);
      if (route === "profile/modules")
        return response(await saveProfileModules(user, input), requestId);
      if (
        path[0] === "creator" &&
        path[1] === "inquiries" &&
        path.length === 4 &&
        path[3] === "status"
      )
        return response(await updateBrandInquiryStatus(user, path[2]!, input), requestId);
      if (
        path[0] === "creator" &&
        path[1] === "inquiries" &&
        path.length === 4 &&
        path[3] === "schedule-post"
      )
        return response(await schedulePostPlanFromInquiry(user, path[2]!), requestId, 201);
      if (route === "creator/goals")
        return response(await upsertCreatorGoal(user, input), requestId);
      if (route === "creator/goals/claim")
        return response(await claimGoalMilestoneXp(user), requestId);
      if (route === "profile/audience/begin")
        return response(await beginAudienceVerification(user, input), requestId);
      if (route === "profile/audience/confirm")
        return response(await confirmAudienceVerification(user, input), requestId);
      if (route === "quests/claim") return response(await claimQuest(user, input), requestId);
      if (route === "notifications/read")
        return response(await markNotificationsRead(user, input), requestId);
      if (route === "notifications/preferences")
        return response(await updateNotificationPreferences(user, input), requestId);
      if (route === "notifications/digest") {
        await limitRate("weekly-digest-manual", user.id, 10, 3600);
        return response(
          await queueWeeklyDigestForUser(user, { bypassCooldownInDev: true }),
          requestId,
        );
      }
      if (route === "promo-codes")
        return response(await createPromoCode(user, input), requestId, 201);
      if (path[0] === "promo-codes" && path.length === 3 && path[2] === "rules")
        return response(await updatePromoCodeRules(user, path[1]!, input, workspaceId), requestId);
      if (route === "campaigns/estimate")
        return response(await estimateCampaignAudience(user, input, workspaceId), requestId);
      if (route === "advertiser/integrations/rotate")
        return response(await rotateAdvertiserIntegrationKey(user, workspaceId), requestId);
      if (route === "advertiser/integrations/ping")
        return response(await sendSignedWebhookPing(user, workspaceId), requestId);
      if (route === "advertiser/integrations/test")
        return response(await triggerDevTestConversion(user, input, workspaceId), requestId);
      if (route === "advertiser/team")
        return response(await addWorkspaceMember(user, input), requestId, 201);
      if (route === "advertiser/team/remove")
        return response(await removeWorkspaceMember(user, input), requestId);
      if (route === "advertiser/shortlists")
        return response(await createCreatorShortlist(user, input, workspaceId), requestId, 201);
      if (
        path[0] === "advertiser" &&
        path[1] === "shortlists" &&
        path.length === 4 &&
        path[3] === "update"
      )
        return response(
          await updateCreatorShortlist(user, path[2]!, input, workspaceId),
          requestId,
        );
      if (
        path[0] === "advertiser" &&
        path[1] === "shortlists" &&
        path.length === 4 &&
        path[3] === "delete"
      )
        return response(await deleteCreatorShortlist(user, path[2]!, workspaceId), requestId);
      if (
        path[0] === "advertiser" &&
        path[1] === "shortlists" &&
        path.length === 4 &&
        path[3] === "items"
      )
        return response(
          await addCreatorToShortlist(user, path[2]!, input, workspaceId),
          requestId,
          201,
        );
      if (
        path[0] === "advertiser" &&
        path[1] === "shortlists" &&
        path.length === 6 &&
        path[3] === "items" &&
        path[5] === "remove"
      )
        return response(
          await removeCreatorFromShortlist(user, path[2]!, path[4]!, workspaceId),
          requestId,
        );
      if (
        path[0] === "advertiser" &&
        path[1] === "shortlists" &&
        path.length === 4 &&
        path[3] === "invite"
      )
        return response(
          await bulkInviteShortlistToCampaign(user, path[2]!, input, workspaceId),
          requestId,
        );
      if (route === "advertiser/templates")
        return response(await saveAdvertiserTemplate(user, input, workspaceId), requestId, 201);
      if (
        path[0] === "advertiser" &&
        path[1] === "templates" &&
        path.length === 4 &&
        path[3] === "duplicate"
      )
        return response(
          await duplicateAdvertiserTemplate(user, path[2]!, workspaceId),
          requestId,
          201,
        );
      if (
        path[0] === "advertiser" &&
        path[1] === "templates" &&
        path.length === 4 &&
        path[3] === "delete"
      )
        return response(await deleteAdvertiserTemplate(user, path[2]!, workspaceId), requestId);
      if (route === "advertiser/reports")
        return response(await createCampaignShareReport(user, input, workspaceId), requestId, 201);
      if (
        path[0] === "advertiser" &&
        path[1] === "reports" &&
        path.length === 4 &&
        path[3] === "revoke"
      )
        return response(await revokeCampaignShareReport(user, path[2]!, workspaceId), requestId);
      if (route === "payouts") return response(await requestPayout(user, input), requestId, 201);
      if (path[0] === "admin" && path[1] === "payouts" && path.length === 4 && path[3] === "review")
        return response(await reviewPayout(user, sessionToken, path[2]!, input), requestId);
      if (path[0] === "admin" && path[1] === "users" && path.length === 4 && path[3] === "kyc")
        return response(await updateUserKycStatus(user, sessionToken, path[2]!, input), requestId);
      if (path[0] === "activities" && path.length === 3 && path[2] === "dispute")
        return response(await fileActivityDispute(user, path[1]!, input), requestId, 201);
      if (
        path[0] === "admin" &&
        path[1] === "disputes" &&
        path.length === 4 &&
        path[3] === "resolve"
      )
        return response(
          await resolveActivityDispute(user, sessionToken, path[2]!, input),
          requestId,
        );
      if (path[0] === "campaigns" && path.length === 3 && path[2] === "invitations")
        return response(
          await sendCampaignInvitation(user, path[1]!, input, workspaceId),
          requestId,
          201,
        );
      if (path[0] === "invitations" && path.length === 3 && path[2] === "respond")
        return response(await respondCampaignInvitation(user, path[1]!, input), requestId);
      if (path[0] === "campaigns" && path.length === 4 && path[2] === "ugc" && path[3] === "apply")
        return response(await applyUgcBrief(user, path[1]!, input), requestId, 201);
      if (path[0] === "ugc" && path.length === 3 && path[2] === "draft")
        return response(await submitUgcDraft(user, path[1]!, input), requestId);
      if (path[0] === "ugc" && path.length === 3 && path[2] === "review")
        return response(await reviewUgcDeliverable(user, path[1]!, input, workspaceId), requestId);
      if (path[0] === "ugc" && path.length === 3 && path[2] === "messages")
        return response(await postUgcMessage(user, path[1]!, input, workspaceId), requestId, 201);
      if (route === "security/gdpr/anonymize") {
        const result = await anonymizeUserAccount(user, sessionToken, input);
        const output = response(result, requestId);
        output.cookies.set(cookieName, "", {
          httpOnly: true,
          secure: !isDevelopment(),
          sameSite: "lax",
          path: "/",
          maxAge: 0,
        });
        return output;
      }
      if (route === "security/passkeys/register/begin")
        return response(await beginPasskeyRegistration(user), requestId);
      if (route === "security/passkeys/register/confirm")
        return response(await confirmPasskeyRegistration(user, input), requestId, 201);
      if (route === "security/passkeys/auth/verify") {
        const { secretDigest } = await import("./security/crypto");
        const tokenHash = sessionToken ? secretDigest(sessionToken) : undefined;
        const verified = await verifyPasskeyAssertion(input, {
          expectedUserId: user.id,
          sessionTokenHash: tokenHash,
          expectedPurpose: "STEP_UP",
        });
        return response({ verified: true, credentialId: verified.credentialId }, requestId);
      }
      if (
        path[0] === "security" &&
        path[1] === "passkeys" &&
        path.length === 4 &&
        path[3] === "delete"
      )
        return response(await deleteUserPasskey(user, path[2]!), requestId);
      if (
        path[0] === "security" &&
        path[1] === "passkeys" &&
        path.length === 4 &&
        path[3] === "rename"
      )
        return response(await renameUserPasskey(user, path[2]!, input), requestId);
      if (route === "security/panic-lock") {
        const result = await triggerAccountPanicLock(user, sessionToken, input);
        const output = response(result, requestId);
        output.cookies.set(cookieName, "", {
          httpOnly: true,
          secure: !isDevelopment(),
          sameSite: "lax",
          path: "/",
          maxAge: 0,
        });
        return output;
      }
      if (route === "security/email/request")
        return response(await requestEmailVerification(user), requestId);
      if (route === "security/password/change")
        return response(await changePassword(user, sessionToken, input), requestId);
      if (route === "security/mfa/begin")
        return response(await beginMfaEnrollment(user, sessionToken, input), requestId);
      if (route === "security/mfa/confirm")
        return response(await confirmMfaEnrollment(user, sessionToken, input), requestId);
      if (route === "security/mfa/step-up")
        return response(await stepUp(user, sessionToken, input), requestId);
      if (route === "security/mfa/lock")
        return response(await lockAdminMfaSession(user, sessionToken), requestId);
      if (route === "security/mfa/recover")
        return response(await recoverMfa(user, sessionToken, input), requestId);
      if (route === "security/mfa/recovery-codes/regenerate")
        return response(await regenerateRecoveryCodes(user, sessionToken, input), requestId);
      if (route === "security/sessions/revoke")
        return response(await revokeSessions(user, sessionToken, input), requestId);
      if (route === "security/sessions/revoke-others")
        return response(await revokeOtherSessions(user, sessionToken), requestId);
      if (route === "security/anti-phishing") {
        await limitRate("anti-phishing", user.id, 15, 900);
        return response(await setAntiPhishingPhrase(user, input), requestId);
      }
      if (route === "security/anti-phishing/clear") {
        await limitRate("anti-phishing", user.id, 15, 900);
        return response(await clearAntiPhishingPhrase(user, input), requestId);
      }
      if (route === "security/session-policy") {
        await limitRate("session-policy", user.id, 20, 900);
        return response(
          await updateSessionPolicy(
            user,
            sessionToken,
            input,
            userAgentDigest(request.headers.get("user-agent")),
          ),
          requestId,
        );
      }
      if (route === "security/view-keys") {
        await limitRate("view-keys", user.id, 20, 900);
        return response(await createWatchOnlyViewKey(user, input), requestId, 201);
      }
      if (
        path[0] === "security" &&
        path[1] === "view-keys" &&
        path.length === 4 &&
        path[3] === "revoke"
      )
        return response(await revokeWatchOnlyViewKey(user, path[2]!), requestId);
      if (route === "security/device-stepup") {
        await limitRate("device-stepup-policy", user.id, 20, 900);
        return response(
          await updateDeviceStepUpPolicy(user, input, ip, request.headers.get("user-agent")),
          requestId,
        );
      }
      if (
        path[0] === "security" &&
        path[1] === "trusted-devices" &&
        path.length === 4 &&
        path[3] === "revoke"
      )
        return response(await revokeTrustedDevice(user, path[2]!), requestId);
      if (route === "wallet/guard") {
        await limitRate("wallet-guard", user.id, 20, 900);
        return response(await updateWithdrawalGuard(user, input), requestId);
      }
      if (route === "wallet/guard/cancel-relaxation")
        return response(await cancelPendingGuardRelaxation(user), requestId);
      if (route === "wallet/destinations") {
        await limitRate("wallet-dest", user.id, 20, 900);
        return response(await addSavedPayoutDestination(user, input), requestId, 201);
      }
      if (
        path[0] === "wallet" &&
        path[1] === "destinations" &&
        path.length === 4 &&
        path[3] === "revoke"
      )
        return response(await revokeSavedPayoutDestination(user, path[2]!), requestId);
      if (route === "security/passkey-lock")
        return response(await updatePasskeyOnlyLogin(user, sessionToken, input), requestId);
      if (route === "security/session-idle")
        return response(await updateSessionIdleTimeout(user, input), requestId);
      if (route === "security/mfa/drill")
        return response(await runMfaReadinessDrill(user, input), requestId);
      if (route === "security/travel-lock")
        return response(await activateTravelLock(user, input), requestId);
      if (route === "security/travel-lock/lift")
        return response(await liftTravelLock(user, sessionToken, input), requestId);
      if (route === "security/ip-allowlist")
        return response(await updateMemberIpAllowlist(user, input, ip), requestId);
      if (route === "security/sessions/revoke-selected")
        return response(await revokeSelectedSessions(user, sessionToken, input), requestId);
      if (route === "wallet/guard/simulate" || route === "wallet/withdrawal-guard/simulate")
        return response(await simulateWithdrawalGuard(user, input), requestId);
      if (route === "admin/blocked-domains")
        return response(await addBlockedDomain(user, sessionToken, input), requestId, 201);
      if (route === "admin/security/policy-dry-run")
        return response(await simulateAdminSecurityPolicy(user, input), requestId);
      if (route === "security/document-anchors")
        return response(await createDocumentAnchor(user, input), requestId, 201);
      if (route === "alerts/rules") {
        await limitRate("alert-rule-mut", user.id, 30, 600);
        return response(await createUserAlertRule(user, input), requestId, 201);
      }
      if (path[0] === "campaigns" && path.length === 3 && path[2] === "team-notes") {
        await limitRate("team-note-mut", user.id, 40, 600);
        return response(await createCampaignTeamNote(user, path[1]!, input), requestId, 201);
      }
      if (route === "events/preflight")
        return response(await evaluateServerEventPreflight(user, input), requestId);
      if (route === "tools/url-preflight")
        return response(await evaluateUrlPreflightRequest(user, input), requestId);
      if (path[0] === "opportunities" && path[1] === "mute" && path.length === 3)
        return response(await muteCampaignForUser(user, path[2]!), requestId);
      if (
        path[0] === "admin" &&
        path[1] === "staff-sessions" &&
        path.length === 4 &&
        path[3] === "revoke"
      )
        return response(await revokeStaffSession(user, sessionToken, path[2]!, input), requestId);
      if (route === "admin/ops-health/retry-mail-purpose")
        return response(await retryFailedMailOutboxByPurpose(user, sessionToken, input), requestId);
      if (route === "admin/ip-allowlist")
        return response(await updateAdminIpAllowlist(user, sessionToken, ip, input), requestId);
      if (route === "admin/circuit-breaker/withdrawals")
        return response(
          await toggleWithdrawalsCircuitBreaker(user, sessionToken, input),
          requestId,
        );
      if (
        path[0] === "admin" &&
        path[1] === "users" &&
        path.length === 4 &&
        path[3] === "clear-panic-lock"
      )
        return response(await adminClearPanicLock(user, sessionToken, path[2]!, input), requestId);
      if (route === "admin/approvals")
        return response(await requestApproval(user, sessionToken, input), requestId, 201);
      if (
        path[0] === "admin" &&
        path[1] === "approvals" &&
        path.length === 4 &&
        path[3] === "review"
      )
        return response(await reviewApproval(user, sessionToken, path[2]!, input), requestId);
      if (route === "events") return response(await createEvent(user, input), requestId, 201);
      if (path[0] === "events" && path.length === 3 && path[2] === "fund")
        return response(await fundEventPrize(user, path[1]!, input), requestId);
      if (path[0] === "events" && path.length === 3 && path[2] === "transition")
        return response(await transitionEvent(user, path[1]!, input), requestId);
      if (path[0] === "admin" && path[1] === "events" && path.length === 4) {
        const id = path[2]!;
        if (path[3] === "review") {
          await requireFreshMfa(user, sessionToken);
          return response(await reviewEvent(user, id, input), requestId);
        }
        if (path[3] === "preview")
          return response(await createEventSettlementPreview(user, id), requestId);
        if (path[3] === "settle") {
          await requireFreshMfa(user, sessionToken);
          return response(await finalizeEventSettlement(user, id, input), requestId);
        }
        if (path[3] === "disqualify") {
          await requireFreshMfa(user, sessionToken);
          return response(await disqualifyEventParticipant(user, id, input), requestId);
        }
      }
      if (
        route === "admin/rules" ||
        route === "admin/distributions/finalize" ||
        (path[0] === "admin" && ["review", "reverse", "hold"].includes(path.at(-1) || ""))
      )
        await requireFreshMfa(user, sessionToken);
      if (route === "profile") return response(await saveProfile(user, input), requestId);
      if (route === "opportunities/filters")
        return response(await createSavedOpportunityFilter(user, input), requestId, 201);
      if (
        path[0] === "opportunities" &&
        path[1] === "filters" &&
        path.length === 4 &&
        path[3] === "delete"
      )
        return response(await deleteSavedOpportunityFilter(user, path[2]!), requestId);
      if (route === "campaigns")
        return response(await createCampaign(user, input, workspaceId), requestId, 201);
      if (path[0] === "campaigns" && path.length === 3 && path[2] === "fund")
        return response(await fundCampaign(user, path[1]!, input, workspaceId), requestId);
      if (path[0] === "campaigns" && path.length === 3 && path[2] === "top-up")
        return response(await topUpCampaign(user, path[1]!, input, workspaceId), requestId);
      if (path[0] === "campaigns" && path.length === 3 && path[2] === "submit")
        return response(await submitCampaign(user, path[1]!, workspaceId), requestId);
      if (path[0] === "campaigns" && path.length === 3 && path[2] === "transition")
        return response(await transitionCampaign(user, path[1]!, input, workspaceId), requestId);
      if (path[0] === "campaigns" && path.length === 3 && path[2] === "duplicate")
        return response(await duplicateCampaign(user, path[1]!, workspaceId), requestId, 201);
      if (route === "activities")
        return response(await submitActivity(user, input, tokens), requestId, 201);
      if (path[0] === "events" && path.length === 3 && path[2] === "join")
        return response(await joinEvent(user, path[1]!, tokens), requestId);
      if (
        path[0] === "admin" &&
        path[1] === "campaigns" &&
        path.length === 4 &&
        path[3] === "review"
      )
        return response(await reviewCampaign(user, path[2]!, input), requestId);
      if (
        path[0] === "admin" &&
        path[1] === "activities" &&
        path.length === 4 &&
        path[3] === "review"
      )
        return response(await reviewActivity(user, path[2]!, input), requestId);
      if (
        path[0] === "admin" &&
        path[1] === "activities" &&
        path.length === 4 &&
        path[3] === "reverse"
      )
        return response(await reverseActivity(user, path[2]!, input), requestId);
      if (path[0] === "admin" && path[1] === "users" && path.length === 4 && path[3] === "hold")
        return response(await setAccountHold(user, path[2]!, input), requestId);
      if (route === "admin/rules")
        return response(await updateEconomicRules(user, input), requestId);
      if (route === "admin/distributions/preview")
        return response(await createDistributionPreview(user, input), requestId);
      if (route === "admin/distributions/finalize")
        return response(await commitDistribution(user, input), requestId);
      // Pass 28: Legitimate revenue streams, creator storefront, tips, Deal Room, UGC precheck & alert dry-run
      if (path[0] === "workspaces" && path.length === 3 && path[2] === "subscription") {
        const targetWs = path[1] === "self" ? workspaceId : path[1];
        return response(await updateWorkspaceSubscription(user, targetWs, input), requestId);
      }
      if (path[0] === "campaigns" && path.length === 3 && path[2] === "featured-boost") {
        return response(
          await purchaseCampaignFeaturedBoost(user, path[1]!, input, workspaceId),
          requestId,
          201,
        );
      }
      if (path[0] === "campaigns" && path.length === 3 && path[2] === "priority-review") {
        return response(
          await purchaseCampaignPriorityReview(user, path[1]!, workspaceId),
          requestId,
          201,
        );
      }
      if (path[0] === "events" && path.length === 3 && path[2] === "priority-review") {
        return response(await purchaseEventPriorityReview(user, path[1]!), requestId, 201);
      }
      if (route === "creator/store/products") {
        return response(await createCreatorStoreProduct(user, input), requestId, 201);
      }
      if (
        path[0] === "store" &&
        path[1] === "products" &&
        path.length === 4 &&
        path[3] === "purchase"
      ) {
        return response(await purchaseCreatorStoreProduct(user, path[2]!, input), requestId, 201);
      }
      if (
        path[0] === "public" &&
        path[1] === "profiles" &&
        path.length === 4 &&
        path[3] === "support"
      ) {
        return response(await sendCreatorSupportTip(user, path[2]!, input), requestId, 201);
      }
      if (
        path[0] === "creator" &&
        path[1] === "inquiries" &&
        path.length === 4 &&
        path[3] === "agreement"
      ) {
        return response(await upsertInquiryAgreement(user, path[2]!, input), requestId, 201);
      }
      if (
        path[0] === "creator" &&
        path[1] === "inquiries" &&
        path.length === 5 &&
        path[3] === "agreement" &&
        path[4] === "sign"
      ) {
        return response(await creatorSignInquiryAgreement(user, path[2]!), requestId);
      }
      if (route === "deliverables/precheck") {
        return response(await precheckUgcDeliverable(user, input), requestId);
      }
      if (
        (path[0] === "alerts" &&
          path[1] === "rules" &&
          path.length === 4 &&
          path[3] === "dry-run") ||
        (path[0] === "alert-rules" && path.length === 3 && path[2] === "dry-run")
      ) {
        const ruleId = path[0] === "alerts" ? path[2]! : path[1]!;
        return response(await dryRunUserAlertRule(user, ruleId), requestId);
      }
      if (route === "creator/subscription") {
        return response(await updateCreatorSubscription(user, input), requestId);
      }
      if (route === "creator/spotlight") {
        return response(await purchaseCreatorSpotlightBoost(user, input), requestId, 201);
      }
      if (route === "creator/store/promos") {
        return response(await createCreatorStorePromoCode(user, input), requestId, 201);
      }
      if (
        path[0] === "deal-room" &&
        path[1] === "agreements" &&
        path.length === 4 &&
        path[3] === "escrow"
      ) {
        return response(
          await fundPartnershipEscrow(user, path[2]!, input, workspaceId),
          requestId,
          201,
        );
      }
      if (
        path[0] === "deal-room" &&
        path[1] === "escrows" &&
        path.length === 4 &&
        path[3] === "deliverable"
      ) {
        return response(await submitEscrowDeliverable(user, path[2]!, input), requestId);
      }
      if (
        path[0] === "deal-room" &&
        path[1] === "escrows" &&
        path.length === 4 &&
        path[3] === "settle"
      ) {
        return response(
          await settlePartnershipEscrow(user, path[2]!, input, workspaceId),
          requestId,
        );
      }
      if (path[0] === "workspaces" && path.length === 3 && path[2] === "verified-badge") {
        const targetWs = path[1] === "self" ? workspaceId : path[1];
        return response(await applyWorkspaceVerifiedBadge(user, targetWs, input), requestId, 201);
      }
      if (
        path[0] === "admin" &&
        path[1] === "kyb" &&
        path[2] === "badges" &&
        path.length === 5 &&
        path[4] === "review"
      ) {
        return response(
          await reviewWorkspaceVerifiedBadge(user, sessionToken, path[3]!, input),
          requestId,
        );
      }
      if (path[0] === "events" && path.length === 3 && path[2] === "co-hosts") {
        return response(await inviteEventCoHost(user, path[1]!, input), requestId, 201);
      }
      if (
        path[0] === "creator" &&
        path[1] === "co-hosts" &&
        path.length === 4 &&
        path[3] === "respond"
      ) {
        return response(await respondEventCoHostInvite(user, path[2]!, input), requestId);
      }
      if (route === "creator/club/tiers") {
        return response(await createCreatorClubTier(user, input), requestId, 201);
      }
      if (
        path[0] === "club" &&
        path[1] === "tiers" &&
        path.length === 4 &&
        path[3] === "subscribe"
      ) {
        return response(
          await subscribeToCreatorClubTier(user, path[2]!, input, ip),
          requestId,
          201,
        );
      }
      if (
        path[0] === "club" &&
        path[1] === "subscriptions" &&
        path.length === 4 &&
        path[3] === "cancel"
      ) {
        return response(await cancelCreatorClubSubscription(user, path[2]!), requestId);
      }
      if (route === "creator/store/bundles") {
        return response(await createCreatorStoreBundle(user, input), requestId, 201);
      }
      if (
        path[0] === "store" &&
        path[1] === "bundles" &&
        path.length === 4 &&
        path[3] === "purchase"
      ) {
        return response(
          await purchaseCreatorStoreBundle(user, path[2]!, input, ip),
          requestId,
          201,
        );
      }
      if (
        path[0] === "deal-room" &&
        path[1] === "escrows" &&
        path.length === 4 &&
        path[3] === "milestones"
      ) {
        return response(
          await configureEscrowMilestones(user, path[2]!, input, workspaceId),
          requestId,
          201,
        );
      }
      if (
        path[0] === "deal-room" &&
        path[1] === "milestones" &&
        path.length === 4 &&
        path[3] === "deliverable"
      ) {
        return response(await submitMilestoneDeliverable(user, path[2]!, input), requestId);
      }
      if (
        path[0] === "deal-room" &&
        path[1] === "milestones" &&
        path.length === 4 &&
        path[3] === "settle"
      ) {
        return response(await settleEscrowMilestone(user, path[2]!, input, workspaceId), requestId);
      }
      if (
        path[0] === "deal-room" &&
        path[1] === "escrows" &&
        path.length === 4 &&
        path[3] === "dispute"
      ) {
        return response(await openDealEscrowDispute(user, path[2]!, input), requestId, 201);
      }
      if (
        path[0] === "admin" &&
        path[1] === "escrow-disputes" &&
        path.length === 4 &&
        path[3] === "review"
      ) {
        return response(
          await reviewAdminEscrowDispute(user, sessionToken, path[2]!, input),
          requestId,
        );
      }
      if (route === "deal-room/ugc-licenses") {
        return response(await createUgcUsageLicense(user, input, ip, workspaceId), requestId, 201);
      }
      if (route === "creator/booking-slots") {
        return response(await createCreatorBookingSlot(user, input), requestId, 201);
      }
      if (route === "creator/media-kit/links") {
        return response(await createMediaKitAccessLink(user, input), requestId, 201);
      }
      if (route === "security/email-change") {
        return response(
          await requestAntiHijackEmailChange(user, sessionToken, input),
          requestId,
          201,
        );
      }
      if (route === "security/email-change/cancel") {
        return response(await cancelMyPendingEmailChange(user), requestId);
      }
      if (path[0] === "workspaces" && path.length === 3 && path[2] === "api-keys") {
        const targetWs = path[1] === "self" ? workspaceId : path[1];
        return response(await createWorkspaceApiKey(user, targetWs, input), requestId, 201);
      }
    }
    if (request.method === "PATCH") {
      assertOrigin(request);
      const input = await readJson(request);
      const user = await requireUser();
      await assertMemberIpAllowed(user, ip);
      if (path[0] === "admin") {
        await assertAdminIpAllowed(user, ip);
      }
      const workspaceId =
        request.nextUrl.searchParams.get("workspaceId") ||
        request.headers.get("x-ruvora-workspace") ||
        undefined;
      if (path[0] === "security" && path[1] === "passkeys" && path.length === 3)
        return response(await renameUserPasskey(user, path[2]!, input), requestId);
      if (path[0] === "saved-campaigns" && path.length === 3 && path[2] === "note")
        return response(await updateSavedCampaignNote(user, path[1]!, input), requestId);
      if (path[0] === "alerts" && path[1] === "rules" && path.length === 3) {
        await limitRate("alert-rule-mut", user.id, 30, 600);
        return response(await updateUserAlertRule(user, path[2]!, input), requestId);
      }
      if (path[0] === "campaigns" && path.length === 4 && path[2] === "team-notes") {
        await limitRate("team-note-mut", user.id, 40, 600);
        return response(await updateCampaignTeamNote(user, path[1]!, path[3]!, input), requestId);
      }
      if (
        path[0] === "creator" &&
        path[1] === "store" &&
        path[2] === "products" &&
        path.length === 4
      ) {
        return response(await updateCreatorStoreProduct(user, path[3]!, input), requestId);
      }
      if (
        path[0] === "creator" &&
        path[1] === "store" &&
        path[2] === "promos" &&
        path.length === 4
      ) {
        return response(await updateCreatorStorePromoCode(user, path[3]!, input), requestId);
      }
      if (path[0] === "creator" && path[1] === "club" && path[2] === "tiers" && path.length === 4) {
        return response(await toggleCreatorClubTier(user, path[3]!, input), requestId);
      }
      if (
        path[0] === "creator" &&
        path[1] === "store" &&
        path[2] === "bundles" &&
        path.length === 4
      ) {
        return response(await toggleCreatorStoreBundle(user, path[3]!, input), requestId);
      }
      if (path[0] === "creator" && path[1] === "booking-slots" && path.length === 3) {
        return response(await updateCreatorBookingSlot(user, path[2]!, input), requestId);
      }
      if (
        path[0] === "creator" &&
        path[1] === "support" &&
        path.length === 4 &&
        path[3] === "visibility"
      ) {
        return response(await moderateCreatorSupportTip(user, path[2]!, input), requestId);
      }
      if (route === "settings/digest-schedule") {
        return response(await updatePersonalDigestSchedule(user, input), requestId);
      }
      if (path[0] === "workspaces" && path.length === 3 && path[2] === "digest-schedule") {
        const targetWs = path[1] === "self" ? workspaceId : path[1];
        return response(await updateWorkspaceDigestSchedule(user, targetWs, input), requestId);
      }
    }
    if (request.method === "DELETE") {
      assertOrigin(request);
      const user = await requireUser();
      await assertMemberIpAllowed(user, ip);
      if (path[0] === "admin") {
        await assertAdminIpAllowed(user, ip);
      }
      const workspaceId =
        request.nextUrl.searchParams.get("workspaceId") ||
        request.headers.get("x-ruvora-workspace") ||
        undefined;
      if (path[0] === "security" && path[1] === "trusted-devices" && path.length === 3)
        return response(await revokeTrustedDevice(user, path[2]!), requestId);
      if (path[0] === "security" && path[1] === "document-anchors" && path.length === 3)
        return response(await deleteDocumentAnchor(user, path[2]!), requestId);
      if (path[0] === "alerts" && path[1] === "rules" && path.length === 3) {
        await limitRate("alert-rule-mut", user.id, 30, 600);
        return response(await deleteUserAlertRule(user, path[2]!), requestId);
      }
      if (path[0] === "campaigns" && path.length === 4 && path[2] === "team-notes") {
        await limitRate("team-note-mut", user.id, 40, 600);
        return response(await deleteCampaignTeamNote(user, path[1]!, path[3]!), requestId);
      }
      if (
        path[0] === "creator" &&
        path[1] === "store" &&
        path[2] === "products" &&
        path.length === 4
      ) {
        return response(await deleteCreatorStoreProduct(user, path[3]!), requestId);
      }
      if (
        path[0] === "creator" &&
        path[1] === "store" &&
        path[2] === "promos" &&
        path.length === 4
      ) {
        return response(await deleteCreatorStorePromoCode(user, path[3]!), requestId);
      }
      if (
        path[0] === "creator" &&
        path[1] === "media-kit" &&
        path[2] === "links" &&
        path.length === 4
      ) {
        return response(await revokeMediaKitAccessLink(user, path[3]!), requestId);
      }
      if (path[0] === "workspaces" && path.length === 4 && path[2] === "api-keys") {
        const targetWs = path[1] === "self" ? workspaceId : path[1];
        return response(await revokeWorkspaceApiKey(user, targetWs, path[3]!), requestId);
      }
      if (path[0] === "events" && path.length === 4 && path[2] === "co-hosts") {
        return response(await revokeEventCoHost(user, path[1]!, path[3]!), requestId);
      }
      if (path[0] === "opportunities" && path[1] === "mute" && path.length === 3)
        return response(await unmuteCampaignForUser(user, path[2]!), requestId);
      if (path[0] === "admin" && path[1] === "blocked-domains" && path.length === 3)
        return response(await deleteBlockedDomain(user, sessionToken, path[2]!), requestId);
    }
    return response(
      { error: { code: "NOT_FOUND", message: "Endpoint not found." }, requestId },
      requestId,
      404,
    );
  } catch (error) {
    let status = 500,
      code = "INTERNAL_ERROR",
      message = "The operation could not be completed. Try again later.";
    if (error instanceof AppError) {
      status = error.status;
      code = error.code;
      message = error.message;
    } else if (error instanceof ZodError) {
      status = 400;
      code = "VALIDATION_ERROR";
      message = error.issues
        .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
        .slice(0, 5)
        .join("; ");
    } else if (error instanceof EconomicError) {
      status = 409;
      code = error.code;
      message = "The economic operation did not meet integrity requirements.";
    } else if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      status = 409;
      code = "CONFLICT";
      message = "This record or operation key already exists.";
    } else if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      status = 404;
      code = "NOT_FOUND";
      message = "Record not found.";
    }
    if (route === "ready" && status === 500) {
      status = 503;
      code = "NOT_READY";
      message = "A required service is unavailable.";
    }
    const logFn = status >= 500 ? logError : logWarn;
    logFn("api_request_error", {
      requestId,
      method: request.method,
      route,
      code,
      status,
    });
    return response({ error: { code, message }, requestId }, requestId, status);
  }
}
