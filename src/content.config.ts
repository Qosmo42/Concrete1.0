import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { projectSchema } from './lib/schema.ts';

// Every folder in src/content/projects/ with an index.md(x) is a project.
// The folder name is the project's id and URL.
const projects = defineCollection({
  loader: glob({
    pattern: '*/index.{md,mdx}',
    base: './src/content/projects',
    generateId: ({ entry }) => entry.split('/')[0],
  }),
  schema: projectSchema,
});

export const collections = { projects };
