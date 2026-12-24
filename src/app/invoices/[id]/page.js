import InvoiceView from "@/components/invoices/invoice-view";

export const dynamic = "force-dynamic";

export default async function InvoiceDetailsPage({ params, searchParams }) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  return (
    <InvoiceView
      id={id}
      completed={query.completed === "1"}
      refreshFailed={query.refresh === "failed"}
      autoPrint={query.print === "1"}
    />
  );
}
