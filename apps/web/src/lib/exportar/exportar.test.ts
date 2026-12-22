import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { construirLibro, type DatosReporte, definicionPdf } from './index';

const datos: DatosReporte = {
  organizacion: 'Organización de prueba',
  titulo: 'Indicadores',
  filtros: [
    ['Desde', '2026-05-01'],
    ['Hasta', '2026-05-20'],
  ],
  secciones: [
    {
      titulo: 'Consultas por período',
      tabla: {
        titulo: 'Consultas por período',
        columnas: ['Período', 'Creadas', 'Texto'],
        filas: [
          ['2026-05-01', 4, '=SUMA(1;1)'],
          ['2026-05-02', 7, null],
        ],
      },
      imagen: 'data:image/png;base64,iVBORw0KGgo=',
    },
  ],
};

describe('exportadores', () => {
  it('xlsx: hoja Filtros primero, una hoja por sección, números y fechas reales', async () => {
    const buf = await (await construirLibro(datos)).xlsx.writeBuffer();
    const libro = new ExcelJS.Workbook();
    await libro.xlsx.load(buf);
    expect(libro.worksheets.map((h) => h.name)).toEqual(['Filtros', 'Consultas por período']);
    const filtros = libro.getWorksheet('Filtros');
    expect(filtros?.getRow(1).getCell(1).value).toBe('Organización de prueba');
    expect(filtros?.getRow(5).values).toContain('2026-05-01');
    const hoja = libro.getWorksheet('Consultas por período');
    expect(hoja?.getRow(1).font?.bold).toBe(true);
    expect(hoja?.getRow(2).getCell(1).value).toBeInstanceOf(Date);
    expect(hoja?.getRow(2).getCell(2).value).toBe(4);
    // El texto que parece fórmula queda como texto, no como fórmula.
    expect(hoja?.getRow(2).getCell(3).value).toBe('=SUMA(1;1)');
  });

  it('pdf: encabezado de organización, filtros, fecha, imagen y tabla', () => {
    const def = definicionPdf(datos, new Date(2026, 4, 20, 10, 30));
    const texto = JSON.stringify(def.content);
    expect(texto).toContain('Organización de prueba');
    expect(texto).toContain('Generado el');
    expect(texto).toContain('2026-05-20');
    expect(texto).toContain('data:image/png;base64');
    expect(texto).toContain('Creadas');
    expect(def.info.author).toBe('Organización de prueba');
  });
});
