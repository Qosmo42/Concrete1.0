import { createHmac } from 'node:crypto';
import { type SQL, type SQLWrapper, sql } from 'drizzle-orm';

// Cifrado en columna con pgcrypto (Doc 5). Las claves viven en variables de entorno,
// nunca en la base. Para buscar sin descifrar se guarda un hash HMAC por organización.
export function crearCifrador(claveCifrado: string, claveHash: string) {
  if (claveCifrado.length < 16 || claveHash.length < 16) {
    throw new Error('Las claves de cifrado y de hash deben tener al menos 16 caracteres');
  }
  return {
    cifrar(texto: string): SQL<Buffer> {
      return sql<Buffer>`pgp_sym_encrypt(${texto}, ${claveCifrado})`;
    },
    descifrar(columna: SQLWrapper): SQL<string> {
      return sql<string>`pgp_sym_decrypt(${columna}, ${claveCifrado})`;
    },
    hashBuscable(orgId: string, valor: string): string {
      return createHmac('sha256', claveHash).update(`${orgId}:${valor}`).digest('hex');
    },
  };
}

export const soloDigitos = (valor: string) => valor.replace(/\D/g, '');

export function enmascararDni(dni: string): string {
  const digitos = soloDigitos(dni);
  return `${'*'.repeat(Math.max(digitos.length - 3, 0))}${digitos.slice(-3)}`;
}
