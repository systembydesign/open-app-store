import { describe, expect, it } from "vitest";
import { addLanguage, formatLanguages, LANGUAGES, MAX_APP_LANGUAGES, normalizeLanguages } from "@/lib/apps/languages";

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
