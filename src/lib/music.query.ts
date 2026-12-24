import { queryOptions } from "@tanstack/react-query";
import { getMusic } from "./music.functions";
export function musicOptions(
  input: { q?: string; page?: number; filter?: string; mix?: string } = {},
) {
  const data = {
    q: input.q ?? "",
    page: input.page ?? 1,
    filter: input.filter ?? "all",
    ...(input.mix ? { mix: input.mix } : {}),
  };
  return queryOptions({
    queryKey: ["music", data],
    queryFn: () => getMusic({ data }),
    staleTime: 15000,
  });
}
