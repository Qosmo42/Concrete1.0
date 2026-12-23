import NotFoundState from "@/components/NotFoundState";

export default function NotFound() {
  return (
    <NotFoundState
      title="Vendor Not Found"
      description="This vendor does not exist or is unavailable."
      href="/vendors"
      linkText="Browse Vendors"
    />
  );
}
