import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Submit App",
};

export default function SubmitPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <section className="space-y-3 border-b border-hairline pb-8">
        <p className="font-mono text-xs uppercase tracking-[0.18em] text-ink-muted">
          Developer Portal
        </p>
        <h1 className="font-serif text-4xl font-normal tracking-tight text-ink sm:text-5xl">
          Submit an app
        </h1>
        <p className="text-sm leading-relaxed text-ink-secondary sm:text-base">
          Developers will be able to submit PWAs (with manifest auto-fill) and
          cross-platform apps for editorial review once Authentication (Issue
          #4) and the Developer Portal (Issue #5) are in place.
        </p>
      </section>

      <div className="gallery-card space-y-4 rounded-2xl p-7">
        <h2 className="font-serif text-2xl text-ink">Submission workflow</h2>
        <ol className="list-decimal space-y-2.5 pl-5 text-sm leading-relaxed text-ink-secondary">
          <li>Sign in with GitHub, Google, or Email/Password.</li>
          <li>
            Provide app details, icon, screenshots, and platform links (PWA,
            iOS, Android, macOS, Windows, Linux, or Web).
          </li>
          <li>
            New submissions enter Firestore with{" "}
            <code className="rounded bg-subtle px-1.5 py-0.5 font-mono text-xs text-ink">
              status: &quot;pending&quot;
            </code>{" "}
            until approved by a moderator.
          </li>
        </ol>
        <div className="pt-2">
          <Link
            href="/"
            className="inline-flex items-center rounded-full border border-hairline-strong px-4 py-2 text-xs font-medium text-ink transition-colors hover:bg-subtle"
          >
            Return to Discover
          </Link>
        </div>
      </div>
    </div>
  );
}
