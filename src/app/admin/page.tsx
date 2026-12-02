import type { Metadata } from "next";
import { AdminModerationClient } from "@/components/admin/AdminModerationClient";

export const metadata: Metadata = {
  title: "Admin Moderation",
  description:
    "Review pending app submissions, provide moderation feedback, and curate featured apps for Open App Store.",
};

export default function AdminPage() {
  return <AdminModerationClient />;
}
