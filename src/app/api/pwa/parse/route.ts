import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { verifyRequestUser } from "@/lib/firebase/request-auth";
import { parsePwaMetadata, PwaParserError } from "@/lib/pwa-parser";

const parseRequestSchema = z.object({
  url: z.string().trim().min(1, "URL is required.").max(2048),
});

function mapParserErrorToStatus(error: PwaParserError): number {
  switch (error.code) {
    case "INVALID_URL":
    case "SSRF_BLOCKED":
      return 400;
    case "TIMEOUT":
      return 504;
    case "TOO_LARGE":
    case "TOO_MANY_REDIRECTS":
    case "HTTP_ERROR":
    case "NETWORK_ERROR":
      return 422;
    default:
      return 502;
  }
}

export async function POST(request: NextRequest) {
  const decoded = await verifyRequestUser(request);
  if (!decoded) {
    return NextResponse.json(
      { error: "Authentication required to parse PWA metadata." },
      { status: 401 },
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 },
    );
  }

  const parsedBody = parseRequestSchema.safeParse(rawBody);
  if (!parsedBody.success) {
    return NextResponse.json(
      {
        error: "Please enter a valid URL.",
        details: parsedBody.error.flatten(),
      },
      { status: 400 },
    );
  }

  try {
    const metadata = await parsePwaMetadata(parsedBody.data.url);
    return NextResponse.json({ metadata });
  } catch (error) {
    if (error instanceof PwaParserError) {
      return NextResponse.json(
        {
          error: error.message,
          code: error.code,
        },
        { status: mapParserErrorToStatus(error) },
      );
    }

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to parse PWA metadata.",
      },
      { status: 502 },
    );
  }
}
