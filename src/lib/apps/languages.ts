import { iso6393 } from "iso-639-3";

export const MAX_APP_LANGUAGES = 100;

// Prefer ISO 639-1 whenever it exists. Special codes do not describe a language.
export const LANGUAGES = iso6393.filter((language) => language.scope !== "special").map((language) => ({ code: language.iso6391 ?? language.iso6393, name: language.name })).sort((a, b) => a.name.localeCompare(b.name));
const names = new Map(LANGUAGES.map(({ code, name }) => [code, name]));
export function isLanguageCode(value: string): boolean { return names.has(value); }
export function normalizeLanguages(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.filter((code): code is string => typeof code === "string" && isLanguageCode(code)))] : [];
}
export function languageName(code: string): string { return names.get(code) ?? "Unknown"; }
export function formatLanguages(value: unknown): string { const codes = normalizeLanguages(value); return codes.length ? codes.map(languageName).join(", ") : "Unknown"; }

export function addLanguage(codes: string[], code: string): string[] {
  return codes.length < MAX_APP_LANGUAGES && isLanguageCode(code) && !codes.includes(code) ? [...codes, code] : codes;
}
