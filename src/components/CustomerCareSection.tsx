import { useState } from 'react';
import {
  CONTAINER_CLASS,
  CONTACT_EMAIL,
  CONTACT_EMAIL_HREF,
  MAP_EMBED_URL,
  MAP_SEARCH_URL,
  PHONE_DISPLAY,
  PHONE_HREF,
  PRIMARY_BUTTON_CLASS,
  SECTION_TITLE_CLASS,
  SHOP_ADDRESS,
  WHATSAPP_HREF,
} from '../data/siteData';
import { useI18n } from '../i18n';
import { Icon } from './Icon';

interface FormValues {
  name: string;
  phone: string;
  area: string;
  washer: string;
  issue: string;
}

type FieldName = keyof FormValues;
type FormErrors = Partial<Record<FieldName, string>>;

const EMPTY_VALUES: FormValues = {
  name: '',
  phone: '',
  area: '',
  washer: '',
  issue: '',
};

const WASHER_TYPES = ['Front-load washer', 'Top-load washer', 'Washer-dryer combo', 'Not sure'];

const FIELD_IDS: Record<FieldName, string> = {
  name: 'care-name',
  phone: 'care-phone',
  area: 'care-area',
  washer: 'care-washer',
  issue: 'care-issue',
};

function buildRequestMessage(values: FormValues, t: (text: string) => string): string {
  return [
    t('Hello Fazal A/C Shop, I need washing machine repair in Sharjah.'),
    '',
    `${t('Name:')} ${values.name.trim()}`,
    `${t('Phone:')} ${values.phone.trim()}`,
    values.area.trim() ? `${t('Area:')} ${values.area.trim()}` : '',
    values.washer ? `${t('Washer type:')} ${t(values.washer)}` : '',
    `${t('Problem:')} ${values.issue.trim()}`,
  ]
    .filter(Boolean)
    .join('\n');
}

function validate(values: FormValues, t: (text: string) => string): FormErrors {
  const errors: FormErrors = {};
  if (values.name.trim().length < 2) {
    errors.name = t('Please enter your name.');
  }
  const phoneDigits = values.phone.replace(/\D/g, '');
  if (phoneDigits.length < 7) {
    errors.phone = t('Enter a phone or WhatsApp number we can reach you on.');
  }
  if (values.issue.trim().length < 5) {
    errors.issue = t('Tell us briefly what the washer is doing.');
  }
  return errors;
}

export function CustomerCareSection() {
  const { t } = useI18n();
  const [values, setValues] = useState<FormValues>(EMPTY_VALUES);
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitted, setSubmitted] = useState<{ whatsapp: string; email: string } | null>(null);

  const updateField = (field: FieldName, value: string) => {
    setValues((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
  };

  const messagePreview = buildRequestMessage(values, t);
  const subjectBase = t('Washing machine repair request');
  const mailtoHref = `${CONTACT_EMAIL_HREF}?subject=${encodeURIComponent(
    `${subjectBase}${values.name.trim() ? ` — ${values.name.trim()}` : ''}`
  )}&body=${encodeURIComponent(messagePreview)}`;

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors = validate(values, t);
    setErrors(nextErrors);

    const firstInvalid = (Object.keys(nextErrors) as FieldName[])[0];
    if (firstInvalid) {
      document.getElementById(FIELD_IDS[firstInvalid])?.focus();
      return;
    }

    const message = buildRequestMessage(values, t);
    const whatsapp = `https://wa.me/971586318746?text=${encodeURIComponent(message)}`;
    const email = `${CONTACT_EMAIL_HREF}?subject=${encodeURIComponent(
      `${subjectBase} — ${values.name.trim()}`
    )}&body=${encodeURIComponent(message)}`;

    setSubmitted({ whatsapp, email });
    window.open(whatsapp, '_blank', 'noopener,noreferrer');
  };

  const resetForm = () => {
    setSubmitted(null);
    setValues(EMPTY_VALUES);
    setErrors({});
    window.setTimeout(() => document.getElementById(FIELD_IDS.name)?.focus(), 60);
  };

  const inputClass = (field: FieldName) =>
    `min-h-12 w-full rounded-xl border bg-white px-3.5 text-base text-[#152c46] placeholder:text-[#6b7280] transition-colors focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#0b57d0] ${
      errors[field] ? 'border-[#b3261e]' : 'border-[#c8d5e4] hover:border-[#a8c7fa]'
    }`;

  return (
    <section
      id="contact"
      aria-labelledby="customer-care-title"
      className={`${CONTAINER_CLASS} scroll-mt-28 pb-12 sm:scroll-mt-32 md:pb-24`}
    >
      <div className="grid gap-5 rounded-[22px] border border-[#d3e3fd] bg-[#f1f6fd] p-4 sm:gap-6 sm:rounded-[28px] sm:p-8 lg:grid-cols-[minmax(0,0.94fr)_minmax(0,1.06fr)] lg:gap-10 lg:p-10">
        <div className="min-w-0">
          <p className="mb-2.5 inline-flex items-center gap-1.5 rounded-full border border-[#b8cbed] bg-white px-2.5 py-1 text-xs font-semibold text-[#174ea6] sm:mb-3 sm:px-3 sm:py-1.5 sm:text-sm">
            <span className="shrink-0">
              <Icon name="phone" size={16} />
            </span>
            {t('Customer care')}
          </p>
          <h2 id="customer-care-title" className={`${SECTION_TITLE_CLASS} text-[#152c46]`}>
            {t('How can we help your washer?')}
          </h2>
          <p className="mt-2.5 max-w-md text-sm leading-relaxed text-[#3c4043] sm:mt-3 sm:text-base">
            {t(
              'Send us the details below and we’ll arrange pickup in Sharjah. Prefer to talk? Call, WhatsApp, or email us directly.'
            )}
          </p>

          <div className="mt-5 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
            <a href={PHONE_HREF} className={`${PRIMARY_BUTTON_CLASS} w-full gap-2 sm:w-auto`}>
              <Icon name="phone" size={18} />
              <bdi dir="ltr">{PHONE_DISPLAY}</bdi>
            </a>
            <a
              href={WHATSAPP_HREF}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#16a34a] px-5 text-sm font-medium text-white transition-colors hover:bg-[#15803d] sm:w-auto"
            >
              <Icon name="whatsapp" size={18} /> {t('WhatsApp')}
            </a>
          </div>

          <a
            href={CONTACT_EMAIL_HREF}
            className="mt-3 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-[#0b57d0] hover:underline sm:text-base"
          >
            <Icon name="mail" size={18} />
            <span className="break-all">{CONTACT_EMAIL}</span>
          </a>

          <div className="mt-5 overflow-hidden rounded-[18px] border border-[#d3e3fd] bg-white sm:mt-6 sm:rounded-[20px]">
            <iframe
              title={t('Google Map showing Fazal A/C Shop, Al Shahba, Sharjah')}
              src={MAP_EMBED_URL}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              className="block h-[200px] w-full border-0 sm:h-[230px]"
            />
            <div className="flex items-start gap-2 border-t border-[#e3ecf9] px-3.5 py-3 text-sm text-[#3c4043]">
              <span className="mt-0.5 shrink-0 text-[#0b57d0]">
                <Icon name="pin" size={18} />
              </span>
              <div className="min-w-0">
                <p className="font-semibold text-[#152c46]">Fazal A/C Shop</p>
                <p className="mt-0.5 leading-relaxed">{SHOP_ADDRESS}</p>
                <a
                  href={MAP_SEARCH_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1 inline-flex items-center gap-1 text-sm font-medium text-[#0b57d0] hover:underline"
                >
                  {t('Get directions')} <Icon name="arrow" size={16} />
                </a>
              </div>
            </div>
          </div>
        </div>

        <div className="min-w-0 rounded-[18px] border border-[#d3e3fd] bg-white p-4 sm:rounded-[20px] sm:p-6 lg:p-7">
          {submitted ? (
            <div role="status" className="flex h-full flex-col">
              <span className="grid size-12 place-items-center rounded-full bg-[#e6f4ea] text-[#137333]">
                <Icon name="check" size={24} />
              </span>
              <h3 className="mt-3 text-xl font-semibold text-[#152c46] sm:text-2xl">
                {t('Your request is ready')}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#3c4043] sm:text-base">
                {t(
                  'We opened WhatsApp with your details — press send there to reach our team. If nothing opened, use one of the buttons below.'
                )}
              </p>
              <pre className="mt-3 max-h-40 overflow-auto rounded-xl border border-[#e3ecf9] bg-[#f8faff] p-3 text-xs leading-relaxed whitespace-pre-wrap text-[#3c4043] sm:text-sm">
                {messagePreview}
              </pre>
              <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
                <a
                  href={submitted.whatsapp}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[#16a34a] px-5 text-sm font-medium text-white transition-colors hover:bg-[#15803d]"
                >
                  <Icon name="whatsapp" size={18} /> {t('Send on WhatsApp')}
                </a>
                <a
                  href={submitted.email}
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-[#a8c7fa] bg-white px-5 text-sm font-medium text-[#174ea6] transition-colors hover:bg-[#f4f8ff]"
                >
                  <Icon name="mail" size={18} /> {t('Send by email')}
                </a>
              </div>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
                <a href={PHONE_HREF} className={`${PRIMARY_BUTTON_CLASS} w-full gap-2 sm:w-auto`}>
                  <Icon name="phone" size={18} /> {t('Call instead')}
                </a>
                <button
                  type="button"
                  onClick={resetForm}
                  className="inline-flex min-h-11 items-center justify-center rounded-full px-4 text-sm font-medium text-[#0b57d0] hover:bg-[#f1f6fd] hover:underline"
                >
                  {t('Edit my request')}
                </button>
              </div>
            </div>
          ) : (
            <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
              <div>
                <h3 className="text-lg font-semibold text-[#152c46] sm:text-xl">
                  {t('Send a repair request')}
                </h3>
                <p className="mt-1 text-sm text-[#3c4043]">
                  {t('Fields marked * are needed so we can call you back.')}
                </p>
              </div>

              <div>
                <label htmlFor={FIELD_IDS.name} className="mb-1.5 block text-sm font-semibold text-[#152c46]">
                  {t('Your name *')}
                </label>
                <input
                  id={FIELD_IDS.name}
                  name="name"
                  type="text"
                  autoComplete="name"
                  placeholder={t('e.g. Ahmed Khan')}
                  value={values.name}
                  onChange={(event) => updateField('name', event.target.value)}
                  aria-invalid={Boolean(errors.name)}
                  aria-describedby={errors.name ? `${FIELD_IDS.name}-error` : undefined}
                  className={inputClass('name')}
                />
                {errors.name && (
                  <p id={`${FIELD_IDS.name}-error`} role="alert" className="mt-1.5 text-sm text-[#b3261e]">
                    {errors.name}
                  </p>
                )}
              </div>

              <div className="grid gap-4 min-[480px]:grid-cols-2">
                <div>
                  <label htmlFor={FIELD_IDS.phone} className="mb-1.5 block text-sm font-semibold text-[#152c46]">
                    {t('Phone / WhatsApp *')}
                  </label>
                  <input
                    id={FIELD_IDS.phone}
                    name="phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="+971 5X XXX XXXX"
                    value={values.phone}
                    onChange={(event) => updateField('phone', event.target.value)}
                    aria-invalid={Boolean(errors.phone)}
                    aria-describedby={errors.phone ? `${FIELD_IDS.phone}-error` : undefined}
                    className={inputClass('phone')}
                  />
                  {errors.phone && (
                    <p id={`${FIELD_IDS.phone}-error`} role="alert" className="mt-1.5 text-sm text-[#b3261e]">
                      {errors.phone}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor={FIELD_IDS.area} className="mb-1.5 block text-sm font-semibold text-[#152c46]">
                    {t('Area in Sharjah')}
                  </label>
                  <input
                    id={FIELD_IDS.area}
                    name="area"
                    type="text"
                    autoComplete="address-level2"
                    placeholder={t('e.g. Al Shahba')}
                    value={values.area}
                    onChange={(event) => updateField('area', event.target.value)}
                    className={inputClass('area')}
                  />
                </div>
              </div>

              <div>
                <label htmlFor={FIELD_IDS.washer} className="mb-1.5 block text-sm font-semibold text-[#152c46]">
                  {t('Washer type')}
                </label>
                <select
                  id={FIELD_IDS.washer}
                  name="washer"
                  value={values.washer}
                  onChange={(event) => updateField('washer', event.target.value)}
                  className={inputClass('washer')}
                >
                  <option value="">{t('Select washer type (optional)')}</option>
                  {WASHER_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {t(type)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor={FIELD_IDS.issue} className="mb-1.5 block text-sm font-semibold text-[#152c46]">
                  {t('What’s wrong with your washer? *')}
                </label>
                <textarea
                  id={FIELD_IDS.issue}
                  name="issue"
                  rows={3}
                  placeholder={t('e.g. Not draining, leaking from the bottom, or showing error code E03')}
                  value={values.issue}
                  onChange={(event) => updateField('issue', event.target.value)}
                  aria-invalid={Boolean(errors.issue)}
                  aria-describedby={errors.issue ? `${FIELD_IDS.issue}-error` : undefined}
                  className={`${inputClass('issue')} min-h-28 resize-y py-2.5`}
                />
                {errors.issue && (
                  <p id={`${FIELD_IDS.issue}-error`} role="alert" className="mt-1.5 text-sm text-[#b3261e]">
                    {errors.issue}
                  </p>
                )}
              </div>

              <button type="submit" className={`${PRIMARY_BUTTON_CLASS} w-full gap-2 text-base`}>
                <Icon name="whatsapp" size={19} /> {t('Send request on WhatsApp')}
              </button>

              <p className="text-center text-sm text-[#3c4043]">
                {t('Prefer email?')}{' '}
                <a href={mailtoHref} className="font-medium text-[#0b57d0] hover:underline">
                  {t('Send these details to')} {CONTACT_EMAIL}
                </a>
              </p>
              <p className="text-xs leading-relaxed text-[#5f6368]">
                {t(
                  'We only use these details to help with your repair. This form opens WhatsApp or your email app — nothing is stored on this website.'
                )}
              </p>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
