import type { Metadata } from "next";
import { FavoriteListsClient } from "@/components/lists/FavoriteListsClient";
import { getApprovedApps } from "@/lib/apps/queries";

export const metadata: Metadata = {
  title: "Favorite Lists",
  description:
    "Organize your favorite Progressive Web Apps and cross-platform software into personal collections.",
};

export default async function FavoriteListsPage() {
  const apps = await getApprovedApps();

  return <FavoriteListsClient catalogApps={apps} />;
}
