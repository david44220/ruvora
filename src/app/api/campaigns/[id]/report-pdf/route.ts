import { NextRequest, NextResponse } from "next/server";
import { clientIp, limitRate, requireUser } from "@/server/auth";
import { AppError } from "@/server/errors";
import { generateCampaignExecutiveReportPdf } from "@/server/pdf";
import { validateRuntimeEnvironment } from "@/server/environment";

export const runtime = "nodejs";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  validateRuntimeEnvironment();
  try {
    await limitRate("report-pdf-ip", clientIp(request), 30, 60);
    const { id } = await params;
    const user = await requireUser();
    const sp = request.nextUrl.searchParams;
    const langParam = sp.get("lang");
    const cookieLang = request.cookies.get("ruvora_locale")?.value;
    const locale = langParam === "fr" || (!langParam && cookieLang === "fr") ? "fr" : "en";
    const workspaceId =
      sp.get("workspaceId") || request.headers.get("x-ruvora-workspace") || undefined;

    const { filename, buffer } = await generateCampaignExecutiveReportPdf(
      user,
      id,
      locale,
      workspaceId,
    );
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "content-type": "application/pdf",
        "content-disposition": `attachment; filename="${filename}"`,
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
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
      { error: { code: "REPORT_PDF_ERROR", message: "Could not generate campaign report PDF." } },
      { status: 500 },
    );
  }
}
