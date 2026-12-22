import Link from "next/link";
import { Navbar } from "@/components/navbar";
import { Card } from "@/components/ui/primitives";

export default function ReportNotFound() {
  return (
    <div className="min-h-screen bg-zinc-50">
      <Navbar />
      <main className="mx-auto max-w-xl px-4 py-20 text-center">
        <Card className="p-8">
          <h1 className="text-xl font-bold text-zinc-950">
            Audit report not found
          </h1>
          <p className="mt-2 text-sm text-zinc-600">
            This report link may have expired or does not exist. Run a fresh
            deterministic audit in under 30 seconds.
          </p>
          <Link
            href="/#optimizer"
            className="mt-6 inline-flex h-10 items-center justify-center rounded-xl bg-emerald-600 px-5 text-sm font-medium text-white hover:bg-emerald-700"
          >
            Run New LLM Cost Audit
          </Link>
        </Card>
      </main>
    </div>
  );
}

