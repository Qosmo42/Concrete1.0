"use client"

import { useCallback, useState } from "react"
import {
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from "motion/react"

import {
  Dimension,
  DimensionExtensionLine,
  DimensionLine,
} from "@/components/dimension"

const VIEWBOX_WIDTH = 1506

const LOGOTYPE_PATH =
  "M1 1L129 1L129 33L33 33L33 225L129 225L129 257L1 257ZM129 33L161 33L161 225L129 225ZM769 1L897 1L897 33L801 33L801 97L897 97L897 129L801 129L801 225L897 225L897 257L769 257ZM897 33L929 33L929 97L897 97ZM225 65L353 65L353 257L225 257L225 225L321 225L321 161L225 161L225 129L321 129L321 97L225 97ZM385 65L513 65L513 97L417 97L417 257L385 257ZM513 97L545 97L545 257L513 257ZM577 65L609 65L609 161L577 161ZM705 65L737 65L737 225L705 225L705 193L609 193L609 161L705 161ZM993 65L1089 65L1089 97L993 97ZM993 97L993 225L961 225L961 97ZM1089 97L1121 97L1121 225L1089 225ZM1153 65L1313 65L1313 97L1281 97L1281 129L1249 129L1249 97L1153 97ZM1377 65L1505 65L1505 257L1377 257L1377 225L1473 225L1473 161L1377 161L1377 129L1473 129L1473 97L1377 97ZM897 129L929 129L929 225L897 225ZM1249 129L1249 161L1217 161L1217 129ZM225 161L225 225L193 225L193 161ZM1217 161L1217 193L1185 193L1185 161ZM1377 161L1377 225L1345 225L1345 161ZM1185 193L1185 225L1313 225L1313 257L1153 257L1153 193ZM705 225L705 257L609 257L609 225ZM993 225L1089 225L1089 257L993 257Z"

export function SiteFooterInteractiveLogotype() {
  const shouldReduceMotion = useReducedMotion()

  const gradientX1Raw = useMotionValue(0.5)
  const gradientX1 = useSpring(
    useTransform(gradientX1Raw, [0, 1], [0, VIEWBOX_WIDTH]),
    {
      stiffness: 150,
      damping: 25,
    }
  )

  const handleMouseMove = (event: React.MouseEvent<HTMLDivElement>) => {
    if (shouldReduceMotion) return

    const containerRect = event.currentTarget.getBoundingClientRect()
    gradientX1Raw.set(
      (event.clientX - containerRect.left) / containerRect.width
    )
  }

  const handleMouseLeave = () => {
    if (shouldReduceMotion) return
    gradientX1Raw.set(0.5)
  }

  return (
    <>
      <div className="screen-line-top screen-line-bottom after:z-1 after:bg-foreground/15">
        <div
          className="overflow-hidden"
          onMouseMove={handleMouseMove}
          onMouseLeave={handleMouseLeave}
        >
          <div className="flex w-full translate-y-[37.5%] items-center justify-center">
            <svg
              className="container size-full"
              viewBox={`0 0 ${VIEWBOX_WIDTH} 258`}
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-label="DanyBoza"
              role="img"
            >
              <use href="#logotype-glyphs" fill="url(#logotype-hatch)" />
              {/* Clears the hatch under the translucent outline, below the
                  gradient so it still paints solid on hover. */}
              <use href="#logotype-outline" className="stroke-background" />
              <use href="#logotype-glyphs" fill="url(#logotype-gradient)" />
              <use href="#logotype-outline" className="stroke-foreground/10" />
              <defs>
                <path
                  id="logotype-glyphs"
                  fillRule="evenodd"
                  clipRule="evenodd"
                  d={LOGOTYPE_PATH}
                />

                <path
                  id="logotype-outline"
                  d={LOGOTYPE_PATH}
                  strokeWidth="2"
                  strokeLinejoin="miter"
                />

                {/* Offset to the 32-unit glyph grid so the hatch meets every
                    corner the same way. */}
                <pattern
                  id="logotype-hatch"
                  x="1"
                  y="1"
                  width="8"
                  height="8"
                  patternUnits="userSpaceOnUse"
                >
                  <path
                    className="stroke-line"
                    d="M-1 1l2-2M0 8l8-8M7 9l2-2"
                    strokeWidth="1"
                  />
                </pattern>

                <motion.linearGradient
                  id="logotype-gradient"
                  x1={gradientX1}
                  y1="1"
                  x2={VIEWBOX_WIDTH / 2}
                  y2="257"
                  gradientUnits="userSpaceOnUse"
                >
                  <stop
                    offset="0.625"
                    stopColor="var(--foreground)"
                    stopOpacity="0"
                  />
                  <stop offset="1" stopColor="var(--foreground)" />
                </motion.linearGradient>
              </defs>
            </svg>
          </div>
        </div>

        <div
          className="pointer-events-none absolute bottom-0 left-1/2 hidden h-px w-[50%] max-w-full -translate-x-1/2 dark:block"
          style={{
            background:
              "linear-gradient(90deg, rgba(0, 0, 0, 0) 0%, rgba(255, 255, 255, 0) 0%, rgba(228, 228, 231, 0.3) 50%, rgba(0, 0, 0, 0) 100%)",
          }}
          aria-hidden
        />
      </div>

      <LogotypeWidthDimension />
    </>
  )
}

function LogotypeWidthDimension() {
  const [width, setWidth] = useState(VIEWBOX_WIDTH)

  const measureRef = useCallback((node: HTMLDivElement | null) => {
    if (!node) return

    const observer = new ResizeObserver(([entry]) => {
      setWidth(Math.round(entry.borderBoxSize[0].inlineSize))
    })
    observer.observe(node)

    return () => observer.disconnect()
  }, [])

  return (
    <Dimension ref={measureRef} className="relative container mx-auto h-8">
      <DimensionExtensionLine className="top-1 bottom-0 left-0" />
      <DimensionExtensionLine className="top-1 right-0 bottom-0" />

      <DimensionLine className="absolute inset-x-0 bottom-0">
        {width}
      </DimensionLine>
    </Dimension>
  )
}
