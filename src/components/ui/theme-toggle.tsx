"use client";

import DarkModeIcon from "@mui/icons-material/DarkModeOutlined";
import LightModeIcon from "@mui/icons-material/LightModeOutlined";
import IconButton from "@mui/material/IconButton";
import { useColorScheme } from "@mui/material/styles";
import { useT } from "next-i18next/client";

export function ThemeToggle() {
  const { t } = useT("common");
  const { colorScheme, setMode } = useColorScheme();

  return (
    <IconButton
      color="inherit"
      aria-label={t("toggleTheme")}
      onClick={() => setMode(colorScheme === "dark" ? "light" : "dark")}
    >
      {/* CSS picks the icon, so it is right before React hydrates. */}
      <DarkModeIcon className="dark:hidden" />
      <LightModeIcon className="hidden dark:block" />
    </IconButton>
  );
}
