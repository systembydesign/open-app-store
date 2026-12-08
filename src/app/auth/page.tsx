"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { AuthForm } from "@/components/auth/AuthForm";
import { useAuth } from "@/components/auth/AuthProvider";

export default function AuthPage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && user) {
      router.replace("/lists");
    }
  }, [loading, user, router]);

  return (
    <div className="mx-auto max-w-md space-y-8 py-4">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-sm text-ink-secondary transition-colors duration-150 hover:text-ink"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Back to discover</span>
      </Link>

      <div className="gallery-card rounded-3xl p-8">
        <AuthForm headingLevel="h1" onSuccess={() => router.push("/lists")} />
      </div>
    </div>
  );
}
