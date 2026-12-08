import type { Metadata } from "next";
import { Inter, Newsreader } from "next/font/google";
import type { ReactNode } from "react";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import { getSiteUrlObject } from "@/lib/seo/site-url";
import { THEME_INIT_SCRIPT } from "@/lib/theme";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const newsreader = Newsreader({
  subsets: ["latin"],
  variable: "--font-newsreader",
  display: "swap",
  style: ["normal", "italic"],
});

const DEFAULT_TITLE = "Open App Store: Editorial PWA & Cross-Platform Catalog";
const DEFAULT_DESCRIPTION =
  "An open-source editorial app store cataloging Progressive Web Apps and cross-platform software.";

export const metadata: Metadata = {
  metadataBase: getSiteUrlObject(),
  title: {
    default: DEFAULT_TITLE,
    template: "%s · Open App Store",
  },
  description: DEFAULT_DESCRIPTION,
  openGraph: {
    type: "website",
    siteName: "Open App Store",
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    url: "/",
  },
  twitter: {
    card: "summary_large_image",
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${inter.variable} ${newsreader.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="flex min-h-dvh flex-col bg-canvas text-ink antialiased">
        <ThemeProvider>
          <AuthProvider>
            <SiteHeader />
            <main className="mx-auto w-full max-w-6xl flex-1 px-5 pt-8 sm:px-8 sm:pt-12">
              {process.env.FIREBASE_PROJECT_ID === "demo-fdroid-pilot" && (
                <aside aria-label="Pilot preview" className="mb-8 rounded-xl border border-hairline bg-subtle p-4 text-sm text-ink-secondary">
                  Local F-Droid pilot · 50 listings · Owner unverified. Listing text and metadata are sourced from F-Droid; image links load directly from F-Droid. The fdroiddata repository license is <a className="underline" href="https://gitlab.com/fdroid/fdroiddata/-/blob/master/LICENSE">AGPL-3.0</a>, but this does not establish reuse rights for upstream listing text or artwork. External linking does not itself grant reuse rights. <a className="underline" href="https://github.com/systembydesign/open-app-store">Preview source code</a>.
                </aside>
              )}
              {children}
            </main>
            <SiteFooter />
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
