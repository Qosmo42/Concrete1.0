"use client"

import { useTheme } from "next-themes"
import { Toaster as Sonner, type ToasterProps } from "sonner"
import {
  CheckCircle,
  Info,
  SpinnerGap,
  Warning,
  XCircle,
} from "@phosphor-icons/react"

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "light" } = useTheme()

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      icons={{
        success: <CheckCircle size={18} weight="fill" aria-hidden="true" className="text-primary-text" />,
        info: <Info size={18} weight="fill" aria-hidden="true" className="text-primary-text" />,
        warning: <Warning size={18} weight="fill" aria-hidden="true" />,
        error: <XCircle size={18} weight="fill" aria-hidden="true" className="text-destructive" />,
        loading: <SpinnerGap size={18} aria-hidden="true" className="animate-spin" />,
      }}
      style={
        {
          "--normal-bg": "var(--card)",
          "--normal-text": "var(--foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "1rem",
        } as React.CSSProperties
      }
      {...props}
    />
  )
}

export { Toaster }
