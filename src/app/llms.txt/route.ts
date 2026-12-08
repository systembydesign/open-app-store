import { NextResponse } from "next/server";
import { CATEGORY_META } from "@/lib/apps/metadata";
import { getSiteUrl } from "@/lib/seo/site-url";
import { APP_CATEGORIES } from "@/types";

export const revalidate = 3600;

export function buildLlmsTxt(siteUrl = getSiteUrl()): string {
  const categoryLines = APP_CATEGORIES.map(
    (category) =>
      `- **${CATEGORY_META[category].label}** (\`${category}\`): ${CATEGORY_META[category].description}`,
  ).join("\n");

  return [
    "# Open App Store",
    "",
    "> An open-source, editorial-style app store cataloging Progressive Web Apps (PWAs) and cross-platform software with direct official links, verified open-source licenses, and zero store lock-in.",
    "",
    "Operated by H&S Systembydesign AB. The public catalog is 100% cookie-free for anonymous visitors and crawlers.",
    "",
    "## Key Routes",
    "",
    `- [Discover](${siteUrl}/): Editorial homepage with featured, today's, open-source, and recently added apps.`,
    `- [Browse Catalog](${siteUrl}/browse): Filterable catalog by search query (\`?q=\`), category (\`?category=\`), platform (\`?platform=\`), pricing (\`?pricing=\`), open-source (\`?oss=1\`), and sort (\`?sort=\`).`,
    `- [App Detail Pages](${siteUrl}/apps/{slug}): Canonical listing page per approved app with platform links, PWA install guide, screenshots, license metadata, and reviews.`,
    `- [Full Catalog for LLMs](${siteUrl}/llms-full.txt): Machine-readable Markdown index of all currently approved apps.`,
    `- [XML Sitemap](${siteUrl}/sitemap.xml): Complete index of public pages and approved app URLs.`,
    `- [Privacy Policy](${siteUrl}/privacy)`,
    `- [Terms of Service](${siteUrl}/terms)`,
    `- [IP, Content & Takedown Policy](${siteUrl}/ip-policy)`,
    "",
    "## Categories",
    "",
    categoryLines,
    "",
    "## Submission & Verification Model",
    "",
    "- **Submissions**: Developers submit PWAs (with optional manifest auto-fill) and cross-platform apps via `/developer/submit`.",
    "- **Editorial Moderation**: All listings require moderator approval before appearing in the public catalog.",
    "- **Ownership Verification**: Listings without a completed claim are marked `Owner unverified`. Developers can claim a listing by proving control of the exact official hostname linked on the listing via a short-lived DNS TXT token (`Owner verified — Domain control only`).",
    "",
  ].join("\n");
}

export async function GET() {
  const body = buildLlmsTxt();

  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}
