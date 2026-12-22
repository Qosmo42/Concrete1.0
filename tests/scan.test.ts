import { describe, expect, it } from 'vitest';
import { eanCheckDigit } from '../src/lib/barcode';
import { normalizeScanFormat, outcomeFromReadResult, scanRegions } from '../src/lib/scan';

describe('разбор результата сканирования', () => {
  it('нормализует названия форматов zxing-wasm и BarcodeDetector', () => {
    expect(normalizeScanFormat('EAN-13')).toBe('ean13');
    expect(normalizeScanFormat('ean_13')).toBe('ean13');
    expect(normalizeScanFormat('UPC-A')).toBe('upca');
    expect(normalizeScanFormat('QRCode')).toBe('qrcode');
    expect(normalizeScanFormat('QR_Code')).toBe('qrcode');
    expect(normalizeScanFormat('Code 128')).toBe('code128');
    expect(normalizeScanFormat('ITF-14')).toBe('itf14');
  });

  it('принимает EAN-13, EAN-8, Code 128, Code 39, ITF и QR', () => {
    const base13 = '460000000001';
    const ean13 = base13 + eanCheckDigit(base13);
    expect(outcomeFromReadResult({ format: 'EAN-13', text: ean13 })).toEqual({
      status: 'ok',
      result: { value: ean13, sym: 'ean13', format: 'ean13' }
    });
    expect(
      outcomeFromReadResult({ format: 'EAN13', text: ` ${ean13.slice(0, 4)} ${ean13.slice(4)} ` })
    ).toEqual({
      status: 'ok',
      result: { value: ean13, sym: 'ean13', format: 'ean13' }
    });

    const base8 = '4600001';
    const ean8 = base8 + eanCheckDigit(base8);
    expect(outcomeFromReadResult({ format: 'EAN-8', text: ean8 })).toEqual({
      status: 'ok',
      result: { value: ean8, sym: 'ean8', format: 'ean8' }
    });

    expect(outcomeFromReadResult({ format: 'Code128', text: 'ABC-123' })).toEqual({
      status: 'ok',
      result: { value: 'ABC-123', sym: 'code128', format: 'code128' }
    });
    expect(outcomeFromReadResult({ format: 'Code 39', text: 'ABC-123' })).toEqual({
      status: 'ok',
      result: { value: 'ABC-123', sym: 'code39', format: 'code39' }
    });
    expect(outcomeFromReadResult({ format: 'ITF', text: '123456' })).toEqual({
      status: 'ok',
      result: { value: '123456', sym: 'itf', format: 'itf' }
    });
    expect(outcomeFromReadResult({ format: 'QRCode', text: '  KARTOCHKI-DEMO  ' })).toEqual({
      status: 'ok',
      result: { value: 'KARTOCHKI-DEMO', sym: 'qr', format: 'qrcode' }
    });
  });

  it('превращает 12-значный UPC-A в EAN-13 с ведущим нулём', () => {
    const base11 = '03600029145';
    const upc = base11 + eanCheckDigit(base11);
    const outcome = outcomeFromReadResult({ format: 'UPC-A', text: upc });
    expect(outcome).toEqual({
      status: 'ok',
      result: { value: `0${upc}`, sym: 'ean13', format: 'upca' }
    });
    expect(eanCheckDigit(`0${upc}`.slice(0, 12))).toBe(`0${upc}`[12]);
  });

  it('отклоняет пустой текст и неподдерживаемые форматы', () => {
    expect(outcomeFromReadResult({ format: 'QRCode', text: '   ' })).toEqual({ status: 'none' });
    expect(outcomeFromReadResult({ format: 'DataMatrix', text: 'ABC' })).toEqual({
      status: 'unsupported',
      format: 'Data Matrix',
      value: 'ABC'
    });
    expect(outcomeFromReadResult({ format: 'PDF417', text: '123' })).toEqual({
      status: 'unsupported',
      format: 'PDF417',
      value: '123'
    });
  });

  it('при ошибке контрольной цифры EAN пробует Code 128, а нечисловой код отклоняет', () => {
    expect(outcomeFromReadResult({ format: 'EAN-13', text: '4600000000019' })).toEqual({
      status: 'ok',
      result: { value: '4600000000019', sym: 'code128', format: 'ean13' }
    });
    expect(outcomeFromReadResult({ format: 'Code128', text: 'Привет' })).toEqual({
      status: 'unsupported',
      format: 'Code 128',
      value: 'Привет'
    });
  });
});

describe('полосы для скриншотов', () => {
  it('высокий скриншот делится на перекрывающиеся полосы с увеличением', () => {
    const regions = scanRegions(1080, 2400);
    expect(regions.length).toBeGreaterThan(1);
    for (const region of regions) {
      expect(region.width).toBe(1080);
      expect(region.height).toBe(810);
      expect(region.scale).toBeGreaterThan(1);
      expect(region.x).toBe(0);
      expect(region.y).toBeGreaterThanOrEqual(0);
      expect(region.y + region.height).toBeLessThanOrEqual(2400);
    }
    expect(regions[0].y).toBe(0);
    expect(regions[regions.length - 1].y + regions[regions.length - 1].height).toBe(2400);
    expect(regions[1].y).toBeLessThan(regions[0].height);
  });

  it('невысокое изображение сканируется центральной областью', () => {
    const regions = scanRegions(1200, 200);
    expect(regions).toHaveLength(1);
    expect(regions[0].width).toBeLessThan(1200);
    expect(regions[0].height).toBeLessThan(200);
    expect(regions[0].scale).toBeGreaterThanOrEqual(1);
    expect(regions[0].scale).toBeLessThanOrEqual(2);
    expect(scanRegions(10, 10)).toEqual([]);
  });

  it('широкий скриншот не теряет полосы', () => {
    const regions = scanRegions(3000, 3200);
    expect(regions.length).toBeGreaterThan(1);
    expect(regions.every((r) => r.width === 3000 && r.scale === 1)).toBe(true);
  });
});
