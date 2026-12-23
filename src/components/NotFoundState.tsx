import Link from "next/link";

type NotFoundStateProps = {
  title?: string;
  description?: string;
  href?: string;
  linkText?: string;
};

export default function NotFoundState({
  title = "Page Not Found",
  description = "The page you are looking for does not exist.",
  href = "/",
  linkText = "Back to Home",
}: NotFoundStateProps) {
  return (
    <section className="flex min-h-96 flex-col items-center justify-center px-6 py-16 text-center">
      <p className="text-8xl font-extrabold text-blue-600">
        404
      </p>

      <h1 className="mt-6 text-3xl font-bold">
        {title}
      </h1>

      <p className="mt-4 max-w-md text-slate-600">
        {description}
      </p>

      <Link
        href={href}
        className="mt-8 rounded-lg bg-blue-600 px-6 py-3 font-medium text-white hover:bg-blue-700"
      >
        {linkText}
      </Link>
    </section>
  );
}