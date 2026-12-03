import { describe, expect, it, vi } from "vitest";
import { APP_PRICING_OPTIONS, normalizeAppPricing } from "@/types/app";
import { PRICING_LABELS } from "@/lib/apps/metadata";
import { normalizeAppDoc } from "@/lib/developer/service";
import { filterAndSortApps, parseAppFilterParams, serializeAppFilterParams } from "@/lib/apps/filters";
import { getAdminDb } from "@/lib/firebase/admin";
import { getPublicCatalog } from "@/lib/apps/queries";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppCard } from "@/components/apps/AppCard";

vi.mock("@/lib/firebase/admin", () => ({
  getAdminDb: vi.fn(),
  isAdminUsingEmulators: () => true,
}));

describe("unknown pricing", () => {
  it.each([undefined, null, "", "FREE", "barter", 0, false, {}, []])(
    "normalizes unsupported value %j to unknown in developer records",
    (value) => {
      expect(normalizeAppPricing(value)).toBe("unknown");
      expect(normalizeAppDoc("app", { pricing: value }).pricing).toBe("unknown");
    },
  );

  it.each(APP_PRICING_OPTIONS)("preserves explicit %s and provides its shared label", (pricing) => {
    expect(normalizeAppPricing(pricing)).toBe(pricing);
    expect(PRICING_LABELS[pricing]).toBeTruthy();
  });

  it("normalizes missing and invalid public Firestore pricing without a sample fallback", async () => {
    vi.mocked(getAdminDb).mockReturnValue({
      collection: () => ({ where: () => ({ get: async () => ({ docs: [
        { id: "missing", data: () => ({ status: "approved" }) },
        { id: "invalid", data: () => ({ status: "approved", pricing: "barter" }) },
        { id: "free", data: () => ({ status: "approved", pricing: "free" }) },
      ] }) }) }),
    } as unknown as ReturnType<typeof getAdminDb>);
    const catalog = await getPublicCatalog();
    expect(catalog.source).toBe("firestore");
    expect(catalog.apps.map((app) => app.pricing)).toEqual(["unknown", "unknown", "free"]);
  });

  it("round-trips an unknown filter and excludes unknown apps from free results", () => {
    const unknown = normalizeAppDoc("unknown", { status: "approved" });
    const free = normalizeAppDoc("free", { status: "approved", pricing: "free" });
    const filters = parseAppFilterParams(new URLSearchParams("pricing=unknown"));
    expect(filters.pricing).toBe("unknown");
    expect(serializeAppFilterParams(filters).toString()).toContain("pricing=unknown");
    expect(filterAndSortApps([unknown, free], filters).map((app) => app.id)).toEqual(["unknown"]);
    expect(filterAndSortApps([unknown, free], { ...filters, pricing: "free" }).map((app) => app.id)).toEqual(["free"]);
  });

  it("renders an unknown app price on its public card", () => {
    const app = normalizeAppDoc("app", { name: "Example", status: "approved" });
    const html = renderToStaticMarkup(createElement(AppCard, { app }));
    expect(html).toContain("<span>Unknown</span>");
    expect(html).not.toContain("<span>Free</span>");
  });
});
