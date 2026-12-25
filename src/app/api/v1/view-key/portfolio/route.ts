import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { clientIp, limitRate } from "@/server/auth";
import { AppError } from "@/server/errors";
import { resolveWatchOnlyViewKeyPortfolio } from "@/server/pass22";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Stateless Zero-PII Watch-Only View Key Portfolio API.
 * Requires `Authorization: Bearer ruv_vk_...` header (query string tokens are rejected fail-closed
 * so bearer keys never leak into proxy or access logs).
 */
export async function GET(request: NextRequest) {
  const requestId = randomUUID();
  const ip = clientIp(request);
  try {
    await limitRate("view-key-portfolio-ip", ip, 60, 60);

    // Reject query-string tokens fail-closed to prevent log leakage
    if (request.nextUrl.searchParams.has("key") || request.nextUrl.searchParams.has("token")) {
      throw new AppError(
        "BEARER_HEADER_REQUIRED",
        "Pass watch-only view keys exclusively via the Authorization: Bearer header.",
        400,
      );
    }

    const authHeader = (request.headers.get("authorization") ?? "").trim();
    if (!authHeader.toLowerCase().startsWith("bearer ")) {
      throw new AppError(
        "INVALID_VIEW_KEY",
        "Authorization: Bearer <ruv_vk_...> header is required.",
        401,
      );
    }
    const rawToken = authHeader.slice(7).trim();
    const envelope = await resolveWatchOnlyViewKeyPortfolio(rawToken, ip);
    const body = JSON.stringify(envelope, null, 2);
    const download = request.nextUrl.searchParams.get("download") === "1";

    return new NextResponse(body, {
      status: 200,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store, private",
        pragma: "no-cache",
        "x-content-type-options": "nosniff",
        "cross-origin-resource-policy": "same-origin",
        "x-canonical-payload-sha256": envelope.canonicalPayloadSha256,
        "x-ruvora-signature-ed25519": envelope.signature.signatureBase64Url,
        "x-request-id": requestId,
        ...(download
          ? {
              "content-disposition": `attachment; filename="ruvora-view-key-portfolio-${envelope.payload.keyPrefix}.json"`,
            }
          : {}),
      },
    });
  } catch (error) {
    const status = error instanceof AppError ? error.status : 500;
    const code = error instanceof AppError ? error.code : "INTERNAL_ERROR";
    const message =
      error instanceof AppError ? error.message : "Unable to resolve view-key portfolio.";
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
