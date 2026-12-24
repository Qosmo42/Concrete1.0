"use client";

import { useContext } from "react";
import { PreferencesContext } from "@/context/preferences-context";

export function usePreferences() {
  const preferences = useContext(PreferencesContext);
  if (!preferences) throw new Error("usePreferences must be used within PreferencesProvider.");
  return preferences;
}
