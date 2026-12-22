import { z } from "zod";

export const taskSchema = z.object({
  id: z.string(),
  title: z.string(),
  done: z.boolean(),
});

export type Task = z.infer<typeof taskSchema>;

export const updateTaskSchema = taskSchema.pick({ id: true, done: true });

export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;
