import { getTasks } from "@/features/tasks/task-data";

export async function GET() {
  return Response.json(await getTasks());
}
