import type { Metadata } from "next";
import { FavoriteListsClient } from "@/components/lists/FavoriteListsClient";
import { getApprovedApps } from "@/lib/apps/queries";

// Without this the page has no dynamic inputs and is prerendered once at build
// time, when Firestore Admin credentials are unavailable, so the page shipped
// the sample catalog and saved apps could never resolve. Regenerate it like
// /browse so newly approved apps appear.
export const revalidate = 60;

export const metadata: Metadata = {
  title: "Favorite Lists",
  description:
    "Organize your favorite Progressive Web Apps and cross-platform software into personal collections.",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function FavoriteListsPage() {
  const apps = await getApprovedApps();

  return <FavoriteListsClient catalogApps={apps} />;
}
