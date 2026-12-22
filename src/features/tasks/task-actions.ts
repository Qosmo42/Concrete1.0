"use server";

import { setTaskDone } from "./task-data";
import { updateTaskSchema, type UpdateTaskInput } from "./task-schema";

/** Server Actions are public endpoints: always validate the input. */
export async function updateTask(input: UpdateTaskInput) {
  await setTaskDone(updateTaskSchema.parse(input));
}
