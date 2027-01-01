import type { User } from "@prisma/client";
import { db } from "./db";
import { assert } from "./errors";

export type WorkspacePermission = "VIEW" | "MANAGE_CAMPAIGNS" | "BILLING" | "OWNER_ONLY";

export type ResolvedWorkspace = {
  ownerId: string;
  actorId: string;
  role: "OWNER" | "CAMPAIGN_MANAGER" | "BILLING" | "VIEWER" | "ADMIN";
  isDelegated: boolean;
};

const ROLE_PERMISSIONS: Record<string, Set<WorkspacePermission>> = {
  OWNER: new Set(["VIEW", "MANAGE_CAMPAIGNS", "BILLING", "OWNER_ONLY"]),
  ADMIN: new Set(["VIEW", "MANAGE_CAMPAIGNS", "BILLING", "OWNER_ONLY"]),
  CAMPAIGN_MANAGER: new Set(["VIEW", "MANAGE_CAMPAIGNS"]),
  BILLING: new Set(["VIEW", "BILLING"]),
  VIEWER: new Set(["VIEW"]),
};

/**
 * Resolves the active advertiser workspace for a user and enforces WorkspaceMember RBAC.
 * - Without workspaceId (or workspaceId === user.id): requires ADVERTISER or ADMIN role on self.
 * - With delegated workspaceId !== user.id: verifies active WorkspaceMember row and role permission.
 */
export async function resolveAdvertiserWorkspace(
  user: User,
  workspaceId: string | null | undefined,
  permission: WorkspacePermission,
): Promise<ResolvedWorkspace> {
  const requested = workspaceId?.trim();
  if (!requested || requested === user.id) {
    assert(
      user.roles.includes("ADVERTISER") || user.roles.includes("ADMIN"),
      "FORBIDDEN",
      "Advertiser workspace access is required.",
      403,
    );
    return {
      ownerId: user.id,
      actorId: user.id,
      role: user.roles.includes("ADMIN") && !user.roles.includes("ADVERTISER") ? "ADMIN" : "OWNER",
      isDelegated: false,
    };
  }

  if (user.roles.includes("ADMIN")) {
    const owner = await db.user.findUnique({ where: { id: requested }, select: { id: true } });
    assert(owner, "WORKSPACE_NOT_FOUND", "Advertiser workspace not found.", 404);
    return { ownerId: owner.id, actorId: user.id, role: "ADMIN", isDelegated: true };
  }

  const membership = await db.workspaceMember.findUnique({
    where: { ownerId_memberId: { ownerId: requested, memberId: user.id } },
  });
  assert(membership, "FORBIDDEN", "You are not a member of this advertiser workspace.", 403);
  const allowed = ROLE_PERMISSIONS[membership.role];
  assert(
    allowed && allowed.has(permission),
    "WORKSPACE_PERMISSION_DENIED",
    `Workspace role ${membership.role} does not allow ${permission}.`,
    403,
  );
  return {
    ownerId: membership.ownerId,
    actorId: user.id,
    role: membership.role as ResolvedWorkspace["role"],
    isDelegated: true,
  };
}

export async function listAccessibleWorkspaces(user: User) {
  const memberships = await db.workspaceMember.findMany({
    where: { memberId: user.id },
    include: { owner: { select: { id: true, displayName: true, handle: true } } },
    orderBy: { createdAt: "desc" },
  });

  const workspaces: {
    ownerId: string;
    displayName: string;
    handle: string | null;
    role: string;
    isOwn: boolean;
  }[] = [];

  if (user.roles.includes("ADVERTISER") || user.roles.includes("ADMIN")) {
    workspaces.push({
      ownerId: user.id,
      displayName: user.displayName,
      handle: user.handle,
      role: "OWNER",
      isOwn: true,
    });
  }
  for (const m of memberships) {
    if (m.owner.id === user.id) continue;
    workspaces.push({
      ownerId: m.owner.id,
      displayName: m.owner.displayName,
      handle: m.owner.handle,
      role: m.role,
      isOwn: false,
    });
  }
  return workspaces;
}

const WORKSPACE_AUDIT_CATEGORIES: Record<string, string[]> = {
  campaigns: [
    "CAMPAIGN_CREATED",
    "CAMPAIGN_SUBMITTED",
    "CAMPAIGN_REVIEWED",
    "CAMPAIGN_PAUSED",
    "CAMPAIGN_RESUMED",
    "CAMPAIGN_DUPLICATED",
    "CAMPAIGN_INVITATION_SENT",
    "PROMO_CODE_CREATED",
    "PROMO_CODE_RULES_UPDATED",
  ],
  billing: [
    "CAMPAIGN_FUNDED",
    "CAMPAIGN_TOPPED_UP",
    "WORKSPACE_SUBSCRIPTION_UPDATED",
    "CAMPAIGN_FEATURED_BOOST_PURCHASED",
    "PRIORITY_REVIEW_PURCHASED",
  ],
  ugc: [
    "UGC_DELIVERABLE_APPROVED_TO_CREATE",
    "UGC_DELIVERABLE_REVISION_REQUESTED",
    "UGC_DELIVERABLE_ACCEPTED",
    "UGC_DELIVERABLE_DECLINED",
    "UGC_MESSAGE_POSTED",
  ],
  team: [
    "WORKSPACE_MEMBER_ADDED",
    "WORKSPACE_MEMBER_REMOVED",
    "ADVERTISER_INTEGRATION_KEY_ROTATED",
    "ADVERTISER_WEBHOOK_PING_VERIFIED",
    "CAMPAIGN_TEAM_NOTE_CREATED",
    "CAMPAIGN_TEAM_NOTE_PINNED",
    "CAMPAIGN_TEAM_NOTE_DELETED",
    "WORKSPACE_DIGEST_SCHEDULE_UPDATED",
  ],
};

const ALL_WORKSPACE_AUDIT_ACTIONS = Object.values(WORKSPACE_AUDIT_CATEGORIES).flat();

/**
 * Lists sanitized, strictly workspace-isolated audit trail entries for an advertiser/agency workspace.
 * Never exposes secrets, signing keys, or records belonging to other workspaces.
 */
export async function listWorkspaceAuditLogs(
  user: User,
  workspaceId?: string | null,
  options?: { category?: string | null; limit?: number },
) {
  const ctx = await resolveAdvertiserWorkspace(user, workspaceId, "VIEW");
  const limit = Math.min(Math.max(options?.limit ?? 40, 1), 100);
  const categoryKey = (options?.category ?? "all").toLowerCase();
  const allowedActions =
    categoryKey !== "all" && WORKSPACE_AUDIT_CATEGORIES[categoryKey]
      ? WORKSPACE_AUDIT_CATEGORIES[categoryKey]!
      : ALL_WORKSPACE_AUDIT_ACTIONS;

  const [campaigns, integration, members, deliverables, invitations] = await Promise.all([
    db.campaign.findMany({
      where: { advertiserId: ctx.ownerId },
      select: { id: true, name: true },
    }),
    db.advertiserIntegration.findUnique({
      where: { advertiserId: ctx.ownerId },
      select: { id: true },
    }),
    db.workspaceMember.findMany({ where: { ownerId: ctx.ownerId }, select: { id: true } }),
    db.ugcDeliverable.findMany({
      where: { campaign: { advertiserId: ctx.ownerId } },
      select: { id: true },
    }),
    db.campaignInvitation.findMany({
      where: { advertiserId: ctx.ownerId },
      select: { id: true },
    }),
  ]);

  const campaignNameMap = new Map(campaigns.map((c) => [c.id, c.name]));
  const scopedTargetIds = [
    ...campaigns.map((c) => c.id),
    ...(integration ? [integration.id] : []),
    ...members.map((m) => m.id),
    ...deliverables.map((d) => d.id),
    ...invitations.map((i) => i.id),
  ];

  const rows = await db.auditLog.findMany({
    where: {
      action: { in: allowedActions },
      OR: [
        ...(scopedTargetIds.length > 0 ? [{ targetId: { in: scopedTargetIds } }] : []),
        { details: { path: ["workspaceOwnerId"], equals: ctx.ownerId } },
      ],
    },
    include: {
      actor: { select: { id: true, displayName: true, handle: true } },
    },
    orderBy: { createdAt: "desc" },
    take: limit,
  });

  return {
    workspaceOwnerId: ctx.ownerId,
    workspaceRole: ctx.role,
    category: categoryKey,
    items: rows.map((row) => {
      const details =
        row.details && typeof row.details === "object" && !Array.isArray(row.details)
          ? (row.details as Record<string, unknown>)
          : {};
      const campaignId =
        typeof details.campaignId === "string"
          ? details.campaignId
          : campaignNameMap.has(row.targetId)
            ? row.targetId
            : null;
      const safeMeta: Record<string, string | number | boolean> = {};
      if (campaignId && campaignNameMap.has(campaignId)) {
        safeMeta.campaignName = campaignNameMap.get(campaignId)!;
      }
      if (typeof details.amountMinor === "string" || typeof details.amountMinor === "number") {
        safeMeta.amountMinor = String(details.amountMinor);
      }
      if (typeof details.role === "string") safeMeta.role = details.role;
      if (typeof details.state === "string") safeMeta.state = details.state;
      if (typeof details.source === "string") safeMeta.source = details.source;
      if (typeof details.authorRole === "string") safeMeta.authorRole = details.authorRole;
      if (typeof details.keyPrefix === "string") safeMeta.keyPrefix = details.keyPrefix;
      if (typeof details.code === "string") safeMeta.code = details.code;

      return {
        id: row.id,
        action: row.action,
        targetId: row.targetId,
        createdAt: row.createdAt.toISOString(),
        actor: row.actor ? { displayName: row.actor.displayName, handle: row.actor.handle } : null,
        meta: safeMeta,
      };
    }),
  };
}
