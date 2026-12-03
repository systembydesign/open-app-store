import type { AppRecord } from "@/types";
import { getOwnerLabel } from "@/lib/apps/ownership";

export function OwnerStatus({ app, compact = false }: { app: AppRecord; compact?: boolean }) {
  const status = getOwnerLabel(app);
  if (!status) return null;
  const verified = status.kind === "verified-domain" || status.kind === "missing-domain";

  return (
    <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs">
      <span className={`rounded-full border px-2.5 py-1 font-medium ${verified ? "border-oss-fg/25 bg-oss-bg text-oss-fg" : "border-hairline-strong bg-subtle text-ink-secondary"}`}>
        {status.label}
      </span>
      {status.kind === "verified-domain" && status.stale && <span className="text-ink-muted">This hostname is no longer listed as an official URL.</span>}
      {verified && !compact && <span className="text-ink-muted">Domain control only; not legal ownership or a general app-owner identity certification.</span>}
    </span>
  );
}
