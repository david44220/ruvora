import { NextRequest, NextResponse } from "next/server";
import { clientIp, getCurrentUser, limitRate } from "@/server/auth";
import { validateRuntimeEnvironment } from "@/server/environment";
import { AppError } from "@/server/errors";
import { generateCampaignKitZip } from "@/server/pass18";

export const runtime = "nodejs";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  validateRuntimeEnvironment();
  try {
    await limitRate("campaign-kit-zip-ip", clientIp(request), 20, 60);
    const { id } = await params;
    const user = await getCurrentUser();
    const langParam = request.nextUrl.searchParams.get("lang");
    const cookieLang = request.cookies.get("ruvora_locale")?.value;
    const locale = langParam === "fr" || (!langParam && cookieLang === "fr") ? "fr" : "en";

    const { zipBytes, filename, manifestSha256 } = await generateCampaignKitZip(id, user, locale);

    return new NextResponse(Buffer.from(zipBytes), {
      status: 200,
      headers: {
        "content-type": "application/zip",
        "content-disposition": `attachment; filename="${filename}"`,
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
        "x-manifest-sha256": manifestSha256,
      },
    });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json(
        { error: { code: error.code, message: error.message } },
        { status: error.status },
      );
    }
    return NextResponse.json(
      {
        error: {
          code: "CAMPAIGN_KIT_ERROR",
          message: "Could not generate campaign kit archive.",
        },
      },
      { status: 500 },
    );
  }
}
