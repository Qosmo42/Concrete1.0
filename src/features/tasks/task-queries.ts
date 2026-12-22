import { queryOptions } from "@tanstack/react-query";
import { taskSchema } from "./task-schema";

/** Query keys and options, shared by the server prefetch and the client hooks. */
export const taskQueries = {
  list: () =>
    queryOptions({
      queryKey: ["tasks"],
      queryFn: async () => {
        const response = await fetch("/api/tasks");
        if (!response.ok) throw new Error("Failed to fetch tasks");
        return taskSchema.array().parse(await response.json());
      },
    }),
};
