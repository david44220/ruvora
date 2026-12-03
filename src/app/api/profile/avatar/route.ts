import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { ZodError } from "zod";
import { assertOrigin, clientIp, limitRate, requireUser } from "@/server/auth";
import { deleteUserAvatar, uploadUserAvatar } from "@/server/avatars";
import { response } from "@/server/api";
import { AppError } from "@/server/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_AVATAR_JSON_BYTES = 3_200_000;

export async function POST(request: NextRequest) {
  const requestId = randomUUID();
  try {
    assertOrigin(request);
    const user = await requireUser();
    await limitRate("avatar-upload", `${user.id}:${clientIp(request)}`, 20, 300);

    const reader = request.body?.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    if (reader) {
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        total += chunk.value.byteLength;
        if (total > MAX_AVATAR_JSON_BYTES) {
          await reader.cancel();
          throw new AppError("AVATAR_TOO_LARGE", "Profile avatar must be at most 2 MB.", 413);
        }
        chunks.push(chunk.value);
      }
    }
    const raw = Buffer.concat(chunks).toString("utf8");
    const body = raw ? JSON.parse(raw) : {};
    const result = await uploadUserAvatar(user, body);
    return response(result, requestId, 201);
  } catch (error) {
    if (error instanceof AppError) {
      return response(
        { error: { code: error.code, message: error.message }, requestId },
        requestId,
        error.status,
      );
    }
    if (error instanceof ZodError) {
      return response(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: error.issues[0]?.message ?? "Invalid avatar upload.",
          },
          requestId,
        },
        requestId,
        400,
      );
    }
    return response(
      { error: { code: "INVALID_AVATAR_FORMAT", message: "Avatar upload failed." }, requestId },
      requestId,
      400,
    );
  }
}

export async function DELETE(request: NextRequest) {
  const requestId = randomUUID();
  try {
    assertOrigin(request);
    const user = await requireUser();
    await limitRate("avatar-delete", `${user.id}:${clientIp(request)}`, 20, 300);
    return response(await deleteUserAvatar(user), requestId);
  } catch (error) {
    const known = error instanceof AppError;
    return response(
      {
        error: {
          code: known ? error.code : "INTERNAL_ERROR",
          message: known ? error.message : "Unable to remove avatar.",
        },
        requestId,
      },
      requestId,
      known ? error.status : 500,
    );
  }
}
