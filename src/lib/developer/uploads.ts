import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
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

const MIME_TO_EXTENSION: Record<AllowedImageMimeType, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
};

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

export function buildStorageFileName(
  kind: "icon" | "screenshot",
  mimeType: AllowedImageMimeType,
): string {
  const ext = MIME_TO_EXTENSION[mimeType];
  const randomSuffix = Math.random().toString(36).slice(2, 8);
  return `${kind}-${Date.now()}-${randomSuffix}.${ext}`;
}

export async function uploadAppImageAsset(params: {
  ownerId: string;
  appId: string;
  file: File;
  kind: "icon" | "screenshot";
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
  const fileName = buildStorageFileName(params.kind, mimeType);
  const safeAppId = params.appId.replace(/[^a-zA-Z0-9_-]/g, "") || "draft";
  const storagePath = `apps/${params.ownerId}/${safeAppId}/${fileName}`;

  const storage = getFirebaseStorage();
  const storageRef = ref(storage, storagePath);

  await uploadBytes(storageRef, params.file, {
    contentType: mimeType,
    cacheControl: "public,max-age=31536000,immutable",
  });

  return getDownloadURL(storageRef);
}
