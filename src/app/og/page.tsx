import { DbMarkIsometric } from "@/features/portfolio/components/db-mark-isometric"

export default function Page() {
  return (
    <div className="max-w-screen overflow-x-clip">
      <div className="mx-auto flex h-screen flex-col justify-center md:max-w-3xl">
        <DbMarkIsometric />
      </div>
    </div>
  )
}
