import { getT } from "@/i18n/server";
import { getTasks } from "../task-data";

/** Read-only data needs no client state: a Server Component reads it directly. */
export async function OpenTaskCount() {
  const { t } = await getT("dashboard");
  const tasks = await getTasks();

  return t("overview.openTasks", {
    count: tasks.filter((task) => !task.done).length,
  });
}
