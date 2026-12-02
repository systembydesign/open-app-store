import { z } from "zod";
import type { TimestampValue } from "./common";

export const USER_ROLES = ["user", "admin"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export interface UserProfile {
  id: string;
  displayName: string;
  photoURL: string | null;
  role: UserRole;
  createdAt: TimestampValue;
  updatedAt: TimestampValue;
}

const httpUrlSchema = z
  .string()
  .trim()
  .url()
  .max(2048)
  .refine(
    (value) => value.startsWith("https://") || value.startsWith("http://"),
    { message: "URL must start with https:// or http://" },
  );

export const userProfileUpdateSchema = z.object({
  displayName: z.string().trim().min(1).max(80),
  photoURL: httpUrlSchema.nullable().default(null),
});

export type UserProfileUpdateInput = z.infer<typeof userProfileUpdateSchema>;
