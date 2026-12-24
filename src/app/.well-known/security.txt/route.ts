import { NextResponse } from "next/server";
import { appOrigin } from "@/server/environment";
import { buildSecurityTxtBody } from "@/lib/pass21";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const body = buildSecurityTxtBody(appOrigin());
  return new NextResponse(body, {
    status: 200,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "public, max-age=3600",
      "x-content-type-options": "nosniff",
    },
  });
}
