import { NextRequest, NextResponse } from "next/server";
import { clientIp } from "@/server/auth";
import { MAX_CSP_REPORT_BYTES } from "@/lib/pass21";
import { recordCspViolationReport } from "@/server/pass21";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Zero-PII browser CSP violation ingestion endpoint (`Reporting-Endpoints` / `report-to`).
 * Strictly caps payload size (<= 8 KB), rate-limits per IP, strips query strings, and never sets cookies.
 */
export async function POST(request: NextRequest) {
  try {
    const contentLength = Number(request.headers.get("content-length") ?? "0");
    if (Number.isFinite(contentLength) && contentLength > MAX_CSP_REPORT_BYTES) {
      return new NextResponse(null, { status: 413 });
    }
    const raw = await request.text();
    if (!raw || raw.length > MAX_CSP_REPORT_BYTES) {
      return new NextResponse(null, { status: raw.length > MAX_CSP_REPORT_BYTES ? 413 : 204 });
    }
    await recordCspViolationReport(raw, clientIp(request));
    return new NextResponse(null, {
      status: 204,
      headers: {
        "cache-control": "no-store, private",
        "x-content-type-options": "nosniff",
      },
    });
  } catch {
    return new NextResponse(null, { status: 204 });
  }
}
