// app/components/ui/spinner.tsx
import { Loader2 } from "lucide-react";
import { cn } from "@/app/lib/utils";

export function Spinner({ className }: { className?: string }) {
  return (
    <Loader2
      className={cn("size-6 animate-spin text-brand-500", className)}
    />
  );
}