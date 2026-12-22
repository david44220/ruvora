import { NextRequest, NextResponse } from "next/server";
import { clientIp, getCurrentUser, limitRate } from "@/server/auth";
import { validateRuntimeEnvironment } from "@/server/environment";
import { AppError } from "@/server/errors";
import { generateEventKitZip } from "@/server/pass19";

export const runtime = "nodejs";

export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  validateRuntimeEnvironment();
  try {
    await limitRate("event-kit-zip-ip", clientIp(request), 20, 60);
    const { slug } = await params;
    const user = await getCurrentUser();
    const langParam = request.nextUrl.searchParams.get("lang");
    const cookieLang = request.cookies.get("ruvora_locale")?.value;
    const locale = langParam === "fr" || (!langParam && cookieLang === "fr") ? "fr" : "en";

    const { zipBytes, filename, manifestSha256 } = await generateEventKitZip(slug, user, locale);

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
          code: "EVENT_KIT_ERROR",
          message: "Could not generate event kit archive.",
        },
      },
      { status: 500 },
    );
  }
}
