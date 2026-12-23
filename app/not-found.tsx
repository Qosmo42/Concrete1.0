import Link from "next/link";
import Arrow from "@/components/Arrow";

export default function NotFound() {
  return (
    <section className="container-x flex min-h-[80svh] flex-col items-center justify-center pt-32 text-center">
      <p className="display text-[10rem] leading-none text-clay md:text-[16rem]">
        4<span className="italic">0</span>4
      </p>
      <h1 className="display mt-4 text-4xl md:text-5xl">
        This room hasn&rsquo;t been <span className="accent">designed</span> yet
      </h1>
      <p className="mt-5 max-w-sm text-ink/65">
        The page you were looking for has moved or never existed.
      </p>
      <Link href="/" className="btn btn-ink mt-10">
        Back to home <Arrow />
      </Link>
    </section>
  );
}
