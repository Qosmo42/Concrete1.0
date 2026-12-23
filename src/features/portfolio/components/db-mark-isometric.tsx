"use client"

import { useEffect, useId, useRef } from "react"
import type { Transition } from "motion/react"
import {
  motion,
  useInView,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from "motion/react"

import { metalClickSound } from "@/lib/soundcn/metal-click"
import { useSound } from "@/hooks/soundcn/use-sound"

const transition: Transition = {
  type: "spring",
  mass: 0.5,
  damping: 18,
  stiffness: 200,
}

const ISOMETRIC_ANGLE = Math.PI / 6
const ANGLE_RADIUS = 80
// Top-rightmost vertex of B (9x5 grid, Tiny5 pixel-block geometry)
const ANGLE_VERTEX = { x: 390.71, y: 23.5 }
const ANGLE_START = { x: ANGLE_VERTEX.x + ANGLE_RADIUS, y: ANGLE_VERTEX.y }
const ANGLE_END = {
  x: ANGLE_VERTEX.x + ANGLE_RADIUS * Math.cos(ISOMETRIC_ANGLE),
  y: ANGLE_VERTEX.y + ANGLE_RADIUS * Math.sin(ISOMETRIC_ANGLE),
}
const ANGLE_LABEL = {
  x: ANGLE_VERTEX.x + (ANGLE_RADIUS + 18) * Math.cos(ISOMETRIC_ANGLE / 2),
  y: ANGLE_VERTEX.y + (ANGLE_RADIUS + 18) * Math.sin(ISOMETRIC_ANGLE / 2),
}
const ANGLE_ARROW = "M0 0 8-3v6Z"

const TOP_FACES = [
  "M1 203.5L117.91 136L156.88 158.5L78.94 203.5L195.86 271L273.8 226L312.77 248.5L195.86 316Z",
  "M156.88 158.5L195.86 136L312.77 203.5L273.8 226Z",
  "M195.86 91L312.77 23.5L351.74 46L273.8 91L312.77 113.5L390.71 68.5L429.68 91L351.74 136L390.71 158.5L468.65 113.5L507.62 136L390.71 203.5Z",
  "M351.74 46L390.71 23.5L429.68 46L390.71 68.5Z",
  "M429.68 91L468.65 68.5L507.62 91L468.65 113.5Z",
]

const SIDE_WALLS_NORMAL = [
  "M1 203.5L195.86 316L195.86 348L1 235.5Z",
  "M156.88 158.5L273.8 226L273.8 258L156.88 190.5Z",
  "M195.86 91L390.71 203.5L390.71 235.5L195.86 123Z",
  "M351.74 46L390.71 68.5L390.71 100.5L351.74 78Z",
  "M429.68 91L468.65 113.5L468.65 145.5L429.68 123Z",
  "M78.94 203.5L156.88 158.5L156.88 190.5L78.94 235.5Z",
  "M273.8 91L351.74 46L351.74 78L273.8 123Z",
  "M390.71 68.5L429.68 46L429.68 78L390.71 100.5Z",
  "M351.74 136L429.68 91L429.68 123L351.74 168Z",
  "M273.8 226L312.77 203.5L312.77 235.5L273.8 258Z",
  "M468.65 113.5L507.62 91L507.62 123L468.65 145.5Z",
  "M195.86 316L312.77 248.5L312.77 280.5L195.86 348Z",
  "M390.71 203.5L507.62 136L507.62 168L390.71 235.5Z",
]

const SIDE_WALLS_PRESSED = [
  "M1 219.5L195.86 332L195.86 348L1 235.5Z",
  "M156.88 174.5L273.8 242L273.8 258L156.88 190.5Z",
  "M195.86 107L390.71 219.5L390.71 235.5L195.86 123Z",
  "M351.74 62L390.71 84.5L390.71 100.5L351.74 78Z",
  "M429.68 107L468.65 129.5L468.65 145.5L429.68 123Z",
  "M78.94 219.5L156.88 174.5L156.88 190.5L78.94 235.5Z",
  "M273.8 107L351.74 62L351.74 78L273.8 123Z",
  "M390.71 84.5L429.68 62L429.68 78L390.71 100.5Z",
  "M351.74 152L429.68 107L429.68 123L351.74 168Z",
  "M273.8 242L312.77 219.5L312.77 235.5L273.8 258Z",
  "M468.65 129.5L507.62 107L507.62 123L468.65 145.5Z",
  "M195.86 332L312.77 264.5L312.77 280.5L195.86 348Z",
  "M390.71 219.5L507.62 152L507.62 168L390.71 235.5Z",
]

const STROKE_NORMAL =
  "M1 203.5L117.91 136L156.88 158.5L78.94 203.5L195.86 271L273.8 226L312.77 248.5L195.86 316ZM156.88 158.5L195.86 136L312.77 203.5L273.8 226ZM195.86 91L312.77 23.5L351.74 46L273.8 91L312.77 113.5L390.71 68.5L429.68 91L351.74 136L390.71 158.5L468.65 113.5L507.62 136L390.71 203.5ZM351.74 46L390.71 23.5L429.68 46L390.71 68.5ZM429.68 91L468.65 68.5L507.62 91L468.65 113.5ZM1 235.5L195.86 348M1 203.5V235.5M195.86 316V348M156.88 190.5L273.8 258M156.88 158.5V190.5M273.8 226V258M195.86 123L390.71 235.5M195.86 91V123M390.71 203.5V235.5M351.74 78L390.71 100.5M351.74 46V78M390.71 68.5V100.5M429.68 123L468.65 145.5M429.68 91V123M468.65 113.5V145.5M78.94 235.5L156.88 190.5M78.94 203.5V235.5M156.88 158.5V190.5M273.8 123L351.74 78M273.8 91V123M351.74 46V78M390.71 100.5L429.68 78M390.71 68.5V100.5M429.68 46V78M351.74 168L429.68 123M351.74 136V168M429.68 91V123M273.8 258L312.77 235.5M273.8 226V258M312.77 203.5V235.5M468.65 145.5L507.62 123M468.65 113.5V145.5M507.62 91V123M195.86 348L312.77 280.5M195.86 316V348M312.77 248.5V280.5M390.71 235.5L507.62 168M390.71 203.5V235.5M507.62 136V168"

const STROKE_PRESSED =
  "M1 219.5L117.91 152L156.88 174.5L78.94 219.5L195.86 287L273.8 242L312.77 264.5L195.86 332ZM156.88 174.5L195.86 152L312.77 219.5L273.8 242ZM195.86 107L312.77 39.5L351.74 62L273.8 107L312.77 129.5L390.71 84.5L429.68 107L351.74 152L390.71 174.5L468.65 129.5L507.62 152L390.71 219.5ZM351.74 62L390.71 39.5L429.68 62L390.71 84.5ZM429.68 107L468.65 84.5L507.62 107L468.65 129.5ZM1 235.5L195.86 348M1 219.5V235.5M195.86 332V348M156.88 190.5L273.8 258M156.88 174.5V190.5M273.8 242V258M195.86 123L390.71 235.5M195.86 107V123M390.71 219.5V235.5M351.74 78L390.71 100.5M351.74 62V78M390.71 84.5V100.5M429.68 123L468.65 145.5M429.68 107V123M468.65 129.5V145.5M78.94 235.5L156.88 190.5M78.94 219.5V235.5M156.88 174.5V190.5M273.8 123L351.74 78M273.8 107V123M351.74 62V78M390.71 100.5L429.68 78M390.71 84.5V100.5M429.68 62V78M351.74 168L429.68 123M351.74 152V168M429.68 107V123M273.8 258L312.77 235.5M273.8 242V258M312.77 219.5V235.5M468.65 145.5L507.62 123M468.65 129.5V145.5M507.62 107V123M195.86 348L312.77 280.5M195.86 332V348M312.77 264.5V280.5M390.71 235.5L507.62 168M390.71 219.5V235.5M507.62 152V168"

export function DbMarkIsometric() {
  const id = useId()
  const ids = {
    facePattern: `db-face-pattern-${id}`,
    faceFill: `db-face-fill-${id}`,
    stroke: `db-stroke-${id}`,
    radialGradient: `db-radial-gradient-${id}`,
  }

  const ref = useRef<SVGSVGElement>(null)
  const [play] = useSound(metalClickSound)
  const shouldReduceMotion = useReducedMotion()
  const isInView = useInView(ref, { margin: "80px" })

  const mouseX = useMotionValue(0.5)
  const mouseY = useMotionValue(0.5)

  const cx = useSpring(useTransform(mouseX, [0, 1], [0, 548]), {
    stiffness: 300,
    damping: 30,
    mass: 0.1,
  })

  const cy = useSpring(useTransform(mouseY, [0, 1], [0, 349]), {
    stiffness: 300,
    damping: 30,
    mass: 0.1,
  })

  useEffect(() => {
    if (shouldReduceMotion || !isInView) {
      return
    }

    if (window.matchMedia("(hover: none)").matches) {
      return
    }

    const handleMouseMove = (e: MouseEvent) => {
      mouseX.set(e.clientX / window.innerWidth)
      mouseY.set(e.clientY / window.innerHeight)
    }

    window.addEventListener("mousemove", handleMouseMove)

    return () => {
      window.removeEventListener("mousemove", handleMouseMove)
    }
  }, [shouldReduceMotion, isInView, mouseX, mouseY])

  return (
    <motion.svg
      ref={ref}
      className="h-auto w-full touch-manipulation overflow-visible [--pattern:color-mix(in_oklab,var(--foreground)_12%,var(--background))] [--stroke:color-mix(in_oklab,var(--foreground)_16%,var(--background))]"
      viewBox="0 0 548 349"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden
      initial="normal"
      whileTap="pressed"
      onTap={() => play()}
    >
      <defs>
        <pattern
          id={ids.facePattern}
          x="0"
          y="0"
          width="10"
          height="10"
          patternUnits="userSpaceOnUse"
        >
          <path
            d="M-1 1l2 -2M0 10l10 -10M9 11l2 -2"
            stroke="var(--pattern)"
            strokeWidth="1"
          />
        </pattern>

        <motion.g
          id={ids.faceFill}
          variants={{
            normal: { y: 0 },
            pressed: { y: 16 },
          }}
          transition={transition}
        >
          {TOP_FACES.map((d, i) => (
            <path key={i} d={d} />
          ))}
        </motion.g>

        <motion.path
          id={ids.stroke}
          variants={{
            normal: { d: STROKE_NORMAL },
            pressed: { d: STROKE_PRESSED },
          }}
          transition={transition}
        />

        <motion.radialGradient
          id={ids.radialGradient}
          cx={cx}
          cy={cy}
          r="200"
          gradientUnits="userSpaceOnUse"
        >
          <stop
            className="dark:[stop-color:#fff]"
            stopColor="var(--color-zinc-700)"
          />
          <stop
            className="dark:[stop-color:var(--color-zinc-600)]"
            offset="1"
            stopColor="var(--color-zinc-400)"
            stopOpacity="0"
          />
        </motion.radialGradient>
      </defs>

      <g className="stroke-line" strokeWidth="1" strokeDasharray="4 2">
        <path d="M-865.03 703.5L867.03 -296.5" />
        <path d="M-670.17 816L1061.89 -184" />
        <path d="M-865.03 -296.5L867.03 703.5" />
        <path d="M-670.17 -409L1061.89 591" />
      </g>

      <g className="fill-background" fillRule="evenodd" clipRule="evenodd">
        {SIDE_WALLS_NORMAL.map((d, i) => (
          <motion.path
            key={i}
            variants={{
              normal: { d },
              pressed: { d: SIDE_WALLS_PRESSED[i] },
            }}
            transition={transition}
          />
        ))}
      </g>

      <use href={`#${ids.faceFill}`} className="fill-background" />
      <use href={`#${ids.faceFill}`} fill={`url(#${ids.facePattern})`} />

      <use href={`#${ids.stroke}`} stroke="var(--stroke)" />
      <use href={`#${ids.stroke}`} stroke={`url(#${ids.radialGradient})`} />

      <g
        className="pointer-events-none text-dimension max-sm:hidden"
        fill="none"
        stroke="currentColor"
        strokeWidth="1"
        strokeLinejoin="round"
      >
        <path
          d={`M${ANGLE_VERTEX.x} ${ANGLE_VERTEX.y}H${ANGLE_START.x + 12}`}
        />
        <path
          d={`M${ANGLE_START.x} ${ANGLE_START.y}A${ANGLE_RADIUS} ${ANGLE_RADIUS} 0 0 1 ${ANGLE_END.x} ${ANGLE_END.y}`}
        />
        <path
          className="fill-background"
          d={ANGLE_ARROW}
          transform={`translate(${ANGLE_START.x} ${ANGLE_START.y}) rotate(90)`}
        />
        <path
          className="fill-background"
          d={ANGLE_ARROW}
          transform={`translate(${ANGLE_END.x} ${ANGLE_END.y}) rotate(-60)`}
        />
        <text
          className="fill-dimension-foreground font-mono select-none"
          x={ANGLE_LABEL.x}
          y={ANGLE_LABEL.y}
          stroke="none"
          fontSize="12"
          textAnchor="middle"
          dominantBaseline="central"
        >
          30°
        </text>
      </g>
    </motion.svg>
  )
}
