import { renderPage } from '@/lib/site';

export async function generateMetadata() {
  const { meta } = renderPage('home', {
    title: 'پاپیروس | چاپ و بسته‌بندی اختصاصی',
    description:
      'پاپیروس؛ تولیدکننده ساک دستی، جعبه، لیوان کاغذی و محصولات چاپی با کیفیت. سفارش آنلاین محصولات آماده و چاپ اختصاصی با قیمت شفاف.',
    active: 'home',
  });
  return { title: meta.title, description: meta.description };
}

export default function HomePage() {
  const { html } = renderPage('home', {
    title: 'پاپیروس | چاپ و بسته‌بندی اختصاصی',
    description:
      'پاپیروس؛ تولیدکننده ساک دستی، جعبه، لیوان کاغذی و محصولات چاپی با کیفیت. سفارش آنلاین محصولات آماده و چاپ اختصاصی با قیمت شفاف.',
    active: 'home',
  });
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}
