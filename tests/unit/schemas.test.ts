import { describe, expect, it } from "vitest";
import {
  appModerationSchema,
  appSubmissionSchema,
  favoriteListInputSchema,
  reviewInputSchema,
  userProfileUpdateSchema,
} from "@/types";
import { isThemePreference, THEME_INIT_SCRIPT, THEME_STORAGE_KEY } from "@/lib/theme";

const validAppSubmission = {
  slug: "atelier-notes",
  name: "Atelier Notes",
  tagline: "A calm, offline-first markdown notebook for every screen.",
  description:
    "Atelier Notes installs instantly as a Progressive Web App and syncs across desktop and mobile without lock-in.",
  iconUrl: "https://example.com/atelier/icon.png",
  screenshots: ["https://example.com/atelier/screen-1.png"],
  platforms: {
    pwa: {
      url: "https://atelier.example.com",
      manifestUrl: "https://atelier.example.com/manifest.webmanifest",
      offlineCapable: true,
    },
    macos: {
      url: "https://github.com/example/atelier/releases",
      label: "GitHub Releases",
    },
  },
  category: "writing" as const,
  pricing: "free" as const,
  isOpenSource: true,
  repoUrl: "https://github.com/example/atelier",
  license: "MIT",
  themeColor: "#141413",
  importedFrom: "pwa-manifest",
};

describe("Core data model schemas", () => {
  describe("appSubmissionSchema", () => {
    it("accepts a valid open-source cross-platform PWA submission", () => {
      const result = appSubmissionSchema.safeParse(validAppSubmission);
      expect(result.success).toBe(true);
    });

    it.each(["unknown", "free", "freemium", "paid"])("accepts explicit %s pricing", (pricing) => {
      expect(appSubmissionSchema.safeParse({ ...validAppSubmission, pricing }).success).toBe(true);
    });

    it.each([undefined, null, "barter"])("rejects missing or unsupported pricing %j", (pricing) => {
      expect(appSubmissionSchema.safeParse({ ...validAppSubmission, pricing }).success).toBe(false);
    });

    it("accepts BCP 47 language-REGION locale codes and rejects invalid or duplicate codes", () => {
      expect(appSubmissionSchema.safeParse({ ...validAppSubmission, languages: ["en-US", "sv-SE", "gsw-CH"] }).success).toBe(true);
      for (const languages of [["eng"], ["swe"], ["sv"], ["und"], ["zz-ZZ"], ["en-US", "en-US"]]) {
        expect(appSubmissionSchema.safeParse({ ...validAppSubmission, languages }).success).toBe(false);
      }
    });

    it("rejects an invalid slug format", () => {
      const result = appSubmissionSchema.safeParse({
        ...validAppSubmission,
        slug: "Atelier_Notes!",
      });
      expect(result.success).toBe(false);
    });

    it("rejects empty platforms map", () => {
      const result = appSubmissionSchema.safeParse({
        ...validAppSubmission,
        platforms: {},
      });
      expect(result.success).toBe(false);
    });

    it("requires repoUrl when isOpenSource is true", () => {
      const result = appSubmissionSchema.safeParse({
        ...validAppSubmission,
        isOpenSource: true,
        repoUrl: null,
      });
      expect(result.success).toBe(false);
    });

    it("allows null repoUrl when isOpenSource is false", () => {
      const result = appSubmissionSchema.safeParse({
        ...validAppSubmission,
        isOpenSource: false,
        repoUrl: null,
        license: null,
      });
      expect(result.success).toBe(true);
    });

    it("rejects non-http URLs and invalid hex colors", () => {
      const badUrl = appSubmissionSchema.safeParse({
        ...validAppSubmission,
        iconUrl: "javascript:alert(1)",
      });
      expect(badUrl.success).toBe(false);

      const badColor = appSubmissionSchema.safeParse({
        ...validAppSubmission,
        themeColor: "not-a-color",
      });
      expect(badColor.success).toBe(false);
    });

    it("validates optional websiteUrl (valid http/https, null/omitted, and invalid schemes rejected)", () => {
      const withHttps = appSubmissionSchema.safeParse({
        ...validAppSubmission,
        websiteUrl: "https://atelier-notes.example.org",
      });
      expect(withHttps.success).toBe(true);
      if (withHttps.success) {
        expect(withHttps.data.websiteUrl).toBe(
          "https://atelier-notes.example.org",
        );
      }

      const withHttp = appSubmissionSchema.safeParse({
        ...validAppSubmission,
        websiteUrl: "http://atelier-notes.example.org",
      });
      expect(withHttp.success).toBe(true);

      const withNull = appSubmissionSchema.safeParse({
        ...validAppSubmission,
        websiteUrl: null,
      });
      expect(withNull.success).toBe(true);
      if (withNull.success) {
        expect(withNull.data.websiteUrl).toBeNull();
      }

      const omitted = appSubmissionSchema.safeParse(validAppSubmission);
      expect(omitted.success).toBe(true);
      if (omitted.success) {
        expect(omitted.data.websiteUrl).toBeNull();
      }

      for (const badWebsite of [
        "javascript:alert(1)",
        "ftp://example.com",
        "mailto:hello@example.com",
        "not-a-url",
        `https://example.com/${"a".repeat(2040)}`,
      ]) {
        const result = appSubmissionSchema.safeParse({
          ...validAppSubmission,
          websiteUrl: badWebsite,
        });
        expect(result.success).toBe(false);
      }
    });
  });

  describe("appModerationSchema", () => {
    it("accepts valid moderation transitions", () => {
      const result = appModerationSchema.safeParse({
        status: "approved",
        moderationNote: "Verified PWA manifest and repository license.",
        featured: true,
        revision: "abc",
      });
      expect(result.success).toBe(true);
      expect(appModerationSchema.safeParse({ status: "approved" }).success).toBe(false);
    });
  });

  describe("userProfileUpdateSchema", () => {
    it("accepts valid profile updates and rejects empty display names", () => {
      expect(
        userProfileUpdateSchema.safeParse({
          displayName: "Ada Lovelace",
          photoURL: "https://example.com/ada.png",
        }).success,
      ).toBe(true);

      expect(
        userProfileUpdateSchema.safeParse({
          displayName: "   ",
          photoURL: null,
        }).success,
      ).toBe(false);
    });
  });

  describe("favoriteListInputSchema", () => {
    it("accepts valid lists and rejects oversized appIds arrays", () => {
      expect(
        favoriteListInputSchema.safeParse({
          name: "Daily Drivers",
          appIds: ["atelier-notes", "canvas-studio"],
        }).success,
      ).toBe(true);

      const tooMany = Array.from({ length: 201 }, (_, i) => `app-${i}`);
      expect(
        favoriteListInputSchema.safeParse({
          name: "Huge List",
          appIds: tooMany,
        }).success,
      ).toBe(false);
    });
  });

  describe("reviewInputSchema", () => {
    it("accepts integer ratings 1..5 and rejects decimals or out-of-range values", () => {
      expect(
        reviewInputSchema.safeParse({
          appId: "atelier-notes",
          userDisplayName: "Ada",
          rating: 5,
          body: "Fast and thoughtfully designed.",
        }).success,
      ).toBe(true);

      for (const badRating of [0, 6, 3.5, -1]) {
        expect(
          reviewInputSchema.safeParse({
            appId: "atelier-notes",
            userDisplayName: "Ada",
            rating: badRating,
            body: "Invalid rating",
          }).success,
        ).toBe(false);
      }
    });
  });

  describe("theme helpers", () => {
    it("validates theme preferences and includes storage key in init script", () => {
      expect(isThemePreference("system")).toBe(true);
      expect(isThemePreference("light")).toBe(true);
      expect(isThemePreference("dark")).toBe(true);
      expect(isThemePreference("sepia")).toBe(false);
      expect(THEME_INIT_SCRIPT).toContain(THEME_STORAGE_KEY);
    });
  });
});
