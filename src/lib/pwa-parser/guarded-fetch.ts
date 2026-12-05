import type { LookupFunction } from "node:net";
import { Agent, fetch as undiciFetch, type RequestInit as UndiciRequestInit } from "undici";
import { resolveSafeAddresses, type DnsLookupFn } from "./ssrf";

/**
 * DNS lookup used by the socket itself: the address that is validated is the
 * address that gets connected to, so a second DNS answer cannot differ from it.
 */
export function createGuardedLookup(lookupFn: DnsLookupFn): LookupFunction {
  return (hostname, options, callback) => {
    resolveSafeAddresses(hostname, lookupFn).then(
      (addresses) => {
        if (options.all) callback(null, addresses);
        else callback(null, addresses[0]!.address, addresses[0]!.family);
      },
      (error: NodeJS.ErrnoException) => callback(error, ""),
    );
  };
}

/**
 * A fetch with its own connection pool, so every connection it makes (including
 * after redirects) goes through the guarded lookup. IP literals skip DNS and
 * must be checked by the caller. Call `close` after reading the bodies.
 */
export function createGuardedFetch(lookupFn: DnsLookupFn) {
  const dispatcher = new Agent({ connect: { lookup: createGuardedLookup(lookupFn) } });
  return {
    fetch: (input: string | URL, init?: RequestInit) =>
      undiciFetch(input, {
        ...(init as UndiciRequestInit),
        dispatcher,
      }) as unknown as Promise<Response>,
    close: () => dispatcher.destroy(),
  };
}
