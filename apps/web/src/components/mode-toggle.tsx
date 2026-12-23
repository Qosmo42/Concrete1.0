import { Button } from "@oneport-gtm/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@oneport-gtm/ui/components/dropdown-menu";
import { Moon, Sun } from "lucide-react";
import { useCallback } from "react";

import { useTheme } from "@/components/theme-provider";
import { m } from "@/paraglide/messages.js";

export function ModeToggle() {
  const { setTheme } = useTheme();
  const setLightTheme = useCallback(() => {
    setTheme("light");
  }, [setTheme]);
  const setDarkTheme = useCallback(() => {
    setTheme("dark");
  }, [setTheme]);
  const setSystemTheme = useCallback(() => {
    setTheme("system");
  }, [setTheme]);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button size="icon" variant="outline" />}>
        <Sun className="h-[1.2rem] w-[1.2rem] scale-100 rotate-0 transition-all dark:scale-0 dark:-rotate-90" />
        <Moon className="absolute h-[1.2rem] w-[1.2rem] scale-0 rotate-90 transition-all dark:scale-100 dark:rotate-0" />
        <span className="sr-only">{m.theme_toggle_label()}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={setLightTheme}>
          {m.theme_light()}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={setDarkTheme}>
          {m.theme_dark()}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={setSystemTheme}>
          {m.theme_system()}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
