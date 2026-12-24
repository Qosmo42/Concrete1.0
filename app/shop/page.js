import { renderPage } from '@/lib/site';

const meta = {
  view: 'shop',
  title: 'فروشگاه محصولات | پاپیروس',
  description:
    'خرید آنلاین ساک دستی، جعبه بسته‌بندی، لیوان کاغذی و محصولات چاپی پاپیروس با قیمت روز و ارسال سراسری.',
  active: 'shop',
  breadcrumbs: [
    { label: 'خانه', url: '/' },
    { label: 'فروشگاه', url: '' },
  ],
};

export const metadata = {
  title: meta.title,
  description: meta.description,
};

export default function ShopPage() {
  const { html } = renderPage('shop', meta);
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}
