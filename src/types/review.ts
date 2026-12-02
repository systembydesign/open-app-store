import { z } from "zod";
import type { TimestampValue } from "./common";

export interface Review {
  id: string;
  appId: string;
  userId: string;
  userDisplayName: string;
  rating: number;
  body: string;
  createdAt: TimestampValue;
  updatedAt: TimestampValue;
}

export const reviewInputSchema = z.object({
  appId: z.string().trim().min(1).max(128),
  userDisplayName: z.string().trim().min(1).max(80),
  rating: z.number().int().min(1).max(5),
  body: z.string().trim().max(2000).default(""),
});

export type ReviewInput = z.infer<typeof reviewInputSchema>;
