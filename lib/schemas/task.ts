import { z } from 'zod'

export const taskTypes = ['Feature', 'Bug', 'Improvement', 'Marketing', 'Commercial', 'Finance', 'Infrastructure', 'Research', 'Idea', 'Administrative'] as const
export const priorities = ['Urgent', 'High', 'Medium', 'Low'] as const

// The regex is also exported to the JSON Schema sent to the AI; the refinement rejects impossible dates.
const dueDateSchema = z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/, 'Prazo inválido: use YYYY-MM-DD ou null.').refine((value) => {
  const parsed = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}, 'Prazo inválido.').nullable()

export const boardSchema = z.object({
  id: z.string(), name: z.string(), url: z.string().url(),
  lists: z.array(z.object({ id: z.string(), name: z.string() })),
  labels: z.array(z.object({ id: z.string(), name: z.string(), color: z.string().nullable() })),
})
export type Board = z.infer<typeof boardSchema>

export const taskOutputSchema = z.object({
  title: z.string().min(1).max(200),
  description: z.string().max(10000),
  boardName: z.string().max(200),
  listName: z.string().max(200),
  type: z.enum(taskTypes),
  priority: z.enum(priorities),
  labels: z.array(z.string().max(100)).max(20),
  checklist: z.array(z.string().min(1).max(500)).max(30),
  dueDate: dueDateSchema,
})

export const createCardSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().max(10000),
  boardId: z.string().min(1).max(100),
  listId: z.string().min(1).max(100),
  type: z.enum(taskTypes),
  priority: z.enum(priorities),
  labelIds: z.array(z.string().min(1).max(100)).max(20),
  checklist: z.array(z.string().trim().min(1).max(500)).max(30),
  dueDate: dueDateSchema,
}).strict()
export type TaskDraft = z.infer<typeof createCardSchema>

export const interpretSchema = z.object({ text: z.string().trim().min(1).max(5000) }).strict()
