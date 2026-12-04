import type { Metadata } from "next";
import { Inter, Newsreader } from "next/font/google";
import type { ReactNode } from "react";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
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

export const metadata: Metadata = {
  title: {
    default: "Open App Store: Editorial PWA & Cross-Platform Catalog",
    template: "%s · Open App Store",
  },
  description:
    "An open-source editorial app store cataloging Progressive Web Apps and cross-platform software.",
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
                  Local F-Droid pilot · 50 listings · Owner unverified. F-Droid data repository license: <a className="underline" href="https://gitlab.com/fdroid/fdroiddata/-/blob/master/LICENSE">AGPL-3.0</a>. Upstream text and artwork may have separate terms. Text is converted to plain text. This private preview is pending content-rights review before public publication. <a className="underline" href="https://github.com/hakimsjo/open-app-store/tree/hakimsjo/fdroid-pilot">Preview source code</a>.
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
