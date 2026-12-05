import { readFileSync } from "node:fs";
import path from "node:path";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { deleteObject, getBytes, listAll, ref, uploadBytes, type FirebaseStorage } from "firebase/storage";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  UPLOAD_LIMIT_MESSAGE,
  UPLOAD_SLOTS,
  uploadSlotName,
  uploadToFreeSlot,
} from "@/lib/developer/uploads";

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

    for (const [slot, contentType] of [
      "image/png",
      "image/jpeg",
      "image/webp",
      "image/gif",
      "image/avif",
    ].entries()) {
      const fileRef = ref(devStorage, `apps/dev-1/atelier-notes/${uploadSlotName(slot)}`);
      await assertSucceeds(uploadBytes(fileRef, smallBytes, { contentType }));
    }

    await assertSucceeds(
      getBytes(ref(anonStorage, "apps/dev-1/atelier-notes/image-00")),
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
        ref(anonStorage, "apps/dev-1/atelier-notes/image-10"),
        smallBytes,
        { contentType: "image/png" },
      ),
    );

    // Non-image contentType denied
    await assertFails(
      uploadBytes(
        ref(dev1Storage, "apps/dev-1/atelier-notes/image-11"),
        smallBytes,
        { contentType: "text/html" },
      ),
    );

    // SVG denied to prevent stored XSS in public storage
    await assertFails(
      uploadBytes(
        ref(dev1Storage, "apps/dev-1/atelier-notes/image-12"),
        new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'/>"),
        { contentType: "image/svg+xml" },
      ),
    );

    // > 5 MB image denied
    await assertFails(
      uploadBytes(
        ref(dev1Storage, "apps/dev-1/atelier-notes/image-13"),
        oversizedBytes,
        { contentType: "image/png" },
      ),
    );

    // Another user writing to dev-1's folder denied
    await assertFails(
      uploadBytes(
        ref(dev2Storage, "apps/dev-1/atelier-notes/image-14"),
        smallBytes,
        { contentType: "image/png" },
      ),
    );

    // Owners cannot replace or remove an uploaded asset, even their own
    const ownedRef = ref(dev1Storage, "apps/dev-1/atelier-notes/image-15");
    await assertSucceeds(
      uploadBytes(ownedRef, smallBytes, { contentType: "image/png" }),
    );
    await assertFails(
      uploadBytes(ownedRef, new Uint8Array(32), { contentType: "image/png" }),
    );
    await assertFails(deleteObject(ownedRef));
    await assertFails(
      deleteObject(ref(dev2Storage, "apps/dev-1/atelier-notes/image-15")),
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

  it("limits owners to the fixed upload names and forbids listing folders", async () => {
    const owner = testEnv.authenticatedContext("dev-1").storage();
    const admin = testEnv.authenticatedContext("admin-1", { admin: true }).storage();
    const anon = testEnv.unauthenticatedContext().storage();
    const bytes = new Uint8Array(8);
    const upload = (path: string) => uploadBytes(ref(owner, path), bytes, { contentType: "image/png" });

    await assertSucceeds(upload(`apps/dev-1/my-app/${uploadSlotName(UPLOAD_SLOTS - 1)}`));
    for (const name of [uploadSlotName(UPLOAD_SLOTS), "image-0", "image-00.png", "icon-1-abc123.png", "ximage-01"]) {
      await assertFails(upload(`apps/dev-1/my-app/${name}`));
    }
    await assertFails(upload(`apps/dev-1/${"a".repeat(129)}/image-00`));
    await assertFails(upload("apps/dev-1/bad.folder/image-00"));

    for (const storage of [anon, owner, admin]) {
      await assertFails(listAll(ref(storage, "apps/dev-1/my-app")));
    }
  });

  it("uploads into free names until a folder is full", async () => {
    const storage = testEnv.authenticatedContext("dev-1").storage() as unknown as FirebaseStorage;
    const folder = "apps/dev-1/full-app";
    const file = new Uint8Array(8) as unknown as Blob;
    const urls = new Set<string>();
    for (let i = 0; i < UPLOAD_SLOTS; i += 1) {
      urls.add(await uploadToFreeSlot(storage, folder, file, "image/png", 45));
    }
    expect(urls.size).toBe(UPLOAD_SLOTS);
    await expect(uploadToFreeSlot(storage, folder, file, "image/png")).rejects.toThrow(UPLOAD_LIMIT_MESSAGE);
  }, 60_000);
});
