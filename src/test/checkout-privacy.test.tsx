import { render, screen, fireEvent } from "@testing-library/react";
import { createElement, type ComponentType } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: object) => ({ options }),
  Link: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
}));

import { Route } from "@/routes/checkout-verificacao-subway";

describe("Checkout de verificação", () => {
  it("mostra entidade, referência e valor um abaixo do outro, com copiar na referência, sem enviar dados", () => {
    const request = vi.spyOn(globalThis, "fetch");
    const storage = vi.spyOn(Storage.prototype, "setItem");
    try {
      render(createElement(Route.options.component as ComponentType));
      fireEvent.change(screen.getByLabelText("Nome completo"), { target: { value: "Cliente de Teste" } });
      fireEvent.change(screen.getByLabelText("Email"), { target: { value: "teste@example.com" } });
      fireEvent.change(screen.getByLabelText("Número de telefone"), { target: { value: "+244900000000" } });
      fireEvent.click(screen.getByRole("button", { name: "CONTINUAR" }));

      expect(screen.getByText("00525")).toBeTruthy();
      expect(screen.getByText("963639653")).toBeTruthy();
      expect(screen.getByText("4.500 Kz")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Copiar referência" })).toBeTruthy();
      expect(request).not.toHaveBeenCalled();
      expect(storage).not.toHaveBeenCalled();
    } finally {
      request.mockRestore();
      storage.mockRestore();
    }
  });
});
