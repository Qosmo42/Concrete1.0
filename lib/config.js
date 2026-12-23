/**
 * Configuração do plugin de placas.
 *
 * O schema é validado pelo Schemastery na subida do plugin. Os
 * valores que o usuário muda pelo painel moram no estado, em
 * `settings`, e são normalizados em `lib/state.js`.
 *
 * @module dsh-placas-preco/config
 */

import z from '@deepseek-ai/schemastery';

export const Config = z.object({
  dataDir: z
    .string()
    .default('')
    .description('Diretório do estado. Vazio usa $DSH_HOME/dsh-placas-preco.'),
  timeoutDirectSegundos: z
    .number()
    .min(1)
    .max(120)
    .default(15)
    .description('Tempo limite de cada leitura direta de página, em segundos.'),
  timeoutBrowserSegundos: z
    .number()
    .min(5)
    .max(300)
    .default(60)
    .description('Tempo limite de cada leitura pelo Chromium, em segundos.'),
  chromiumPath: z
    .string()
    .default('')
    .description('Caminho do binário do Chromium. Vazio procura no cache do Playwright.'),
  usarNavegador: z
    .boolean()
    .default(true)
    .description('Quando a leitura direta falha, tenta abrir a página no Chromium.'),
  concorrencia: z
    .number()
    .min(1)
    .max(8)
    .default(3)
    .description('Leituras diretas simultâneas durante a coleta.'),
});

/**
 * Normaliza a configuração já validada.
 * @param {object|undefined} applied
 */
export function resolveConfig(applied) {
  const raw = applied ?? {};
  const bounded = (value, fallback, min, max) =>
    Number.isFinite(value) ? Math.min(max, Math.max(min, Math.floor(value))) : fallback;
  return {
    dataDir: typeof raw.dataDir === 'string' ? raw.dataDir : '',
    timeoutDirectSegundos: bounded(raw.timeoutDirectSegundos, 15, 1, 120),
    timeoutBrowserSegundos: bounded(raw.timeoutBrowserSegundos, 60, 5, 300),
    chromiumPath: typeof raw.chromiumPath === 'string' ? raw.chromiumPath : '',
    usarNavegador: raw.usarNavegador !== false,
    concorrencia: bounded(raw.concorrencia, 3, 1, 8),
  };
}

export default Config;
