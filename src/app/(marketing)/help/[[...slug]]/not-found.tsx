import NotFoundState from "@/components/NotFoundState";

export default function NotFound() {
  return (
    <NotFoundState
      title="Article Not Found"
      description="The requested help article does not exist."
      href="/help"
      linkText="Help Centre"
    />
  );
}
