import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { isFirestoreConfigured } from "@/lib/apps/queries";

const RELEVANT_ENV_KEYS = [
  "FIRESTORE_EMULATOR_HOST",
  "FIREBASE_AUTH_EMULATOR_HOST",
  "FIREBASE_STORAGE_EMULATOR_HOST",
  "FIREBASE_CLIENT_EMAIL",
  "FIREBASE_PRIVATE_KEY",
  "FIREBASE_PROJECT_ID",
  "NEXT_PUBLIC_FIREBASE_PROJECT_ID",
  "GOOGLE_APPLICATION_CREDENTIALS",
  "K_SERVICE",
  "CLOUD_RUN_JOB",
] as const;

describe("isFirestoreConfigured", () => {
  const savedEnv: Partial<Record<(typeof RELEVANT_ENV_KEYS)[number], string>> =
    {};

  beforeEach(() => {
    for (const key of RELEVANT_ENV_KEYS) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterEach(() => {
    for (const key of RELEVANT_ENV_KEYS) {
      const previous = savedEnv[key];
      if (previous === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = previous;
      }
    }
  });

  it("returns false when no credentials or runtime env vars are set", () => {
    expect(isFirestoreConfigured()).toBe(false);
  });

  it("returns true on Cloud Run when K_SERVICE and FIREBASE_PROJECT_ID are set", () => {
    process.env.K_SERVICE = "open-app-store";
    process.env.FIREBASE_PROJECT_ID = "open-app-store-prod";
    expect(isFirestoreConfigured()).toBe(true);
  });

  it("returns true on Cloud Run when K_SERVICE and NEXT_PUBLIC_FIREBASE_PROJECT_ID are set", () => {
    process.env.K_SERVICE = "open-app-store";
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = "open-app-store-prod";
    expect(isFirestoreConfigured()).toBe(true);
  });

  it("returns true on Cloud Run Jobs when CLOUD_RUN_JOB and project ID are set", () => {
    process.env.CLOUD_RUN_JOB = "seed-job";
    process.env.FIREBASE_PROJECT_ID = "open-app-store-prod";
    expect(isFirestoreConfigured()).toBe(true);
  });

  it("returns false on Cloud Run when K_SERVICE is set without a project ID", () => {
    process.env.K_SERVICE = "open-app-store";
    expect(isFirestoreConfigured()).toBe(false);
  });

  it("returns true when GOOGLE_APPLICATION_CREDENTIALS is set", () => {
    process.env.GOOGLE_APPLICATION_CREDENTIALS = "/tmp/service-account.json";
    expect(isFirestoreConfigured()).toBe(true);
  });

  it("returns true when an emulator host env var is set", () => {
    process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080";
    expect(isFirestoreConfigured()).toBe(true);
  });

  it("returns true when explicit service account credentials and project ID are set", () => {
    process.env.FIREBASE_CLIENT_EMAIL = "svc@example.iam.gserviceaccount.com";
    process.env.FIREBASE_PRIVATE_KEY = "-----BEGIN PRIVATE KEY-----\\nfake\\n";
    process.env.FIREBASE_PROJECT_ID = "open-app-store-prod";
    expect(isFirestoreConfigured()).toBe(true);
  });
});
