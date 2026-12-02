import path from "node:path";
import { fileURLToPath } from "node:url";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminAuth, getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/types";

export interface SetAdminCliOptions {
  email?: string;
  uid?: string;
  revoke: boolean;
}

export interface SetAdminResult {
  uid: string;
  email: string | null;
  admin: boolean;
  profileUpdated: boolean;
}

export interface SetAdminAuthAdapter {
  getUserByEmail(email: string): Promise<{
    uid: string;
    email?: string;
    customClaims?: Record<string, unknown>;
  }>;
  getUser(uid: string): Promise<{
    uid: string;
    email?: string;
    customClaims?: Record<string, unknown>;
  }>;
  setCustomUserClaims(
    uid: string,
    customUserClaims: Record<string, unknown>,
  ): Promise<void>;
}

export interface SetAdminProfileStoreAdapter {
  updateRoleIfExists(uid: string, role: "admin" | "user"): Promise<boolean>;
}

export const SET_ADMIN_HELP_TEXT = `Usage: npm run admin:set -- (--email <email> | --uid <uid>) [--revoke]

Options:
  --email <email>  Look up Firebase Auth user by email address
  --uid <uid>      Look up Firebase Auth user by UID
  --revoke         Revoke admin privileges (sets admin claim to false and role to "user")
  -h, --help       Show this help message
`;

export class SetAdminHelpError extends Error {
  constructor() {
    super(SET_ADMIN_HELP_TEXT);
    this.name = "SetAdminHelpError";
  }
}

function readFlagValue(
  argv: readonly string[],
  index: number,
  flagName: string,
): { value: string; nextIndex: number } {
  const token = argv[index] ?? "";
  const eqPrefix = `${flagName}=`;

  if (token.startsWith(eqPrefix)) {
    const value = token.slice(eqPrefix.length).trim();
    if (!value) {
      throw new Error(`Missing value for ${flagName}.`);
    }
    return { value, nextIndex: index };
  }

  const nextToken = argv[index + 1];
  if (!nextToken || nextToken.startsWith("-")) {
    throw new Error(`Missing value for ${flagName}.`);
  }

  const value = nextToken.trim();
  if (!value) {
    throw new Error(`Missing value for ${flagName}.`);
  }

  return { value, nextIndex: index + 1 };
}

export function parseSetAdminArgs(
  argv: readonly string[],
): SetAdminCliOptions {
  let email: string | undefined;
  let uid: string | undefined;
  let revoke = false;

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token || token === "--") {
      continue;
    }

    if (token === "--help" || token === "-h") {
      throw new SetAdminHelpError();
    }

    if (token === "--revoke") {
      revoke = true;
      continue;
    }

    if (token === "--email" || token.startsWith("--email=")) {
      const parsed = readFlagValue(argv, i, "--email");
      email = parsed.value;
      i = parsed.nextIndex;
      continue;
    }

    if (token === "--uid" || token.startsWith("--uid=")) {
      const parsed = readFlagValue(argv, i, "--uid");
      uid = parsed.value;
      i = parsed.nextIndex;
      continue;
    }

    throw new Error(`Unknown argument: "${token}". Run with --help for usage.`);
  }

  if (email && uid) {
    throw new Error("Specify either --email or --uid, not both.");
  }

  if (!email && !uid) {
    throw new Error("Either --email <email> or --uid <uid> is required.");
  }

  return {
    ...(email ? { email } : {}),
    ...(uid ? { uid } : {}),
    revoke,
  };
}

function createFirestoreProfileStore(): SetAdminProfileStoreAdapter {
  const db = getAdminDb();

  return {
    async updateRoleIfExists(uid: string, role: "admin" | "user"): Promise<boolean> {
      const userRef = db.collection(COLLECTIONS.USERS).doc(uid);
      const snapshot = await userRef.get();
      if (!snapshot.exists) {
        return false;
      }
      await userRef.update({
        role,
        updatedAt: FieldValue.serverTimestamp(),
      });
      return true;
    },
  };
}

export async function setAdminClaim(
  options: SetAdminCliOptions,
  deps?: {
    auth?: SetAdminAuthAdapter;
    profileStore?: SetAdminProfileStoreAdapter;
  },
): Promise<SetAdminResult> {
  const auth: SetAdminAuthAdapter = deps?.auth ?? getAdminAuth();
  const profileStore: SetAdminProfileStoreAdapter =
    deps?.profileStore ?? createFirestoreProfileStore();

  const user = options.email
    ? await auth.getUserByEmail(options.email)
    : await auth.getUser(options.uid ?? "");

  const nextAdmin = !options.revoke;
  const nextClaims: Record<string, unknown> = {
    ...(user.customClaims ?? {}),
    admin: nextAdmin,
  };

  await auth.setCustomUserClaims(user.uid, nextClaims);

  const nextRole: "admin" | "user" = nextAdmin ? "admin" : "user";
  const profileUpdated = await profileStore.updateRoleIfExists(
    user.uid,
    nextRole,
  );

  return {
    uid: user.uid,
    email: user.email ?? options.email ?? null,
    admin: nextAdmin,
    profileUpdated,
  };
}

export function formatSetAdminResult(result: SetAdminResult): string {
  const action = result.admin ? "Granted" : "Revoked";
  const identity = result.email ? `${result.email} (${result.uid})` : result.uid;
  const profileStatus = result.profileUpdated
    ? `Updated users/${result.uid}.role to "${result.admin ? "admin" : "user"}".`
    : `No Firestore profile document found at users/${result.uid}; custom claim updated only.`;

  return [
    `${action} admin claim for ${identity}.`,
    profileStatus,
    "Note: The user must sign out and sign back in (or refresh their ID token) for the new claim to take effect.",
  ].join("\n");
}

async function main(): Promise<void> {
  const options = parseSetAdminArgs(process.argv.slice(2));
  const result = await setAdminClaim(options);
  console.log(formatSetAdminResult(result));
}

const isMain =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  main().catch((error: unknown) => {
    if (error instanceof SetAdminHelpError) {
      console.log(error.message);
      process.exit(0);
    }
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[admin:set] Error: ${message}`);
    process.exit(1);
  });
}
