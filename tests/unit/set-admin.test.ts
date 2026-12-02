import { describe, expect, it, vi } from "vitest";
import {
  formatSetAdminResult,
  parseSetAdminArgs,
  setAdminClaim,
  SetAdminHelpError,
  type SetAdminAuthAdapter,
  type SetAdminProfileStoreAdapter,
} from "../../scripts/set-admin";

describe("parseSetAdminArgs", () => {
  it("parses --email with separate value", () => {
    expect(parseSetAdminArgs(["--email", "admin@example.com"])).toEqual({
      email: "admin@example.com",
      revoke: false,
    });
  });

  it("parses --email= and --revoke", () => {
    expect(
      parseSetAdminArgs(["--email=admin@example.com", "--revoke"]),
    ).toEqual({
      email: "admin@example.com",
      revoke: true,
    });
  });

  it("parses --uid", () => {
    expect(parseSetAdminArgs(["--uid", "user-123"])).toEqual({
      uid: "user-123",
      revoke: false,
    });
  });

  it("throws SetAdminHelpError on --help / -h", () => {
    expect(() => parseSetAdminArgs(["--help"])).toThrow(SetAdminHelpError);
    expect(() => parseSetAdminArgs(["-h"])).toThrow(SetAdminHelpError);
  });

  it("throws when neither --email nor --uid is provided", () => {
    expect(() => parseSetAdminArgs([])).toThrow(/required/i);
    expect(() => parseSetAdminArgs(["--revoke"])).toThrow(/required/i);
  });

  it("throws when both --email and --uid are provided", () => {
    expect(() =>
      parseSetAdminArgs(["--email", "a@b.com", "--uid", "123"]),
    ).toThrow(/not both/i);
  });

  it("throws on missing flag value or unknown argument", () => {
    expect(() => parseSetAdminArgs(["--email"])).toThrow(/missing value/i);
    expect(() => parseSetAdminArgs(["--uid="])).toThrow(/missing value/i);
    expect(() => parseSetAdminArgs(["--unknown"])).toThrow(/unknown argument/i);
  });
});

describe("setAdminClaim", () => {
  it("grants admin claim by email, preserves existing claims, and updates profile role", async () => {
    const auth: SetAdminAuthAdapter = {
      getUserByEmail: vi.fn().mockResolvedValue({
        uid: "uid-1",
        email: "admin@example.com",
        customClaims: { beta: true },
      }),
      getUser: vi.fn(),
      setCustomUserClaims: vi.fn().mockResolvedValue(undefined),
    };
    const profileStore: SetAdminProfileStoreAdapter = {
      updateRoleIfExists: vi.fn().mockResolvedValue(true),
    };

    const result = await setAdminClaim(
      { email: "admin@example.com", revoke: false },
      { auth, profileStore },
    );

    expect(auth.getUserByEmail).toHaveBeenCalledWith("admin@example.com");
    expect(auth.setCustomUserClaims).toHaveBeenCalledWith("uid-1", {
      beta: true,
      admin: true,
    });
    expect(profileStore.updateRoleIfExists).toHaveBeenCalledWith(
      "uid-1",
      "admin",
    );
    expect(result).toEqual({
      uid: "uid-1",
      email: "admin@example.com",
      admin: true,
      profileUpdated: true,
    });
  });

  it("revokes admin claim by uid when profile document does not exist", async () => {
    const auth: SetAdminAuthAdapter = {
      getUserByEmail: vi.fn(),
      getUser: vi.fn().mockResolvedValue({
        uid: "uid-2",
        email: "former@example.com",
        customClaims: { admin: true },
      }),
      setCustomUserClaims: vi.fn().mockResolvedValue(undefined),
    };
    const profileStore: SetAdminProfileStoreAdapter = {
      updateRoleIfExists: vi.fn().mockResolvedValue(false),
    };

    const result = await setAdminClaim(
      { uid: "uid-2", revoke: true },
      { auth, profileStore },
    );

    expect(auth.getUser).toHaveBeenCalledWith("uid-2");
    expect(auth.setCustomUserClaims).toHaveBeenCalledWith("uid-2", {
      admin: false,
    });
    expect(profileStore.updateRoleIfExists).toHaveBeenCalledWith(
      "uid-2",
      "user",
    );
    expect(result).toEqual({
      uid: "uid-2",
      email: "former@example.com",
      admin: false,
      profileUpdated: false,
    });
    expect(formatSetAdminResult(result)).toContain("Revoked admin claim");
    expect(formatSetAdminResult(result)).toContain(
      "No Firestore profile document found",
    );
  });
});
