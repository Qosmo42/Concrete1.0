import { LogosCarousel } from "@/registry/components/logos-carousel"

const DEMO_LOGOS = ["Alpha", "Beta", "Gamma", "Delta"]

export default function LogosCarouselDemo() {
  return (
    <LogosCarousel className="w-full py-4 text-foreground">
      {DEMO_LOGOS.map((name) => (
        <div
          key={name}
          className="flex h-12 items-center justify-center font-mono text-sm font-medium"
        >
          {name}
        </div>
      ))}
    </LogosCarousel>
  )
}
