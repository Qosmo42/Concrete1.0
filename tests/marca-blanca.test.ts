import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

// Marcas de organizaciones cliente: no pueden estar escritas en el producto. Se arman por partes
// para que este archivo no las contenga. La marca de Tacuara (proveedor y dueña del producto) sí
// puede aparecer: el producto lleva "powered by".
const MARCAS = [['ute', 'dyc']].map((partes) => partes.join(''));
const RAIZ = join(import.meta.dirname, '..');
const IGNORADAS = new Set(['node_modules', '.git', 'docs', 'graft', '.claude', 'dist', 'coverage']);

function listarArchivos(carpeta: string): string[] {
  return readdirSync(carpeta).flatMap((nombre) => {
    if (IGNORADAS.has(nombre) || nombre === 'pnpm-lock.yaml') return [];
    const ruta = join(carpeta, nombre);
    return statSync(ruta).isDirectory() ? listarArchivos(ruta) : [ruta];
  });
}

describe('marcas de organizaciones cliente', () => {
  it('ningún archivo del producto nombra a una organización cliente', () => {
    const hallazgos = listarArchivos(RAIZ)
      .filter((ruta) => !ruta.endsWith('.env'))
      .filter((ruta) => {
        const contenido = readFileSync(ruta, 'utf8').toLowerCase();
        return MARCAS.some((marca) => contenido.includes(marca));
      })
      .map((ruta) => relative(RAIZ, ruta));
    expect(hallazgos).toEqual([]);
  });
});
