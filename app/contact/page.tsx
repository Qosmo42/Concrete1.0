import type { Metadata } from "next";
import ContactForm from "@/components/ContactForm";
import Frame from "@/components/Frame";
import { images, studio } from "@/lib/data";

export const metadata: Metadata = {
  title: "Contact",
  description: "Start a conversation with Maison Sorel about your home or hospitality project.",
};

export default function ContactPage() {
  return (
    <section className="container-x grid gap-16 pb-10 pt-40 md:pt-48 lg:grid-cols-12">
      <div className="lg:col-span-5">
        <p className="eyebrow flex items-center gap-3 text-stone">
          <span className="h-px w-10 bg-clay" />
          Contact
        </p>
        <h1 className="display line-rise mt-8 overflow-hidden text-6xl md:text-8xl">
          <span>
            Let&rsquo;s talk <span className="accent">space</span>
          </span>
        </h1>
        <p className="mt-8 max-w-sm text-lg leading-relaxed text-ink/70">
          Tell us a little about your project. The first consultation is always free, unhurried
          and without obligation.
        </p>

        <div className="relative mt-14 hidden max-w-sm lg:block">
          <Frame
            src={images.contact}
            alt="Sunlit living room"
            sizes="400px"
            className="arch aspect-[4/5] w-full"
          />
        </div>

        <dl className="mt-14 grid grid-cols-2 gap-8 text-sm">
          <div>
            <dt className="eyebrow text-stone">Email</dt>
            <dd className="mt-2">
              <a href={`mailto:${studio.email}`} className="link-underline">
                {studio.email}
              </a>
            </dd>
          </div>
          <div>
            <dt className="eyebrow text-stone">Phone</dt>
            <dd className="mt-2">{studio.phone}</dd>
          </div>
          <div>
            <dt className="eyebrow text-stone">Studio</dt>
            <dd className="mt-2">
              {studio.address.map((l) => (
                <span key={l} className="block">
                  {l}
                </span>
              ))}
            </dd>
          </div>
          <div>
            <dt className="eyebrow text-stone">Hours</dt>
            <dd className="mt-2">{studio.hours}</dd>
          </div>
        </dl>
      </div>

      <div className="lg:col-span-6 lg:col-start-7 lg:pt-8">
        <div className="rounded-[28px] bg-linen p-8 md:p-12">
          <ContactForm />
        </div>
      </div>
    </section>
  );
}
