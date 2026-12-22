"use client";

import Alert from "@mui/material/Alert";
import Checkbox from "@mui/material/Checkbox";
import FormControlLabel from "@mui/material/FormControlLabel";
import Typography from "@mui/material/Typography";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { useT } from "next-i18next/client";
import { updateTask } from "../task-actions";
import { taskQueries } from "../task-queries";

export function TaskList() {
  const { t } = useT("dashboard");
  const { data: tasks } = useSuspenseQuery(taskQueries.list());
  const { mutate, isError } = useUpdateTask();

  if (tasks.length === 0) {
    return <Typography>{t("tasks.empty")}</Typography>;
  }

  return (
    <>
      {isError && <Alert severity="error">{t("tasks.updateFailed")}</Alert>}
      <ul className="divide-y divide-divider rounded border border-divider">
        {tasks.map((task) => (
          <li key={task.id} className="px-4 py-1">
            <FormControlLabel
              label={task.title}
              className={task.done ? "text-text-secondary line-through" : ""}
              control={
                <Checkbox
                  checked={task.done}
                  onChange={(event) =>
                    mutate({ id: task.id, done: event.target.checked })
                  }
                />
              }
            />
          </li>
        ))}
      </ul>
    </>
  );
}

/** Updates the list immediately and restores it if the server rejects the change. */
function useUpdateTask() {
  const queryClient = useQueryClient();
  const { queryKey } = taskQueries.list();

  return useMutation({
    mutationFn: updateTask,
    onMutate: async ({ id, done }) => {
      await queryClient.cancelQueries({ queryKey });
      const previousTasks = queryClient.getQueryData(queryKey);
      queryClient.setQueryData(queryKey, (tasks) =>
        tasks?.map((task) => (task.id === id ? { ...task, done } : task)),
      );
      return { previousTasks };
    },
    onError: (_error, _input, context) => {
      queryClient.setQueryData(queryKey, context?.previousTasks);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });
}
