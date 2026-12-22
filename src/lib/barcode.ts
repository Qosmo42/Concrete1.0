import type { Symbology } from '../types';

export const SYMBOLOGIES: { id: Symbology; label: string }[] = [
  { id: 'ean13', label: 'EAN-13' },
  { id: 'code128', label: 'Code 128' },
  { id: 'qr', label: 'QR-код' },
  { id: 'code39', label: 'Code 39' },
  { id: 'itf', label: 'ITF' },
  { id: 'ean8', label: 'EAN-8' }
];

export function symbologyLabel(sym: Symbology): string {
  return SYMBOLOGIES.find((s) => s.id === sym)?.label ?? 'Код';
}

/** Контрольная цифра EAN для базы из 12 (EAN-13) или 7 (EAN-8) цифр. */
export function eanCheckDigit(base: string): string {
  let sum = 0;
  for (let i = 0; i < base.length; i++) {
    const digit = Number(base[base.length - 1 - i]);
    sum += digit * (i % 2 === 0 ? 3 : 1);
  }
  return String((10 - (sum % 10)) % 10);
}

export function isValidEan13(value: string): boolean {
  const v = value.trim();
  return /^\d{13}$/.test(v) && v[12] === eanCheckDigit(v.slice(0, 12));
}

export function isValidEan8(value: string): boolean {
  const v = value.trim();
  return /^\d{8}$/.test(v) && v[7] === eanCheckDigit(v.slice(0, 7));
}

/** Дополняет EAN-13/EAN-8 контрольной цифрой, если введено 12/7 цифр. */
export function normalizeCodeValue(sym: Symbology, raw: string): string {
  const value = raw.trim();
  if (sym === 'ean13' && /^\d{12}$/.test(value)) return value + eanCheckDigit(value);
  if (sym === 'ean8' && /^\d{7}$/.test(value)) return value + eanCheckDigit(value);
  if (sym === 'code39') return value.toUpperCase();
  return value;
}

/** Подбирает формат для ручного ввода: 13 цифр → EAN-13 при валидной сумме, иначе Code 128. */
export function autoSymbology(raw: string): Symbology {
  const value = raw.trim();
  if (!value) return 'code128';
  if (/^\d{13}$/.test(value)) return isValidEan13(value) ? 'ean13' : 'code128';
  if (/^\d{8}$/.test(value) && isValidEan8(value)) return 'ean8';
  if (!/^[\x20-\x7e]+$/.test(value)) return 'qr';
  return 'code128';
}

/** Возвращает текст ошибки или null, если код можно отрисовать. */
export function validateCode(sym: Symbology, raw: string): string | null {
  const value = normalizeCodeValue(sym, raw);
  if (!value) return 'Введите код карты';
  switch (sym) {
    case 'ean13': {
      if (!/^\d{13}$/.test(value)) return 'EAN-13 — ровно 13 цифр';
      if (!isValidEan13(value)) {
        return `Неверная контрольная цифра для EAN-13 (ожидается ${eanCheckDigit(value.slice(0, 12))}). Выберите Code 128, если это номер лояльности.`;
      }
      return null;
    }
    case 'ean8': {
      if (!/^\d{8}$/.test(value)) return 'EAN-8 — ровно 8 цифр';
      if (!isValidEan8(value)) return `Неверная контрольная цифра для EAN-8 (ожидается ${eanCheckDigit(value.slice(0, 7))})`;
      return null;
    }
    case 'code128':
      if (!/^[\x20-\x7e]+$/.test(value)) return 'Code 128 поддерживает только латиницу, цифры и знаки. Для кириллицы выберите QR-код';
      return null;
    case 'code39':
      if (!/^[0-9A-Z\-. $/+%]+$/.test(value)) return 'Code 39: только латинские заглавные буквы, цифры и символы - . $ / + %';
      return null;
    case 'itf':
      if (!/^\d+$/.test(value)) return 'ITF — только цифры';
      if (value.length % 2 !== 0) return 'ITF — чётное количество цифр';
      if (value.length < 4) return 'ITF — не меньше 4 цифр';
      return null;
    case 'qr':
      if (value.length > 2048) return 'Слишком длинная строка для QR-кода';
      return null;
  }
}

/** Формат для Apple Wallet .pkpass. */
export function passBarcodeFormat(sym: Symbology): 'PKBarcodeFormatQR' | 'PKBarcodeFormatCode128' {
  return sym === 'qr' ? 'PKBarcodeFormatQR' : 'PKBarcodeFormatCode128';
}
