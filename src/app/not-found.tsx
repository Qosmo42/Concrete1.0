import NotFoundState from "@/components/NotFoundState";

export default function NotFound() {
  return (
    <NotFoundState
      title="Page Not Found"
      description="The requested page does not exist."
      href="/"
      linkText="Back to Home"
    />
  );
}
