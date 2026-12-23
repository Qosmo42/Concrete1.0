import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AuthProvider } from "../mansa/context/AuthContext";
import { useAuth } from "../mansa/context/AuthContext";
import { CustomersView } from "../mansa/components/dashboard/CustomersView";
import { AssistanceView } from "../mansa/components/dashboard/AssistanceView";
import { getCustomerNote } from "../mansa/utils/customerManagementStorage";
import {
  createPrivateConversation,
  sendPrivateMessage,
} from "../mansa/services/supabasePrivateMessagingService";
import {
  appendLocalSupportMessage,
  registerLocalCompanyMember,
} from "../mansa/utils/localCommunityStore";

vi.mock("../mansa/components/common/UserProfileLink", () => ({
  UserProfileLink: ({ children, className }: { children: any; className?: string }) => (
    <span className={className}>{children}</span>
  ),
}));

vi.mock("../mansa/context/AuthContext", () => ({
  AuthProvider: ({ children }: { children: any }) => children,
  useAuth: vi.fn(),
}));

vi.mock("../mansa/services/supabasePrivateMessagingService", () => ({
  createPrivateConversation: vi.fn().mockResolvedValue({ id: "private-conversation" }),
  sendPrivateMessage: vi.fn().mockResolvedValue(undefined),
}));

beforeEach(() => {
  window.localStorage.clear();
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({ user: null, profile: null } as any);
});

describe("CustomersView local development memberships", () => {
  it("shows a free member registered in the local community store", async () => {
    registerLocalCompanyMember("customers-company-one", {
      memberId: "member-uid-one",
      email: "member@example.test",
      name: "Membre Test",
    });

    render(
      <AuthProvider>
        <CustomersView
          activeCompanyId="customers-company-one"
          activeCompanyName="Entreprise de démonstration"
        />
      </AuthProvider>,
    );

    expect(await screen.findByText("member@example.test")).toBeInTheDocument();
    expect(screen.getByText("Adhésion gratuite")).toBeInTheDocument();
    expect(screen.getAllByText("0 FCFA").length).toBeGreaterThan(0);
  });

  it("shows a member support message in the creator assistance view", async () => {
    appendLocalSupportMessage({
      companyId: "support-company-one",
      memberUid: "member-uid-two",
      memberName: "Membre Test",
      memberEmail: "member@example.test",
      sender: "member",
      text: "Je n’arrive pas à ouvrir mon espace.",
    });
    const company = {
      id: "support-company-one",
      ownerUid: "creator@example.test",
      name: "Entreprise de démonstration",
      description: "Communauté de test",
      acceptedPayments: [],
      primaryCurrency: "XOF",
      createdAt: new Date().toISOString(),
    };

    render(
      <AuthProvider>
        <AssistanceView activeCompany={company} companies={[company]} />
      </AuthProvider>,
    );

    expect(
      (await screen.findAllByText("Je n’arrive pas à ouvrir mon espace.")).length,
    ).toBeGreaterThan(0);
    expect(screen.getAllByText("Membre Test").length).toBeGreaterThan(0);
  });

  it("opens the member profile and updates its metadata", async () => {
    vi.mocked(useAuth).mockReturnValue({
      user: { uid: "creator-uid", email: "creator@example.test" },
      profile: null,
    } as any);
    registerLocalCompanyMember("customers-company-notes", {
      memberId: "member-uid-notes",
      email: "member@example.test",
      name: "Membre Test",
    });

    render(
      <AuthProvider>
        <CustomersView
          activeCompanyId="customers-company-notes"
          activeCompanyName="Entreprise de démonstration"
        />
      </AuthProvider>,
    );

    const memberEmail = await screen.findByText("member@example.test");
    fireEvent.click(memberEmail.closest("tr") as HTMLTableRowElement);
    expect(screen.getByText("Détails")).toBeInTheDocument();
    expect(screen.getByText("Rejoints")).toBeInTheDocument();
    expect(screen.getByText("Parcours client")).toBeInTheDocument();
    expect(screen.getByText("Métadonnées")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Payer" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Modifier" }));
    expect(screen.getAllByRole("heading", { name: "Métadonnées" }).length).toBe(2);
    fireEvent.change(screen.getByDisplayValue("Côte d’Ivoire"), {
      target: { value: "Sénégal" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Enregistrer/ }));
    expect(screen.getByText("Sénégal")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Rejoints" }));
    expect(screen.getByText("Adhésion gratuite")).toBeInTheDocument();
  });
});
