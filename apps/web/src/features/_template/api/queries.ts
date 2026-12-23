import { queryOptions, useQuery } from "@tanstack/react-query";
import type { FeatureListFilters } from "./keys";
import { featureKeys } from "./keys";

export interface FeatureListItem {
  id: string;
  name: string;
}

// Replace this placeholder with an oRPC call when copying the template.
const fetchFeatureList = (filters: FeatureListFilters) => {
  void filters;
  return Promise.resolve<FeatureListItem[]>([]);
};

export const featureListQueryOptions = (filters: FeatureListFilters = {}) =>
  queryOptions({
    queryKey: featureKeys.list(filters),
    queryFn: () => fetchFeatureList(filters),
  });

export function useFeatureList(filters: FeatureListFilters = {}) {
  return useQuery(featureListQueryOptions(filters));
}
