import { lookup as dnsLookup } from "node:dns/promises";
import net from "node:net";

export interface DnsLookupAddress {
  address: string;
  family: number;
}

export type DnsLookupFn = (hostname: string) => Promise<DnsLookupAddress[]>;

export const defaultDnsLookup: DnsLookupFn = async (hostname: string) => {
  const results = await dnsLookup(hostname, { all: true, verbatim: true });
  return results.map((entry) => ({
    address: entry.address,
    family: entry.family,
  }));
};

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "metadata.google.internal",
  "metadata.goog",
  "metadata",
]);

const BLOCKED_HOSTNAME_SUFFIXES = [
  ".localhost",
  ".local",
  ".internal",
  ".home.arpa",
];

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) {
    return null;
  }
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) {
      return null;
    }
    const octet = Number(part);
    if (octet < 0 || octet > 255) {
      return null;
    }
    value = (value << 8) | octet;
  }
  return value >>> 0;
}

function isIpv4InCidr(ipInt: number, baseIp: string, prefixLength: number): boolean {
  const baseInt = ipv4ToInt(baseIp);
  if (baseInt === null) {
    return false;
  }
  const mask = prefixLength === 0 ? 0 : (~0 << (32 - prefixLength)) >>> 0;
  return (ipInt & mask) === (baseInt & mask);
}

export function isPrivateOrReservedIpv4(ip: string): boolean {
  const ipInt = ipv4ToInt(ip);
  if (ipInt === null) {
    return true;
  }

  const blockedCidrs: Array<[string, number]> = [
    ["0.0.0.0", 8], // Current network / unspecified
    ["10.0.0.0", 8], // Private RFC 1918
    ["100.64.0.0", 10], // Shared address space / CGNAT RFC 6598
    ["127.0.0.0", 8], // Loopback
    ["169.254.0.0", 16], // Link-local & cloud metadata (169.254.169.254)
    ["172.16.0.0", 12], // Private RFC 1918
    ["192.0.0.0", 24], // IETF protocol assignments
    ["192.0.2.0", 24], // TEST-NET-1
    ["192.88.99.0", 24], // 6to4 relay anycast
    ["192.168.0.0", 16], // Private RFC 1918
    ["198.18.0.0", 15], // Benchmarking
    ["198.51.100.0", 24], // TEST-NET-2
    ["203.0.113.0", 24], // TEST-NET-3
    ["224.0.0.0", 4], // Multicast
    ["240.0.0.0", 4], // Reserved & broadcast (255.255.255.255)
  ];

  return blockedCidrs.some(([base, prefix]) =>
    isIpv4InCidr(ipInt, base, prefix),
  );
}

function expandIpv6(ip: string): number[] | null {
  const clean = ip.toLowerCase().split("%")[0] ?? "";
  if (!clean) {
    return null;
  }

  // Handle IPv4-embedded IPv6 addresses like ::ffff:127.0.0.1
  let normalized = clean;
  const lastColon = clean.lastIndexOf(":");
  if (lastColon !== -1 && clean.slice(lastColon + 1).includes(".")) {
    const ipv4Part = clean.slice(lastColon + 1);
    const ipv4Int = ipv4ToInt(ipv4Part);
    if (ipv4Int === null) {
      return null;
    }
    const hi = ((ipv4Int >>> 16) & 0xffff).toString(16);
    const lo = (ipv4Int & 0xffff).toString(16);
    normalized = `${clean.slice(0, lastColon + 1)}${hi}:${lo}`;
  }

  const doubleColonParts = normalized.split("::");
  if (doubleColonParts.length > 2) {
    return null;
  }

  const parseSide = (side: string): number[] | null => {
    if (!side) {
      return [];
    }
    const groups = side.split(":");
    const result: number[] = [];
    for (const group of groups) {
      if (!/^[0-9a-f]{1,4}$/.test(group)) {
        return null;
      }
      result.push(Number.parseInt(group, 16));
    }
    return result;
  };

  if (doubleColonParts.length === 1) {
    const groups = parseSide(doubleColonParts[0] ?? "");
    return groups && groups.length === 8 ? groups : null;
  }

  const left = parseSide(doubleColonParts[0] ?? "");
  const right = parseSide(doubleColonParts[1] ?? "");
  if (!left || !right) {
    return null;
  }
  const missing = 8 - (left.length + right.length);
  if (missing < 1) {
    return null;
  }
  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

export function isPrivateOrReservedIpv6(ip: string): boolean {
  const groups = expandIpv6(ip);
  if (!groups) {
    return true;
  }

  // Unspecified ::/128
  if (groups.every((g) => g === 0)) {
    return true;
  }

  // Loopback ::1/128
  if (
    groups[0] === 0 &&
    groups[1] === 0 &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0 &&
    groups[5] === 0 &&
    groups[6] === 0 &&
    groups[7] === 1
  ) {
    return true;
  }

  // IPv4-mapped ::ffff:0:0/96 or IPv4-translated / NAT64
  if (
    groups[0] === 0 &&
    groups[1] === 0 &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0 &&
    (groups[5] === 0xffff || groups[5] === 0)
  ) {
    const ipv4 = [
      (groups[6]! >>> 8) & 0xff,
      groups[6]! & 0xff,
      (groups[7]! >>> 8) & 0xff,
      groups[7]! & 0xff,
    ].join(".");
    return isPrivateOrReservedIpv4(ipv4);
  }

  // NAT64 well-known prefix 64:ff9b::/96
  if (
    groups[0] === 0x0064 &&
    groups[1] === 0xff9b &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0 &&
    groups[5] === 0
  ) {
    const ipv4 = [
      (groups[6]! >>> 8) & 0xff,
      groups[6]! & 0xff,
      (groups[7]! >>> 8) & 0xff,
      groups[7]! & 0xff,
    ].join(".");
    return isPrivateOrReservedIpv4(ipv4);
  }

  // 6to4 2002::/16 and local-use NAT64 64:ff9b:1::/48 can reach IPv4 targets
  if (
    groups[0] === 0x2002 ||
    (groups[0] === 0x0064 && groups[1] === 0xff9b && groups[2] === 1)
  ) {
    return true;
  }

  // Unique local addresses fc00::/7
  if ((groups[0]! & 0xfe00) === 0xfc00) {
    return true;
  }

  // Link-local fe80::/10
  if ((groups[0]! & 0xffc0) === 0xfe80) {
    return true;
  }

  // Site-local (deprecated) fec0::/10
  if ((groups[0]! & 0xffc0) === 0xfec0) {
    return true;
  }

  // Multicast ff00::/8
  if ((groups[0]! & 0xff00) === 0xff00) {
    return true;
  }

  // Documentation 2001:db8::/32
  if (groups[0] === 0x2001 && groups[1] === 0x0db8) {
    return true;
  }

  // Discard-only 100::/64
  if (
    groups[0] === 0x0100 &&
    groups[1] === 0 &&
    groups[2] === 0 &&
    groups[3] === 0
  ) {
    return true;
  }

  return false;
}

export function isPrivateOrReservedIp(ip: string): boolean {
  const clean = ip.trim().replace(/^\[|\]$/g, "");
  const version = net.isIP(clean);
  if (version === 4) {
    return isPrivateOrReservedIpv4(clean);
  }
  if (version === 6) {
    return isPrivateOrReservedIpv6(clean);
  }
  return true;
}

export function isBlockedHostname(hostname: string): boolean {
  const normalized = hostname
    .trim()
    .toLowerCase()
    .replace(/\.+$/, "")
    .replace(/^\[|\]$/g, "");

  if (!normalized) {
    return true;
  }

  if (BLOCKED_HOSTNAMES.has(normalized)) {
    return true;
  }

  if (BLOCKED_HOSTNAME_SUFFIXES.some((suffix) => normalized.endsWith(suffix))) {
    return true;
  }

  if (net.isIP(normalized) !== 0) {
    return isPrivateOrReservedIp(normalized);
  }

  return false;
}

export class PwaParserError extends Error {
  readonly code:
    | "INVALID_URL"
    | "SSRF_BLOCKED"
    | "TIMEOUT"
    | "TOO_LARGE"
    | "TOO_MANY_REDIRECTS"
    | "CROSS_ORIGIN_REDIRECT"
    | "HTTP_ERROR"
    | "NETWORK_ERROR";
  readonly statusCode?: number;

  constructor(
    code: PwaParserError["code"],
    message: string,
    statusCode?: number,
  ) {
    super(message);
    this.name = "PwaParserError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

export function validateTargetUrl(rawUrl: string): URL {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new PwaParserError("INVALID_URL", "URL is required.");
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new PwaParserError(
      "INVALID_URL",
      "Please provide a valid URL starting with https:// or http://.",
    );
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new PwaParserError(
      "INVALID_URL",
      `Unsupported URL protocol "${parsed.protocol}". Only http:// and https:// are allowed.`,
    );
  }

  if (parsed.username || parsed.password) {
    throw new PwaParserError(
      "INVALID_URL",
      "URLs containing embedded credentials are not allowed.",
    );
  }

  if (isBlockedHostname(parsed.hostname)) {
    throw new PwaParserError(
      "SSRF_BLOCKED",
      `Target host "${parsed.hostname}" is blocked by SSRF protection.`,
    );
  }

  // The URL parser drops a scheme's default port, so only explicit ones remain.
  if (parsed.port && parsed.port !== "80" && parsed.port !== "443") {
    throw new PwaParserError(
      "SSRF_BLOCKED",
      "Only ports 80 and 443 are allowed.",
    );
  }

  return parsed;
}

/** Resolves a host name and rejects it if any of its addresses is blocked. */
export async function resolveSafeAddresses(
  hostname: string,
  lookupFn: DnsLookupFn = defaultDnsLookup,
): Promise<DnsLookupAddress[]> {
  let addresses: DnsLookupAddress[];
  try {
    addresses = await lookupFn(hostname);
  } catch {
    throw new PwaParserError(
      "NETWORK_ERROR",
      `Could not resolve host "${hostname}".`,
    );
  }

  if (!addresses || addresses.length === 0) {
    throw new PwaParserError(
      "NETWORK_ERROR",
      `Host "${hostname}" did not resolve to any IP address.`,
    );
  }

  for (const entry of addresses) {
    if (isPrivateOrReservedIp(entry.address)) {
      throw new PwaParserError(
        "SSRF_BLOCKED",
        `Target host "${hostname}" resolved to a blocked IP address.`,
      );
    }
  }

  return addresses;
}

export async function assertSafeResolvedUrl(
  rawUrl: string,
  lookupFn: DnsLookupFn = defaultDnsLookup,
): Promise<URL> {
  const parsed = validateTargetUrl(rawUrl);
  const hostname = parsed.hostname.replace(/^\[|\]$/g, "");

  if (net.isIP(hostname) !== 0) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new PwaParserError(
        "SSRF_BLOCKED",
        `Target IP "${hostname}" is blocked by SSRF protection.`,
      );
    }
    return parsed;
  }

  await resolveSafeAddresses(hostname, lookupFn);
  return parsed;
}
