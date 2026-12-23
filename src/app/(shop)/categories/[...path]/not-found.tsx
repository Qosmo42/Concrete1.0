import NotFoundState from "@/components/NotFoundState";

export default function NotFound() {
  return (
    <NotFoundState
      title="Category Not Found"
      description="The requested category does not exist."
      href="/products"
      linkText="Browse Products"
    />
  );
}
