import { describe, expect, it } from "vitest";
import { addLanguage, countLanguages, formatLanguages, languagesByUse, languageLabel, LANGUAGES, MAX_APP_LANGUAGES, normalizeLanguages, searchLanguages } from "@/lib/apps/languages";

describe("language display", () => {
  it("limits selections to 100 and permits another after removal", () => {
    const selected = LANGUAGES.slice(0, MAX_APP_LANGUAGES).map(({ code }) => code);
    const next = LANGUAGES[MAX_APP_LANGUAGES]!.code;
    expect(addLanguage(selected, next)).toEqual(selected);
    expect(addLanguage(selected.slice(1), next)).toHaveLength(MAX_APP_LANGUAGES);
    expect(addLanguage(selected.slice(1), selected[1]!)).toHaveLength(MAX_APP_LANGUAGES - 1);
  });

  it("shows unknown for missing or invalid values and names for known codes", () => {
    expect(formatLanguages(undefined)).toBe("Unknown");
    expect(formatLanguages(["und"])).toBe("Unknown");
    expect(formatLanguages(["en", "tlh"])).toBe("English, Klingon");
    expect(normalizeLanguages(["en", "en", null])).toEqual(["en"]);
  });
});

describe("language labels", () => {
  it("always shows the ISO 639-3 code, also for values stored as ISO 639-1", () => {
    expect(languageLabel("sv")).toBe("Swedish (swe)");
    expect(languageLabel("en")).toBe("English (eng)");
    expect(languageLabel("tlh")).toBe("Klingon (tlh)");
    expect(languageLabel("und")).toBe("Unknown");
  });
});

describe("language search", () => {
  const codes = (query: string, exclude?: string[]) => searchLanguages(query, exclude).map(({ code }) => code);

  it("puts an exact ISO 639-3 or ISO 639-1 code match first", () => {
    expect(codes("swe")[0]).toBe("sv");
    expect(codes("SV")[0]).toBe("sv");
    expect(codes("eng")[0]).toBe("en");
  });

  it("ranks names starting with the query before names containing it", () => {
    const result = searchLanguages("swe").map(({ name }) => name);
    expect(result.slice(0, 2)).toEqual(["Swedish", "Swedish Sign Language"]);
    const german = searchLanguages("german").map(({ name }) => name);
    expect(german[0]).toBe("German");
    expect(german.indexOf("Swiss German")).toBeGreaterThan(german.indexOf("German"));
  });

  it("finds languages far down the alphabet by name", () => {
    expect(codes("zulu")[0]).toBe("zu");
    expect(codes("swedish")).toContain("sv");
  });

  it("reaches every language and omits already selected ones", () => {
    expect(searchLanguages("")).toHaveLength(LANGUAGES.length);
    for (const { code, iso6393 } of LANGUAGES.filter((_, index) => index % 250 === 0).concat(LANGUAGES.at(-1)!)) expect(codes(iso6393)[0]).toBe(code);
    expect(codes("swe", ["sv"])).not.toContain("sv");
  });

  it("returns nothing for text that matches no language", () => {
    expect(searchLanguages("zzzzqq")).toEqual([]);
  });
});

describe("browse language options", () => {
  it("lists every language with those used by apps first, most used first", () => {
    const counts = countLanguages([{ languages: ["sv", "en"] }, { languages: ["en", "bogus"] }, {}]);
    expect([...counts]).toEqual([["sv", 1], ["en", 2]]);
    const options = languagesByUse(counts);
    expect(options).toHaveLength(LANGUAGES.length);
    expect(options.slice(0, 2).map(({ code }) => code)).toEqual(["en", "sv"]);
    expect(searchLanguages("", [], options)[0]!.code).toBe("en");
    expect(searchLanguages("zulu", [], options)[0]!.code).toBe("zu");
  });
});
