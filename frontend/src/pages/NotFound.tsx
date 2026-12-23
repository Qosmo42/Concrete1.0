import { Link } from "react-router-dom";
import { Compass, Home } from "lucide-react";

export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
      <p className="eyebrow">Error 404</p>
      <h1 className="mt-2 text-[32px] font-semibold text-mist-100">This page doesn't exist</h1>
      <p className="mt-2 max-w-md text-[13.5px] leading-relaxed text-mist-400">
        The address you opened isn't part of APIXTRACT. Head back to the dashboard to see what's in your workspace, or jump straight into the API Explorer.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <Link to="/" className="btn btn-primary">
          <Home className="h-4 w-4" />
          Back to Dashboard
        </Link>
        <Link to="/explorer" className="btn">
          <Compass className="h-4 w-4" />
          Open API Explorer
        </Link>
      </div>
    </div>
  );
}
