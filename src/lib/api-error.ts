import { NextResponse } from "next/server";

/**
 * Logs an unexpected server error internally and returns a generic 500 JSON
 * response without exposing raw exception messages or stack details.
 */
export function internalErrorResponse(
  logLabel: string,
  publicMessage: string,
  error: unknown,
) {
  console.error(logLabel, error);
  return NextResponse.json({ error: publicMessage }, { status: 500 });
}
