import {
  CONTAINER_CLASS,
  CONTACT_EMAIL,
  CONTACT_EMAIL_HREF,
  NAV_GROUPS,
  PHONE_DISPLAY,
  PHONE_HREF,
  SHOP_ADDRESS,
} from '../data/siteData';
import { useI18n } from '../i18n';
import { BrandMark, Icon } from './Icon';

export function Footer() {
  const { t } = useI18n();
  return (
    <footer className="bg-[#f8f9fa]">
      <div className={`${CONTAINER_CLASS} py-9`}>
        <div className="grid grid-cols-1 gap-6 border-y border-[#dadce0] py-7 min-[420px]:grid-cols-2 lg:grid-cols-4">
          {NAV_GROUPS.map((group) => (
            <div key={group.name}>
              <h2 className="mb-2 font-medium">{t(group.name)}</h2>
              {group.links.map(([label, href]) => (
                <a
                  key={label}
                  href={href}
                  className="flex min-h-11 w-fit items-center text-sm text-[#3c4043] hover:underline"
                >
                  {t(label)}
                </a>
              ))}
            </div>
          ))}
        </div>

        <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-x-5">
          <a href="#top" className="flex min-h-11 w-fit items-center">
            <BrandMark />
          </a>
          <div className="flex flex-col gap-0.5 text-sm text-[#3c4043] sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-5">
            <a
              href={PHONE_HREF}
              className="inline-flex min-h-10 w-fit items-center gap-2 hover:text-[#0b57d0] hover:underline"
            >
              <Icon name="phone" size={16} />
              <bdi dir="ltr">{PHONE_DISPLAY}</bdi>
            </a>
            <a
              href={CONTACT_EMAIL_HREF}
              className="inline-flex min-h-10 w-fit items-center gap-2 hover:text-[#0b57d0] hover:underline"
            >
              <Icon name="mail" size={16} />
              <span className="break-all">{CONTACT_EMAIL}</span>
            </a>
          </div>
          <p className="flex min-h-11 flex-wrap items-center gap-x-2 text-sm text-[#3c4043]">
            {t('Washing machine repair in Sharjah, UAE')}
          </p>
        </div>

        <p className="mt-1 flex items-start gap-2 text-sm leading-relaxed text-[#3c4043]">
          <span className="mt-0.5 shrink-0 text-[#0b57d0]">
            <Icon name="pin" size={16} />
          </span>
          <span>{SHOP_ADDRESS}</span>
        </p>
      </div>
    </footer>
  );
}
