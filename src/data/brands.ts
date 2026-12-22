import type { CategoryId, Symbology } from '../types';

export type BrandPattern = 'stripes' | 'diagonal' | 'dots' | 'rings' | 'grid' | 'waves' | 'blocks' | 'spark';

export interface BrandPreset {
  id: string;
  name: string;
  aliases: string[];
  category: CategoryId;
  /** Примерные фирменные цвета и мотивы; официальные логотипы не используются. */
  color: string;
  accent: string;
  monogram: string;
  defaultSym?: Symbology;
  /** Предварительные цифровые префиксы кода лояльности (если известны). */
  codePrefixes?: string[];
}

const RAW_BRANDS: BrandPreset[] = [
  {
    id: 'pyaterochka',
    name: 'Пятёрочка',
    aliases: ['пятерочка', 'пятёрочка', 'пятерка', 'пятёрка', 'x5', 'икс 5', 'пятачок', 'пятерочка у дома'],
    category: 'food',
    color: '#0B8F45',
    accent: '#E30613',
    monogram: '5',
    defaultSym: 'ean13',
    codePrefixes: ['2000', '2001', '2002', '2003']
  },
  {
    id: 'lenta',
    name: 'Лента',
    aliases: ['лента', 'lenta', 'гипермаркет лента'],
    category: 'food',
    color: '#0055A5',
    accent: '#E31E24',
    monogram: 'Л',
    defaultSym: 'ean13'
  },
  {
    id: 'auchan',
    name: 'Ашан',
    aliases: ['ашан', 'auchan', 'ашан сити'],
    category: 'food',
    color: '#E30613',
    accent: '#009A44',
    monogram: 'А',
    defaultSym: 'ean13'
  },
  {
    id: 'magnit',
    name: 'Магнит',
    aliases: ['магнит', 'magnit', 'магнит у дома'],
    category: 'food',
    color: '#D6001C',
    accent: '#FFC800',
    monogram: 'М',
    defaultSym: 'ean13'
  },
  {
    id: 'perekrestok',
    name: 'Перекрёсток',
    aliases: ['перекресток', 'перекрёсток', 'perekrestok'],
    category: 'food',
    color: '#00843D',
    accent: '#F5A623',
    monogram: 'П',
    defaultSym: 'ean13'
  },
  {
    id: 'vkusvill',
    name: 'ВкусВилл',
    aliases: ['вкусвилл', 'вкус вилл', 'vkusvill', 'вкусвилл'],
    category: 'food',
    color: '#008C45',
    accent: '#F2E205',
    monogram: 'В',
    defaultSym: 'ean13'
  },
  {
    id: 'dixy',
    name: 'Дикси',
    aliases: ['дикси', 'dixy'],
    category: 'food',
    color: '#E30613',
    accent: '#FFD100',
    monogram: 'Д',
    defaultSym: 'ean13'
  },
  {
    id: 'chizhik',
    name: 'Чижик',
    aliases: ['чижик', 'chizhik'],
    category: 'food',
    color: '#E8A200',
    accent: '#E30613',
    monogram: 'Ч',
    defaultSym: 'ean13'
  },
  {
    id: 'verny',
    name: 'Верный',
    aliases: ['верный', 'verny', 'вepный'],
    category: 'food',
    color: '#009A44',
    accent: '#F2C300',
    monogram: 'В',
    defaultSym: 'ean13'
  },
  {
    id: 'samokat',
    name: 'Самокат',
    aliases: ['самокат', 'samokat'],
    category: 'food',
    color: '#FF4F12',
    accent: '#1A1A1A',
    monogram: 'С',
    defaultSym: 'qr'
  },
  {
    id: 'krasnoe-beloe',
    name: 'Красное&Белое',
    aliases: ['красное белое', 'красное и белое', 'красное&белое', 'кб', 'kb', 'krasnoe beloe'],
    category: 'food',
    color: '#1A1A1A',
    accent: '#E30613',
    monogram: 'КБ',
    defaultSym: 'ean13'
  },
  {
    id: 'bristol',
    name: 'Бристоль',
    aliases: ['бристоль', 'bristol'],
    category: 'food',
    color: '#0055A5',
    accent: '#E30613',
    monogram: 'Б',
    defaultSym: 'ean13'
  },
  {
    id: 'ozon',
    name: 'Ozon',
    aliases: ['озон', 'ozon', 'ozon.ru', 'озон банк'],
    category: 'other',
    color: '#005BFF',
    accent: '#F1117E',
    monogram: 'OZ',
    defaultSym: 'qr'
  },
  {
    id: 'wildberries',
    name: 'Wildberries',
    aliases: ['вайлдберриз', 'вайлд берриз', 'wildberries', 'wb', 'вб'],
    category: 'other',
    color: '#CB11AB',
    accent: '#481173',
    monogram: 'WB',
    defaultSym: 'qr'
  },
  {
    id: 'rivegauche',
    name: 'Рив Гош',
    aliases: ['рив гош', 'ривгош', 'rive gauche', 'rivegauche', 'рив-гош'],
    category: 'beauty',
    color: '#16161A',
    accent: '#E02B2B',
    monogram: 'RG'
  },
  {
    id: 'goldapple',
    name: 'Золотое Яблоко',
    aliases: ['золотое яблоко', 'золотое', 'gold apple', 'goldapple', 'золотое яблако'],
    category: 'beauty',
    color: '#1C1C1E',
    accent: '#C9A227',
    monogram: 'ЗЯ'
  },
  {
    id: 'letoile',
    name: 'Л’Этуаль',
    aliases: ['лэтуаль', 'л’этуаль', 'летуаль', 'letoile', "l'etual", 'l’этуаль'],
    category: 'beauty',
    color: '#111111',
    accent: '#C8102E',
    monogram: 'ЛЭ'
  },
  {
    id: 'podruzhka',
    name: 'Подружка',
    aliases: ['подружка', 'podruzhka'],
    category: 'beauty',
    color: '#E6007E',
    accent: '#FFD1E8',
    monogram: 'П'
  },
  {
    id: 'magnitcosmetic',
    name: 'Магнит Косметик',
    aliases: ['магнит косметик', 'магнит косметика', 'магнит-косметик'],
    category: 'beauty',
    color: '#C2185B',
    accent: '#FFD100',
    monogram: 'МК'
  },
  {
    id: 'apteka366',
    name: 'Аптека 36.6',
    aliases: ['аптека 36.6', '36.6', 'аптека 366', 'аптека 36 6'],
    category: 'pharmacy',
    color: '#F58220',
    accent: '#0055A5',
    monogram: '36'
  },
  {
    id: 'rigla',
    name: 'Ригла',
    aliases: ['ригла', 'rigla'],
    category: 'pharmacy',
    color: '#009A44',
    accent: '#0055A5',
    monogram: 'Р'
  },
  {
    id: 'ozerki',
    name: 'Аптека Озерки',
    aliases: ['озерки', 'аптека озерки', 'ozerki'],
    category: 'pharmacy',
    color: '#00A0DF',
    accent: '#0055A5',
    monogram: 'О'
  },
  {
    id: 'mvideo',
    name: 'М.Видео',
    aliases: ['м.видео', 'м видео', 'мвидео', 'mvideo', 'м. видео'],
    category: 'electronics',
    color: '#E30613',
    accent: '#FFD100',
    monogram: 'МВ'
  },
  {
    id: 'dns',
    name: 'DNS',
    aliases: ['днс', 'dns', 'dns-shop', 'днс шоп'],
    category: 'electronics',
    color: '#E30613',
    accent: '#1A1A1A',
    monogram: 'DNS'
  },
  {
    id: 'eldorado',
    name: 'Эльдорадо',
    aliases: ['эльдорадо', 'eldorado'],
    category: 'electronics',
    color: '#E30613',
    accent: '#FFD100',
    monogram: 'Э'
  },
  {
    id: 'sportmaster',
    name: 'Спортмастер',
    aliases: ['спортмастер', 'sportmaster'],
    category: 'clothes',
    color: '#E30613',
    accent: '#0055A5',
    monogram: 'С'
  },
  {
    id: 'gloriajeans',
    name: 'Gloria Jeans',
    aliases: ['глория джинс', 'gloria jeans', 'gloriajeans', 'глория'],
    category: 'clothes',
    color: '#E30613',
    accent: '#1A1A1A',
    monogram: 'GJ'
  },
  {
    id: 'detmir',
    name: 'Детский мир',
    aliases: ['детский мир', 'детмир', 'detmir'],
    category: 'other',
    color: '#0055A5',
    accent: '#FFD100',
    monogram: 'ДМ'
  },
  {
    id: 'fixprice',
    name: 'Fix Price',
    aliases: ['fix price', 'фикс прайс', 'фикспрайс', 'fixprice'],
    category: 'other',
    color: '#00A0DF',
    accent: '#FFDD00',
    monogram: 'FP'
  },
  {
    id: 'chitai-gorod',
    name: 'Читай-город',
    aliases: ['читай город', 'читай-город', 'читайгород', 'chitai gorod'],
    category: 'other',
    color: '#008C45',
    accent: '#F5A623',
    monogram: 'ЧГ'
  }
];

const PATTERNS: BrandPattern[] = ['stripes', 'diagonal', 'dots', 'rings', 'grid', 'waves', 'blocks', 'spark'];

function patternIndex(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return hash % PATTERNS.length;
}

export const BRANDS: BrandPreset[] = RAW_BRANDS;

const BY_ID = new Map(BRANDS.map((b) => [b.id, b]));

export function brandById(id?: string): BrandPreset | undefined {
  return id ? BY_ID.get(id) : undefined;
}

export function brandPattern(brand?: Pick<BrandPreset, 'id'> | string): BrandPattern {
  const id = typeof brand === 'string' ? brand : brand?.id ?? '';
  return PATTERNS[patternIndex(id || 'default')];
}

function norm(s: string): string {
  return s
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[’'`]/g, '')
    .replace(/[^a-zа-я0-9.&]+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokensOf(s: string): string[] {
  return norm(s)
    .replace(/&/g, ' ')
    .split(' ')
    .filter(Boolean);
}

/** Ищет пресет по точному названию или синониму. */
export function findBrandByName(name: string): BrandPreset | undefined {
  const n = norm(name);
  if (!n) return undefined;
  return BRANDS.find((b) => norm(b.name) === n || b.aliases.some((a) => norm(a) === n));
}

/** Подсказки брендов по частичному вводу. */
export function suggestBrands(query: string, limit = 4): BrandPreset[] {
  const q = norm(query);
  if (!q) return [];
  return BRANDS.filter((b) => {
    const names = [b.name, ...b.aliases].map(norm);
    return names.some((n) => n.includes(q) || q.includes(n));
  })
    .filter((b) => norm(b.name) !== q)
    .slice(0, limit);
}

export interface BrandDetectionInput {
  name?: string;
  code?: string;
}

/**
 * Предварительное автоопределение бренда по названию карты и/или коду.
 * Учитывает синонимы (в том числе внутри названия вроде «Пятёрочка у дома»),
 * текст QR-кода со ссылкой/именем бренда и известные цифровые префиксы карт.
 * Официальные логотипы и точные BIN-справочники не используются.
 */
export function detectBrand(input: BrandDetectionInput): BrandPreset | undefined {
  const nameNorm = norm(input.name ?? '');
  const nameTokens = tokensOf(input.name ?? '');
  const codeRaw = (input.code ?? '').trim();
  const codeNorm = norm(codeRaw);
  const codeTokens = tokensOf(codeRaw);
  const digits = codeRaw.replace(/\D+/g, '');

  let best: BrandPreset | undefined;
  let bestScore = 0;
  const consider = (brand: BrandPreset, score: number) => {
    if (score > bestScore) {
      best = brand;
      bestScore = score;
    }
  };

  for (const brand of BRANDS) {
    const names = Array.from(
      new Set([brand.name, brand.id, ...brand.aliases].map(norm).filter((n) => n.length >= 2))
    );

    if (nameNorm) {
      for (const n of names) {
        if (nameNorm === n) consider(brand, 100);
        else if (n.length >= 4 && nameNorm.includes(n)) consider(brand, 70 + Math.min(n.length, 20));
        else if (nameNorm.length >= 4 && n.includes(nameNorm)) consider(brand, 60 + nameNorm.length);
        else if (nameTokens.includes(n) && n.length >= 3) consider(brand, 80 + n.length);
      }
    }

    if (codeRaw) {
      if (digits && brand.codePrefixes?.length) {
        for (const prefix of brand.codePrefixes) {
          if (digits.startsWith(prefix)) consider(brand, 55 + prefix.length);
        }
      }
      if (codeNorm) {
        for (const n of names) {
          if (codeTokens.includes(n) && n.length >= 2) consider(brand, 52 + Math.min(n.length, 16));
          else if (n.length >= 5 && codeNorm.includes(n)) consider(brand, 48 + Math.min(n.length, 16));
        }
      }
    }
  }

  return bestScore > 0 ? best : undefined;
}

/** Фон-узор для визуала карточки бренда (без изображений и внешних ресурсов). */
export function brandPatternBackground(pattern: BrandPattern, accent: string): string {
  const c = accent;
  switch (pattern) {
    case 'stripes':
      return `repeating-linear-gradient(115deg, ${c} 0 10px, transparent 10px 26px)`;
    case 'diagonal':
      return `repeating-linear-gradient(45deg, ${c} 0 3px, transparent 3px 16px)`;
    case 'dots':
      return `radial-gradient(${c} 2px, transparent 2.5px)`;
    case 'rings':
      return `repeating-radial-gradient(circle at 100% 100%, transparent 0 16px, ${c} 16px 19px)`;
    case 'grid':
      return `linear-gradient(${c} 1px, transparent 1px), linear-gradient(90deg, ${c} 1px, transparent 1px)`;
    case 'waves':
      return `repeating-linear-gradient(160deg, transparent 0 12px, ${c} 12px 15px)`;
    case 'blocks':
      return `linear-gradient(135deg, ${c} 25%, transparent 25% 50%, ${c} 50% 75%, transparent 75%)`;
    case 'spark':
    default:
      return `radial-gradient(circle at 82% 18%, ${c} 0 14%, transparent 15%), radial-gradient(circle at 12% 86%, ${c} 0 9%, transparent 10%)`;
  }
}
