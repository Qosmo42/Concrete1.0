import "server-only";
import { connection } from "next/server";
import type { Task, UpdateTaskInput } from "./task-schema";

/**
 * Demo data kept in memory: shared by every visitor and lost on restart.
 * Replace these functions with your database or API. When there are users,
 * check the session in here, next to the data.
 */
const store = globalThis as typeof globalThis & { demoTasks?: Task[] };

// On globalThis because pages and route handlers can load separate module copies.
store.demoTasks ??= [
  { id: "1", title: "Rename the project", done: true },
  { id: "2", title: "Choose the brand colors", done: false },
  { id: "3", title: "Connect a database", done: false },
];

export async function getTasks(): Promise<Task[]> {
  // Stands in for a real query: without it the demo data would be prerendered.
  await connection();
  return store.demoTasks ?? [];
}

export async function setTaskDone({ id, done }: UpdateTaskInput) {
  store.demoTasks = store.demoTasks?.map((task) =>
    task.id === id ? { ...task, done } : task,
  );
}
