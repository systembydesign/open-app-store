import type { Metadata } from "next";
import { DeveloperPortalClient } from "@/components/developer/DeveloperPortalClient";

export const metadata: Metadata = {
  title: "Submit App",
  description:
    "Auto-fill metadata from a PWA URL or submit your cross-platform app to Open App Store.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function DeveloperSubmitPage() {
  return <DeveloperPortalClient initialView="submit" />;
}
