import { z } from "zod";
import type { TimestampValue } from "./common";

export interface FavoriteList {
  id: string;
  ownerId: string;
  name: string;
  appIds: string[];
  createdAt: TimestampValue;
  updatedAt: TimestampValue;
}

export const favoriteListInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  appIds: z
    .array(z.string().trim().min(1).max(128))
    .max(200)
    .default([]),
});

export type FavoriteListInput = z.infer<typeof favoriteListInputSchema>;
