import { Loader2 } from "lucide-react";

export default function Loader() {
  return (
    <div className="flex h-full min-h-40 items-center justify-center">
      <Loader2
        aria-hidden="true"
        className="text-muted-foreground size-5 animate-spin"
      />
    </div>
  );
}
