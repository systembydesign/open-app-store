"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ExternalLink, FileText, Loader2, RefreshCw } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";

const STATUSES = ["open", "in_review", "resolved", "declined"] as const;
type RequestStatus = (typeof STATUSES)[number];
interface ListingRequest {
  id: string;
  appId: string;
  appName: string | null;
  appSlug: string | null;
  uid: string;
  kind: "correction" | "removal";
  message: string;
  status: RequestStatus;
  createdAt: string | null;
  reviewedAt: string | null;
}

function displayStatus(status: RequestStatus) {
  return status === "in_review" ? "In review" : status.charAt(0).toUpperCase() + status.slice(1);
}

function formatDate(value: string | null) {
  if (!value) return "Unknown date";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Unknown date" : new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

export function ListingRequestQueue() {
  const { getIdToken } = useAuth();
  const [requests, setRequests] = useState<ListingRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadRequests = useCallback(async () => {
    try {
      const token = await getIdToken();
      if (!token) throw new Error("Could not acquire authentication token.");
      setError(null);
      setLoading(true);
      const response = await fetch("/api/admin/listing-requests", { headers: { Authorization: `Bearer ${token}` } });
      const payload = await response.json();
      if (!response.ok || !Array.isArray(payload.requests)) throw new Error(payload.error ?? "Could not load listing requests.");
      setRequests(payload.requests as ListingRequest[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load listing requests.");
    } finally { setLoading(false); }
  }, [getIdToken]);

  useEffect(() => { void Promise.resolve().then(loadRequests); }, [loadRequests]);

  async function changeStatus(request: ListingRequest, status: RequestStatus) {
    setBusyId(request.id); setError(null); setNotice(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error("Could not acquire authentication token.");
      const response = await fetch(`/api/admin/listing-requests/${request.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Could not update listing request.");
      setRequests((current) => current.map((item) => item.id === request.id ? { ...item, status, reviewedAt: new Date().toISOString() } : item));
      setNotice(`Request marked ${displayStatus(status).toLowerCase()}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update listing request.");
    } finally { setBusyId(null); }
  }

  return <section aria-labelledby="listing-requests-heading" className="gallery-card space-y-4 rounded-3xl p-5 sm:p-6">
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-hairline pb-3.5">
      <div className="space-y-1">
        <h2 id="listing-requests-heading" className="font-serif text-2xl text-ink">Owner correction and removal requests</h2>
        <p className="text-sm text-ink-secondary">Private to administrators. Updating status records review activity; it does not delete or change an app listing.</p>
      </div>
      <button type="button" onClick={() => void loadRequests()} disabled={loading} className="inline-flex h-9 items-center gap-2 rounded-full border border-hairline-strong bg-surface px-3 text-sm font-medium text-ink disabled:opacity-60">
        <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" /><span>Refresh requests</span>
      </button>
    </div>
    {error && <p role="alert" className="rounded-xl bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">{error}</p>}
    {notice && <p role="status" className="text-sm text-oss-fg">{notice}</p>}
    {loading && requests.length === 0 ? <div className="flex items-center gap-2 py-6 text-sm text-ink-muted"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />Loading requests…</div> : requests.length === 0 ? <div className="flex items-center gap-3 py-5 text-sm text-ink-muted"><FileText className="h-4 w-4" aria-hidden="true" />No listing requests.</div> : <div className="space-y-3">
      {requests.map((request) => <article key={request.id} className="space-y-3 rounded-2xl border border-hairline bg-canvas p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-semibold text-ink">{request.kind === "removal" ? "Removal request" : "Correction request"}</span>
              <span className="rounded-full border border-hairline-strong px-2 py-0.5 text-xs text-ink-secondary">{displayStatus(request.status)}</span>
            </div>
            <p className="text-sm text-ink-secondary">{request.appName ?? "Listing unavailable"} · submitted {formatDate(request.createdAt)} · requester {request.uid}</p>
          </div>
          <label className="flex items-center gap-2 text-xs text-ink-muted">Status
            <select aria-label={`Status for ${request.appName ?? request.appId}`} disabled={busyId === request.id} value={request.status} onChange={(event) => void changeStatus(request, event.target.value as RequestStatus)} className="h-8 rounded-lg border border-hairline-strong bg-surface px-2 text-sm text-ink disabled:opacity-50">
              {STATUSES.map((status) => <option key={status} value={status}>{displayStatus(status)}</option>)}
            </select>
          </label>
        </div>
        <p className="whitespace-pre-wrap break-words rounded-xl bg-subtle/70 p-3 text-sm leading-relaxed text-ink-secondary">{request.message}</p>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
          <span>App ID: {request.appId}{request.reviewedAt ? ` · Last status update ${formatDate(request.reviewedAt)}` : ""}</span>
          {request.appSlug && <Link href={`/apps/${request.appSlug}`} target="_blank" className="inline-flex items-center gap-1 underline underline-offset-2">Open listing <ExternalLink className="h-3 w-3" aria-hidden="true" /></Link>}
        </div>
      </article>)}
    </div>}
  </section>;
}
