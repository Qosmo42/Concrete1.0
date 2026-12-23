import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import { SITE } from './src/site.config.ts';
import pruneUnreferenced from './src/integrations/prune-unreferenced.ts';

export default defineConfig({
  site: SITE.url.startsWith('http') ? SITE.url : undefined,
  output: 'static',
  integrations: [mdx(), pruneUnreferenced()],
  trailingSlash: 'ignore',
});
