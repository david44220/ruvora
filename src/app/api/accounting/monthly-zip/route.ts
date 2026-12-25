import { NextRequest } from "next/server";
import { clientIp, limitRate, requireUser } from "@/server/auth";
import { AppError } from "@/server/errors";
import { generateMonthlyAccountingZip } from "@/server/pass17";
import { stampForensicWatermark } from "@/server/security/pass23-primitives";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    await limitRate("monthly-zip-ip", clientIp(request), 20, 60);
    const user = await requireUser();
    const sp = request.nextUrl.searchParams;
    const period = sp.get("period") ?? new Date().toISOString().slice(0, 7);
    const rawScope = sp.get("scope") ?? "creator";
    const scope = rawScope === "advertiser" ? "advertiser" : "creator";
    const workspaceId =
      sp.get("workspaceId") ?? request.headers.get("x-ruvora-workspace") ?? undefined;

    const { filename, zipBytes, manifestSha256 } = await generateMonthlyAccountingZip(user, {
      period,
      scope,
      workspaceId,
    });
    const watermark = await stampForensicWatermark(
      user.id,
      "MONTHLY_ACCOUNTING_ZIP",
      manifestSha256,
      { period, scope },
    );

    return new Response(Buffer.from(zipBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "X-Manifest-SHA256": manifestSha256,
        "X-Ruvora-Watermark": watermark.code,
      },
    });
  } catch (error) {
    const known = error instanceof AppError;
    return Response.json(
      {
        error: {
          code: known ? error.code : "ZIP_FAILED",
          message: known ? error.message : "Could not generate monthly accounting archive.",
        },
      },
      { status: known ? error.status : 400, headers: { "Cache-Control": "no-store" } },
    );
  }
}
