/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@openmodmail/ui";
import { errorMessage } from "../components/QueryState";

type Key = readonly unknown[];

export interface ApiMutationOptions<TData, TVars> {
  /** Toast shown on success (string, or built from the result). */
  success?: string | ((data: TData, vars: TVars) => string);
  /** Query keys (prefixes) to invalidate on success. */
  invalidate?: readonly Key[];
  onSuccess?: (data: TData, vars: TVars) => void;
  /** Runs after the error toast. */
  onError?: (error: unknown, vars: TVars) => void;
  /** Set false when the caller renders the error inline instead of a toast. */
  toastError?: boolean;
}

/** useMutation with the dashboard conventions: success toast, error toast, query invalidation. */
export function useApiMutation<TData, TVars = void>(
  fn: (vars: TVars) => Promise<TData>,
  opts: ApiMutationOptions<TData, TVars> = {},
) {
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation<TData, unknown, TVars>({
    mutationFn: fn,
    onSuccess: (data, vars) => {
      for (const key of opts.invalidate ?? []) void qc.invalidateQueries({ queryKey: key });
      if (opts.success)
        toast.success(typeof opts.success === "function" ? opts.success(data, vars) : opts.success);
      opts.onSuccess?.(data, vars);
    },
    onError: (error, vars) => {
      if (opts.toastError !== false) toast.error(errorMessage(error));
      opts.onError?.(error, vars);
    },
  });
}
