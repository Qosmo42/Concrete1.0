import { queryOptions } from "@tanstack/react-query";
import { getRadioPreparation } from "./radio-preparation.functions";
export const preparationOptions = () =>
  queryOptions({
    queryKey: ["radio-preparation"],
    queryFn: () => getRadioPreparation(),
    staleTime: 15000,
  });
