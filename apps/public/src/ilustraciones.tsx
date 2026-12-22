import { motion, useReducedMotion } from 'motion/react';

// Ilustraciones propias: línea de 1.5px en currentColor y un único relleno papel-3.
const trazo = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.5,
  strokeLinecap: 'square',
  strokeLinejoin: 'miter',
} as const;

// Sobre con el borde cortado y un reloj: el enlace venció.
export function SobreVencido({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 200 140"
      className={className}
      role="img"
      aria-label="Un sobre abierto y un reloj"
    >
      <path d="M24 34h128v84H24z" fill="var(--papel-3)" stroke="currentColor" strokeWidth="1.5" />
      <path d="M24 34l64 46 64-46" {...trazo} />
      <path d="M24 118l46-40M152 118l-46-40" {...trazo} />
      <path d="M12 130h176" {...trazo} strokeDasharray="2 5" />
      <g transform="translate(132 14)">
        <circle
          cx="30"
          cy="30"
          r="26"
          fill="var(--papel)"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        <path d="M30 14v16l11 7" {...trazo} />
        <path d="M30 8v4M30 52v4M4 30h4M52 30h4" {...trazo} />
      </g>
    </svg>
  );
}

// Regla con marcas y una hoja suelta: la página no cargó.
export function ReglaRota({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 200 140"
      className={className}
      role="img"
      aria-label="Una regla cortada y una hoja"
    >
      <path d="M30 20h100v100H30z" fill="var(--papel-3)" stroke="currentColor" strokeWidth="1.5" />
      <path d="M46 46h68M46 62h68M46 78h40" {...trazo} />
      <path d="M20 128h70l8-8h82v-14H20z" {...trazo} />
      <path
        d="M34 128v-8M48 128v-5M62 128v-8M76 128v-5M110 120v-5M126 120v-8M142 120v-5M158 120v-8"
        {...trazo}
      />
      <path d="M92 128l6-8" {...trazo} />
    </svg>
  );
}

// Sello de recibida: se dibuja el filete y se estampa (140ms). Con movimiento reducido, aparece quieto.
export function SelloRecibida({ texto, detalle }: { texto: string; detalle: string }) {
  const quieto = useReducedMotion();
  const corte = 'M3 3h207l19 19v87H3z';
  return (
    <motion.svg
      viewBox="0 0 232 112"
      className="w-full max-w-[17rem] -rotate-3 text-principal-texto"
      role="img"
      aria-label={`${texto}. ${detalle}`}
      initial={quieto ? false : { scale: 1.08, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ duration: quieto ? 0 : 0.14, ease: [0.2, 0, 0, 1] }}
    >
      <path d={corte} fill="var(--color-principal-suave)" />
      <motion.path
        d={corte}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        initial={quieto ? false : { pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: quieto ? 0 : 0.22, ease: [0.2, 0, 0, 1] }}
      />
      <path d="M11 11h191l12 12v78H11z" fill="none" stroke="currentColor" strokeWidth="1" />
      <text
        x="116"
        y="62"
        textAnchor="middle"
        fill="currentColor"
        fontFamily="var(--font-mono)"
        fontWeight="500"
        fontSize="26"
        letterSpacing="3"
      >
        {texto.toUpperCase()}
      </text>
      <path d="M40 74h152" stroke="currentColor" strokeWidth="1" />
      <text
        x="116"
        y="92"
        textAnchor="middle"
        fill="currentColor"
        fontFamily="var(--font-mono)"
        fontSize="11"
        letterSpacing="1.5"
      >
        {detalle.toUpperCase()}
      </text>
    </motion.svg>
  );
}
