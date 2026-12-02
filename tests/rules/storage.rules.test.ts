import { readFileSync } from "node:fs";
import path from "node:path";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { getBytes, ref, uploadBytes } from "firebase/storage";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";

const PROJECT_ID = "demo-open-app-store";

let testEnv: RulesTestEnvironment;

describe("Storage Security Rules", () => {
  beforeAll(async () => {
    const rules = readFileSync(
      path.resolve(process.cwd(), "storage.rules"),
      "utf8",
    );
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      storage: {
        rules,
        host: "127.0.0.1",
        port: 9199,
      },
    });
  });

  beforeEach(async () => {
    await testEnv.clearStorage();
  });

  afterAll(async () => {
    await testEnv.cleanup();
  });

  it("allows authenticated owner to upload <= 5 MB images and public users to read them", async () => {
    const devStorage = testEnv.authenticatedContext("dev-1").storage();
    const anonStorage = testEnv.unauthenticatedContext().storage();

    const smallPng = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    const fileRef = ref(devStorage, "apps/dev-1/atelier-notes/icon.png");

    await assertSucceeds(
      uploadBytes(fileRef, smallPng, { contentType: "image/png" }),
    );
    await assertSucceeds(
      getBytes(ref(anonStorage, "apps/dev-1/atelier-notes/icon.png")),
    );
  });

  it("denies unauthenticated uploads, non-image MIME types, oversized images, and cross-owner writes", async () => {
    const anonStorage = testEnv.unauthenticatedContext().storage();
    const dev1Storage = testEnv.authenticatedContext("dev-1").storage();
    const dev2Storage = testEnv.authenticatedContext("dev-2").storage();

    const smallBytes = new Uint8Array(64);
    const oversizedBytes = new Uint8Array(5 * 1024 * 1024 + 1);

    // Unauthenticated upload denied
    await assertFails(
      uploadBytes(
        ref(anonStorage, "apps/dev-1/atelier-notes/icon.png"),
        smallBytes,
        { contentType: "image/png" },
      ),
    );

    // Non-image contentType denied
    await assertFails(
      uploadBytes(
        ref(dev1Storage, "apps/dev-1/atelier-notes/payload.html"),
        smallBytes,
        { contentType: "text/html" },
      ),
    );

    // > 5 MB image denied
    await assertFails(
      uploadBytes(
        ref(dev1Storage, "apps/dev-1/atelier-notes/huge.png"),
        oversizedBytes,
        { contentType: "image/png" },
      ),
    );

    // Another user writing to dev-1's folder denied
    await assertFails(
      uploadBytes(
        ref(dev2Storage, "apps/dev-1/atelier-notes/hijack.png"),
        smallBytes,
        { contentType: "image/png" },
      ),
    );
  });
});
