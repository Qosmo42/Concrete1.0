import { useMutation, useQueryClient } from "@tanstack/react-query";

import { featureKeys } from "./keys";

export interface CreateFeatureInput {
  name: string;
}

// Replace this placeholder with an oRPC mutation when copying the template.
const createFeature = (input: CreateFeatureInput) =>
  Promise.resolve({ id: "placeholder", ...input });

export function useCreateFeature() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: createFeature,
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: featureKeys.lists(),
      });
      void queryClient.invalidateQueries({
        queryKey: featureKeys.details(),
      });
    },
  });
}
