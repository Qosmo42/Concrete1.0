import { connection } from "next/server";
import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import { getQueryClient } from "@/lib/query-client";
import { getTasks } from "../task-data";
import { taskQueries } from "../task-queries";
import { TaskList } from "./task-list";

/** Starts the query on the server, then TanStack Query owns the data in the browser. */
export async function Tasks() {
  // dehydrate() reads the clock, which is not allowed while prerendering.
  await connection();
  const queryClient = getQueryClient();

  // Not awaited: the pending query streams to the client.
  void queryClient
    .query({ ...taskQueries.list(), queryFn: getTasks })
    .catch(() => {});

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <TaskList />
    </HydrationBoundary>
  );
}
