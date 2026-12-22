import Link from "next/link";

export default function NotFound() {
  return (
    <main className="section status-page">
      <p className="eyebrow">404</p>
      <h1>Page not found</h1>
      <p>The page may have moved, or the address is mistyped.</p>
      <Link className="button button-dark" href="/">Go to the home page</Link>
    </main>
  );
}
