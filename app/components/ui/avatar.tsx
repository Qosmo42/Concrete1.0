// app/components/ui/avatar.tsx
import { cn } from "@/app/lib/utils";

interface AvatarProps {
  name?: string | null;
  phone?: string | null;
  size?: "sm" | "md" | "lg";
  className?: string;
}

const sizes = {
  sm: "size-8 text-xs",
  md: "size-10 text-sm",
  lg: "size-14 text-lg",
};

export function Avatar({ name, phone, size = "md", className }: AvatarProps) {
  // حرف اول اسم یا رقم آخر موبایل
  const initial = name?.trim()?.[0] ?? phone?.slice(-2, -1) ?? "؟";

  return (
    <span
      className={cn(
        "inline-grid place-items-center rounded-full bg-brand-100 text-brand-700 font-bold select-none shrink-0",
        sizes[size],
        className
      )}
    >
      {initial}
    </span>
  );
}