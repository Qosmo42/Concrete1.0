import Link from "next/link";

export default function NotFound() {
  return (
    <section className="section">
      <div className="container-x text-center">
        <p className="eyebrow">404</p>
        <h1 className="text-4xl font-extrabold">Page not found</h1>
        <p className="lead mx-auto">The page you are looking for does not exist.</p>
        <Link href="/" className="btn-primary mt-8">
          Back to Home
        </Link>
      </div>
    </section>
  );
}
