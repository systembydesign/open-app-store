import type { NextRequest } from "next/server";
import type { DecodedIdToken } from "firebase-admin/auth";
import { getAdminAuth } from "./admin";

export function extractBearerToken(request: NextRequest): string | null {
  const header = request.headers.get("authorization");
  if (!header) {
    return null;
  }
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || null;
}

export async function verifyRequestUser(
  request: NextRequest,
): Promise<DecodedIdToken | null> {
  const token = extractBearerToken(request);
  if (!token) {
    return null;
  }
  try {
    return await getAdminAuth().verifyIdToken(token);
  } catch {
    return null;
  }
}

export function isDecodedAdmin(decoded: DecodedIdToken | null): boolean {
  return Boolean(decoded && decoded.admin === true);
}
