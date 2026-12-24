/** Chapter Walk uses the podcast preference without pretending it is a publisher podcast. */
export function usesPodcastSpeed(episode: { stationId: string; publisher?: string | null } | null) {
  return !!episode && (!!episode.publisher || episode.stationId === "chapter" || episode.stationId === "podcasts");
}