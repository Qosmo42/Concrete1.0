import type {
  BoardSnapshot,
  CreateItemInput,
  CreateProjectInput,
  Item,
  MoveItemInput,
  UpdateItemInput,
  UpdateProjectInput,
} from "@agent-board/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { api, streamUrl } from "@/lib/api";
import { useSetting } from "@/lib/settings";
import { useToast } from "@/components/toast";

export const boardKey = ["board"] as const;
export const eventsKey = (projectId?: string) => ["events", projectId ?? "all"] as const;

export function useBoard() {
  return useQuery({ queryKey: boardKey, queryFn: api.board });
}

export function useEvents(projectId?: string) {
  return useQuery({ queryKey: eventsKey(projectId), queryFn: () => api.events(projectId) });
}

export type LiveStatus = "connecting" | "live" | "offline";

/** Listens to the server's change stream and refreshes data when anyone changes anything. */
export function useLiveUpdates(): LiveStatus {
  const queryClient = useQueryClient();
  const token = useSetting("token");
  const url = useMemo(() => streamUrl(token), [token]);
  const [status, setStatus] = useState<LiveStatus>("connecting");

  useEffect(() => {
    const source = new EventSource(url);
    let pending: number | undefined;
    const refresh = () => {
      window.clearTimeout(pending);
      pending = window.setTimeout(() => {
        void queryClient.invalidateQueries({ queryKey: boardKey });
        void queryClient.invalidateQueries({ queryKey: ["events"] });
      }, 60);
    };
    source.addEventListener("ready", () => {
      setStatus("live");
      refresh();
    });
    source.addEventListener("change", refresh);
    source.addEventListener("error", () =>
      setStatus(source.readyState === EventSource.CLOSED ? "offline" : "connecting"),
    );
    return () => {
      window.clearTimeout(pending);
      source.close();
    };
  }, [queryClient, url]);

  return status;
}

/** All board writes. Status and title edits update the screen instantly, then sync. */
export function useBoardActions() {
  const queryClient = useQueryClient();
  const toast = useToast();

  const settle = () => {
    void queryClient.invalidateQueries({ queryKey: boardKey });
    void queryClient.invalidateQueries({ queryKey: ["events"] });
  };
  const onError = (error: Error) => toast.error(error.message);

  const patchItem = (id: string, patch: Partial<Item>) =>
    queryClient.setQueryData<BoardSnapshot>(boardKey, (board) =>
      board
        ? {
            ...board,
            items: board.items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
          }
        : board,
    );

  const updateItem = useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateItemInput }) =>
      api.updateItem(id, input),
    onMutate: async ({ id, input }) => {
      await queryClient.cancelQueries({ queryKey: boardKey });
      const previous = queryClient.getQueryData<BoardSnapshot>(boardKey);
      const patch: Partial<Item> = {};
      if (input.status !== undefined) patch.status = input.status;
      if (input.title !== undefined) patch.title = input.title;
      if (input.notes !== undefined) patch.notes = input.notes;
      patchItem(id, patch);
      return { previous };
    },
    onError: (error, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(boardKey, context.previous);
      onError(error);
    },
    onSettled: settle,
  });

  const createItem = useMutation({
    mutationFn: (input: CreateItemInput) => api.createItem(input),
    onSuccess: (item) =>
      queryClient.setQueryData<BoardSnapshot>(boardKey, (board) =>
        board ? { ...board, items: [...board.items, item] } : board,
      ),
    onError,
    onSettled: settle,
  });

  const moveItem = useMutation({
    mutationFn: ({ id, input }: { id: string; input: MoveItemInput }) => api.moveItem(id, input),
    onSuccess: (item) => patchItem(item.id, item),
    onError,
    onSettled: settle,
  });

  const deleteItem = useMutation({
    mutationFn: (id: string) => api.deleteItem(id),
    onSuccess: ({ deletedIds }, id) => {
      queryClient.setQueryData<BoardSnapshot>(boardKey, (board) =>
        board
          ? { ...board, items: board.items.filter((item) => !deletedIds.includes(item.id)) }
          : board,
      );
      const item = queryClient
        .getQueryData<BoardSnapshot>(boardKey)
        ?.items.find((i) => i.id === id);
      toast.info(`Deleted${item ? ` ${item.shortId}` : ""}. Undo it from the history.`);
    },
    onError,
    onSettled: settle,
  });

  const createProject = useMutation({
    mutationFn: (input: CreateProjectInput) => api.createProject(input),
    onError,
    onSettled: settle,
  });

  const updateProject = useMutation({
    mutationFn: ({ ref, input }: { ref: string; input: UpdateProjectInput }) =>
      api.updateProject(ref, input),
    onError,
    onSettled: settle,
  });

  const undo = useMutation({
    mutationFn: (eventId: number) => api.undo(eventId),
    onSuccess: (event) => toast.info(event.summary),
    onError,
    onSettled: settle,
  });

  return { updateItem, createItem, moveItem, deleteItem, createProject, updateProject, undo };
}
