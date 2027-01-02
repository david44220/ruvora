import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Role, User } from "@prisma/client";
import { atomic, db } from "@/server/db";
import { account, postLedger } from "@/server/ledger";
import { hashPassword } from "@/server/security/password";
import {
  getPublicSigningKeyDocument,
  verifyCanonicalPayloadEd25519,
} from "@/server/security/ed25519";
import { createCampaign, fundCampaign } from "@/server/campaigns";
import { anonymizeUserAccount, exportUserGdprData } from "@/server/gdpr";
import {
  createCampaignTeamNote,
  createUserAlertRule,
  deleteCampaignTeamNote,
  deleteUserAlertRule,
  evaluateUserAlertRulesBatch,
  exportWeeklyBriefJson,
  exportWeeklyBriefPdf,
  listCampaignTeamNotes,
  listUserAlertRules,
  updateCampaignTeamNote,
  updateUserAlertRule,
} from "@/server/pass27";
import { canonicalizeJson, inspectVerifiableJsonArtifact } from "@/lib/pass18";

const execFileAsync = promisify(execFile);
const runTag = `p27_${randomUUID().slice(0, 8)}`;
const PASS_1 = "Pass27-UltraSafe-Alpha!2026";

describe("Pass 27 integration: Custom Threshold Alert Rules, Agency Campaign Team Notes (Fail-Closed RBAC), Signed Weekly Executive Brief (v1, 19th Schema) & GDPR 35-Collection Parity", () => {
  let memberA!: User;
  let memberB!: User;
  let advertiser!: User;
  let managerMember!: User;
  let viewerMember!: User;
  let gdprUser!: User;
  let campaignId = "";

  beforeAll(async () => {
    const hash1 = await hashPassword(PASS_1);
    const now = new Date();

    const makeUser = (suffix: string, roles: Role[]) =>
      db.user.create({
        data: {
          email: `${runTag}_${suffix}@ruvora.test`,
          displayName: `Pass27 ${suffix}`,
          handle: `${runTag}_${suffix}`.slice(0, 28),
          passwordHash: hash1,
          roles,
          emailVerifiedAt: now,
          country: "FR",
          onboarded: true,
          ageEligible: true,
          termsAcceptedAt: now,
          isDemo: true,
        },
      });

    [memberA, memberB, advertiser, managerMember, viewerMember, gdprUser] = await Promise.all([
      makeUser("mema", ["USER", "CREATOR"]),
      makeUser("memb", ["USER", "CREATOR"]),
      makeUser("adv", ["USER", "ADVERTISER"]),
      makeUser("mgr", ["USER", "ADVERTISER"]),
      makeUser("view", ["USER", "ADVERTISER"]),
      makeUser("gdpr", ["USER", "ADVERTISER"]),
    ]);

    // Fund advertiser and create an active campaign for Team Notes tests
    await atomic(async (tx) => {
      const cash = await account(tx, "platform:cash-clearing", "CASH_CLEARING");
      const advAcc = await account(tx, `user:${advertiser.id}`, "USER_PAYABLE", {
        userId: advertiser.id,
      });
      await postLedger(tx, {
        key: `dev-dep-${runTag}`,
        kind: "DEMO_DEPOSIT",
        referenceId: advertiser.id,
        description: "Pass 27 integration deposit",
        isDemo: true,
        entries: [
          { accountId: cash.id, amountMinor: -100_000n },
          { accountId: advAcc.id, amountMinor: 100_000n },
        ],
      });
    });

    const camp = await createCampaign(advertiser, {
      name: `Pass 27 Team Campaign ${runTag}`,
      objective: "CLICK",
      destinationUrl: "https://example.com/pass27-landing",
      budgetMinor: "25000",
      dailyBudgetMinor: "10000",
      unitCostMinor: "100",
      startAt: new Date(Date.now() - 3600_000).toISOString(),
      endAt: new Date(Date.now() + 14 * 86_400_000).toISOString(),
    });
    campaignId = camp.campaign.id;
    await fundCampaign(advertiser, campaignId, {
      amountMinor: "25000",
      idempotencyKey: `fund-${runTag}`,
    });
    await db.campaign.update({
      where: { id: campaignId },
      data: { state: "ACTIVE" },
    });

    // Attach CAMPAIGN_MANAGER & VIEWER workspace members to advertiser's workspace
    await db.workspaceMember.createMany({
      data: [
        {
          ownerId: advertiser.id,
          memberId: managerMember.id,
          role: "CAMPAIGN_MANAGER",
        },
        {
          ownerId: advertiser.id,
          memberId: viewerMember.id,
          role: "VIEWER",
        },
      ],
    });
  });

  afterAll(async () => {
    await db.userAlertRule.deleteMany({
      where: {
        userId: {
          in: [
            memberA.id,
            memberB.id,
            advertiser.id,
            managerMember.id,
            viewerMember.id,
            gdprUser.id,
          ],
        },
      },
    });
    await db.campaignTeamNote.deleteMany({
      where: { campaignId },
    });
  });

  it("1. Custom Threshold Alert Rules CRUD, Anti-IDOR 404, Travel Lock 403 & Worker 24h Cooldown", async () => {
    const rule = await createUserAlertRule(memberA, {
      name: "Clicks surge >= 1",
      metric: "CLICKS_7D_THRESHOLD",
      thresholdValue: 1,
      channel: "EMAIL_AND_IN_APP",
    });
    expect(rule.id).toBeTruthy();
    expect(rule.enabled).toBe(true);
    expect(rule.channel).toBe("EMAIL_AND_IN_APP");

    const listed = await listUserAlertRules(memberA);
    expect(listed.items.some((r) => r.id === rule.id)).toBe(true);

    // Anti-IDOR: memberB cannot see, modify, or delete memberA's rule
    const listedB = await listUserAlertRules(memberB);
    expect(listedB.items.some((r) => r.id === rule.id)).toBe(false);
    await expect(updateUserAlertRule(memberB, rule.id, { enabled: false })).rejects.toMatchObject({
      code: "NOT_FOUND",
      status: 404,
    });
    await expect(deleteUserAlertRule(memberB, rule.id)).rejects.toMatchObject({
      code: "NOT_FOUND",
      status: 404,
    });

    // Create 1 attributed click in last 7d for memberA so worker triggers rule
    const shareSlug = `p27-${randomUUID().slice(0, 8)}`;
    const shareLink = await db.shareLink.create({
      data: {
        slug: shareSlug,
        canonicalKey: `p27:${shareSlug}`,
        ownerId: memberA.id,
        creatorId: memberA.id,
        source: "CREATOR_LINK",
        campaignId,
      },
    });
    await db.attributionContext.create({
      data: {
        tokenHash: `th_${randomUUID().replace(/-/g, "")}`,
        shareLinkId: shareLink.id,
        campaignId,
        creatorId: memberA.id,
        source: "CREATOR_LINK",
        ruleVersion: "v1",
        policySnapshot: {},
        visitorHash: `vh_${runTag}`,
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });

    const t0 = new Date();
    const eval1 = await evaluateUserAlertRulesBatch(t0);
    expect(eval1.evaluated).toBeGreaterThanOrEqual(1);
    expect(eval1.triggered).toBeGreaterThanOrEqual(1);

    // Confirm notification & encrypted email outbox were created
    const notifs = await db.notification.findMany({
      where: { userId: memberA.id, kind: "USER_ALERT_RULE_TRIGGERED" },
    });
    expect(notifs.length).toBeGreaterThanOrEqual(1);
    const outbox = await db.mailOutbox.findMany({
      where: { userId: memberA.id, purpose: "USER_ALERT_RULE_TRIGGERED" },
    });
    expect(outbox.length).toBeGreaterThanOrEqual(1);

    // 24h anti-spam cooldown: 2 hours later must NOT re-trigger
    const countBefore = notifs.length;
    const t2h = new Date(t0.getTime() + 2 * 3600_000);
    await evaluateUserAlertRulesBatch(t2h);
    const notifsAfter2h = await db.notification.count({
      where: { userId: memberA.id, kind: "USER_ALERT_RULE_TRIGGERED" },
    });
    expect(notifsAfter2h).toBe(countBefore);

    // 25 hours later MUST re-trigger
    const t25h = new Date(t0.getTime() + 25 * 3600_000);
    await evaluateUserAlertRulesBatch(t25h);
    const notifsAfter25h = await db.notification.count({
      where: { userId: memberA.id, kind: "USER_ALERT_RULE_TRIGGERED" },
    });
    expect(notifsAfter25h).toBe(countBefore + 1);

    // Travel Lock blocks mutations with 403 ACCOUNT_TRAVEL_LOCKED
    await db.user.update({
      where: { id: memberA.id },
      data: { travelLockUntil: new Date(Date.now() + 48 * 3600_000) },
    });
    await expect(updateUserAlertRule(memberA, rule.id, { enabled: false })).rejects.toMatchObject({
      code: "ACCOUNT_TRAVEL_LOCKED",
      status: 403,
    });
    await expect(deleteUserAlertRule(memberA, rule.id)).rejects.toMatchObject({
      code: "ACCOUNT_TRAVEL_LOCKED",
      status: 403,
    });
    await db.user.update({
      where: { id: memberA.id },
      data: { travelLockUntil: null },
    });

    // Update & delete succeed once Travel Lock is lifted
    const paused = await updateUserAlertRule(memberA, rule.id, { enabled: false });
    expect(paused.enabled).toBe(false);
    const deleted = await deleteUserAlertRule(memberA, rule.id);
    expect(deleted.deleted).toBe(true);
  });

  it("2. Agency Campaign Team Notes: Single-Pin Invariant, Fail-Closed Workspace RBAC (VIEWER 403, Unrelated 403) & Audit Trail", async () => {
    const n1 = await createCampaignTeamNote(advertiser, campaignId, {
      content: "Prioritize French tech creators first.",
      pinned: true,
    });
    expect(n1.pinned).toBe(true);

    // Manager posts a second pinned note -> automatically unpins n1 (single-pin invariant)
    const n2 = await createCampaignTeamNote(managerMember, campaignId, {
      content: "Creative V2 brief approved by brand legal.",
      pinned: true,
    });
    expect(n2.pinned).toBe(true);

    const listOwner = await listCampaignTeamNotes(advertiser, campaignId);
    expect(listOwner.canWrite).toBe(true);
    expect(listOwner.items).toHaveLength(2);
    expect(listOwner.items.find((x) => x.id === n2.id)?.pinned).toBe(true);
    expect(listOwner.items.find((x) => x.id === n1.id)?.pinned).toBe(false);

    // VIEWER can read (canWrite: false), but is fail-closed 403 on write/pin/delete
    const listViewer = await listCampaignTeamNotes(viewerMember, campaignId);
    expect(listViewer.canWrite).toBe(false);
    expect(listViewer.items).toHaveLength(2);
    await expect(
      createCampaignTeamNote(viewerMember, campaignId, { content: "Viewer trying to write" }),
    ).rejects.toMatchObject({ code: "WORKSPACE_PERMISSION_DENIED", status: 403 });
    await expect(
      updateCampaignTeamNote(viewerMember, campaignId, n1.id, { pinned: true }),
    ).rejects.toMatchObject({ code: "WORKSPACE_PERMISSION_DENIED", status: 403 });
    await expect(deleteCampaignTeamNote(viewerMember, campaignId, n1.id)).rejects.toMatchObject({
      code: "WORKSPACE_PERMISSION_DENIED",
      status: 403,
    });

    // Unrelated creator gets 403 FORBIDDEN on both read and write
    await expect(listCampaignTeamNotes(memberB, campaignId)).rejects.toMatchObject({
      code: "FORBIDDEN",
      status: 403,
    });
    await expect(
      createCampaignTeamNote(memberB, campaignId, { content: "Intruder note" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", status: 403 });

    // Owner pins n1 back and deletes n2, verifying Workspace Audit Trail
    const repinned = await updateCampaignTeamNote(advertiser, campaignId, n1.id, { pinned: true });
    expect(repinned.pinned).toBe(true);
    await deleteCampaignTeamNote(advertiser, campaignId, n2.id);

    const audits = await db.auditLog.findMany({
      where: {
        action: {
          in: [
            "CAMPAIGN_TEAM_NOTE_CREATED",
            "CAMPAIGN_TEAM_NOTE_PINNED",
            "CAMPAIGN_TEAM_NOTE_DELETED",
          ],
        },
        targetId: campaignId,
      },
    });
    expect(audits.length).toBeGreaterThanOrEqual(4);
  });

  it("3. Signed Weekly Executive Brief (.json & .pdf): 19th Verifiable Schema, Zero Email PII, Ed25519 + CLI --pin + Watermark", async () => {
    const jsonRes = await exportWeeklyBriefJson(memberA);
    expect(jsonRes.watermarkCode).toMatch(/^FWM-/);
    expect(jsonRes.envelope.payload.schema).toBe("ruvora.weekly_brief.v1");
    expect(jsonRes.envelope.signature.algorithm).toBe("Ed25519");

    // Zero email PII in payload
    const serialized = JSON.stringify(jsonRes.envelope);
    expect(serialized).not.toContain(memberA.email);
    expect(serialized).not.toContain("@ruvora.test");

    // Pure client/server artifact inspection + Ed25519 verification
    const inspected = inspectVerifiableJsonArtifact(serialized);
    expect(inspected.kind).toBe("WEEKLY_BRIEF_V1");
    expect(
      verifyCanonicalPayloadEd25519(
        canonicalizeJson(jsonRes.envelope.payload),
        jsonRes.envelope.signature,
      ),
    ).toBe(true);

    // Offline CLI verification with SHA-256 key pinning
    const pubDoc = getPublicSigningKeyDocument();
    const tmpDir = await mkdtemp(join(tmpdir(), "ruvora-p27-"));
    try {
      const briefPath = join(tmpDir, "weekly-brief.json");
      await writeFile(briefPath, JSON.stringify(jsonRes.envelope, null, 2), "utf8");
      const { stdout } = await execFileAsync("pnpm", [
        "ledger:verify-receipt",
        briefPath,
        "--pin",
        pubDoc.publicKeyFingerprintSha256,
      ]);
      const jsonStart = stdout.indexOf('{\n  "passed"');
      expect(jsonStart).toBeGreaterThanOrEqual(0);
      const parsedCli = JSON.parse(stdout.slice(jsonStart)) as {
        passed: boolean;
        kind: string;
        ed25519Status: string;
        pinMatched: boolean;
      };
      expect(parsedCli.passed).toBe(true);
      expect(parsedCli.kind).toBe("WEEKLY_BRIEF_V1");
      expect(parsedCli.ed25519Status).toBe("VERIFIED");
      expect(parsedCli.pinMatched).toBe(true);
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }

    // Binary %PDF-1.4 export with forensic watermark & zero email PII
    const pdfRes = await exportWeeklyBriefPdf(memberA);
    expect(pdfRes.watermarkCode).toMatch(/^FWM-/);
    expect(pdfRes.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(pdfRes.buffer.subarray(0, 8).toString("latin1")).toBe("%PDF-1.4");
    const pdfText = pdfRes.buffer.toString("latin1");
    expect(pdfText).toContain("WEEKLY EXECUTIVE BRIEF");
    expect(pdfText).toContain("FOUR SEPARATE SYSTEMS");
    expect(pdfText).not.toContain(memberA.email);
  });

  it("4. GDPR Art. 20 (35 collections) & Art. 17 erasure cover UserAlertRule and CampaignTeamNote", async () => {
    const ownCamp = await createCampaign(gdprUser, {
      name: `GDPR Camp ${runTag}`,
      objective: "CLICK",
      destinationUrl: "https://example.com/gdpr-p27",
      budgetMinor: "5000",
      dailyBudgetMinor: "2500",
      unitCostMinor: "100",
      startAt: new Date(Date.now() - 3600_000).toISOString(),
      endAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
    });
    await createUserAlertRule(gdprUser, {
      name: "GDPR rule",
      metric: "CONVERSIONS_7D_THRESHOLD",
      thresholdValue: 5,
      channel: "IN_APP",
    });
    await createCampaignTeamNote(gdprUser, ownCamp.campaign.id, {
      content: "GDPR internal team note to erase",
      pinned: true,
    });

    const exported = (await exportUserGdprData(gdprUser)) as unknown as {
      integrity: { recordCounts: Record<string, number> };
      alertRules: unknown[];
      campaignTeamNotes: unknown[];
    };
    expect(Object.keys(exported.integrity.recordCounts)).toHaveLength(58);
    expect(exported.integrity.recordCounts.alertRules).toBeGreaterThanOrEqual(1);
    expect(exported.integrity.recordCounts.campaignTeamNotes).toBeGreaterThanOrEqual(1);
    expect(exported.alertRules.length).toBeGreaterThanOrEqual(1);
    expect(exported.campaignTeamNotes.length).toBeGreaterThanOrEqual(1);

    await anonymizeUserAccount(gdprUser, undefined, {
      password: PASS_1,
      confirmation: "ANONYMIZE_MY_ACCOUNT",
    });

    const [rulesLeft, notesLeft] = await Promise.all([
      db.userAlertRule.count({ where: { userId: gdprUser.id } }),
      db.campaignTeamNote.count({ where: { authorId: gdprUser.id } }),
    ]);
    expect(rulesLeft).toBe(0);
    expect(notesLeft).toBe(0);
  });
});
