import { NextResponse } from "next/server";
import { getPublicSigningKeyDocument } from "@/server/security/ed25519";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const doc = getPublicSigningKeyDocument();
  return NextResponse.json(doc, {
    status: 200,
    headers: {
      "cache-control": "public, max-age=300",
      "x-content-type-options": "nosniff",
      "cross-origin-resource-policy": "cross-origin",
    },
  });
}
