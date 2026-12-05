import { NextResponse, type NextRequest } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { isDecodedAdmin, verifyRequestUser } from "@/lib/firebase/request-auth";
import { isFirestoreConfigured } from "@/lib/apps/queries";
import { appRevision } from "@/lib/apps/revision";
import { normalizeAppDoc } from "@/lib/developer";
import { APP_STATUSES, COLLECTIONS, type AppRecord, type AppStatus } from "@/types";

const VALID_STATUS_SET = new Set<string>(APP_STATUSES);

function toTimestampMs(value: AppRecord["createdAt"]): number {
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (value instanceof Date) {
    return value.getTime();
  }
  if (value && typeof value === "object" && "seconds" in value) {
    return value.seconds * 1000;
  }
  return 0;
}

export async function GET(request: NextRequest) {
  if (!isFirestoreConfigured()) {
    return NextResponse.json(
      { error: "Firebase is not configured on this server." },
      { status: 503 },
    );
  }

  const decoded = await verifyRequestUser(request);
  if (!decoded) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 },
    );
  }

  if (!isDecodedAdmin(decoded)) {
    return NextResponse.json(
      { error: "Admin privileges are required to view the moderation queue." },
      { status: 403 },
    );
  }

  const statusParam = request.nextUrl.searchParams.get("status")?.trim();
  const statusFilter: AppStatus | null =
    statusParam && VALID_STATUS_SET.has(statusParam)
      ? (statusParam as AppStatus)
      : null;

  try {
    const db = getAdminDb();
    const snapshot = await db.collection(COLLECTIONS.APPS).get();

    const allApps: AppRecord[] = snapshot.docs.map((doc) => {
      const data = doc.data() as Record<string, unknown>;
      return { ...normalizeAppDoc(doc.id, data), revision: appRevision(data) };
    });

    allApps.sort(
      (a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt),
    );

    const counts: Record<AppStatus, number> = {
      pending: 0,
      approved: 0,
      rejected: 0,
    };

    for (const app of allApps) {
      counts[app.status] += 1;
    }

    const apps = statusFilter
      ? allApps.filter((app) => app.status === statusFilter)
      : allApps;

    return NextResponse.json({
      apps,
      counts,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to load moderation queue.",
      },
      { status: 500 },
    );
  }
}
