import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config";

describe("Next.js security headers", () => {
  it("applies defense-in-depth headers to all routes", async () => {
    const rules = await nextConfig.headers?.();
    expect(rules).toHaveLength(1);
    expect(rules?.[0]?.source).toBe("/(.*)");

    const byKey = new Map(rules?.[0]?.headers.map((h) => [h.key, h.value]));
    expect(byKey.get("X-Frame-Options")).toBe("DENY");
    expect(byKey.get("X-Content-Type-Options")).toBe("nosniff");
    expect(byKey.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(byKey.get("Permissions-Policy")).toBe("camera=(), microphone=(), geolocation=(), payment=()");
    expect(byKey.get("Strict-Transport-Security")).toBe("max-age=31536000; includeSubDomains");
    expect(byKey.get("X-DNS-Prefetch-Control")).toBe("off");
    expect(byKey.get("Content-Security-Policy")).toBe("object-src 'none'; base-uri 'self'; frame-ancestors 'none';");
  });
});
