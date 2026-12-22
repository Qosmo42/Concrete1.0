import Link from "next/link";
import { Check } from "lucide-react";
import { BlueprintDrawing } from "./BlueprintDrawing";
import { inquiryHref } from "./ServiceRows";

const drawing = [
  "AutoCAD Building Drawings",
  "Technical Drawing Preparation",
  "Building Plan Drawing Support",
  "Engineering-Related Drawings",
  "Drawing Revisions",
  "Design Coordination",
];
const consult = [
  "Initial Construction Consultation",
  "Technical Advice",
  "Building Planning Guidance",
  "Construction Requirements Assessment",
  "Engineering Recommendations",
  "Project Planning Support",
];

function List({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="card p-7">
      <h3 className="text-xl font-bold">{title}</h3>
      <ul className="mt-5 space-y-3">
        {items.map((i) => (
          <li key={i} className="flex gap-3 text-[15px] font-medium">
            <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-brand text-white">
              <Check className="h-3 w-3" aria-hidden />
            </span>
            {i}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function DesignSection() {
  return (
    <section className="section" aria-labelledby="design-title">
      <div className="container-x">
        <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
          <div>
            <p className="eyebrow">Design &amp; Consultation</p>
            <h2 id="design-title" className="h2">Professional Design &amp; Civil Engineering Consultation</h2>
            <p className="lead">
              Transform your construction ideas into practical plans with professional design coordination, technical
              drawings, and engineering consultation.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href={inquiryHref("Design & Consultation")} className="btn-primary">
                Request a Design Consultation
              </Link>
              <Link href="/inquiry" className="btn-outline">
                Make an Inquiry
              </Link>
            </div>
          </div>
          <div className="relative">
            <div className="relative overflow-hidden rounded-2xl shadow-xl">
              <BlueprintDrawing />
            </div>
          </div>
        </div>

        <div className="mt-20 grid gap-6 md:grid-cols-2">
          <List title="Design and Drawing Services" items={drawing} />
          <List title="Consultation Services" items={consult} />
        </div>

      </div>
    </section>
  );
}
