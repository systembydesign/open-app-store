import { describe, expect, it } from "vitest";
import {
  addLanguage,
  countLanguages,
  formatLanguages,
  isLanguageCode,
  languagesByUse,
  languageLabel,
  LANGUAGES,
  MAX_APP_LANGUAGES,
  normalizeLanguageCode,
  normalizeLanguages,
  searchLanguages,
} from "@/lib/apps/languages";

describe("language display", () => {
  it("limits selections to 100 and permits another after removal", () => {
    const selected = LANGUAGES.slice(0, MAX_APP_LANGUAGES).map(({ code }) => code);
    const next = LANGUAGES[MAX_APP_LANGUAGES]!.code;
    expect(addLanguage(selected, next)).toEqual(selected);
    expect(addLanguage(selected.slice(1), next)).toHaveLength(MAX_APP_LANGUAGES);
    expect(addLanguage(selected.slice(1), selected[1]!)).toHaveLength(MAX_APP_LANGUAGES - 1);
  });

  it("shows Unknown for missing or invalid values and locale labels for known codes", () => {
    expect(formatLanguages(undefined)).toBe("Unknown");
    expect(formatLanguages(["und"])).toBe("Unknown");
    expect(formatLanguages(["en-US", "sv-SE"])).toBe("English (en-US), Swedish (sv-SE)");
    expect(normalizeLanguages(["en-US", "en-US", null])).toEqual(["en-US"]);
  });

  it("normalizes legacy 2-letter and 3-letter ISO codes for backwards compatibility", () => {
    expect(normalizeLanguageCode("swe")).toBe("sv-SE");
    expect(normalizeLanguageCode("sv")).toBe("sv-SE");
    expect(normalizeLanguageCode("eng")).toBe("en-US");
    expect(normalizeLanguageCode("en")).toBe("en-US");
    expect(normalizeLanguageCode("sv_se")).toBe("sv-SE");
    expect(normalizeLanguages(["swe", "en", "sv-SE", "und", "zz"])).toEqual(["sv-SE", "en-US"]);
    expect(formatLanguages(["swe", "eng"])).toBe("Swedish (sv-SE), English (en-US)");
  });

  it("validates strict language-REGION locale tags", () => {
    expect(isLanguageCode("sv-SE")).toBe(true);
    expect(isLanguageCode("en-US")).toBe(true);
    expect(isLanguageCode("gsw-CH")).toBe(true);
    expect(isLanguageCode("swe")).toBe(false);
    expect(isLanguageCode("sv")).toBe(false);
    expect(isLanguageCode("und")).toBe(false);
    expect(isLanguageCode("zz-ZZ")).toBe(false);
  });
});

describe("language labels", () => {
  it("shows language name and language-REGION locale code, also for legacy codes", () => {
    expect(languageLabel("sv-SE")).toBe("Swedish (sv-SE)");
    expect(languageLabel("en-US")).toBe("English (en-US)");
    expect(languageLabel("en-GB")).toBe("English (en-GB)");
    expect(languageLabel("swe")).toBe("Swedish (sv-SE)");
    expect(languageLabel("en")).toBe("English (en-US)");
    expect(languageLabel("und")).toBe("Unknown");
  });
});

describe("language search", () => {
  const codes = (query: string, exclude?: string[]) => searchLanguages(query, exclude).map(({ code }) => code);

  it("puts an exact locale code match first and supports legacy ISO code queries", () => {
    expect(codes("sv-SE")[0]).toBe("sv-SE");
    expect(codes("sv-se")[0]).toBe("sv-SE");
    expect(codes("swe")[0]).toBe("sv-SE");
    expect(codes("SV")[0]).toBe("sv-SE");
    expect(codes("eng")[0]).toBe("en-US");
    expect(codes("en-GB")[0]).toBe("en-GB");
  });

  it("ranks names starting with the query before names containing it", () => {
    const swedish = searchLanguages("swedish").map(({ code }) => code);
    expect(swedish.slice(0, 2)).toEqual(["sv-SE", "sv-FI"]);
    const german = searchLanguages("german").map(({ name }) => name);
    expect(german[0]).toBe("German");
    expect(german.indexOf("Swiss German")).toBeGreaterThan(german.indexOf("German"));
  });

  it("finds languages by region or language name", () => {
    expect(codes("zulu")[0]).toBe("zu-ZA");
    expect(codes("sweden")).toContain("sv-SE");
  });

  it("reaches every language and omits already selected ones", () => {
    expect(searchLanguages("")).toHaveLength(LANGUAGES.length);
    for (const { code } of LANGUAGES.filter((_, index) => index % 25 === 0).concat(LANGUAGES.at(-1)!)) {
      expect(codes(code)[0]).toBe(code);
    }
    expect(codes("swe", ["sv-SE"])).not.toContain("sv-SE");
  });

  it("returns nothing for text that matches no language", () => {
    expect(searchLanguages("zzzzqq")).toEqual([]);
  });
});

describe("browse language options", () => {
  it("lists every language with those used by apps first, most used first", () => {
    const counts = countLanguages([
      { languages: ["sv-SE", "en-US"] },
      { languages: ["eng", "bogus"] },
      {},
    ]);
    expect([...counts]).toEqual([["sv-SE", 1], ["en-US", 2]]);
    const options = languagesByUse(counts);
    expect(options).toHaveLength(LANGUAGES.length);
    expect(options.slice(0, 2).map(({ code }) => code)).toEqual(["en-US", "sv-SE"]);
    expect(searchLanguages("", [], options)[0]!.code).toBe("en-US");
    expect(searchLanguages("zulu", [], options)[0]!.code).toBe("zu-ZA");
  });
});
