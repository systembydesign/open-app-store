import { describe, expect, it, vi } from "vitest";
import {
  isPrivateOrReservedIp,
  parsePwaMetadata,
  safeFetchText,
  validateTargetUrl,
  type DnsLookupFn,
  type FetchFn,
} from "@/lib/pwa-parser";
import { createGuardedLookup } from "@/lib/pwa-parser/guarded-fetch";

const PUBLIC = { address: "93.184.216.34", family: 4 };
const PRIVATE = { address: "127.0.0.1", family: 4 };

/** Answers the pre-check with a public address and the connection with another. */
function rebinding(): DnsLookupFn {
  return vi.fn<DnsLookupFn>().mockResolvedValueOnce([PUBLIC]).mockResolvedValue([PRIVATE]);
}

describe("SSRF protection at connection time", () => {
  it.each(["http://rebind.example/", "https://rebind.example/"])(
    "blocks a rebound address when connecting to %s",
    async (url) => {
      const lookupFn = rebinding();
      await expect(safeFetchText(url, { lookupFn })).rejects.toMatchObject({ code: "SSRF_BLOCKED" });
      expect(lookupFn).toHaveBeenCalledTimes(2);
    },
  );

  it.each([true, false])("hands the socket only validated addresses (all: %s)", async (all) => {
    const resolve = (lookupFn: DnsLookupFn) =>
      new Promise<unknown[]>((done) => {
        createGuardedLookup(lookupFn)("app.example", { all }, (...args: unknown[]) => done(args));
      });
    expect(await resolve(async () => [PUBLIC])).toEqual(
      all ? [null, [PUBLIC]] : [null, PUBLIC.address, 4],
    );
    expect((await resolve(async () => [PUBLIC, PRIVATE]))[0]).toMatchObject({ code: "SSRF_BLOCKED" });
  });

  it("blocks 6to4 and local-use NAT64 addresses", () => {
    for (const ip of ["2002:7f00:1::", "2002:a9fe:a9fe::1", "64:ff9b:1::a00:1", "64:ff9b:1:ffff::1"]) {
      expect(isPrivateOrReservedIp(ip), ip).toBe(true);
    }
    expect(isPrivateOrReservedIp("64:ff9b::5db8:d822")).toBe(false);
  });

  it("allows only ports 80 and 443", () => {
    for (const url of ["https://app.example/", "https://app.example:443/", "http://app.example:80/", "https://app.example:80/"]) {
      expect(() => validateTargetUrl(url), url).not.toThrow();
    }
    for (const url of ["https://app.example:8443/", "http://app.example:22/", "https://93.184.216.34:6379/"]) {
      expect(() => validateTargetUrl(url), url).toThrow("Only ports 80 and 443");
    }
  });

  it("applies the port limit to redirects", async () => {
    const fetchFn: FetchFn = async () =>
      new Response(null, { status: 302, headers: { location: "https://app.example:8080/" } });
    await expect(
      safeFetchText("https://app.example/", { fetchFn, lookupFn: async () => [PUBLIC] }),
    ).rejects.toMatchObject({ code: "SSRF_BLOCKED" });
  });

  it("hides connection errors from callers, including manifest warnings", async () => {
    const secret = "connect ECONNREFUSED 10.1.2.3:443";
    const lookupFn: DnsLookupFn = async () => [PUBLIC];
    await expect(
      safeFetchText("https://app.example/", { lookupFn, fetchFn: async () => { throw new Error(secret); } }),
    ).rejects.toMatchObject({ code: "NETWORK_ERROR", message: "Could not fetch the target URL." });

    const fetchFn: FetchFn = async (input) => {
      if (String(input).endsWith(".json")) throw new Error(secret);
      return new Response('<link rel="manifest" href="/m.json">', { headers: { "content-type": "text/html" } });
    };
    const metadata = await parsePwaMetadata("https://app.example/", { lookupFn, fetchFn });
    expect(metadata.warnings.join(" ")).toContain("Could not fetch web manifest");
    expect(metadata.warnings.join(" ")).not.toContain("10.1.2.3");
  });
});
