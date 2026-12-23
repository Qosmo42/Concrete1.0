import { LogosSwap } from "@/registry/components/logos-swap"

const DEMO_LOGOS = ["Alpha", "Beta", "Gamma", "Delta", "Epsilon", "Zeta"]

export default function LogosSwapDemo() {
  return (
    <LogosSwap
      columnCount={6}
      className="w-full max-w-2xl gap-x-2 gap-y-4 text-foreground [--column-count:2] sm:[--column-count:3]"
    >
      {DEMO_LOGOS.map((name) => (
        <div
          key={name}
          className="flex h-12 items-center justify-center font-mono text-sm font-medium"
        >
          {name}
        </div>
      ))}
    </LogosSwap>
  )
}
