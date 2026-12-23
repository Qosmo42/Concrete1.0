import { useState } from 'react';
import { ArrowRight, ArrowUpRight, Facebook, Instagram, Mail, MapPin, Phone } from 'lucide-react';
import { Header } from './components/Header';
import { ProjectsDossier } from './components/ProjectsDossier';
import { ActionSection } from './components/ActionSection';
import { ResilientImage } from './components/ResilientImage';
import {
  CAMPAIGN_STORIES,
  CONTACT_INFO,
  CREDENTIALS,
  IMPACT_METRICS,
} from './data/inamigosData';

export default function App() {
  const [selectedCauseForAction, setSelectedCauseForAction] = useState('Project Sewa');

  return (
    <div id="top" className="min-h-screen bg-[#F8F6EF] text-[#1C1917]">
      <Header />

      <main>
        {/* Hero Split + Official Identity Seal */}
        <section className="border-b border-[#DEDFD4]">
          <div className="max-w-6xl mx-auto px-6 py-14 lg:py-20">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
              <div className="lg:col-span-6 flex flex-col justify-between gap-8">
                <div>
                  <p className="text-xs font-medium uppercase tracking-widest text-[#165735]">
                    Bilaspur, Chhattisgarh · Est. 23 September 2020
                  </p>
                  <h1 className="mt-3 font-display text-4xl sm:text-5xl font-medium tracking-tight text-[#1C1917] leading-[1.12] [text-wrap:balance]">
                    Uniting minds for compassionate, lasting change.
                  </h1>
                  <p className="mt-5 text-base sm:text-lg text-[#57534E] leading-relaxed max-w-xl">
                    InAmigos Foundation is a Section 8 registered non-profit organization working
                    across India in food and clothing relief, child education, animal welfare,
                    women’s empowerment, environmental care, and youth skill development.
                  </p>

                  <div className="mt-8 flex flex-wrap items-center gap-4">
                    <a
                      href="#projects"
                      className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium text-white bg-[#ED5826] rounded-lg hover:bg-[#C94316] transition-colors whitespace-nowrap shrink-0"
                    >
                      <span>Explore Ongoing Projects</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </a>
                    <a
                      href="#get-involved"
                      className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium text-[#165735] bg-[#FFFFFF] border border-[#DEDFD4] rounded-lg hover:bg-[#F1EFE6] transition-colors whitespace-nowrap shrink-0"
                    >
                      <span>Join as a Volunteer</span>
                    </a>
                  </div>
                </div>

                {/* Official Logo Lockup + Trust Credentials */}
                <div className="pt-6 border-t border-[#DEDFD4] flex flex-col sm:flex-row sm:items-center gap-5">
                  <div className="w-20 h-20 rounded-xl bg-[#FFFFFF] border border-[#DEDFD4] p-2 shrink-0 flex items-center justify-center">
                    <ResilientImage
                      src="/logo/mark.png"
                      alt="Official InAmigos Foundation logo with Uniting Minds for Change tagline"
                      fallbackTitle="IAF"
                      priority
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div className="text-xs text-[#57534E] leading-relaxed">
                    <p className="font-medium text-[#1C1917] text-sm">
                      Official Section 8 Non-Profit Identity
                    </p>
                    <p className="mt-1">
                      Section 8 Registered · 80G & 12A Certified · CSR-1 Registered · NITI Aayog
                      Registered · ISO 9001:2015 Certified
                    </p>
                  </div>
                </div>
              </div>

              <figure className="lg:col-span-6 flex flex-col bg-[#FFFFFF] border border-[#DEDFD4] rounded-xl overflow-hidden">
                <div className="aspect-video lg:aspect-auto lg:flex-1 w-full overflow-hidden bg-[#F1EFE6]">
                  <ResilientImage
                    src="/images/bachpanshala.webp"
                    alt="Children smiling at a Project BachpanShala learning circle holding a slate"
                    fallbackTitle="Project BachpanShala"
                    priority
                    className="w-full h-full object-cover"
                  />
                </div>
                <figcaption className="px-5 py-3 text-xs font-display italic text-[#57534E] border-t border-[#DEDFD4] bg-[#FAF9F4]">
                  Fig. 1 — Children participating in Project BachpanShala’s Right to Education outreach.
                </figcaption>
              </figure>
            </div>
          </div>

          {/* Full-Width 4-Column Collective Reach Strip */}
          <div className="bg-[#FFFFFF] border-t border-[#DEDFD4]">
            <div className="max-w-6xl mx-auto px-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#DEDFD4]">
                {IMPACT_METRICS.map((metric) => (
                  <div key={metric.label} className="py-7 sm:px-6 first:sm:pl-0 last:sm:pr-0">
                    <p className="font-mono tabular-nums text-3xl font-medium text-[#165735]">
                      {metric.value}
                    </p>
                    <p className="mt-1 text-sm font-semibold text-[#1C1917]">{metric.label}</p>
                    <p className="mt-1 text-xs text-[#57534E] leading-relaxed">{metric.context}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* About the Foundation & Origin Story */}
        <section id="about" className="py-20 border-b border-[#DEDFD4]">
          <div className="max-w-6xl mx-auto px-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
              <div className="lg:col-span-7">
                <p className="text-xs font-medium uppercase tracking-widest text-[#165735]">
                  Our Story & Institutional Mission
                </p>
                <h2 className="mt-2 font-display text-3xl sm:text-4xl font-medium tracking-tight text-[#1C1917] [text-wrap:balance]">
                  Rooted in Chhattisgarh. Working with communities across India.
                </h2>

                <div className="mt-6 space-y-5 text-base text-[#1C1917] leading-[1.75] max-w-prose">
                  <p className="first-letter:text-5xl first-letter:font-display first-letter:font-medium first-letter:text-[#165735] first-letter:float-left first-letter:mr-3 first-letter:mt-1 first-letter:leading-none">
                    Founded on September 23, 2020, by {CONTACT_INFO.founder}, InAmigos Foundation
                    began in Bilaspur, Chhattisgarh with a simple conviction: lasting social change
                    takes root when ordinary citizens, students, and local communities unite around
                    practical everyday action. Today, our professionals, interns, and chapter
                    volunteers serve across 28 states.
                  </p>
                  <p className="text-[#57534E]">
                    Our work is guided by a clear vision—an inclusive and empowered society where no
                    child goes uneducated, no woman is denied livelihood opportunities, and no
                    living being is left behind. Rather than treating causes in isolation, each
                    initiative responds to an interconnected community need with accountability and
                    measurable grassroots follow-through.
                  </p>
                </div>

                {/* Vision, Mission, Values Definition List */}
                <dl className="mt-8 divide-y divide-[#DEDFD4] border-t border-b border-[#DEDFD4]">
                  <div className="py-4 grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4">
                    <dt className="sm:col-span-4 text-xs font-medium uppercase tracking-wider text-[#165735]">
                      Vision
                    </dt>
                    <dd className="sm:col-span-8 text-sm text-[#1C1917] leading-relaxed">
                      A compassionate, self-reliant society where education, dignity, ecological
                      balance, and humane care are accessible to every community.
                    </dd>
                  </div>
                  <div className="py-4 grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4">
                    <dt className="sm:col-span-4 text-xs font-medium uppercase tracking-wider text-[#165735]">
                      Mission
                    </dt>
                    <dd className="sm:col-span-8 text-sm text-[#1C1917] leading-relaxed">
                      Mobilize youth, volunteers, and institutional partners across India through
                      six structured programmes—Sewa, BachpanShala, Jeev, Udaan, Prakriti, and
                      Vikas.
                    </dd>
                  </div>
                  <div className="py-4 grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4">
                    <dt className="sm:col-span-4 text-xs font-medium uppercase tracking-wider text-[#165735]">
                      Accountability
                    </dt>
                    <dd className="sm:col-span-8 text-sm text-[#57534E] leading-relaxed">
                      {CREDENTIALS.map((c) => c.value).join(' · ')}
                    </dd>
                  </div>
                </dl>
              </div>

              {/* Margin Documentary Photo Column */}
              <div className="lg:col-span-5 space-y-6">
                <figure className="bg-[#FFFFFF] border border-[#DEDFD4] rounded-xl overflow-hidden">
                  <div className="aspect-[4/3] w-full overflow-hidden bg-[#F1EFE6]">
                    <ResilientImage
                      src="/images/our-story.webp"
                      alt="InAmigos Foundation founder and volunteers speaking with elderly community members in Bilaspur"
                      fallbackTitle="Bilaspur Field Outreach"
                      className="w-full h-full object-cover scale-[1.58] object-center"
                    />
                  </div>
                  <figcaption className="px-4 py-3 text-xs font-display italic text-[#57534E] border-t border-[#DEDFD4]">
                    Fig. 8 — Field outreach and community listening in Bilaspur, Chhattisgarh.
                  </figcaption>
                </figure>

                <div className="bg-[#FFFFFF] border border-[#DEDFD4] rounded-xl p-6">
                  <p className="text-xs font-medium uppercase tracking-widest text-[#165735]">
                    Verified Registration Record
                  </p>
                  <dl className="mt-4 divide-y divide-[#DEDFD4]">
                    {CREDENTIALS.map((item) => (
                      <div key={item.label} className="py-2.5 flex items-center justify-between gap-4">
                        <dt className="text-xs text-[#57534E]">{item.label}</dt>
                        <dd className="text-xs font-medium text-[#1C1917] text-right">
                          {item.value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Ongoing Projects & Social Impact Dossier */}
        <ProjectsDossier onSelectCauseForAction={setSelectedCauseForAction} />

        {/* Collective Purpose Pull Quote + Field Classroom Highlight */}
        <section id="impact" className="py-20 bg-[#FFFFFF] border-b border-[#DEDFD4]">
          <div className="max-w-6xl mx-auto px-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
              <div className="lg:col-span-6">
                <p className="text-xs font-medium uppercase tracking-widest text-[#165735]">
                  Social Impact & Purpose
                </p>
                <blockquote className="mt-4 py-6 border-t border-b border-[#DEDFD4]">
                  <p className="font-display italic text-2xl sm:text-3xl text-[#1C1917] leading-snug">
                    “Behind every programme are people who give their time, skills, and support—turning
                    shared intent into measurable community resilience.”
                  </p>
                  <footer className="mt-3 text-xs font-medium uppercase tracking-wider text-[#57534E]">
                    InAmigos Foundation · #UnitingMindsForChange
                  </footer>
                </blockquote>

                <p className="mt-6 text-base text-[#57534E] leading-relaxed">
                  From rural self-help groups gaining tailoring equipment to first-generation
                  schoolchildren receiving textbooks and mentorship, InAmigos measures success by
                  continuity: returning to the same neighbourhoods week after week rather than
                  one-off charity events.
                </p>

                <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-mono text-[#165735]">
                  <span>#InAmigos</span>
                  <span aria-hidden="true">·</span>
                  <span>#UnitingMindsForChange</span>
                  <span aria-hidden="true">·</span>
                  <span>#ProjectVikas</span>
                  <span aria-hidden="true">·</span>
                  <span>#MissionLiFE</span>
                </div>
              </div>

              <figure className="lg:col-span-6 bg-[#F8F6EF] border border-[#DEDFD4] rounded-xl overflow-hidden">
                <div className="aspect-video w-full overflow-hidden">
                  <ResilientImage
                    src="/images/udaan.webp"
                    alt="Young schoolgirls smiling while holding textbooks in a community learning space"
                    fallbackTitle="Education & Youth Empowerment"
                    className="w-full h-full object-cover object-bottom scale-105"
                  />
                </div>
                <figcaption className="px-5 py-3 text-xs font-display italic text-[#57534E] border-t border-[#DEDFD4]">
                  Fig. 10 — Young learners equipped with textbooks through grassroots education drives.
                </figcaption>
              </figure>
            </div>
          </div>
        </section>

        {/* Recent Campaigns & Awareness Highlights */}
        <section id="campaigns" className="py-20 border-b border-[#DEDFD4]">
          <div className="max-w-6xl mx-auto px-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-8 border-b border-[#DEDFD4]">
              <div>
                <p className="text-xs font-medium uppercase tracking-widest text-[#165735]">
                  Stories & Awareness Drives
                </p>
                <h2 className="mt-2 font-display text-3xl font-medium text-[#1C1917]">
                  Recent campaigns and public outreach.
                </h2>
              </div>
              <a
                href={CONTACT_INFO.instagram}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-[#165735] hover:underline underline-offset-4 whitespace-nowrap shrink-0"
              >
                <span>Follow @inamigos updates</span>
                <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
              </a>
            </div>

            <div className="divide-y divide-[#DEDFD4]">
              {CAMPAIGN_STORIES.map((story) => (
                <article
                  key={story.title}
                  className="py-6 grid grid-cols-1 md:grid-cols-12 gap-4 items-baseline"
                >
                  <div className="md:col-span-3 text-xs text-[#57534E] space-y-1">
                    <p className="font-mono font-medium text-[#1C1917]">{story.date}</p>
                    <p>{story.location}</p>
                  </div>
                  <div className="md:col-span-9">
                    <p className="text-xs uppercase tracking-wider font-medium text-[#165735]">
                      {story.category}
                    </p>
                    <h3 className="mt-1 font-display text-xl font-medium text-[#1C1917]">
                      {story.title}
                    </h3>
                    <p className="mt-2 text-sm text-[#57534E] leading-relaxed max-w-3xl">
                      {story.summary}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Interactive Call-to-Action: Volunteer & Support */}
        <ActionSection preferredCause={selectedCauseForAction} />
      </main>

      {/* Institutional Footer with Official Dark Logo */}
      <footer className="bg-[#113D26] text-[#F8F6EF]">
        <div className="max-w-6xl mx-auto px-6 py-14">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-10">
            <div className="md:col-span-5 space-y-4">
              <div className="flex items-center gap-4">
                <div className="w-20 h-20 rounded-xl bg-[#000000] border border-white/15 p-1.5 shrink-0 flex items-center justify-center">
                  <ResilientImage
                    src="/logo/mark-dark.png"
                    alt="InAmigos Foundation official dark emblem"
                    fallbackTitle="InAmigos"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div>
                  <p className="font-display text-xl font-medium text-white">
                    InAmigos Foundation
                  </p>
                  <p className="text-sm text-white/75">Uniting Minds for Change</p>
                </div>
              </div>
              <p className="text-sm text-white/80 leading-relaxed max-w-sm">
                A Section 8 registered non-profit founded in 2020, working across food and clothing
                distribution, education, animal welfare, women’s empowerment, environment, and youth
                skill development — PAN India.
              </p>
              <div className="flex items-center gap-3 pt-1">
                <a
                  href={CONTACT_INFO.facebook}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="InAmigos Foundation on Facebook"
                  className="w-10 h-10 rounded-lg border border-white/20 flex items-center justify-center text-white hover:bg-[#ED5826] hover:border-[#ED5826] transition-colors"
                >
                  <Facebook className="w-4 h-4" aria-hidden="true" />
                </a>
                <a
                  href={CONTACT_INFO.instagram}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="InAmigos Foundation on Instagram"
                  className="w-10 h-10 rounded-lg border border-white/20 flex items-center justify-center text-white hover:bg-[#ED5826] hover:border-[#ED5826] transition-colors"
                >
                  <Instagram className="w-4 h-4" aria-hidden="true" />
                </a>
              </div>
            </div>

            <div className="md:col-span-3">
              <h3 className="font-sans text-xs font-semibold uppercase tracking-widest text-white/70 mb-4">
                Navigate
              </h3>
              <ul className="space-y-2.5 text-sm text-white/85">
                <li>
                  <a href="#about" className="hover:text-white hover:underline underline-offset-4">
                    About Us
                  </a>
                </li>
                <li>
                  <a href="#projects" className="hover:text-white hover:underline underline-offset-4">
                    Ongoing Projects
                  </a>
                </li>
                <li>
                  <a href="#impact" className="hover:text-white hover:underline underline-offset-4">
                    Social Impact
                  </a>
                </li>
                <li>
                  <a href="#campaigns" className="hover:text-white hover:underline underline-offset-4">
                    Campaign Stories
                  </a>
                </li>
                <li>
                  <a
                    href="#get-involved"
                    className="hover:text-white hover:underline underline-offset-4"
                  >
                    Volunteer & Support
                  </a>
                </li>
              </ul>
            </div>

            <div className="md:col-span-4 space-y-3 text-sm text-white/85">
              <h3 className="font-sans text-xs font-semibold uppercase tracking-widest text-white/70 mb-4">
                Official Contact
              </h3>
              <p className="flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-[#ED5826] mt-0.5 shrink-0" aria-hidden="true" />
                <span>{CONTACT_INFO.address}</span>
              </p>
              <p className="flex items-center gap-2.5">
                <Phone className="w-4 h-4 text-[#ED5826] shrink-0" aria-hidden="true" />
                <span>{CONTACT_INFO.phone}</span>
              </p>
              <p className="flex items-center gap-2.5">
                <Mail className="w-4 h-4 text-[#ED5826] shrink-0" aria-hidden="true" />
                <span>{CONTACT_INFO.altEmail}</span>
              </p>
            </div>
          </div>

          <div className="mt-12 pt-6 border-t border-white/15 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-white/70">
            <p>© 2026 InAmigos Foundation. All Rights Reserved.</p>
            <p>
              Official Source:{' '}
              <a
                href={CONTACT_INFO.website}
                target="_blank"
                rel="noreferrer"
                className="underline underline-offset-4 hover:text-white"
              >
                inamigosfoundation.org.in
              </a>
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
