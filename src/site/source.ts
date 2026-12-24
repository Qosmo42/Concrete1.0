import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The very file this site draws with, so what people copy is what they saw. Read at build time only. */
export const source = readFileSync(join(process.cwd(), 'src/light/rim-light.tsx'), 'utf8');
