import { readFileSync } from "node:fs";
import path from "node:path";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { deleteObject, getBytes, ref, uploadBytes } from "firebase/storage";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";

const PROJECT_ID = "demo-open-app-store";

let testEnv: RulesTestEnvironment;

describe("Storage Security Rules", () => {
  beforeAll(async () => {
    const rules = readFileSync(
      path.resolve(process.cwd(), "firebase/storage.rules"),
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

  it("allows authenticated owner to upload <= 5 MB raster images and public users to read them", async () => {
    const devStorage = testEnv.authenticatedContext("dev-1").storage();
    const anonStorage = testEnv.unauthenticatedContext().storage();

    const smallBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

    for (const [ext, contentType] of [
      ["png", "image/png"],
      ["jpg", "image/jpeg"],
      ["webp", "image/webp"],
      ["gif", "image/gif"],
      ["avif", "image/avif"],
    ] as const) {
      const fileRef = ref(devStorage, `apps/dev-1/atelier-notes/icon.${ext}`);
      await assertSucceeds(uploadBytes(fileRef, smallBytes, { contentType }));
    }

    await assertSucceeds(
      getBytes(ref(anonStorage, "apps/dev-1/atelier-notes/icon.png")),
    );
  });

  it("denies unauthenticated uploads, SVG/non-raster MIME types, oversized images, and cross-owner writes", async () => {
    const anonStorage = testEnv.unauthenticatedContext().storage();
    const dev1Storage = testEnv.authenticatedContext("dev-1").storage();
    const dev2Storage = testEnv.authenticatedContext("dev-2").storage();
    const adminStorage = testEnv
      .authenticatedContext("admin-1", { admin: true })
      .storage();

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

    // SVG denied to prevent stored XSS in public storage
    await assertFails(
      uploadBytes(
        ref(dev1Storage, "apps/dev-1/atelier-notes/vector.svg"),
        new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'/>"),
        { contentType: "image/svg+xml" },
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

    // Owners cannot replace or remove an uploaded asset, even their own
    const ownedRef = ref(dev1Storage, "apps/dev-1/atelier-notes/fixed.png");
    await assertSucceeds(
      uploadBytes(ownedRef, smallBytes, { contentType: "image/png" }),
    );
    await assertFails(
      uploadBytes(ownedRef, new Uint8Array(32), { contentType: "image/png" }),
    );
    await assertFails(deleteObject(ownedRef));
    await assertFails(
      deleteObject(ref(dev2Storage, "apps/dev-1/atelier-notes/fixed.png")),
    );

    // Admin can upload and delete in a developer's folder
    const adminManagedRef = ref(
      adminStorage,
      "apps/dev-1/atelier-notes/admin-asset.webp",
    );
    await assertSucceeds(
      uploadBytes(adminManagedRef, smallBytes, { contentType: "image/webp" }),
    );
    await assertSucceeds(deleteObject(adminManagedRef));
  });
});
