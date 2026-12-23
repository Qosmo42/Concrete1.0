import { useState } from 'react';
import { useI18n } from './i18n';
import { AssistantWidget } from './components/AssistantWidget';
import { BrandsMarquee } from './components/BrandsMarquee';
import { ChecklistSection } from './components/ChecklistSection';
import { CustomerCareSection } from './components/CustomerCareSection';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { HeroStory } from './components/HeroStory';
import { Icon, RepairImage } from './components/Icon';
import { RoadmapSection } from './components/RoadmapSection';
import { RepairJourneyBanner, ServicesSection } from './components/ServicesSection';
import {
  CONTAINER_CLASS,
  FAQS,
  MACHINE_TYPES,
  SECTION_TITLE_CLASS,
  TEXT_LINK_CLASS,
} from './data/siteData';

export default function App() {
  const { t } = useI18n();
  const [machineTypeIndex, setMachineTypeIndex] = useState(0);
  const [issueIndex, setIssueIndex] = useState(0);
  const selectedMachine = MACHINE_TYPES[machineTypeIndex];

  return (
    <div id="top" className="min-h-screen bg-white text-[#202124]">
      <a
        href="#main"
        className="sr-only z-50 rounded bg-white p-3 focus:not-sr-only focus:absolute"
      >
        Skip to content
      </a>

      <Header />

      <main id="main">
        <HeroStory />
        <RepairJourneyBanner />
        <ServicesSection issue={issueIndex} onIssueChange={setIssueIndex} />
        <BrandsMarquee />
        <RoadmapSection />

        <section
          id="machine-types"
          aria-labelledby="machine-types-title"
          className={`${CONTAINER_CLASS} scroll-mt-28 py-12 sm:scroll-mt-32 md:py-24`}
        >
          <h2 id="machine-types-title" className={`${SECTION_TITLE_CLASS} mb-6 text-center sm:mb-8`}>
            {t('Choose your washer type')}
          </h2>

          <div
            role="group"
            aria-label={t('Washing machine types')}
            className="mb-5 flex flex-wrap justify-center gap-2 sm:mb-6"
          >
            {MACHINE_TYPES.map((machine, index) => (
              <button
                key={machine.name}
                type="button"
                aria-pressed={machineTypeIndex === index}
                onClick={() => setMachineTypeIndex(index)}
                className={`min-h-10 rounded-full border px-3.5 text-xs font-medium transition-colors sm:min-h-11 sm:px-4 sm:text-sm ${
                  machineTypeIndex === index
                    ? 'border-[#a8c7fa] bg-[#d3e3fd] text-[#041e49]'
                    : 'border-[#747775] hover:bg-[#f1f3f4]'
                }`}
              >
                {t(machine.name)}
              </button>
            ))}
          </div>

          <div
            aria-live="polite"
            className="grid items-center gap-5 overflow-hidden rounded-[22px] bg-[#e8f0fe] p-4 sm:gap-6 sm:rounded-[28px] sm:p-6 md:grid-cols-2 md:p-10"
          >
            <div>
              <p className="mb-2 text-sm font-medium text-[#174ea6] sm:mb-3 sm:text-base">
                {t(selectedMachine.name)}
              </p>
              <h3 className="text-balance text-xl font-medium sm:text-2xl md:text-[36px] md:leading-tight">
                {t(selectedMachine.headline)}
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-[#3c4043] sm:mt-3 sm:text-base">
                {t(selectedMachine.description)}
              </p>
              <a href="#get-started" className={`${TEXT_LINK_CLASS} mt-3 text-sm sm:mt-4 sm:text-base`}>
                {t('See what to prepare')} <Icon name="arrow" size={19} />
              </a>
            </div>
            <RepairImage
              key={selectedMachine.art}
              name={selectedMachine.art}
              small={`${selectedMachine.art}-sm`}
              alt={selectedMachine.alt}
              className="aspect-[1.65] w-full rounded-[16px] object-cover sm:rounded-[20px]"
            />
          </div>
        </section>

        <section
          id="about"
          aria-labelledby="about-title"
          className={`${CONTAINER_CLASS} scroll-mt-28 pb-12 sm:scroll-mt-32 md:pb-24`}
        >
          <div className="rounded-[22px] bg-[#f1f3f4] px-4 py-10 text-center sm:rounded-[28px] sm:px-10 sm:py-12">
            <h2 id="about-title" className={SECTION_TITLE_CLASS}>
              {t('Experienced washer repair in Sharjah')}
            </h2>
            <dl className="mx-auto mt-6 grid max-w-3xl gap-6 sm:mt-8 sm:grid-cols-2 sm:gap-7">
              <div>
                <dt className="text-sm text-[#3c4043] sm:text-base">{t('Years of repair experience')}</dt>
                <dd className="text-[38px] leading-tight font-semibold text-[#0b57d0] tabular-nums sm:text-[48px]">
                  50+
                </dd>
              </div>
              <div>
                <dt className="text-sm text-[#3c4043] sm:text-base">{t('Customer satisfaction')}</dt>
                <dd className="text-[38px] leading-tight font-semibold text-[#0b57d0] tabular-nums sm:text-[48px]">
                  80%+
                </dd>
              </div>
            </dl>
          </div>
        </section>

        <ChecklistSection issue={issueIndex} onIssueChange={setIssueIndex} />

        <section
          id="faqs"
          aria-labelledby="faq-title"
          className={`${CONTAINER_CLASS} scroll-mt-28 pb-12 sm:scroll-mt-32 md:pb-24`}
        >
          <h2 id="faq-title" className={`${SECTION_TITLE_CLASS} mb-6 text-center sm:mb-8`}>
            {t('Frequently asked questions')}
          </h2>
          <div className="mx-auto max-w-4xl divide-y divide-[#dadce0] border-y border-[#dadce0]">
            {FAQS.map(([question, answer], index) => (
              <details key={question} id={`faq-${index}`} className="group scroll-mt-28 sm:scroll-mt-32">
                <summary className="flex min-h-14 list-none items-center justify-between gap-3 py-3.5 text-base font-medium sm:min-h-15 sm:gap-4 sm:py-4 sm:text-lg [&::-webkit-details-marker]:hidden">
                  {t(question)}
                  <span className="shrink-0 transition-transform duration-200 group-open:rotate-180">
                    <Icon name="drop" />
                  </span>
                </summary>
                <p className="pb-4 text-sm leading-relaxed text-[#3c4043] sm:pb-5 sm:text-base">{t(answer)}</p>
              </details>
            ))}
          </div>
        </section>

        <CustomerCareSection />
      </main>

      <Footer />
      <AssistantWidget />
    </div>
  );
}
