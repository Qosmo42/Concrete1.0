import { z } from "zod";

export const likedSongsInput = z.object({ offset: z.number().int().min(0).max(1000000).default(0) });
export const likedSongsImportInput = likedSongsInput.extend({
  ids: z.array(z.string().regex(/^[a-zA-Z0-9]{22}$/)).min(1).max(50),
});