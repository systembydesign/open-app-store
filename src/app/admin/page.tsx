import type { Metadata } from "next";
import { AdminModerationClient } from "@/components/admin/AdminModerationClient";

export const metadata: Metadata = {
  title: "Admin Moderation",
  description:
    "Review pending app submissions, provide moderation feedback, and curate featured apps for Open App Store.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function AdminPage() {
  return <AdminModerationClient />;
}
