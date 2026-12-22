import { describe, expect, it } from 'vitest';
import {
  autoSymbology,
  eanCheckDigit,
  isValidEan8,
  isValidEan13,
  normalizeCodeValue,
  passBarcodeFormat,
  validateCode
} from '../src/lib/barcode';

describe('EAN контрольная цифра', () => {
  it('считает контрольные цифры для EAN-13', () => {
    expect(eanCheckDigit('590123412345')).toBe('7');
    expect(isValidEan13('5901234123457')).toBe(true);
    expect(isValidEan13('4006381333931')).toBe(true);
    expect(isValidEan13('5901234123458')).toBe(false);
    expect(isValidEan13('590123412345')).toBe(false);
  });

  it('считает контрольные цифры для EAN-8', () => {
    expect(eanCheckDigit('9638507')).toBe('4');
    expect(isValidEan8('96385074')).toBe(true);
    expect(isValidEan8('73513537')).toBe(true);
    expect(isValidEan8('96385075')).toBe(false);
  });

  it('дополняет неполные EAN', () => {
    expect(normalizeCodeValue('ean13', '590123412345')).toBe('5901234123457');
    expect(normalizeCodeValue('ean8', '9638507')).toBe('96385074');
    expect(normalizeCodeValue('code128', ' ab-12 ')).toBe('ab-12');
    expect(normalizeCodeValue('code39', 'abc-12')).toBe('ABC-12');
  });
});

describe('автоопределение формата', () => {
  it('выбирает EAN-13 для валидных 13 цифр', () => {
    expect(autoSymbology('5901234123457')).toBe('ean13');
  });

  it('отправляет 13 цифр с неверной суммой в Code 128', () => {
    expect(autoSymbology('5901234123458')).toBe('code128');
  });

  it('выбирает EAN-8, QR и Code 128', () => {
    expect(autoSymbology('96385074')).toBe('ean8');
    expect(autoSymbology('Карта 12345')).toBe('qr');
    expect(autoSymbology('ABC-12345')).toBe('code128');
    expect(autoSymbology('1234')).toBe('code128');
  });
});

describe('проверка кода', () => {
  it('принимает корректные коды', () => {
    expect(validateCode('ean13', '5901234123457')).toBeNull();
    expect(validateCode('ean13', '590123412345')).toBeNull();
    expect(validateCode('ean8', '96385074')).toBeNull();
    expect(validateCode('code128', 'AB-12345')).toBeNull();
    expect(validateCode('code39', 'abc-12')).toBeNull();
    expect(validateCode('itf', '123456')).toBeNull();
    expect(validateCode('qr', 'https://example.ru/card/1')).toBeNull();
  });

  it('объясняет ошибки по-русски', () => {
    expect(validateCode('ean13', '5901234123458')).toContain('контрольная цифра');
    expect(validateCode('ean13', '12345')).toContain('13 цифр');
    expect(validateCode('ean8', '96385075')).toContain('EAN-8');
    expect(validateCode('code128', 'Карта')).toContain('QR');
    expect(validateCode('code39', 'абв')).toContain('Code 39');
    expect(validateCode('code39', 'abc')).toBeNull();
    expect(validateCode('itf', '12345')).toContain('чётное');
    expect(validateCode('itf', '12')).toContain('не меньше 4');
    expect(validateCode('itf', '12ab')).toContain('только цифры');
    expect(validateCode('qr', 'x'.repeat(2049))).toContain('Слишком длинная');
    expect(validateCode('qr', '')).toContain('Введите код');
  });

  it('подбирает формат для PassKit', () => {
    expect(passBarcodeFormat('qr')).toBe('PKBarcodeFormatQR');
    expect(passBarcodeFormat('ean13')).toBe('PKBarcodeFormatCode128');
    expect(passBarcodeFormat('code39')).toBe('PKBarcodeFormatCode128');
  });
});
