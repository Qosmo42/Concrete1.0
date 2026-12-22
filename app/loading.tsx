// app/loading.tsx
import { Spinner } from "./components/ui/spinner";

export default function Loading() {
  return (
    <div className="min-h-screen grid place-items-center bg-ink-50">
      <Spinner className="size-10 text-zing-600" />
    </div>
  );
}