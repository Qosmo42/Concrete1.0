// app/components/ui/password-input.tsx
"use client";

import * as React from "react";
import { Eye, EyeOff, Lock } from "lucide-react";
import { Input, type InputProps } from "./input";

export function PasswordInput({
  icon = <Lock className="size-4" />,
  dir = "ltr",
  ...props
}: Omit<InputProps, "type" | "icon" | "iconPosition">) {
  const [visible, setVisible] = React.useState(false);

  return (
    <div className="relative">
      <Input
        type={visible ? "text" : "password"}
        icon={icon}
        iconPosition="start"
        dir={dir}
        className="pl-11" // جا برای دکمه چشم
        {...props}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-400 hover:text-ink-600 transition-colors"
        tabIndex={-1}
        aria-label={visible ? "مخفی کردن رمز" : "نمایش رمز"}
      >
        {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}