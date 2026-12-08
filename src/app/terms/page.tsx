import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Terms of Service",
  alternates: {
    canonical: "/terms",
  },
};

export default function TermsPage() {
  return <article className="prose-policy mx-auto max-w-3xl space-y-8 pb-16">
    <header className="space-y-3"><h1 className="font-serif text-4xl text-ink">Terms of Service</h1><p className="text-sm text-ink-muted">Last updated: December 4, 2026</p><p>These terms apply to your use of Open App Store, an app discovery catalog operated by H&amp;S Systembydesign AB.</p></header>
    <section><h2>1. Using the service</h2><p>Use the catalog lawfully and do not interfere with its operation, security, or other users. Some features require an account. You are responsible for activity performed through your account and for keeping its credentials secure.</p></section>
    <section><h2>2. Listings and ownership claims</h2><p>Listings may be submitted by developers or discovered from public sources. Public listings with no completed ownership claim are marked “Owner unverified,” regardless of how the listing was discovered. Provenance is maintained internally for operational purposes and is not shown as a public ownership label.</p><p>A claim requires control of the exact official hostname already linked from the listing, proved with a short-lived DNS TXT token. Verification establishes control of that domain at the time checked; it does not certify the app’s security, quality, authorship, or legal ownership. A verified owner can edit the listing and submit a correction or removal request. We review requests and may ask for further evidence.</p></section>
    <section><h2>3. Submitted content</h2><p>You must have authority to submit content and must not knowingly submit misleading, unlawful, or infringing material. You retain your rights. For material you submit, you grant the service a non-exclusive, worldwide, royalty-free license only to host, format, display, and distribute the listing and its submitted materials as needed to operate and promote that listing within Open App Store. This license ends when the material is removed, except for copies retained in backups or records as required for service integrity or law.</p><p>App names, trademarks, logos, screenshots, descriptions, and other app materials belong to their respective rights holders. Open App Store and source catalogs do not claim ownership of them or receive an assumed license through inclusion in a listing.</p></section>
    <section><h2>4. Changes and removal</h2><p>We may correct, restrict, or remove a listing to address a substantiated rights complaint, legal requirement, inaccurate information, security concern, or service integrity issue. Developers can request corrections or removal through the verified developer portal. A request is recorded for review and is not an automatic deletion.</p></section>
    <section><h2>5. Availability and liability</h2><p>The catalog and listing information are provided as available. App availability, functionality, pricing, privacy practices, and security are controlled by each app’s publisher and may change. Links to external services are provided for convenience. To the extent allowed by applicable law, the service is not responsible for third-party apps or sites.</p></section>
    <section><h2>6. Operator and legal details</h2><p>Operator: <strong>H&amp;S Systembydesign AB</strong><br />Swedish organisation number: <strong>559574-9655</strong><br />Contact email: <strong><a className="underline" href="mailto:info@systembydesign.se">info@systembydesign.se</a></strong><br />Postal address: <strong>692 36 Kumla, Sweden</strong><br />Governing law and jurisdiction: <strong>Swedish law</strong></p></section>
  </article>;
}
