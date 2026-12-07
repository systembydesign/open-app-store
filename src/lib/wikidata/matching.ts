import { normalizeAppUrl } from "@/lib/seeder/normalize";
import type { AppPlatformKey, AppPlatforms, WikidataAttribution } from "@/types";
import type { WikidataCandidate } from "./metadata";

export interface ExistingAppRecord {
  id: string;
  slug: string;
  name: string;
  platforms: AppPlatforms;
  websiteUrl: string | null;
  repoUrl: string | null;
  ownerVerifiedDomain: string | null;
  fdroid?: {
    packageId?: string;
    sourceUrl?: string;
    developer?: string | null;
  } | null;
  wikidata?: Partial<WikidataAttribution> | null;
}

export type MatchTier =
  | "tier1_qid"
  | "tier1_play_package"
  | "tier1_appstore_id"
  | "tier1_fdroid_package"
  | "tier2_repo_url"
  | "tier2_website_url"
  | "tier3_name_and_developer"
  | "manual_approved";

export interface EnrichmentAction {
  action: "enrich";
  tier: MatchTier;
  candidate: WikidataCandidate;
  existingApp: ExistingAppRecord;
  addedPlatforms: Array<"ios" | "android">;
  platformsToAdd: Pick<AppPlatforms, "ios" | "android">;
}

export interface AlreadyCompleteAction {
  action: "already_complete";
  tier: MatchTier;
  candidate: WikidataCandidate;
  existingApp: ExistingAppRecord;
}

export interface CreateAction {
  action: "create";
  candidate: WikidataCandidate;
  docId: string;
  slug: string;
  overrideReason: string | null;
}

export interface ManualReviewMatch {
  wikidataQid: string;
  wikidataName: string;
  wikidataDeveloper: string | null;
  wikidataPlatforms: Array<"ios" | "android">;
  existingAppId: string;
  existingSlug: string;
  existingName: string;
  existingPlatforms: AppPlatformKey[];
  reason: string;
}

export interface AmbiguousMatch {
  wikidataQid: string;
  wikidataName: string;
  wikidataDeveloper: string | null;
  wikidataPlatforms: Array<"ios" | "android">;
  tier: string;
  matchedApps: Array<{
    existingAppId: string;
    existingSlug: string;
    existingName: string;
    existingPlatforms: AppPlatformKey[];
  }>;
  reason: string;
}

export interface MatchingPlan {
  creates: CreateAction[];
  enrichments: EnrichmentAction[];
  alreadyComplete: AlreadyCompleteAction[];
  manualReviewMatches: ManualReviewMatch[];
  ambiguousMatches: AmbiguousMatch[];
}

const ANDROID_PACKAGE_RE = /^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z0-9_]+)+$/;

const SHARED_EXACT_HOSTS = new Set([
  "github.com",
  "gitlab.com",
  "codeberg.org",
  "bitbucket.org",
  "git.sr.ht",
  "google.com",
  "play.google.com",
  "apple.com",
  "apps.apple.com",
  "itunes.apple.com",
  "f-droid.org",
  "sourceforge.net",
  "wikipedia.org",
  "wikidata.org",
  "wikimedia.org",
  "facebook.com",
  "fb.com",
  "twitter.com",
  "x.com",
  "instagram.com",
  "youtube.com",
  "youtu.be",
  "linkedin.com",
  "reddit.com",
  "t.me",
  "discord.com",
  "discord.gg",
  "medium.com",
  "substack.com",
  "wordpress.com",
  "blogspot.com",
  "github.io",
  "gitlab.io",
]);

const SHARED_SUFFIX_HOSTS = [
  ".wikipedia.org",
  ".wikimedia.org",
  ".wikidata.org",
  ".sourceforge.net",
  ".google.com",
  ".apple.com",
  ".wordpress.com",
  ".blogspot.com",
];

const GENERIC_DOMAIN_LABELS = new Set([
  "www",
  "app",
  "apps",
  "web",
  "pwa",
  "mobile",
  "get",
  "use",
  "try",
  "my",
  "go",
  "com",
  "org",
  "net",
  "io",
  "dev",
  "co",
  "me",
  "ai",
  "info",
  "edu",
  "gov",
]);

export function parseAndroidPackageFromUrl(rawUrl: string | undefined | null): string | null {
  if (!rawUrl) return null;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
  if (host === "play.google.com" && parsed.pathname.startsWith("/store/apps/details")) {
    const id = parsed.searchParams.get("id")?.trim();
    return id && ANDROID_PACKAGE_RE.test(id) ? id : null;
  }
  if (host === "f-droid.org") {
    const match = parsed.pathname.match(/\/packages\/([^/]+)\/?$/);
    const id = match?.[1]?.trim();
    return id && ANDROID_PACKAGE_RE.test(id) ? id : null;
  }
  return null;
}

export function parseAppleAppStoreIdFromUrl(rawUrl: string | undefined | null): string | null {
  if (!rawUrl) return null;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
  if (host !== "apps.apple.com" && host !== "itunes.apple.com") {
    return null;
  }
  const match = parsed.pathname.match(/(?:^|\/)id(\d+)(?:\/|$)/i);
  return match ? match[1]! : null;
}

export function isSharedOrGenericHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^www\./, "");
  if (SHARED_EXACT_HOSTS.has(host)) return true;
  return SHARED_SUFFIX_HOSTS.some((suffix) => host.endsWith(suffix));
}

export function normalizeRepoKey(rawUrl: string | undefined | null): string | null {
  if (!rawUrl) return null;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return null;
  }
  const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
  if (!host || !host.includes(".")) return null;

  let path = parsed.pathname
    .toLowerCase()
    .replace(/\/{2,}/g, "/")
    .replace(/\.git\/?$/i, "")
    .replace(/\/+$/, "");

  const segments = path.split("/").filter(Boolean);
  if (
    host === "github.com" ||
    host === "gitlab.com" ||
    host === "codeberg.org" ||
    host === "bitbucket.org"
  ) {
    if (segments.length < 2) return null;
    path = `/${segments[0]}/${segments[1]}`;
  } else if (segments.length === 0) {
    return null;
  } else {
    path = `/${segments.join("/")}`;
  }

  return `${host}${path}`;
}

export function normalizeAppWebsiteKey(rawUrl: string | undefined | null): string | null {
  if (!rawUrl) return null;
  const canonical = normalizeAppUrl(rawUrl);
  if (!canonical) return null;
  let parsed: URL;
  try {
    parsed = new URL(canonical);
  } catch {
    return null;
  }
  const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
  if (!host || isSharedOrGenericHost(host)) {
    return null;
  }
  const path = parsed.pathname === "/" ? "" : parsed.pathname.toLowerCase();
  const search = parsed.search ? parsed.search : "";
  return `${host}${path}${search}`;
}

export function normalizeDomainRootKey(rawDomain: string | undefined | null): string | null {
  if (!rawDomain) return null;
  const host = rawDomain.trim().toLowerCase().replace(/^www\./, "").replace(/\.+$/, "");
  if (!host || !host.includes(".") || isSharedOrGenericHost(host)) return null;
  return host;
}

export function normalizeAppName(name: string): string {
  let value = name
    .trim()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  let previous: string;
  do {
    previous = value;
    value = value
      .replace(/\s*\(\s*(?:for\s+)?(?:ios|android|ipad|iphone)\s*\)\s*$/i, "")
      .replace(/\s*[-–—:|]\s*(?:for\s+)?(?:ios|android)\s*$/i, "")
      .replace(/\s+(?:for\s+)?(?:ios|android)\s*$/i, "")
      .trim();
  } while (value !== previous);

  return value
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeDeveloperString(raw: string): string {
  let value = raw
    .trim()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

  let previous: string;
  do {
    previous = value;
    value = value
      .replace(
        /\b(?:inc|incorporated|llc|ltd|limited|gmbh|ag|corp|corporation|co|ab|oy|sa|srl|bv|pty|plc|kg|sarl|sro|e v|ev)\s*$/i,
        "",
      )
      .trim();
  } while (value !== previous);

  return value;
}

function extractDeveloperSignals(existing: ExistingAppRecord): string[] {
  const signals = new Set<string>();

  for (const raw of [existing.fdroid?.developer, existing.wikidata?.developer]) {
    if (raw) {
      const normalized = normalizeDeveloperString(raw);
      if (normalized.length >= 2) signals.add(normalized);
    }
  }

  const repoKey = normalizeRepoKey(existing.repoUrl);
  if (repoKey) {
    const [, owner] = repoKey.split("/");
    if (owner && owner.length >= 3) {
      signals.add(normalizeDeveloperString(owner));
    }
  }

  for (const url of [
    existing.websiteUrl,
    existing.platforms.pwa?.url,
    existing.platforms.web?.url,
  ]) {
    if (!url) continue;
    try {
      const host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
      if (isSharedOrGenericHost(host)) continue;
      for (const label of host.split(".")) {
        if (label.length >= 4 && !GENERIC_DOMAIN_LABELS.has(label)) {
          signals.add(normalizeDeveloperString(label));
        }
      }
    } catch {
      // Ignore malformed URL
    }
  }

  if (existing.ownerVerifiedDomain) {
    const host = existing.ownerVerifiedDomain.toLowerCase().replace(/^www\./, "");
    if (!isSharedOrGenericHost(host)) {
      for (const label of host.split(".")) {
        if (label.length >= 4 && !GENERIC_DOMAIN_LABELS.has(label)) {
          signals.add(normalizeDeveloperString(label));
        }
      }
    }
  }

  return [...signals].filter(Boolean);
}

export function developersMatch(
  wikidataDeveloper: string | null,
  existing: ExistingAppRecord,
): boolean {
  if (!wikidataDeveloper) return false;
  const target = normalizeDeveloperString(wikidataDeveloper);
  if (!target || target.length < 2) return false;
  const targetCompact = target.replace(/\s+/g, "");

  const signals = extractDeveloperSignals(existing);
  for (const signal of signals) {
    if (signal === target) return true;
    const signalCompact = signal.replace(/\s+/g, "");
    if (signalCompact.length >= 4 && signalCompact === targetCompact) {
      return true;
    }
    const shorter = target.length <= signal.length ? target : signal;
    const longer = target.length <= signal.length ? signal : target;
    if (
      shorter.length >= 4 &&
      new RegExp(`(?:^|\\s)${shorter.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:\\s|$)`).test(
        longer,
      )
    ) {
      return true;
    }
  }
  return false;
}

const SIBLING_PRODUCT_QUALIFIERS = new Set([
  "x",
  "2",
  "3",
  "pro",
  "lite",
  "plus",
  "classic",
  "legacy",
  "beta",
  "alpha",
  "auth",
  "photos",
  "vpn",
  "mail",
  "drive",
  "calendar",
  "pass",
  "chat",
  "meet",
  "docs",
  "maps",
  "music",
  "tv",
  "kids",
  "go",
  "studio",
  "business",
  "enterprise",
]);

function extractExistingAndroidIds(app: ExistingAppRecord): Set<string> {
  const ids = new Set<string>();
  if (app.fdroid?.packageId) {
    ids.add(app.fdroid.packageId.toLowerCase());
  }
  const fromAndroidUrl = parseAndroidPackageFromUrl(app.platforms.android?.url);
  if (fromAndroidUrl) {
    ids.add(fromAndroidUrl.toLowerCase());
  }
  const fromFdroidUrl = parseAndroidPackageFromUrl(app.fdroid?.sourceUrl);
  if (fromFdroidUrl) {
    ids.add(fromFdroidUrl.toLowerCase());
  }
  return ids;
}

function extractCandidateAndroidIds(candidate: WikidataCandidate): Set<string> {
  const ids = new Set<string>();
  if (candidate.googlePlayPackageId) {
    ids.add(candidate.googlePlayPackageId.toLowerCase());
  }
  if (candidate.fdroidPackageId) {
    ids.add(candidate.fdroidPackageId.toLowerCase());
  }
  return ids;
}

export function hasConflictingStoreIds(
  candidate: WikidataCandidate,
  existing: ExistingAppRecord,
): boolean {
  const candidateAndroid = extractCandidateAndroidIds(candidate);
  const existingAndroid = extractExistingAndroidIds(existing);
  if (candidateAndroid.size > 0 && existingAndroid.size > 0) {
    const sharesAndroid = [...candidateAndroid].some((id) =>
      existingAndroid.has(id),
    );
    if (!sharesAndroid) {
      return true;
    }
  }

  const existingAppleId = parseAppleAppStoreIdFromUrl(existing.platforms.ios?.url);
  if (
    candidate.appleAppStoreId &&
    existingAppleId &&
    candidate.appleAppStoreId !== existingAppleId
  ) {
    return true;
  }

  return false;
}

function extractPrimaryTitle(rawName: string): string {
  const split = rawName.split(/\s+(?:-|–|—|:)\s+|\s*:\s+/);
  return (split[0] ?? rawName).trim();
}

export function rootDomainNamesOverlap(
  existingName: string,
  wikidataName: string,
): boolean {
  const normExisting = normalizeAppName(existingName);
  const normWikidata = normalizeAppName(wikidataName);
  if (!normExisting || !normWikidata) return false;
  if (normExisting === normWikidata) return true;

  const existingIsShorter = normExisting.length <= normWikidata.length;
  const shorter = existingIsShorter ? normExisting : normWikidata;
  const longer = existingIsShorter ? normWikidata : normExisting;
  const longerRaw = existingIsShorter ? wikidataName : existingName;

  const escaped = shorter.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const wholeWordMatch = new RegExp(`(?:^|\\s)${escaped}(?:\\s|$)`).test(longer);
  if (!wholeWordMatch) return false;

  // Reject sibling products when the primary title adds a known product qualifier
  // (e.g. "Element X" vs "Element", "Tor VPN" vs "Tor").
  const primaryNorm = normalizeAppName(extractPrimaryTitle(longerRaw));
  if (primaryNorm && primaryNorm !== shorter) {
    const primaryEscaped = shorter.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`(?:^|\\s)${primaryEscaped}(?:\\s|$)`).test(primaryNorm)) {
      const remainingTokens = primaryNorm
        .replace(new RegExp(`(?:^|\\s)${primaryEscaped}(?:\\s|$)`), " ")
        .trim()
        .split(/\s+/)
        .filter(Boolean);
      if (
        remainingTokens.some((token) =>
          SIBLING_PRODUCT_QUALIFIERS.has(token),
        )
      ) {
        return false;
      }
    }
  }

  return true;
}

function listPlatformKeys(platforms: AppPlatforms): AppPlatformKey[] {
  return (Object.keys(platforms) as AppPlatformKey[]).filter((key) =>
    Boolean(platforms[key]),
  );
}

function buildEnrichmentOrComplete(
  tier: MatchTier,
  candidate: WikidataCandidate,
  existingApp: ExistingAppRecord,
): EnrichmentAction | AlreadyCompleteAction {
  const platformsToAdd: Pick<AppPlatforms, "ios" | "android"> = {};
  const addedPlatforms: Array<"ios" | "android"> = [];

  if (candidate.platforms.ios && !existingApp.platforms.ios) {
    platformsToAdd.ios = candidate.platforms.ios;
    addedPlatforms.push("ios");
  }
  if (candidate.platforms.android && !existingApp.platforms.android) {
    platformsToAdd.android = candidate.platforms.android;
    addedPlatforms.push("android");
  }

  if (addedPlatforms.length === 0) {
    return {
      action: "already_complete",
      tier,
      candidate,
      existingApp,
    };
  }

  return {
    action: "enrich",
    tier,
    candidate,
    existingApp,
    addedPlatforms,
    platformsToAdd,
  };
}

function resolveUniqueSlug(
  proposedSlug: string,
  qid: string,
  usedSlugs: Set<string>,
): string {
  if (!usedSlugs.has(proposedSlug)) {
    usedSlugs.add(proposedSlug);
    return proposedSlug;
  }
  const qidSlug = `wikidata-${qid.toLowerCase()}`;
  if (!usedSlugs.has(qidSlug)) {
    usedSlugs.add(qidSlug);
    return qidSlug;
  }
  let counter = 2;
  while (usedSlugs.has(`${qidSlug}-${counter}`)) {
    counter += 1;
  }
  const unique = `${qidSlug}-${counter}`;
  usedSlugs.add(unique);
  return unique;
}

export function planWikidataMatches(
  candidates: readonly WikidataCandidate[],
  existingApps: readonly ExistingAppRecord[],
  options: {
    reservedSlugs?: ReadonlySet<string>;
    approveMatches?: Readonly<Record<string, string>>;
  } = {},
): MatchingPlan {
  const byId = new Map<string, ExistingAppRecord>();
  const byQid = new Map<string, ExistingAppRecord[]>();
  const byAndroidPkg = new Map<string, ExistingAppRecord[]>();
  const byAppleId = new Map<string, ExistingAppRecord[]>();
  const byRepoKey = new Map<string, ExistingAppRecord[]>();
  const byWebsiteKey = new Map<string, ExistingAppRecord[]>();
  const byVerifiedDomain = new Map<string, ExistingAppRecord[]>();
  const byNormName = new Map<string, ExistingAppRecord[]>();
  const usedSlugs = new Set<string>(options.reservedSlugs ?? []);

  const pushIndex = (
    map: Map<string, ExistingAppRecord[]>,
    key: string | null,
    app: ExistingAppRecord,
  ) => {
    if (!key) return;
    const list = map.get(key) ?? [];
    if (!list.some((entry) => entry.id === app.id)) {
      list.push(app);
      map.set(key, list);
    }
  };

  for (const app of existingApps) {
    byId.set(app.id, app);
    if (app.slug) usedSlugs.add(app.slug);

    if (app.wikidata?.qid) {
      pushIndex(byQid, app.wikidata.qid.toUpperCase(), app);
    }
    if (app.fdroid?.packageId) {
      pushIndex(byAndroidPkg, app.fdroid.packageId.toLowerCase(), app);
    }
    const androidPkgFromUrl = parseAndroidPackageFromUrl(app.platforms.android?.url);
    if (androidPkgFromUrl) {
      pushIndex(byAndroidPkg, androidPkgFromUrl.toLowerCase(), app);
    }
    const appleIdFromUrl = parseAppleAppStoreIdFromUrl(app.platforms.ios?.url);
    if (appleIdFromUrl) {
      pushIndex(byAppleId, appleIdFromUrl, app);
    }

    pushIndex(byRepoKey, normalizeRepoKey(app.repoUrl), app);

    for (const url of [app.websiteUrl, app.platforms.pwa?.url, app.platforms.web?.url]) {
      pushIndex(byWebsiteKey, normalizeAppWebsiteKey(url), app);
    }
    pushIndex(byVerifiedDomain, normalizeDomainRootKey(app.ownerVerifiedDomain), app);

    const normName = normalizeAppName(app.name);
    if (normName) {
      pushIndex(byNormName, normName, app);
    }
  }

  const approveMatches = options.approveMatches ?? {};
  // Validate approved target IDs upfront.
  for (const [qid, target] of Object.entries(approveMatches)) {
    if (target !== "create" && !byId.has(target)) {
      throw new Error(
        `Approved match for ${qid} references unknown existingAppId "${target}".`,
      );
    }
  }

  const creates: CreateAction[] = [];
  const enrichments: EnrichmentAction[] = [];
  const alreadyComplete: AlreadyCompleteAction[] = [];
  const manualReviewMatches: ManualReviewMatch[] = [];
  const ambiguousMatches: AmbiguousMatch[] = [];

  for (const candidate of candidates) {
    const candidatePlatforms = listPlatformKeys(candidate.platforms) as Array<
      "ios" | "android"
    >;

    const recordAmbiguous = (tier: string, matches: ExistingAppRecord[], reason: string) => {
      ambiguousMatches.push({
        wikidataQid: candidate.qid,
        wikidataName: candidate.name,
        wikidataDeveloper: candidate.developer,
        wikidataPlatforms: candidatePlatforms,
        tier,
        matchedApps: matches.map((m) => ({
          existingAppId: m.id,
          existingSlug: m.slug,
          existingName: m.name,
          existingPlatforms: listPlatformKeys(m.platforms),
        })),
        reason,
      });
    };

    const handleEnrichDecision = (outcome: EnrichmentAction | AlreadyCompleteAction) => {
      if (outcome.action === "already_complete") {
        alreadyComplete.push(outcome);
      } else {
        enrichments.push(outcome);
      }
    };

    // Tier 1: Exact Identifier Match
    const tier1Sources: Array<[MatchTier, ExistingAppRecord[]]> = [
      ["tier1_qid", byQid.get(candidate.qid.toUpperCase()) ?? []],
      [
        "tier1_play_package",
        candidate.googlePlayPackageId
          ? (byAndroidPkg.get(candidate.googlePlayPackageId.toLowerCase()) ?? [])
          : [],
      ],
      [
        "tier1_appstore_id",
        candidate.appleAppStoreId
          ? (byAppleId.get(candidate.appleAppStoreId) ?? [])
          : [],
      ],
      [
        "tier1_fdroid_package",
        candidate.fdroidPackageId
          ? (byAndroidPkg.get(candidate.fdroidPackageId.toLowerCase()) ?? [])
          : [],
      ],
    ];

    const tier1Distinct = new Map<string, ExistingAppRecord>();
    let firstTier1Hit: MatchTier | null = null;
    for (const [tier, matches] of tier1Sources) {
      if (matches.length > 0 && !firstTier1Hit) {
        firstTier1Hit = tier;
      }
      for (const m of matches) {
        tier1Distinct.set(m.id, m);
      }
    }

    if (tier1Distinct.size === 1 && firstTier1Hit) {
      const [only] = [...tier1Distinct.values()];
      handleEnrichDecision(buildEnrichmentOrComplete(firstTier1Hit, candidate, only!));
      continue;
    }
    if (tier1Distinct.size > 1) {
      const override = approveMatches[candidate.qid];
      if (override && override !== "create") {
        handleEnrichDecision(
          buildEnrichmentOrComplete("manual_approved", candidate, byId.get(override)!),
        );
      } else {
        recordAmbiguous(
          "tier1",
          [...tier1Distinct.values()],
          "Multiple existing apps matched Tier 1 exact identifiers.",
        );
      }
      continue;
    }

    // Explicit operator override for non-Tier-1 cases
    const approval = approveMatches[candidate.qid];
    if (approval === "create") {
      const slug = resolveUniqueSlug(candidate.proposedSlug, candidate.qid, usedSlugs);
      creates.push({
        action: "create",
        candidate,
        docId: `wikidata-${candidate.qid.toLowerCase()}`,
        slug,
        overrideReason: "approved_create_override",
      });
      continue;
    }
    if (approval) {
      handleEnrichDecision(
        buildEnrichmentOrComplete("manual_approved", candidate, byId.get(approval)!),
      );
      continue;
    }

    // Tier 2: Exact Normalized URL / Domain Match
    const repoKey = normalizeRepoKey(candidate.repoUrl);
    const repoMatches = (repoKey ? (byRepoKey.get(repoKey) ?? []) : []).filter(
      (app) => !hasConflictingStoreIds(candidate, app),
    );

    const websiteKey = normalizeAppWebsiteKey(candidate.websiteUrl);
    const websiteMatches = (
      websiteKey ? (byWebsiteKey.get(websiteKey) ?? []) : []
    ).filter((app) => !hasConflictingStoreIds(candidate, app));

    const isBareRootWebsite =
      Boolean(websiteKey) && !websiteKey!.includes("/") && !websiteKey!.includes("?");
    const domainRootMatches = (
      isBareRootWebsite ? (byVerifiedDomain.get(websiteKey!) ?? []) : []
    ).filter((app) => !hasConflictingStoreIds(candidate, app));

    const tier2Distinct = new Map<string, ExistingAppRecord>();
    const repoMatchedIds = new Set<string>();
    let tier2Label: MatchTier | null = null;
    for (const m of repoMatches) {
      tier2Distinct.set(m.id, m);
      repoMatchedIds.add(m.id);
      tier2Label ??= "tier2_repo_url";
    }
    for (const m of [...websiteMatches, ...domainRootMatches]) {
      tier2Distinct.set(m.id, m);
      tier2Label ??= "tier2_website_url";
    }

    if (tier2Distinct.size === 1 && tier2Label) {
      const [only] = [...tier2Distinct.values()];
      if (
        tier2Label === "tier2_website_url" &&
        isBareRootWebsite &&
        !repoMatchedIds.has(only!.id) &&
        !rootDomainNamesOverlap(only!.name, candidate.name)
      ) {
        manualReviewMatches.push({
          wikidataQid: candidate.qid,
          wikidataName: candidate.name,
          wikidataDeveloper: candidate.developer,
          wikidataPlatforms: candidatePlatforms,
          existingAppId: only!.id,
          existingSlug: only!.slug,
          existingName: only!.name,
          existingPlatforms: listPlatformKeys(only!.platforms),
          reason:
            "Bare root-domain website matched without overlapping app name.",
        });
        continue;
      }
      handleEnrichDecision(buildEnrichmentOrComplete(tier2Label, candidate, only!));
      continue;
    }
    if (tier2Distinct.size > 1) {
      recordAmbiguous(
        "tier2",
        [...tier2Distinct.values()],
        "Multiple existing apps matched normalized repoUrl or websiteUrl.",
      );
      continue;
    }

    // Tier 3: Normalized Name Match
    const normName = normalizeAppName(candidate.name);
    const nameMatches = (normName ? (byNormName.get(normName) ?? []) : []).filter(
      (app) => !hasConflictingStoreIds(candidate, app),
    );

    if (nameMatches.length > 0) {
      const devConfirmed = nameMatches.filter((app) =>
        developersMatch(candidate.developer, app),
      );
      if (devConfirmed.length === 1) {
        handleEnrichDecision(
          buildEnrichmentOrComplete("tier3_name_and_developer", candidate, devConfirmed[0]!),
        );
        continue;
      }
      if (devConfirmed.length > 1) {
        recordAmbiguous(
          "tier3_name_and_developer",
          devConfirmed,
          "Multiple existing apps matched normalized name and developer.",
        );
        continue;
      }

      // Name-only match: NEVER auto-merge and NEVER create a duplicate.
      for (const existing of nameMatches) {
        manualReviewMatches.push({
          wikidataQid: candidate.qid,
          wikidataName: candidate.name,
          wikidataDeveloper: candidate.developer,
          wikidataPlatforms: candidatePlatforms,
          existingAppId: existing.id,
          existingSlug: existing.slug,
          existingName: existing.name,
          existingPlatforms: listPlatformKeys(existing.platforms),
          reason: candidate.developer
            ? "Normalized name matched without Tier 1/2 IDs or matching developer confirmation."
            : "Normalized name matched without Tier 1/2 IDs or Wikidata developer attribution.",
        });
      }
      continue;
    }

    // No match in Tiers 1-3: Create new app
    const slug = resolveUniqueSlug(candidate.proposedSlug, candidate.qid, usedSlugs);
    creates.push({
      action: "create",
      candidate,
      docId: `wikidata-${candidate.qid.toLowerCase()}`,
      slug,
      overrideReason: null,
    });
  }

  return {
    creates,
    enrichments,
    alreadyComplete,
    manualReviewMatches,
    ambiguousMatches,
  };
}
