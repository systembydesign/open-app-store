import type { AppRecord } from "@/types";
import { getOwnerLabel } from "@/lib/apps/ownership";

const SOURCES: Record<string, { label: string; href: string }> = {
  "pwa-directory": { label: "PWA Directory", href: "https://pwa.directory" },
  pwastore: { label: "PWAStore", href: "https://pwastore.io" },
  openappstore: { label: "OpenFlip App Store", href: "https://openappstore.openflip.in" },
};

export function OwnerStatus({ app, compact = false }: { app: AppRecord; compact?: boolean }) {
  const status = getOwnerLabel(app);
  if (!status) return null;
  const verified = status.kind === "verified-domain" || status.kind === "missing-domain";
  const imported = !verified;

  return (
    <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs">
      <span className={`rounded-full border px-2.5 py-1 font-medium ${verified ? "border-oss-fg/25 bg-oss-bg text-oss-fg" : "border-hairline-strong bg-subtle text-ink-secondary"}`}>
        {status.label}
      </span>
      {status.kind === "verified-domain" && status.stale && <span className="text-ink-muted">This hostname is no longer listed as an official URL.</span>}
      {verified && !compact && <span className="text-ink-muted">Domain control only; not legal ownership or a general app-owner identity certification.</span>}
      {imported && status.source && !compact && (
        <span className="text-ink-muted">Source: {status.source.split(",").map((source, index) => {
          const item = SOURCES[source.trim()];
          return <span key={`${source}-${index}`}>{index > 0 ? ", " : ""}{item ? <a href={item.href} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">{item.label}</a> : source.trim() === "curated-sample" ? "curated sample" : source.trim()}</span>;
        })}</span>
      )}
    </span>
  );
}
