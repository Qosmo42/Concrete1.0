import { z } from 'astro/zod';

/** The header (frontmatter) every project's index.mdx must have. A bad header fails the build. */
export const projectSchema = z.object({
  title: z.string().min(1),
  summary: z.string().min(1),
  date: z.coerce.date(),
  types: z.array(z.enum(['ml', 'game', 'writeup'])).min(1),
  problem: z.string().min(1),
  stack: z.string().min(1),
  result: z.string().min(1),
  repo: z.string().url().optional(),
  tags: z.array(z.string()).default([]),
  demo: z.string().optional(),
  draft: z.boolean().default(false),
});

export type ProjectData = z.infer<typeof projectSchema>;
