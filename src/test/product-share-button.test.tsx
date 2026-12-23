import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProductShareButton } from "@/mansa/components/dashboard/ProductShareButton";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function setup(isCompanyOwner: boolean, commissionRate: number) {
  const share = vi.fn().mockResolvedValue(undefined);
  const onAffiliateShare = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { share });
  render(<ProductShareButton productName="Cours photo" isCompanyOwner={isCompanyOwner}
    commissionRate={commissionRate} isCreatingLink={false} onAffiliateShare={onAffiliateShare} />);
  fireEvent.click(screen.getByRole("button", { name: "Partager" }));
  return { share, onAffiliateShare };
}

describe("partage d'une offre", () => {
  it("permet au créateur de partager sans créer de lien affilié", async () => {
    const { share, onAffiliateShare } = setup(true, 10);
    fireEvent.click(await screen.findByRole("button", { name: "Partager le lien" }));
    await waitFor(() => expect(share).toHaveBeenCalledWith({ title: "Cours photo", text: "Découvre Cours photo.", url: window.location.href }));
    expect(onAffiliateShare).not.toHaveBeenCalled();
  });

  it("permet le partage ordinaire sans commission", async () => {
    const { share, onAffiliateShare } = setup(false, 0);
    fireEvent.click(await screen.findByRole("button", { name: "Partager le lien" }));
    await waitFor(() => expect(share).toHaveBeenCalledOnce());
    expect(onAffiliateShare).not.toHaveBeenCalled();
  });

  it("conserve le partage affilié pour un membre avec une commission valide", async () => {
    const { share, onAffiliateShare } = setup(false, 10);
    await waitFor(() => expect(onAffiliateShare).toHaveBeenCalledOnce());
    expect(share).not.toHaveBeenCalled();
  });

  it("copie l'adresse lorsque le partage natif est absent", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    render(<ProductShareButton productName="Cours photo" isCompanyOwner={true}
      commissionRate={10} isCreatingLink={false} onAffiliateShare={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Partager" }));
    fireEvent.click(await screen.findByRole("button", { name: "Copier" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(window.location.href));
  });

  it("propose la copie manuelle si le navigateur refuse le partage et le presse-papiers", async () => {
    const denied = new DOMException("Denied", "NotAllowedError");
    vi.stubGlobal("navigator", {
      share: vi.fn().mockRejectedValue(denied),
      clipboard: { writeText: vi.fn().mockRejectedValue(denied) },
    });
    const prompt = vi.spyOn(window, "prompt").mockReturnValue(null);
    render(<ProductShareButton productName="Cours photo" isCompanyOwner={true}
      commissionRate={10} isCreatingLink={false} onAffiliateShare={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Partager" }));
    fireEvent.click(await screen.findByRole("button", { name: "Partager le lien" }));
    await waitFor(() => expect(prompt).toHaveBeenCalledWith("Copiez votre lien :", window.location.href));
    prompt.mockRestore();
  });
});