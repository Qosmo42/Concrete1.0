import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import AppShell from "@/components/layout/app-shell";
import { PreferencesProvider } from "@/context/preferences-context";
import { usePreferences } from "@/hooks/use-preferences";
import { formatCurrency, fromMinorUnits, parseMinorUnits } from "@/lib/currency";
import { preferenceStoragePrefix } from "@/config/preferences";
import { readPreference, writePreference } from "@/lib/preference-storage";

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }) => <a href={href} {...props}>{children}</a>,
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

function PreferenceControls() {
  const { language, theme, t, choose } = usePreferences();
  return (
    <div>
      <output>{t.dashboard}</output>
      <button onClick={() => choose("language", "ar")}>Arabic</button>
      <button onClick={() => choose("theme", "dark")}>Dark</button>
      <span>{language}</span>
      <span>{theme}</span>
    </div>
  );
}

describe("application foundation", () => {
  it("switches language and direction and persists preferences", async () => {
    const user = userEvent.setup();
    render(<PreferencesProvider><PreferenceControls /></PreferencesProvider>);

    await user.click(screen.getByRole("button", { name: "Arabic" }));
    await waitFor(() => expect(document.documentElement.dir).toBe("rtl"));
    expect(screen.getByText("لوحة التحكم")).toBeInTheDocument();
    expect(localStorage.getItem(`${preferenceStoragePrefix}language`)).toBe("ar");

    await user.click(screen.getByRole("button", { name: "Dark" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.documentElement).toHaveClass("dark");
    expect(localStorage.getItem(`${preferenceStoragePrefix}theme`)).toBe("dark");
  });

  it("falls back safely when stored preferences are invalid or storage is unavailable", () => {
    localStorage.setItem(`${preferenceStoragePrefix}language`, "fr");
    expect(readPreference("language", "en")).toBe("en");
    expect(writePreference("theme", "sepia")).toBe(false);

    const getItem = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("storage denied");
    });
    expect(readPreference("theme", "system")).toBe("system");
    getItem.mockRestore();
  });

  it("renders active navigation and allows collapsing the sidebar", async () => {
    const user = userEvent.setup();
    render(<PreferencesProvider><AppShell><p>Content</p></AppShell></PreferencesProvider>);

    expect(screen.getByRole("link", { name: "Dashboard" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Products" })).toHaveAttribute("href", "/products");
    await user.click(screen.getByRole("button", { name: "Collapse sidebar" }));
    expect(screen.getByRole("link", { name: "Dashboard" })).toHaveAttribute("title", "Dashboard");
  });

  it("opens and closes the mobile navigation with accessible controls", async () => {
    const user = userEvent.setup();
    render(<PreferencesProvider><AppShell><p>Content</p></AppShell></PreferencesProvider>);

    await user.click(screen.getByRole("button", { name: "Open navigation" }));
    expect(screen.getByRole("dialog", { name: "Main navigation" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Close navigation" }));
    expect(screen.queryByRole("dialog", { name: "Main navigation" })).not.toBeInTheDocument();
  });

  it("formats ILS and safely converts supported minor-unit values", () => {
    expect(parseMinorUnits("12.50")).toBe(1250);
    expect(parseMinorUnits("١٢٫٥٠")).toBe(1250);
    expect(fromMinorUnits(1250)).toBe(12.5);
    expect(formatCurrency(1250)).toContain("12.50");
    expect(formatCurrency(1250, "ar")).toContain("١٢");
    expect(() => fromMinorUnits(-1)).toThrow(RangeError);
  });
});
