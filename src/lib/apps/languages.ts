import { iso6393 } from "iso-639-3";

export const MAX_APP_LANGUAGES = 100;

// Store ISO 639-1 whenever it exists. Special codes do not describe a language.
// Labels always show the ISO 639-3 code, e.g. "Swedish (swe)".
export const LANGUAGES = iso6393.filter((language) => language.scope !== "special").map((language) => ({ code: language.iso6391 ?? language.iso6393, iso6391: language.iso6391, iso6393: language.iso6393, name: language.name })).sort((a, b) => a.name.localeCompare(b.name));
export type Language = (typeof LANGUAGES)[number];
const byCode = new Map(LANGUAGES.map((language) => [language.code, language]));
export function isLanguageCode(value: string): boolean { return byCode.has(value); }
export function normalizeLanguages(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.filter((code): code is string => typeof code === "string" && isLanguageCode(code)))] : [];
}
export function languageName(code: string): string { return byCode.get(code)?.name ?? "Unknown"; }
export function languageLabel(code: string): string { const language = byCode.get(code); return language ? `${language.name} (${language.iso6393})` : "Unknown"; }
export function formatLanguages(value: unknown): string { const codes = normalizeLanguages(value); return codes.length ? codes.map(languageName).join(", ") : "Unknown"; }

export function addLanguage(codes: string[], code: string): string[] {
  return codes.length < MAX_APP_LANGUAGES && isLanguageCode(code) && !codes.includes(code) ? [...codes, code] : codes;
}

// Ranks: exact ISO 639-3/639-1 code, name prefix, word prefix in name, code prefix, name substring.
function matchRank(language: Language, query: string): number {
  const name = language.name.toLowerCase();
  if (query === language.iso6393 || query === language.iso6391) return 0;
  if (name.startsWith(query)) return 1;
  if (name.split(/[\s(),'-]+/).some((word) => word.startsWith(query))) return 2;
  if (language.iso6393.startsWith(query) || language.iso6391?.startsWith(query)) return 3;
  if (name.includes(query)) return 4;
  return -1;
}

/** Languages matching a name, ISO 639-3 or ISO 639-1 search, best matches first. */
export function searchLanguages(query: string, exclude: readonly string[] = [], options: readonly Language[] = LANGUAGES): Language[] {
  const needle = query.trim().toLowerCase();
  const skip = new Set(exclude);
  const candidates = options.filter(({ code }) => !skip.has(code));
  if (!needle) return candidates;
  return candidates
    .map((language) => ({ language, rank: matchRank(language, needle) }))
    .filter(({ rank }) => rank >= 0)
    // LANGUAGES is already sorted by name and sort is stable, so ties stay alphabetical.
    .sort((a, b) => a.rank - b.rank)
    .map(({ language }) => language);
}

/** Number of apps listing each language code. */
export function countLanguages(apps: readonly { languages?: unknown }[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const app of apps) for (const code of normalizeLanguages(app.languages)) counts.set(code, (counts.get(code) ?? 0) + 1);
  return counts;
}

/** Every language, with those used by at least one app first (most used first), then the rest by name. */
export function languagesByUse(counts: ReadonlyMap<string, number>): Language[] {
  const used = LANGUAGES.filter(({ code }) => counts.has(code)).sort((a, b) => counts.get(b.code)! - counts.get(a.code)!);
  return [...used, ...LANGUAGES.filter(({ code }) => !counts.has(code))];
}
