import { CONTAINER_CLASS, REPAIR_STEPS, SECTION_TITLE_CLASS } from '../data/siteData';
import { useI18n } from '../i18n';

export function RoadmapSection() {
  const { t } = useI18n();
  return (
    <section id="roadmap" aria-labelledby="roadmap-title" className="scroll-mt-28 bg-[#f1f6fd] sm:scroll-mt-32">
      <div className={`${CONTAINER_CLASS} py-12 md:py-20`}>
        <h2 id="roadmap-title" className={`${SECTION_TITLE_CLASS} text-center`}>
          {t('From pickup to payment')}
        </h2>
        <p className="mx-auto mt-2.5 mb-6 max-w-xl text-balance text-center text-sm text-[#3c4043] sm:mt-3 sm:mb-8 sm:text-base md:text-lg">
          {t('See how your washing machine repair works in five steps.')}
        </p>

        <div className="mx-auto max-w-[780px] rounded-[22px] border border-[#d3e3fd] bg-white px-2.5 py-3.5 sm:rounded-[26px] sm:px-8 md:py-6">
          <div className="relative">
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 start-0 h-full w-[56px] sm:w-[72px] md:start-1/2 md:w-28 md:-translate-x-1/2"
              viewBox="0 0 100 500"
              preserveAspectRatio="none"
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path
                className="md:hidden"
                d="M33.33 50 66.67 150 33.33 250 66.67 350 33.33 450"
                stroke="#d3e3fd"
                strokeWidth="10"
                vectorEffect="non-scaling-stroke"
              />
              <path
                className="md:hidden"
                d="M33.33 50 66.67 150 33.33 250 66.67 350 33.33 450"
                stroke="#3975ce"
                strokeWidth="2"
                strokeDasharray="2 6"
                vectorEffect="non-scaling-stroke"
              />
              <path
                className="hidden md:block"
                d="M24.11 50 75.89 150 24.11 250 75.89 350 24.11 450"
                stroke="#d3e3fd"
                strokeWidth="10"
                vectorEffect="non-scaling-stroke"
              />
              <path
                className="hidden md:block"
                d="M24.11 50 75.89 150 24.11 250 75.89 350 24.11 450"
                stroke="#3975ce"
                strokeWidth="2"
                strokeDasharray="2 6"
                vectorEffect="non-scaling-stroke"
              />
            </svg>

            <ol role="list" className="grid auto-rows-fr">
              {REPAIR_STEPS.map((step, index) => {
                const isRight = index % 2 === 1;
                const endpoint =
                  index === 0 ? t('Start') : index === REPAIR_STEPS.length - 1 ? t('End') : '';

                return (
                  <li
                    key={step.title}
                    className="relative grid grid-cols-[56px_minmax(0,1fr)] items-center gap-x-2 py-1.5 sm:grid-cols-[72px_minmax(0,1fr)] md:grid-cols-[minmax(0,1fr)_112px_minmax(0,1fr)] md:gap-x-0"
                  >
                    <span
                      aria-hidden="true"
                      className={`col-start-1 row-start-1 grid size-10 place-items-center justify-self-center rounded-full border-[3px] border-white text-sm font-semibold shadow-[0_0_0_1px_#bfd3f4] sm:size-11 sm:text-base md:col-start-2 ${
                        isRight
                          ? 'translate-x-2.5 sm:translate-x-3 md:translate-x-[29px]'
                          : '-translate-x-2.5 sm:-translate-x-3 md:-translate-x-[29px]'
                      } ${endpoint ? 'bg-[#0b57d0] text-white' : 'bg-[#e8f0fe] text-[#174ea6]'}`}
                    >
                      {index + 1}
                    </span>

                    <div
                      className={`col-start-2 row-start-1 rounded-2xl border border-[#dce7f7] bg-[#f7faff] px-3 py-2.5 sm:px-3.5 sm:py-3 md:px-5 ${
                        isRight ? 'md:col-start-3' : 'md:col-start-1 md:text-end'
                      }`}
                    >
                      <h3
                        className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-base leading-tight font-semibold text-[#152c46] sm:text-lg ${
                          isRight ? '' : 'md:justify-end'
                        }`}
                      >
                        {endpoint && (
                          <span className="rounded-full bg-[#d3e3fd] px-2 py-0.5 text-xs font-semibold text-[#174ea6]">
                            {endpoint}
                          </span>
                        )}
                        {t(step.title)}
                      </h3>
                      <p className="mt-1 text-sm leading-relaxed text-[#3c4043]">{t(step.text)}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      </div>
    </section>
  );
}
