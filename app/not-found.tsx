import Link from "next/link";
import { ArrowRight } from "lucide-react";

export default function NotFound() {
  return (
    <div className="container notfound">
      <span className="eyebrow center">Page not found</span>
      <h1>404</h1>
      <p>
        This thread seems to have slipped the seam. Let’s get you back to the
        collection — the cotton is lovely this season.
      </p>
      <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
        <Link href="/shop/" className="btn btn-primary">
          Shop kurtis <ArrowRight size={16} />
        </Link>
        <Link href="/" className="btn btn-outline">
          Back home
        </Link>
      </div>
    </div>
  );
}
