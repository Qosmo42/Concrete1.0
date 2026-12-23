import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { navigateMock, useAuthMock } = vi.hoisted(() => ({
  navigateMock: vi.fn(),
  useAuthMock: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigateMock,
}));

vi.mock("@/mansa/context/AuthContext", () => ({
  useAuth: () => useAuthMock(),
}));

import LandingPage from "@/mansa/LandingPage";
import { consumeAppNavigationIntent } from "@/mansa/utils/navigationState";

describe("les CTA de l’accueil ouvrent la connexion", () => {
  beforeEach(() => {
    navigateMock.mockReset();
    useAuthMock.mockReset();
    useAuthMock.mockReturnValue({ user: null });
  });

  it("ouvre la page de connexion depuis le bouton principal", () => {
    render(<LandingPage />);

    fireEvent.click(
      within(screen.getByRole("main", { name: "Accueil afhub" })).getByRole("button", {
        name: "Se connecter",
      }),
    );

    expect(navigateMock).toHaveBeenCalledWith({
      to: "/login",
      search: { mode: "login" },
    });
  });

  it("ouvre la connexion depuis le bouton de l’en-tête", () => {
    render(<LandingPage />);

    fireEvent.click(
      within(screen.getByRole("banner")).getByRole("button", { name: "Se connecter" }),
    );

    expect(navigateMock).toHaveBeenCalledWith({
      to: "/login",
      search: { mode: "login" },
    });
  });

  it("ouvre l’espace utilisateur si le compte est déjà connecté", () => {
    useAuthMock.mockReturnValue({ user: { id: "user-1" } });
    render(<LandingPage />);

    fireEvent.click(
      within(screen.getByRole("main", { name: "Accueil afhub" })).getByRole("button", {
        name: "Se connecter",
      }),
    );

    expect(navigateMock).toHaveBeenCalledWith({ to: "/app" });
    expect(consumeAppNavigationIntent()).toBe(true);
  });

  it("ouvre l’inscription depuis le bouton de l’en-tête", () => {
    render(<LandingPage />);

    fireEvent.click(
      within(screen.getByRole("banner")).getByRole("button", {
        name: /S’inscrire.*Créer un compte/,
      }),
    );

    expect(navigateMock).toHaveBeenCalledWith({
      to: "/login",
      search: { mode: "signup" },
    });
  });

  it("ouvre l’espace utilisateur depuis l’inscription si le compte est connecté", () => {
    useAuthMock.mockReturnValue({ user: { id: "user-1" } });
    render(<LandingPage />);

    fireEvent.click(
      within(screen.getByRole("banner")).getByRole("button", {
        name: /S’inscrire.*Créer un compte/,
      }),
    );

    expect(navigateMock).toHaveBeenCalledWith({ to: "/app" });
    expect(consumeAppNavigationIntent()).toBe(true);
  });
});
