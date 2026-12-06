import { iso6393 } from "iso-639-3";

export const MAX_APP_LANGUAGES = 100;

/**
 * Curated BCP 47 `language-REGION` locales offered in the selector and used as
 * default targets when normalizing legacy 2-letter or 3-letter ISO codes.
 * The first entry for a given language subtag is its default region.
 */
const LOCALE_ENTRIES: ReadonlyArray<readonly [code: string, name?: string]> = [
  ["af-ZA", "Afrikaans"],
  ["am-ET", "Amharic"],
  ["ar-SA", "Arabic"],
  ["ar-AE", "Arabic"],
  ["ar-DZ", "Arabic"],
  ["ar-EG", "Arabic"],
  ["ar-IQ", "Arabic"],
  ["ar-JO", "Arabic"],
  ["ar-LB", "Arabic"],
  ["ar-MA", "Arabic"],
  ["as-IN", "Assamese"],
  ["az-AZ", "Azerbaijani"],
  ["be-BY", "Belarusian"],
  ["bg-BG", "Bulgarian"],
  ["bn-BD", "Bengali"],
  ["bn-IN", "Bengali"],
  ["bs-BA", "Bosnian"],
  ["ca-ES", "Catalan"],
  ["cs-CZ", "Czech"],
  ["cy-GB", "Welsh"],
  ["da-DK", "Danish"],
  ["de-DE", "German"],
  ["de-AT", "German"],
  ["de-CH", "German"],
  ["el-GR", "Greek"],
  ["en-US", "English"],
  ["en-AU", "English"],
  ["en-CA", "English"],
  ["en-GB", "English"],
  ["en-IE", "English"],
  ["en-IN", "English"],
  ["en-NZ", "English"],
  ["en-SG", "English"],
  ["en-ZA", "English"],
  ["es-ES", "Spanish"],
  ["es-AR", "Spanish"],
  ["es-CL", "Spanish"],
  ["es-CO", "Spanish"],
  ["es-MX", "Spanish"],
  ["es-PE", "Spanish"],
  ["es-US", "Spanish"],
  ["et-EE", "Estonian"],
  ["eu-ES", "Basque"],
  ["fa-IR", "Persian"],
  ["fi-FI", "Finnish"],
  ["fil-PH", "Filipino"],
  ["fo-FO", "Faroese"],
  ["fr-FR", "French"],
  ["fr-BE", "French"],
  ["fr-CA", "French"],
  ["fr-CH", "French"],
  ["ga-IE", "Irish"],
  ["gd-GB", "Scottish Gaelic"],
  ["gl-ES", "Galician"],
  ["gsw-CH", "Swiss German"],
  ["gu-IN", "Gujarati"],
  ["ha-NG", "Hausa"],
  ["haw-US", "Hawaiian"],
  ["he-IL", "Hebrew"],
  ["hi-IN", "Hindi"],
  ["hr-HR", "Croatian"],
  ["hu-HU", "Hungarian"],
  ["hy-AM", "Armenian"],
  ["id-ID", "Indonesian"],
  ["ig-NG", "Igbo"],
  ["is-IS", "Icelandic"],
  ["it-IT", "Italian"],
  ["it-CH", "Italian"],
  ["ja-JP", "Japanese"],
  ["jv-ID", "Javanese"],
  ["ka-GE", "Georgian"],
  ["kk-KZ", "Kazakh"],
  ["km-KH", "Khmer"],
  ["kn-IN", "Kannada"],
  ["ko-KR", "Korean"],
  ["ku-TR", "Kurdish"],
  ["ky-KG", "Kyrgyz"],
  ["lb-LU", "Luxembourgish"],
  ["lo-LA", "Lao"],
  ["lt-LT", "Lithuanian"],
  ["lv-LV", "Latvian"],
  ["mg-MG", "Malagasy"],
  ["mi-NZ", "Maori"],
  ["mk-MK", "Macedonian"],
  ["ml-IN", "Malayalam"],
  ["mn-MN", "Mongolian"],
  ["mr-IN", "Marathi"],
  ["ms-MY", "Malay"],
  ["mt-MT", "Maltese"],
  ["my-MM", "Burmese"],
  ["nb-NO", "Norwegian Bokmål"],
  ["ne-NP", "Nepali"],
  ["nl-NL", "Dutch"],
  ["nl-BE", "Dutch"],
  ["nn-NO", "Norwegian Nynorsk"],
  ["ny-MW", "Nyanja"],
  ["om-ET", "Oromo"],
  ["or-IN", "Odia"],
  ["pa-IN", "Punjabi"],
  ["pl-PL", "Polish"],
  ["ps-AF", "Pashto"],
  ["pt-PT", "Portuguese"],
  ["pt-BR", "Portuguese"],
  ["ro-RO", "Romanian"],
  ["ru-RU", "Russian"],
  ["rw-RW", "Kinyarwanda"],
  ["si-LK", "Sinhala"],
  ["sk-SK", "Slovak"],
  ["sl-SI", "Slovenian"],
  ["sm-WS", "Samoan"],
  ["sn-ZW", "Shona"],
  ["so-SO", "Somali"],
  ["sq-AL", "Albanian"],
  ["sr-RS", "Serbian"],
  ["st-ZA", "Southern Sotho"],
  ["su-ID", "Sundanese"],
  ["sv-SE", "Swedish"],
  ["sv-FI", "Swedish"],
  ["sw-KE", "Swahili"],
  ["sw-TZ", "Swahili"],
  ["ta-IN", "Tamil"],
  ["ta-LK", "Tamil"],
  ["te-IN", "Telugu"],
  ["tg-TJ", "Tajik"],
  ["th-TH", "Thai"],
  ["ti-ER", "Tigrinya"],
  ["tk-TM", "Turkmen"],
  ["tl-PH", "Tagalog"],
  ["tn-ZA", "Tswana"],
  ["to-TO", "Tongan"],
  ["tr-TR", "Turkish"],
  ["uk-UA", "Ukrainian"],
  ["ur-PK", "Urdu"],
  ["ur-IN", "Urdu"],
  ["uz-UZ", "Uzbek"],
  ["vi-VN", "Vietnamese"],
  ["xh-ZA", "Xhosa"],
  ["yo-NG", "Yoruba"],
  ["yue-HK", "Cantonese"],
  ["zh-CN", "Chinese"],
  ["zh-HK", "Chinese"],
  ["zh-SG", "Chinese"],
  ["zh-TW", "Chinese"],
  ["zu-ZA", "Zulu"],
];

const isoByAnyCode = new Map<string, (typeof iso6393)[number]>();
for (const entry of iso6393) {
  if (entry.scope === "special") continue;
  isoByAnyCode.set(entry.iso6393, entry);
  if (entry.iso6391) isoByAnyCode.set(entry.iso6391, entry);
}

const regionDisplayNames = (() => {
  try {
    return new Intl.DisplayNames(["en"], { type: "region" });
  } catch {
    return null;
  }
})();

function resolveRegionName(region: string): string {
  try {
    return regionDisplayNames?.of(region) ?? region;
  } catch {
    return region;
  }
}

export interface Language {
  /** Canonical BCP 47 language-REGION tag, e.g. "sv-SE". */
  code: string;
  /** Lowercase ISO 639-1 or 639-3 language subtag, e.g. "sv". */
  language: string;
  /** Uppercase ISO 3166-1 alpha-2 region subtag, e.g. "SE". */
  region: string;
  /** Optional ISO 639-3 code for search and legacy mapping, e.g. "swe". */
  iso6393?: string;
  /** English language name, e.g. "Swedish". */
  name: string;
  /** English region name, e.g. "Sweden". */
  regionName: string;
}

export const LANGUAGES: Language[] = LOCALE_ENTRIES.map(([code, customName]) => {
  const [language, region] = code.split("-") as [string, string];
  const iso = isoByAnyCode.get(language);
  return {
    code,
    language,
    region,
    iso6393: iso?.iso6393,
    name: customName ?? iso?.name ?? language,
    regionName: resolveRegionName(region),
  };
}).sort((a, b) => a.name.localeCompare(b.name));

const byCode = new Map(LANGUAGES.map((entry) => [entry.code, entry]));

const LEGACY_TO_LOCALE = new Map<string, string>([
  ["no", "nb-NO"],
  ["nor", "nb-NO"],
  ["cmn", "zh-CN"],
  ["zho", "zh-CN"],
  ["iw", "he-IL"],
  ["in", "id-ID"],
]);

for (const [code] of LOCALE_ENTRIES) {
  const language = code.split("-")[0]!;
  if (!LEGACY_TO_LOCALE.has(language)) {
    LEGACY_TO_LOCALE.set(language, code);
  }
  const iso = isoByAnyCode.get(language);
  if (iso?.iso6393 && !LEGACY_TO_LOCALE.has(iso.iso6393)) {
    LEGACY_TO_LOCALE.set(iso.iso6393, code);
  }
  if (iso?.iso6391 && !LEGACY_TO_LOCALE.has(iso.iso6391)) {
    LEGACY_TO_LOCALE.set(iso.iso6391, code);
  }
}

const LOCALE_TAG_RE = /^([a-z]{2,3})[-_]([a-z]{2})$/i;
const STRICT_LOCALE_TAG_RE = /^[a-z]{2,3}-[A-Z]{2}$/;

function isKnownLanguageSubtag(subtag: string): boolean {
  return isoByAnyCode.has(subtag) || LEGACY_TO_LOCALE.has(subtag);
}

/** Validates a strict BCP 47 `language-REGION` tag such as `sv-SE` or `en-US`. */
export function isLanguageCode(value: string): boolean {
  if (byCode.has(value)) return true;
  if (!STRICT_LOCALE_TAG_RE.test(value)) return false;
  const language = value.split("-")[0]!;
  return isKnownLanguageSubtag(language);
}

/**
 * Normalizes a locale tag (including case/underscore variants) or legacy
 * 2/3-letter ISO language code (e.g. `swe` -> `sv-SE`, `en` -> `en-US`) to a
 * canonical `language-REGION` code, or returns `null` if invalid.
 */
export function normalizeLanguageCode(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (byCode.has(trimmed)) return trimmed;

  const localeMatch = trimmed.match(LOCALE_TAG_RE);
  if (localeMatch) {
    const language = localeMatch[1]!.toLowerCase();
    const region = localeMatch[2]!.toUpperCase();
    const canonical = `${language}-${region}`;
    if (byCode.has(canonical) || isKnownLanguageSubtag(language)) {
      return canonical;
    }
    return null;
  }

  return LEGACY_TO_LOCALE.get(trimmed.toLowerCase()) ?? null;
}

export function normalizeLanguages(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const result: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item !== "string") continue;
    const normalized = normalizeLanguageCode(item);
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized);
      result.push(normalized);
    }
  }
  return result;
}

export function languageName(code: string): string {
  const canonical = normalizeLanguageCode(code);
  if (!canonical) return "Unknown";
  const known = byCode.get(canonical);
  if (known) return known.name;
  const language = canonical.split("-")[0]!;
  return isoByAnyCode.get(language)?.name ?? "Unknown";
}

export function languageLabel(code: string): string {
  const canonical = normalizeLanguageCode(code);
  if (!canonical) return "Unknown";
  const name = languageName(canonical);
  return name === "Unknown" ? "Unknown" : `${name} (${canonical})`;
}

export function formatLanguages(value: unknown): string {
  const codes = normalizeLanguages(value);
  return codes.length ? codes.map(languageLabel).join(", ") : "Unknown";
}

export function addLanguage(codes: string[], code: string): string[] {
  const canonical = normalizeLanguageCode(code);
  return codes.length < MAX_APP_LANGUAGES && canonical && !codes.includes(canonical)
    ? [...codes, canonical]
    : codes;
}

// Ranks: exact locale code, exact language/ISO-639-3 subtag, name prefix,
// region prefix, word prefix in name/region, code prefix, substring match.
function matchRank(language: Language, query: string): number {
  const code = language.code.toLowerCase();
  const name = language.name.toLowerCase();
  const regionName = language.regionName.toLowerCase();
  if (query === code) return 0;
  if (query === language.language || query === language.iso6393) return 1;
  if (name.startsWith(query)) return 2;
  if (regionName.startsWith(query)) return 3;
  if (
    name.split(/[\s(),'-]+/).some((word) => word.startsWith(query)) ||
    regionName.split(/[\s(),'-]+/).some((word) => word.startsWith(query))
  ) {
    return 4;
  }
  if (code.startsWith(query) || language.iso6393?.startsWith(query)) return 5;
  if (name.includes(query) || regionName.includes(query) || code.includes(query)) return 6;
  return -1;
}

/** Languages matching a locale tag, name, region, or ISO code search, best matches first. */
export function searchLanguages(
  query: string,
  exclude: readonly string[] = [],
  options: readonly Language[] = LANGUAGES,
): Language[] {
  const needle = query.trim().toLowerCase();
  const skip = new Set(exclude.map((item) => normalizeLanguageCode(item) ?? item));
  const candidates = options.filter(({ code }) => !skip.has(code));
  if (!needle) return candidates;
  return candidates
    .map((language) => ({ language, rank: matchRank(language, needle) }))
    .filter(({ rank }) => rank >= 0)
    // LANGUAGES is already sorted by name and sort is stable, so ties stay alphabetical.
    .sort((a, b) => a.rank - b.rank)
    .map(({ language }) => language);
}

/** Number of apps listing each normalized locale code. */
export function countLanguages(apps: readonly { languages?: unknown }[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const app of apps) {
    for (const code of normalizeLanguages(app.languages)) {
      counts.set(code, (counts.get(code) ?? 0) + 1);
    }
  }
  return counts;
}

/** Every language, with those used by at least one app first (most used first), then the rest by name. */
export function languagesByUse(counts: ReadonlyMap<string, number>): Language[] {
  const used = LANGUAGES.filter(({ code }) => counts.has(code)).sort(
    (a, b) => counts.get(b.code)! - counts.get(a.code)!,
  );
  return [...used, ...LANGUAGES.filter(({ code }) => !counts.has(code))];
}
