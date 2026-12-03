import { describe, expect, it } from "vitest";
import manifest from "@/app/manifest";

describe("Web app manifest", () => {
  it("exposes valid PWA metadata and brand icons", () => {
    const result = manifest();

    expect(result.name).toBe("Open App Store");
    expect(result.short_name).toBe("Open Store");
    expect(result.start_url).toBe("/");
    expect(result.display).toBe("standalone");
    expect(result.background_color).toBe("#f8f8f6");
    expect(result.theme_color).toBe("#111214");
    expect(result.icons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          src: "/icons/icon-192.png",
          sizes: "192x192",
          type: "image/png",
        }),
        expect.objectContaining({
          src: "/icons/icon-512.png",
          sizes: "512x512",
          type: "image/png",
        }),
      ]),
    );
  });
});
