import {
  getDownloadURL,
  getMetadata,
  ref,
  uploadBytes,
  type FirebaseStorage,
} from "firebase/storage";
import { getFirebaseStorage, isFirebaseClientConfigured } from "@/lib/firebase/client";

export const ALLOWED_IMAGE_MIME_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "image/avif",
] as const;

export type AllowedImageMimeType = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];

export const MAX_IMAGE_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

export const IMAGE_FILE_ACCEPT = ALLOWED_IMAGE_MIME_TYPES.join(",");

export function isAllowedImageMimeType(
  mimeType: string,
): mimeType is AllowedImageMimeType {
  return (ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(
    mimeType.toLowerCase(),
  );
}

export function validateImageFile(file: {
  type: string;
  size: number;
  name?: string;
}): { valid: true } | { valid: false; error: string } {
  const mimeType = file.type.toLowerCase();
  if (!isAllowedImageMimeType(mimeType)) {
    return {
      valid: false,
      error:
        "Unsupported image format. Please upload a PNG, JPEG, WebP, GIF, or AVIF image (SVG is not allowed).",
    };
  }

  if (file.size <= 0) {
    return { valid: false, error: "Image file is empty." };
  }

  if (file.size > MAX_IMAGE_UPLOAD_BYTES) {
    return {
      valid: false,
      error: "Image exceeds the 5 MB file size limit.",
    };
  }

  return { valid: true };
}

/** Image names available per app folder; mirrors `isUploadSlot` in storage.rules. */
export const UPLOAD_SLOTS = 50;

export const UPLOAD_LIMIT_MESSAGE =
  "This app has reached its image upload limit. Reuse an uploaded image or paste an image URL instead.";

export function uploadSlotName(index: number): string {
  return `image-${String(index).padStart(2, "0")}`;
}

/**
 * Uploads into an unused name in `folder`. Folders cannot be listed, so names are
 * probed one by one from a random start. Uploaded files are never replaced.
 */
export async function uploadToFreeSlot(
  storage: FirebaseStorage,
  folder: string,
  file: Blob,
  contentType: AllowedImageMimeType,
  start = Math.floor(Math.random() * UPLOAD_SLOTS),
): Promise<string> {
  for (let offset = 0; offset < UPLOAD_SLOTS; offset += 1) {
    const slot = ref(storage, `${folder}/${uploadSlotName((start + offset) % UPLOAD_SLOTS)}`);
    try {
      await getMetadata(slot);
      continue;
    } catch (error) {
      if ((error as { code?: string }).code !== "storage/object-not-found") {
        throw error;
      }
    }
    await uploadBytes(slot, file, {
      contentType,
      cacheControl: "public,max-age=31536000,immutable",
    });
    return getDownloadURL(slot);
  }
  throw new Error(UPLOAD_LIMIT_MESSAGE);
}

export async function uploadAppImageAsset(params: {
  ownerId: string;
  appId: string;
  file: File;
}): Promise<string> {
  if (!isFirebaseClientConfigured()) {
    throw new Error(
      "Firebase Storage is not configured in this environment.",
    );
  }

  const validation = validateImageFile(params.file);
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  const mimeType = params.file.type.toLowerCase() as AllowedImageMimeType;
  const safeAppId = params.appId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 128) || "draft";

  return uploadToFreeSlot(
    getFirebaseStorage(),
    `apps/${params.ownerId}/${safeAppId}`,
    params.file,
    mimeType,
  );
}
