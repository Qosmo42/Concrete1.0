import { Toaster as SonnerToaster } from "sonner";
import { useColorScheme } from "@/hooks/useColorScheme";

export function Toaster() {
  const theme = useColorScheme();
  return (
    <SonnerToaster
      theme={theme}
      position="bottom-right"
      duration={5000}
      closeButton
      toastOptions={{
        style: {
          background: "var(--surface)",
          color: "var(--foreground)",
          border: "1px solid var(--separator)",
          borderRadius: "10px",
          boxShadow: "var(--surface-shadow)",
          fontSize: "13px",
        },
      }}
    />
  );
}
