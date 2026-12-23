"use client";

import { useEffect, useState } from "react";
import {
  useRouter,
  usePathname,
  useSearchParams,
} from "next/navigation";
import { Search } from "lucide-react";

export default function SearchBox() {
  const searchParams = useSearchParams();
  const pathname = usePathname();

  return (
    <SearchInput
      key={`${pathname}:${searchParams.get("q") ?? ""}`}
    />
  );
}

function SearchInput() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const currentQuery = searchParams.get("q") ?? "";

  const [query, setQuery] = useState(currentQuery);

  useEffect(() => {
    const trimmedQuery = query.trim();

    if (trimmedQuery === currentQuery) {
      return;
    }

    const timer = setTimeout(() => {
      const params = new URLSearchParams(
        pathname === "/products"
          ? searchParams.toString()
          : ""
      );

      if (trimmedQuery) {
        params.set("q", trimmedQuery);
      } else {
        params.delete("q");
      }

      params.delete("page");

      const queryString = params.toString();

      router.replace(
        queryString
          ? `/products?${queryString}`
          : "/products",
        { scroll: false }
      );
    }, 400);

    return () => clearTimeout(timer);
  }, [
    query,
    currentQuery,
    pathname,
    searchParams,
    router,
  ]);

  return (
    <div className="relative mx-auto w-full max-w-2xl">
      <Search
        size={20}
        aria-hidden="true"
        className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
      />

      <input
        type="search"
        aria-label="Search products"
        placeholder="Search textbooks, electronics, clothing..."
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        className="w-full rounded-xl border border-slate-300 bg-white py-3 pl-12 pr-4 text-sm focus:border-blue-500 focus:outline-blue-500"
      />
    </div>
  );
}