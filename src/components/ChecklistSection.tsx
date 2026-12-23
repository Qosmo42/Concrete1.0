import { useState } from 'react';
import {
  CONTAINER_CLASS,
  FAULT_CARDS,
  PHONE_HREF,
  PRIMARY_BUTTON_CLASS,
  SECTION_TITLE_CLASS,
  SYMPTOM_NOTES,
} from '../data/siteData';
import { useI18n } from '../i18n';
import { Icon } from './Icon';

export function ChecklistSection({
  issue,
  onIssueChange,
}: {
  issue: number;
  onIssueChange: (index: number) => void;
}) {
  const { t } = useI18n();
  const [checkedSymptomFor, setCheckedSymptomFor] = useState<number | null>(null);
  const [modelReady, setModelReady] = useState(false);
  const [pickupReady, setPickupReady] = useState(false);

  const items = [
    {
      id: 'symptoms',
      title: t('What you noticed'),
      note: t(SYMPTOM_NOTES[issue]),
      checked: checkedSymptomFor === issue,
      toggle: (checked: boolean) => setCheckedSymptomFor(checked ? issue : null),
    },
    {
      id: 'model',
      title: t('Make and model'),
      note: t('Look for the make and model on the washer’s label.'),
      checked: modelReady,
      toggle: setModelReady,
    },
    {
      id: 'pickup',
      title: t('Pickup area and time'),
      note: t('Have your Sharjah neighbourhood and preferred pickup time ready.'),
      checked: pickupReady,
      toggle: setPickupReady,
    },
  ];

  const completed = items.filter((item) => item.checked).length;

  return (
    <section
      id="get-started"
      aria-labelledby="get-started-title"
      className={`${CONTAINER_CLASS} scroll-mt-28 pb-12 sm:scroll-mt-32 md:pb-24`}
    >
      <div className="grid gap-5 rounded-[22px] border border-[#d3e3fd] bg-[#f1f6fd] px-3.5 py-6 sm:gap-6 sm:rounded-[28px] sm:px-8 sm:py-7 md:grid-cols-[.8fr_1.2fr] md:items-start md:gap-10 md:p-10">
        <div className="px-1 pt-1 sm:px-2 sm:pt-2 md:pt-6">
          <p className="mb-2.5 text-sm font-semibold text-[#174ea6] sm:mb-3">{t('Before you call')}</p>
          <h2 id="get-started-title" className={`${SECTION_TITLE_CLASS} text-[#152c46]`}>
            {t('Prepare for your repair')}
          </h2>
          <p className="mt-2.5 max-w-sm text-sm leading-relaxed text-[#3c4043] sm:mt-3 sm:text-base">
            {t(
              'Choose the problem and have these three details ready so the technician can help on the first call.'
            )}
          </p>
          <p className="mt-3 text-xs text-[#3c4043] sm:mt-4 sm:text-sm">
            {t('This checklist doesn’t send a booking request or take payment.')}
          </p>
        </div>

        <div className="min-w-0 rounded-[18px] border border-[#d3e3fd] bg-white p-3.5 sm:rounded-[20px] sm:p-6">
          <label htmlFor="repair-issue" className="mb-2 block font-semibold text-[#152c46]">
            {t('What problem have you noticed?')}
          </label>
          <select
            id="repair-issue"
            value={issue}
            onChange={(event) => {
              setCheckedSymptomFor(null);
              onIssueChange(Number(event.target.value));
            }}
            className="min-h-12 w-full rounded-xl border border-[#747775] bg-white px-3 text-base"
          >
            {FAULT_CARDS.map((card, index) => (
              <option key={card.art} value={index}>
                {t(card.link)}
              </option>
            ))}
          </select>

          <fieldset className="mt-5 min-w-0">
            <legend className="mb-2 font-semibold text-[#152c46]">{t('Repair checklist')}</legend>
            <div className="grid gap-2">
              {items.map((item) => (
                <label
                  key={item.id}
                  className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 transition-colors ${
                    item.checked
                      ? 'border-[#a8c7fa] bg-[#e8f0fe]'
                      : 'border-[#dce5f0] bg-[#f8faff] hover:border-[#a8c7fa]'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={item.checked}
                    onChange={(event) => item.toggle(event.target.checked)}
                    className="mt-1 size-5 shrink-0 accent-[#0b57d0]"
                    aria-describedby={`prepare-${item.id}`}
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-[#152c46]">{item.title}</span>
                    <span
                      id={`prepare-${item.id}`}
                      className="mt-0.5 block text-sm leading-relaxed text-[#3c4043]"
                    >
                      {item.note}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="mt-4 flex flex-col items-stretch justify-between gap-3 border-t border-[#dce5f0] pt-4 sm:flex-row sm:items-center sm:gap-2">
            <p role="status" className="inline-flex items-center gap-2 text-sm font-medium text-[#174ea6]">
              {completed === items.length ? (
                <>
                  <Icon name="check" size={18} /> {t('Ready to call')}
                </>
              ) : (
                t('{done} of {total} ready', { done: completed, total: items.length })
              )}
            </p>
            <a href={PHONE_HREF} className={`${PRIMARY_BUTTON_CLASS} w-full gap-2 px-4 sm:w-auto`}>
              <Icon name="phone" size={19} /> {t('Call the shop')}
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
