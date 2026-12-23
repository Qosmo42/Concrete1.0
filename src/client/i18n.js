/**
 * Tradutor ativo do cliente, ligado pelo entry na montagem.
 * A interface é só em português por decisão de escopo do plugin.
 * @module dsh-placas-preco/client/i18n
 */

let translate = (key) => key;

/** Liga o tradutor do host ao módulo. @param {(key: string) => string} fn */
export function setTranslate(fn) {
  translate = fn;
}

/** Traduz a chave no idioma ativo do host. @param {string} key @returns {string} */
export function t(key) {
  return translate(key);
}
