import type { NextRequest } from "next/server";
import { getPublicSigningKeyDocument } from "@/server/security/ed25519";
import { buildDigestEtagJsonResponse } from "@/server/security/pass26-primitives";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const doc = getPublicSigningKeyDocument();
  const bodyText = JSON.stringify(doc, null, 2);
  return buildDigestEtagJsonResponse({
    bodyText,
    ifNoneMatch: request.headers.get("if-none-match"),
    etagSeedHex: doc.publicKeyFingerprintSha256,
    cacheControl: "public, max-age=300, must-revalidate",
    extraHeaders: {
      "x-ruvora-key-fingerprint-sha256": doc.publicKeyFingerprintSha256,
    },
  });
}
