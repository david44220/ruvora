import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { requireUser } from "@/server/auth";
import { generateInquiryProposalPdf } from "@/server/pdf";
import { AppError } from "@/server/errors";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const cookieLocale = (await cookies()).get("ruvora_locale")?.value;
    const locale = cookieLocale === "en" ? "en" : "fr";
    const { filename, buffer } = await generateInquiryProposalPdf(user, id, locale);
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "content-type": "application/pdf",
        "content-disposition": `attachment; filename="${filename}"`,
        "cache-control": "no-store",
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
      { error: { code: "REQUEST_FAILED", message: "Could not generate proposal PDF." } },
      { status: 500 },
    );
  }
}
