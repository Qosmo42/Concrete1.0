import Link from "next/link";

type PaginationProps = {
  currentPage: number;
  totalPages: number;
  searchParams: Record<
    string,
    string | string[] | undefined
  >;
};

export default function Pagination({
  currentPage,
  totalPages,
  searchParams,
}: PaginationProps) {
  if (totalPages <= 1) {
    return null;
  }

  function createPageUrl(page: number) {
    const params = new URLSearchParams();

    for (const [key, value] of Object.entries(
      searchParams
    )) {
      if (typeof value === "string") {
        params.set(key, value);
      }
    }

    params.set("page", String(page));

    return `/products?${params.toString()}`;
  }

  const pageNumbers = Array.from(
    { length: totalPages },
    (_, index) => index + 1
  ).filter(
    (page) =>
      page === 1 ||
      page === totalPages ||
      Math.abs(page - currentPage) <= 2
  );

  const linkClass =
    "rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm hover:bg-blue-50";

  return (
    <nav
      aria-label="Product pagination"
      className="mt-10 flex flex-wrap items-center justify-center gap-2"
    >
      {currentPage > 1 && (
        <Link
          href={createPageUrl(currentPage - 1)}
          className={linkClass}
        >
          Previous
        </Link>
      )}

      {pageNumbers.map((page, index) => (
        <span
          key={page}
          className="flex items-center gap-2"
        >
          {index > 0 &&
            page - pageNumbers[index - 1] > 1 && (
              <span className="text-slate-500">
                ...
              </span>
            )}

          <Link
            href={createPageUrl(page)}
            aria-current={
              currentPage === page
                ? "page"
                : undefined
            }
            className={
              currentPage === page
                ? "rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white"
                : linkClass
            }
          >
            {page}
          </Link>
        </span>
      ))}

      {currentPage < totalPages && (
        <Link
          href={createPageUrl(currentPage + 1)}
          className={linkClass}
        >
          Next
        </Link>
      )}
    </nav>
  );
}