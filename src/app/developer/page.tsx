import type { Metadata } from "next";
import { DeveloperPortalClient } from "@/components/developer/DeveloperPortalClient";

export const metadata: Metadata = {
  title: "Developer Portal",
  description:
    "Submit Progressive Web Apps and cross-platform apps, track editorial review status, and manage your Open App Store listings.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function DeveloperPage() {
  return <DeveloperPortalClient initialView="dashboard" />;
}
