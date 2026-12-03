import { NextRequest } from "next/server";
import { readPublicAvatarByHandle } from "@/server/avatars";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ handle: string }> },
) {
  const { handle } = await params;
  const avatar = await readPublicAvatarByHandle(handle);
  if (!avatar) {
    return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  }

  const ifNoneMatch = request.headers.get("if-none-match");
  if (ifNoneMatch && ifNoneMatch.replace(/^W\//i, "").trim() === avatar.etag.replace(/^W\//i, "")) {
    return new Response(null, {
      status: 304,
      headers: {
        ETag: avatar.etag,
        "Cache-Control": "public, max-age=300, stale-while-revalidate=3600",
      },
    });
  }

  return new Response(new Uint8Array(avatar.bytes), {
    status: 200,
    headers: {
      "Content-Type": avatar.mimeType,
      "Content-Length": String(avatar.bytes.byteLength),
      ETag: avatar.etag,
      "Cache-Control": "public, max-age=300, stale-while-revalidate=3600",
      "Content-Security-Policy": "sandbox; default-src 'none'",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
