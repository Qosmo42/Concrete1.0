"use client";

import NextLink from "next/link";
import { createTheme } from "@mui/material/styles";

/**
 * Single source of truth for the design tokens. MUI exposes them as CSS
 * variables, which `src/app/globals.css` maps to Tailwind utilities.
 */
export const theme = createTheme({
  cssVariables: { colorSchemeSelector: "class" },
  colorSchemes: { light: true, dark: true },
  typography: {
    fontFamily: "var(--font-geist-sans), sans-serif",
  },
  components: {
    // Any MUI component with an `href` navigates with next/link.
    MuiButtonBase: { defaultProps: { LinkComponent: NextLink } },
    MuiLink: { defaultProps: { component: NextLink } },
  },
});
