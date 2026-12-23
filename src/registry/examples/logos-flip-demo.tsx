import { LogosFlip } from "@/registry/components/logos-flip"

const DEMO_LOGOS = ["Alpha", "Beta", "Gamma", "Delta"]

export default function LogosFlipDemo() {
  return (
    <LogosFlip className="w-full text-foreground [--column-count:2] sm:[--column-count:4]">
      {DEMO_LOGOS.map((name) => (
        <div
          key={name}
          className="flex h-12 items-center justify-center font-mono text-sm font-medium"
        >
          {name}
        </div>
      ))}
    </LogosFlip>
  )
}
