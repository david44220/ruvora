import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { clientIp } from "@/server/auth";
import { AppError } from "@/server/errors";
import { resolveWorkspaceApiKeyData } from "@/server/pass30";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_RESOURCES = new Set(["campaigns", "analytics", "webhooks", "escrows"]);

/**
 * Scoped Read-Only Workspace REST API (Bearer-only).
 * Rejects query-string API keys (?key= / ?api_key= / ?token=) fail-closed with 400 API_KEY_QUERY_FORBIDDEN.
 */
export async function GET(request: NextRequest) {
  const requestId = randomUUID();
  const ip = clientIp(request);
  try {
    const sp = request.nextUrl.searchParams;
    const queryHasKey = sp.has("key") || sp.has("api_key") || sp.has("token");
    const rawResource = (sp.get("resource") ?? "campaigns").trim().toLowerCase();
    const resource = (ALLOWED_RESOURCES.has(rawResource) ? rawResource : "campaigns") as
      "campaigns" | "analytics" | "webhooks" | "escrows";

    const data = await resolveWorkspaceApiKeyData({
      authHeader: request.headers.get("authorization"),
      queryHasKey,
      resource,
      ip,
    });

    return NextResponse.json(data, {
      status: 200,
      headers: {
        "cache-control": "no-store, private",
        pragma: "no-cache",
        "x-content-type-options": "nosniff",
        "cross-origin-resource-policy": "same-origin",
        "x-request-id": requestId,
      },
    });
  } catch (error) {
    const status = error instanceof AppError ? error.status : 500;
    const code = error instanceof AppError ? error.code : "INTERNAL_ERROR";
    const message =
      error instanceof AppError ? error.message : "Unable to resolve workspace API request.";
    return NextResponse.json(
      { error: { code, message }, requestId },
      {
        status,
        headers: {
          "cache-control": "no-store, private",
          pragma: "no-cache",
          "x-content-type-options": "nosniff",
          "x-request-id": requestId,
        },
      },
    );
  }
}
