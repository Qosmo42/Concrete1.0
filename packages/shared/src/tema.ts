// Tokens de tema. Los colores de cada organización cliente entran por configuración;
// acá solo se derivan el texto accesible y las variantes (hover, suave).

export type ModoTema = 'claro' | 'oscuro';

export type Tema = Record<
  | '--color-principal'
  | '--color-sobre-principal'
  | '--color-principal-hover'
  | '--color-principal-suave'
  | '--color-principal-texto'
  | '--color-acento'
  | '--color-sobre-acento'
  | '--color-acento-suave'
  | '--color-acento-texto'
  | '--papel'
  | '--papel-2'
  | '--papel-3'
  | '--tinta'
  | '--tinta-suave'
  | '--linea',
  string
>;

const HEX = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
export const esHexValido = (valor: string) => HEX.test(valor);

function aRgb(hex: string): [number, number, number] {
  if (!esHexValido(hex)) throw new Error(`Color inválido: ${hex}`);
  const base = hex.slice(1);
  const completo = base.length === 3 ? [...base].map((c) => c + c).join('') : base;
  return [0, 2, 4].map((i) => Number.parseInt(completo.slice(i, i + 2), 16)) as [
    number,
    number,
    number,
  ];
}

function aHex([r, g, b]: [number, number, number]): string {
  return `#${[r, g, b]
    .map((c) =>
      Math.round(Math.min(255, Math.max(0, c)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`.toUpperCase();
}

function luminancia(hex: string): number {
  const [r, g, b] = aRgb(hex).map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function razonDeContraste(a: string, b: string): number {
  const [claro, oscuro] = [luminancia(a), luminancia(b)].sort((x, y) => y - x) as [number, number];
  return (claro + 0.05) / (oscuro + 0.05);
}

const BLANCO = '#FFFFFF';
const OSCURO = '#1C1917';
const NEGRO = '#000000';
const AA = 4.5;

// Blanco si cumple AA; si no, texto oscuro; en el borde estrecho donde ninguno llega, negro.
export function colorTextoSobre(fondo: string): string {
  for (const candidato of [BLANCO, OSCURO, NEGRO]) {
    if (razonDeContraste(candidato, fondo) >= AA) return candidato;
  }
  return NEGRO;
}

function mezclar(hex: string, con: string, cantidad: number): string {
  const a = aRgb(hex);
  const b = aRgb(con);
  return aHex(
    [0, 1, 2].map((i) => (a[i] ?? 0) * (1 - cantidad) + (b[i] ?? 0) * cantidad) as [
      number,
      number,
      number,
    ],
  );
}

// --- OKLCH: el papel y la tinta toman el matiz de la marca con luminosidad fija, así el
// contraste no depende del color elegido por la organización. ---
type Oklch = { l: number; c: number; h: number };

const aLineal = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const aGamma = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

function hexAOklch(hex: string): Oklch {
  const [r, g, b] = aRgb(hex).map((c) => aLineal(c / 255)) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { l: L, c: Math.hypot(a, bb), h: Math.atan2(bb, a) };
}

function oklchAHex({ l: L, c, h }: Oklch): string {
  for (let cc = c; ; cc *= 0.92) {
    const a = cc * Math.cos(h);
    const b = cc * Math.sin(h);
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const rgb = [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ];
    if (rgb.every((v) => v >= -0.0005 && v <= 1.0005) || cc < 0.0005) {
      return aHex(
        rgb.map((v) => aGamma(Math.min(1, Math.max(0, v))) * 255) as [number, number, number],
      );
    }
  }
}

// Oscurece (o aclara) un color hasta que cumpla el contraste pedido sobre un fondo.
function ajustarContraste(
  hex: string,
  fondo: string,
  minimo: number,
  haciaOscuro: boolean,
): string {
  const base = hexAOklch(hex);
  let color = oklchAHex(base);
  for (let i = 0; i < 40 && razonDeContraste(color, fondo) < minimo; i++) {
    base.l = Math.min(1, Math.max(0, base.l + (haciaOscuro ? -0.02 : 0.02)));
    color = oklchAHex(base);
  }
  return color;
}

// Mezcla en el espacio sRGB de dos colores ya válidos (para líneas y fondos suaves).
const mezcla = (a: string, b: string, cantidad: number) => mezclar(a, b, cantidad);

export function construirTema(
  datos: { colorPrincipal: string; colorAcento: string },
  modo: ModoTema = 'claro',
): Tema {
  const principal = aHex(aRgb(datos.colorPrincipal));
  const acento = aHex(aRgb(datos.colorAcento));
  const oscuro = modo === 'oscuro';
  // Matiz de la marca; si la marca casi no tiene color (grises) el papel queda neutro cálido.
  const marca = hexAOklch(principal);
  const croma = marca.c < 0.02 ? 0 : 1;
  // En oscuro el papel lleva más croma: marrón/carbón cálido con el matiz de la marca, no gris.
  const _k = oscuro ? 0.55 : 1;
  // Claro: el papel toma el matiz de la marca. Oscuro: carbón cálido (marrón) con un toque del matiz de marca.
  const CALIDO = 1.0; // ~57°
  const dif = Math.atan2(Math.sin(marca.h - CALIDO), Math.cos(marca.h - CALIDO));
  const _h = croma === 0 ? 1.2 : oscuro ? CALIDO + dif * 0.22 : marca.h;
  // Superficies neutras como la landing: blanco y negro con filetes finos. El color de la
  // organización vive solo en el principal y el acento (ítem activo, botones, avatar).
  const papel = oscuro ? '#0b0b0c' : '#ffffff';
  const papel2 = oscuro ? '#111113' : '#fafafa';
  const papel3 = oscuro ? '#18181b' : '#f4f4f5';
  const tinta = oscuro ? '#fafafa' : '#0b0b0c';
  const tintaSuave = ajustarContraste(oscuro ? '#a1a1aa' : '#5e5e66', papel3, 4.8, !oscuro);
  const textoMarca = (color: string) => ajustarContraste(color, papel3, 4.8, !oscuro);
  return {
    '--color-principal': principal,
    '--color-sobre-principal': colorTextoSobre(principal),
    '--color-principal-hover': mezcla(principal, oscuro ? BLANCO : NEGRO, 0.15),
    '--color-principal-suave': mezcla(principal, papel, oscuro ? 0.78 : 0.88),
    '--color-principal-texto': textoMarca(principal),
    '--color-acento': acento,
    '--color-sobre-acento': colorTextoSobre(acento),
    '--color-acento-suave': mezcla(acento, papel, oscuro ? 0.78 : 0.88),
    '--color-acento-texto': textoMarca(acento),
    '--papel': papel,
    '--papel-2': papel2,
    '--papel-3': papel3,
    '--tinta': tinta,
    '--tinta-suave': tintaSuave,
    // Filetes neutros de 1px, como los de la landing.
    '--linea': oscuro ? '#2f2f34' : '#d4d4d8',
  };
}

// Tema por defecto: neutro, grises y un azul sobrio.
export const TEMA_NEUTRO = construirTema({ colorPrincipal: '#334155', colorAcento: '#0369A1' });
