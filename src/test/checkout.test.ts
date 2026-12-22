import { describe, expect, it } from "vitest";
import { checkoutProduct, validateReceipt } from "@/lib/checkout";

describe("Checkout de teste", () => {
  it("mantém o produto e o preço pedidos", () => {
    expect(checkoutProduct).toEqual({ name: "Verificação Subway Surf", price: 4500, currency: "Kz" });
  });
  it("aceita comprovativos PDF, JPG e PNG até 5 MB", () => {
    for (const type of ["application/pdf", "image/jpeg", "image/png"]) expect(validateReceipt({ type, size: 5 * 1024 * 1024 })).toBeNull();
  });
  it("recusa ficheiros vazios, demasiado grandes ou executáveis", () => {
    expect(validateReceipt({ type: "image/png", size: 0 })).not.toBeNull();
    expect(validateReceipt({ type: "application/pdf", size: 5 * 1024 * 1024 + 1 })).not.toBeNull();
    expect(validateReceipt({ type: "application/javascript", size: 10 })).not.toBeNull();
  });
});