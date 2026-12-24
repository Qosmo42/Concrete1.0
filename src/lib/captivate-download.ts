import { z } from "zod";

export const downloadLinkInput = z.object({ episodeId: z.string().uuid() });
export function isCaptivateEpisodeUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.host === "episodes.captivate.fm" && !url.username && !url.password && !url.search && !url.hash && /^\/episode\/[0-9a-f-]{36}\.mp3$/i.test(url.pathname) && z.string().uuid().safeParse(url.pathname.slice(9, -4)).success;
  } catch { return false; }
}
export function isCaptivateMediaUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return value.length <= 2048 && url.protocol === "https:" && url.host === "podcasts.captivate.fm" && !url.username && !url.password && !url.search && !url.hash && /^\/media\/[0-9a-f-]{36}\/[a-z0-9_.%()-]+\.mp3$/i.test(url.pathname);
  } catch { return false; }
}