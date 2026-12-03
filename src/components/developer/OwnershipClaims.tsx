"use client";

import { useState, type FormEvent } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import type { AppRecord } from "@/types";

export function OwnershipClaims({ apps }: { apps: AppRecord[] }) {
  const { getIdToken } = useAuth();
  const [slug, setSlug] = useState("");
  const [domain, setDomain] = useState("");
  const [claim, setClaim] = useState<{ claimId: string; appId: string; domain: string; token: string; recordName: string; expiresAt: number } | null>(null);
  const [kind, setKind] = useState("correction");
  const [appId, setAppId] = useState("");
  const [message, setMessage] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function post(url: string, body: Record<string, unknown>) {
    const token = await getIdToken();
    if (!token) throw new Error("Sign in again to continue.");
    const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error ?? "Request failed.");
    return result;
  }

  async function startClaim(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try { setClaim(await post("/api/claims", { appId: slug, domain })); }
    catch (err) { setError(err instanceof Error ? err.message : "Could not start claim."); }
    finally { setBusy(false); }
  }

  async function verifyClaim() {
    if (!claim) return;
    setBusy(true); setError("");
    try { await post("/api/claims/verify", { claimId: claim.claimId }); setClaim(null); setNotice("Domain verified. The listing is now available in My apps; refresh the page if it does not appear yet."); }
    catch (err) { setError(err instanceof Error ? err.message : "Could not verify domain."); }
    finally { setBusy(false); }
  }

  async function submitRequest(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try { await post("/api/claims/request", { appId, kind, message }); setMessage(""); setNotice("Your listing request has been recorded for review."); }
    catch (err) { setError(err instanceof Error ? err.message : "Could not submit request."); }
    finally { setBusy(false); }
  }

  return <section className="gallery-card space-y-5 rounded-3xl p-6" aria-labelledby="ownership-title">
    <div><h2 id="ownership-title" className="font-serif text-2xl text-ink">Ownership and listing requests</h2><p className="mt-1 text-sm text-ink-secondary">Verify control of the exact official website already linked on an imported listing. Domain verification confirms control only; it is not a security certification.</p></div>
    <form onSubmit={startClaim} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
      <label className="space-y-1 text-sm text-ink-secondary">Listing slug or app ID<input value={slug} onChange={(event) => setSlug(event.target.value)} required className="h-10 w-full rounded-xl border border-hairline-strong bg-surface px-3 text-ink" placeholder="my-app" /></label>
      <label className="space-y-1 text-sm text-ink-secondary">Official hostname<input value={domain} onChange={(event) => setDomain(event.target.value)} required className="h-10 w-full rounded-xl border border-hairline-strong bg-surface px-3 text-ink" placeholder="app.example.com" /></label>
      <button disabled={busy || Boolean(claim)} className="self-end rounded-full bg-accent px-4 py-2.5 text-sm font-medium text-accent-foreground disabled:opacity-50">Start claim</button>
    </form>
    {claim && <div className="space-y-3 rounded-2xl border border-hairline bg-subtle p-4 text-sm">
      <p>Add this TXT record at your DNS provider. It expires {new Date(claim.expiresAt).toLocaleString()}.</p>
      <dl className="grid gap-2 sm:grid-cols-[auto_1fr]"><dt className="text-ink-muted">Name</dt><dd className="break-all font-mono">{claim.recordName}</dd><dt className="text-ink-muted">Value</dt><dd className="break-all font-mono">open-app-store-verification={claim.token}</dd></dl>
      <button disabled={busy} onClick={verifyClaim} className="rounded-full border border-hairline-strong px-4 py-2 font-medium disabled:opacity-50">Check DNS and claim listing</button>
      <p className="text-xs text-ink-muted">The token is shown only in this response, stored server-side as a hash, and can be used once. If it expires, start a new claim.</p>
    </div>}
    {apps.some((app) => app.ownerVerifiedAt) && <form onSubmit={submitRequest} className="grid gap-3 border-t border-hairline pt-4 sm:grid-cols-2">
      <label className="space-y-1 text-sm text-ink-secondary">Verified listing<select value={appId} onChange={(event) => setAppId(event.target.value)} required className="h-10 w-full rounded-xl border border-hairline-strong bg-surface px-3 text-ink"><option value="">Choose a listing</option>{apps.filter((app) => app.ownerVerifiedAt).map((app) => <option key={app.id} value={app.id}>{app.name}</option>)}</select></label>
      <label className="space-y-1 text-sm text-ink-secondary">Request type<select value={kind} onChange={(event) => setKind(event.target.value)} className="h-10 w-full rounded-xl border border-hairline-strong bg-surface px-3 text-ink"><option value="correction">Correction</option><option value="removal">Removal</option></select></label>
      <label className="space-y-1 text-sm text-ink-secondary sm:col-span-2">Details<textarea value={message} onChange={(event) => setMessage(event.target.value)} minLength={10} maxLength={2000} required rows={3} className="w-full rounded-xl border border-hairline-strong bg-surface p-3 text-ink" /></label>
      <button disabled={busy} className="w-fit rounded-full border border-hairline-strong px-4 py-2.5 text-sm font-medium disabled:opacity-50">Submit request</button>
    </form>}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}{notice && <p role="status" className="text-sm text-oss-fg">{notice}</p>}
  </section>;
}
