export const WIKIDATA_SPARQL_ENDPOINT = "https://query.wikidata.org/sparql";
export const WIKIDATA_USER_AGENT =
  "OpenAppStoreWikidataImporter/1.0 (+https://github.com/systembydesign/open-app-store)";

export type WikidataFetchFn = (
  input: string | URL,
  init?: RequestInit,
) => Promise<Response>;

export interface RawWikidataItem {
  qid: string;
  enLabel: string | null;
  enDescription: string | null;
  appStoreIds: string[];
  playStoreIds: string[];
  icons: string[];
  logos: string[];
  developers: string[];
  publishers: string[];
  websites: string[];
  repos: string[];
  fdroidIds: string[];
  licenses: string[];
  instances: string[];
  genres: string[];
}

export interface FetchWikidataOptions {
  endpoint?: string;
  userAgent?: string;
  fetchFn?: WikidataFetchFn;
  sleepFn?: (ms: number) => Promise<void>;
  timeoutMs?: number;
  maxRetries?: number;
}

interface SparqlBindingValue {
  type: string;
  value: string;
  "xml:lang"?: string;
}

interface SparqlJsonResponse {
  results?: {
    bindings?: Array<Record<string, SparqlBindingValue | undefined>>;
  };
}

const ELIGIBLE_ITEMS_PATTERN = `
  { ?item wdt:P3861 ?_appStore . } UNION { ?item wdt:P3418 ?_playStore . }
  { ?item wdt:P2910 ?_icon . } UNION { ?item wdt:P154 ?_logo . }
`.trim();

export const ALLOWED_ENTITY_SPARQL = `
SELECT DISTINCT ?item WHERE {
  ${ELIGIBLE_ITEMS_PATTERN}
  VALUES ?allowedRoot { wd:Q7397 wd:Q7889 wd:Q35127 wd:Q1668024 }
  ?item wdt:P31/wdt:P279* ?allowedRoot .
}
`.trim();

export const CORE_ITEMS_SPARQL = `
SELECT DISTINCT ?item ?enLabel ?enDescription ?appStoreId ?playStoreId ?icon ?logo ?website ?repo ?fdroidId WHERE {
  ${ELIGIBLE_ITEMS_PATTERN}
  OPTIONAL { ?item rdfs:label ?enLabel . FILTER(LANG(?enLabel) = "en") }
  OPTIONAL { ?item schema:description ?enDescription . FILTER(LANG(?enDescription) = "en") }
  OPTIONAL { ?item wdt:P3861 ?appStoreId . }
  OPTIONAL { ?item wdt:P3418 ?playStoreId . }
  OPTIONAL { ?item wdt:P2910 ?icon . }
  OPTIONAL { ?item wdt:P154 ?logo . }
  OPTIONAL { ?item wdt:P856 ?website . }
  OPTIONAL { ?item wdt:P1324 ?repo . }
  OPTIONAL { ?item wdt:P9117 ?fdroidId . }
}
`.trim();

export const CREDITS_ITEMS_SPARQL = `
SELECT DISTINCT ?item ?devLabel ?pubLabel ?licenseLabel WHERE {
  ${ELIGIBLE_ITEMS_PATTERN}
  OPTIONAL { ?item wdt:P178/rdfs:label ?devLabel . FILTER(LANG(?devLabel) = "en") }
  OPTIONAL { ?item wdt:P123/rdfs:label ?pubLabel . FILTER(LANG(?pubLabel) = "en") }
  OPTIONAL { ?item wdt:P275/rdfs:label ?licenseLabel . FILTER(LANG(?licenseLabel) = "en") }
}
`.trim();

export const CATEGORIES_ITEMS_SPARQL = `
SELECT DISTINCT ?item ?instanceLabel ?genreLabel WHERE {
  ${ELIGIBLE_ITEMS_PATTERN}
  OPTIONAL { ?item wdt:P31/rdfs:label ?instanceLabel . FILTER(LANG(?instanceLabel) = "en") }
  OPTIONAL { ?item wdt:P136/rdfs:label ?genreLabel . FILTER(LANG(?genreLabel) = "en") }
}
`.trim();

export function extractQid(uriOrId: string | undefined): string | null {
  if (!uriOrId) return null;
  const match = uriOrId.trim().match(/(?:^|\/)(Q\d+)$/);
  return match ? match[1]! : null;
}

function addUnique(list: string[], value: string | undefined): void {
  const trimmed = value?.trim();
  if (trimmed && !list.includes(trimmed)) {
    list.push(trimmed);
  }
}

function splitPipeValues(value: string | undefined): string[] {
  if (!value) return [];
  const seen = new Set<string>();
  for (const part of value.split("|")) {
    const trimmed = part.trim();
    if (trimmed) seen.add(trimmed);
  }
  return [...seen];
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseRetryAfterMs(headerValue: string | null): number | null {
  if (!headerValue) return null;
  const seconds = Number(headerValue.trim());
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(30_000, Math.round(seconds * 1000));
  }
  return null;
}

async function runSparqlQuery(
  sparql: string,
  options: Required<
    Pick<
      FetchWikidataOptions,
      "endpoint" | "userAgent" | "fetchFn" | "sleepFn" | "timeoutMs" | "maxRetries"
    >
  >,
): Promise<Array<Record<string, SparqlBindingValue | undefined>>> {
  let attempt = 0;
  while (true) {
    attempt += 1;
    try {
      const response = await options.fetchFn(`${options.endpoint}?format=json`, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "application/sparql-results+json",
          "User-Agent": options.userAgent,
        },
        body: `query=${encodeURIComponent(sparql)}`,
        redirect: "error",
        signal: AbortSignal.timeout(options.timeoutMs),
      });

      if (
        (response.status === 429 ||
          (response.status >= 500 && response.status <= 599)) &&
        attempt <= options.maxRetries
      ) {
        const retryMs =
          parseRetryAfterMs(response.headers.get("retry-after")) ??
          2000 * attempt;
        await options.sleepFn(retryMs);
        continue;
      }

      if (!response.ok) {
        throw new Error(`Wikidata SPARQL query failed with HTTP ${response.status}.`);
      }

      const json = (await response.json()) as SparqlJsonResponse;
      return json.results?.bindings ?? [];
    } catch (error) {
      if (attempt <= options.maxRetries) {
        await options.sleepFn(2000 * attempt);
        continue;
      }
      throw error;
    }
  }
}

export function parseWikidataDetailRows(
  bindings: ReadonlyArray<Record<string, SparqlBindingValue | undefined>>,
): RawWikidataItem[] {
  const byQid = new Map<string, RawWikidataItem>();
  const ensureItem = (qid: string): RawWikidataItem => {
    let item = byQid.get(qid);
    if (!item) {
      item = {
        qid,
        enLabel: null,
        enDescription: null,
        appStoreIds: [],
        playStoreIds: [],
        icons: [],
        logos: [],
        developers: [],
        publishers: [],
        websites: [],
        repos: [],
        fdroidIds: [],
        licenses: [],
        instances: [],
        genres: [],
      };
      byQid.set(qid, item);
    }
    return item;
  };

  for (const row of bindings) {
    const qid = extractQid(row.item?.value);
    if (!qid) continue;
    const item = ensureItem(qid);

    const enLabel = row.enLabel?.value?.trim() || null;
    const enDescription = row.enDescription?.value?.trim() || null;
    if (!item.enLabel && enLabel) item.enLabel = enLabel;
    if (!item.enDescription && enDescription) item.enDescription = enDescription;

    addUnique(item.appStoreIds, row.appStoreId?.value);
    addUnique(item.playStoreIds, row.playStoreId?.value);
    addUnique(item.icons, row.icon?.value);
    addUnique(item.logos, row.logo?.value);
    addUnique(item.developers, row.devLabel?.value);
    addUnique(item.publishers, row.pubLabel?.value);
    addUnique(item.websites, row.website?.value);
    addUnique(item.repos, row.repo?.value);
    addUnique(item.fdroidIds, row.fdroidId?.value);
    addUnique(item.licenses, row.licenseLabel?.value);
    addUnique(item.instances, row.instanceLabel?.value);
    addUnique(item.genres, row.genreLabel?.value);

    // Also accept pipe-delimited grouped rows if provided in tests/fixtures.
    for (const [field, raw] of [
      ["appStoreIds", row.appStoreIds?.value],
      ["playStoreIds", row.playStoreIds?.value],
      ["icons", row.icons?.value],
      ["logos", row.logos?.value],
      ["developers", row.developers?.value],
      ["publishers", row.publishers?.value],
      ["websites", row.websites?.value],
      ["repos", row.repos?.value],
      ["fdroidIds", row.fdroidIds?.value],
      ["licenses", row.licenses?.value],
      ["instances", row.instances?.value],
      ["genres", row.genres?.value],
    ] as const) {
      for (const val of splitPipeValues(raw)) {
        if (!item[field].includes(val)) item[field].push(val);
      }
    }
  }

  return [...byQid.values()].sort(
    (a, b) => Number(a.qid.slice(1)) - Number(b.qid.slice(1)),
  );
}

/**
 * Fetches eligible Wikidata mobile-app/game items using four focused SPARQL
 * queries: an instance-of software/game/web/online-service allowlist filter,
 * core fields, developer/publisher/license labels, and instance/genre labels
 * to avoid Blazegraph combinatorial timeouts and exclude non-software items.
 */
export async function fetchWikidataItems(
  options: FetchWikidataOptions = {},
): Promise<RawWikidataItem[]> {
  const resolved = {
    endpoint: options.endpoint ?? WIKIDATA_SPARQL_ENDPOINT,
    userAgent: options.userAgent ?? WIKIDATA_USER_AGENT,
    fetchFn: options.fetchFn ?? ((input, init) => fetch(input, init)),
    sleepFn: options.sleepFn ?? defaultSleep,
    timeoutMs: options.timeoutMs ?? 75_000,
    maxRetries: options.maxRetries ?? 3,
  };

  const allowedRows = await runSparqlQuery(ALLOWED_ENTITY_SPARQL, resolved);
  const allowedQids = new Set<string>();
  for (const row of allowedRows) {
    const qid = extractQid(row.item?.value);
    if (qid) allowedQids.add(qid);
  }

  const coreRows = await runSparqlQuery(CORE_ITEMS_SPARQL, resolved);
  const creditRows = await runSparqlQuery(CREDITS_ITEMS_SPARQL, resolved);
  const categoryRows = await runSparqlQuery(CATEGORIES_ITEMS_SPARQL, resolved);

  return parseWikidataDetailRows([...coreRows, ...creditRows, ...categoryRows]).filter(
    (item) => allowedQids.has(item.qid),
  );
}
