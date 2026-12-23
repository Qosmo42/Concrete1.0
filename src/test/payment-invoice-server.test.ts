import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  getUser: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
  upsert: vi.fn(),
  insert: vi.fn(),
  fetch: vi.fn(),
}));

vi.mock("@supabase/supabase-js", () => ({ createClient: mocks.createClient }));

import { handlePaymentRequest } from "@/mansa/server/paymentSandbox";

const offer = {
  id: "offer-euro",
  name: "Offre de test",
  status: "active",
  company_id: "community-test",
  creator_id: "creator-test",
  currency: "EUR",
  price_amount: 10,
  billing_cycle: "monthly",
};
const paymentRows = new Map<string, Record<string, any>>();
const requestIdempotencyKey = "00000000-0000-4000-8000-000000000001";

function makeRequest(path: string, body: unknown) {
  return new Request(`https://mansa.test${path}`, {
    method: "POST",
    headers: {
      Authorization: "Bearer test-access-token",
      Origin: "https://mansa.test",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

function createInvoiceBody(grossAmount: number) {
  return {
    offerId: offer.id,
    offerName: offer.name,
    companyId: offer.company_id,
    creatorId: offer.creator_id,
    grossAmount,
    currency: "XAF",
    countryCode: "CG",
    operatorId: "MTN",
    phoneNumber: "+242061234567",
    returnUrl: "https://mansa.test/dashboard",
    idempotencyKey: requestIdempotencyKey,
  };
}

describe("serveur des paiements SASPay", () => {
  const savedEnvironment = new Map<string, string | undefined>();
  const environmentKeys = [
    "SASPAY_API_KEY",
    "SUPABASE_URL",
    "SUPABASE_PUBLISHABLE_KEY",
    "SUPABASE_SERVICE_ROLE_KEY",
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    paymentRows.clear();
    for (const key of environmentKeys) savedEnvironment.set(key, process.env[key]);
    process.env["SASPAY_API_KEY"] = ["sk", "test", "fake-key-for-tests-only"].join("_");
    process.env.SUPABASE_URL = "https://supabase.test";
    process.env.SUPABASE_PUBLISHABLE_KEY = "test-publishable-key";
    process.env["SUPABASE_SERVICE_ROLE_KEY"] = "test-service-key";

    mocks.createClient.mockReturnValue({
      auth: { getUser: mocks.getUser },
      from: mocks.from,
      rpc: mocks.rpc,
    });
    mocks.getUser.mockResolvedValue({
      data: { user: { id: "customer-test", email: "client@example.test" } },
      error: null,
    });
    mocks.from.mockImplementation((table: string) => {
      if (table === "offers") {
        const maybeSingle = vi.fn().mockResolvedValue({ data: offer, error: null });
        const eq = vi.fn().mockReturnValue({ maybeSingle });
        return { select: vi.fn().mockReturnValue({ eq }) };
      }
      if (table === "payments") {
        const select = vi.fn().mockReturnValue({
          eq: vi.fn().mockImplementation((_column: string, key: string) => ({
            maybeSingle: vi.fn().mockResolvedValue({ data: paymentRows.get(key) || null, error: null }),
          })),
        });
        const insert = vi.fn().mockImplementation((values: Record<string, any>) => ({
          select: vi.fn().mockReturnValue({
            single: vi.fn().mockImplementation(async () => {
              mocks.insert(values);
              if (paymentRows.has(values.idempotency_key)) {
                return { data: null, error: { code: "23505" } };
              }
              const row = { id: "payment-attempt-test", ...values };
              paymentRows.set(values.idempotency_key, row);
              return { data: row, error: null };
            }),
          }),
        }));
        const update = vi.fn().mockImplementation((changes: Record<string, any>) => ({
          eq: vi.fn().mockImplementation((_column: string, id: string) => ({
            eq: vi.fn().mockImplementation(async () => {
              for (const [key, row] of paymentRows) {
                if (row.id === id) paymentRows.set(key, { ...row, ...changes });
              }
              return { error: null };
            }),
          })),
        }));
        return { select, insert, update };
      }
      return { upsert: mocks.upsert };
    });
    mocks.upsert.mockResolvedValue({ error: null });
    mocks.rpc.mockImplementation((name: string) =>
      name === "confirm_saspay_membership_payment"
        ? { data: { applied: true, current_period_end: "2027-01-11T00:00:00.000Z" }, error: null }
        : { data: null, error: null },
    );
    vi.stubGlobal("fetch", mocks.fetch);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    for (const key of environmentKeys) {
      const value = savedEnvironment.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it("refuse un montant modifié avant de demander un paiement à SASPay", async () => {
    const response = await handlePaymentRequest(
      makeRequest("/api/payment/invoices", createInvoiceBody(1)),
    );

    expect(response?.status).toBe(400);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("vérifie le paiement auprès de SASPay puis active l’accès à l’offre", async () => {
    mocks.fetch
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            data: {
              id: "saspay-payment-test",
              status: "PENDING",
              checkout_url: "https://checkout.saspay.test/pay",
            },
          }),
          { status: 201 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            data: {
              status: "SUCCESS",
              requested_amount: 6576,
              currency: "XAF",
              net_amount: 6500,
            },
          }),
          { status: 200 },
        ),
      );

    const createdResponse = await handlePaymentRequest(
      makeRequest("/api/payment/invoices", createInvoiceBody(6576)),
    );
    const created = await createdResponse?.json();
    expect(createdResponse?.status).toBe(200);
    expect(created.invoice.checkoutUrl).toBe("https://checkout.saspay.test/pay");
    expect(created.confirmationToken).toEqual(expect.any(String));

    const confirmationResponse = await handlePaymentRequest(
      makeRequest("/api/payment/invoices/saspay-payment-test/confirm", {
        confirmationToken: created.confirmationToken,
      }),
    );
    const confirmation = await confirmationResponse?.json();

    expect(confirmationResponse?.status).toBe(200);
    expect(confirmation.success).toBe(true);
    expect(confirmation.invoice.status).toBe("confirmed");
    expect(mocks.rpc).toHaveBeenCalledWith("confirm_saspay_membership_payment", {
      p_sas_pay_transaction_id: "saspay-payment-test",
      p_provider_amount: 6576,
      p_provider_currency: "XAF",
    });
    expect(mocks.rpc).toHaveBeenCalledWith("join_community", {
      p_community_id: "community-test",
    });
  });

  it("réutilise la même tentative et la même clé SASPay si la création est répétée", async () => {
    mocks.fetch.mockImplementation(async () => new Response(
      JSON.stringify({
        success: true,
        data: {
          id: "saspay-payment-idempotent",
          status: "PENDING",
          checkout_url: "https://checkout.saspay.test/pay",
        },
      }),
      { status: 201 },
    ));

    const firstResponse = await handlePaymentRequest(
      makeRequest("/api/payment/invoices", createInvoiceBody(6576)),
    );
    const first = await firstResponse?.json();
    const retryResponse = await handlePaymentRequest(
      makeRequest("/api/payment/invoices", createInvoiceBody(6576)),
    );
    const retry = await retryResponse?.json();

    expect(firstResponse?.status).toBe(200);
    expect(retryResponse?.status).toBe(200);
    expect(retry.invoice.paymentId).toBe(first.invoice.paymentId);
    expect(mocks.insert).toHaveBeenCalledTimes(1);
    expect(mocks.fetch).toHaveBeenCalledTimes(2);
    expect(mocks.fetch.mock.calls[0][1].headers["Idempotency-Key"]).toBe(requestIdempotencyKey);
    expect(mocks.fetch.mock.calls[1][1].headers["Idempotency-Key"]).toBe(requestIdempotencyKey);
  });
});
