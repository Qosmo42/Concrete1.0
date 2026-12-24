import { renderPage } from '@/lib/site';

export const metadata = {
  title: 'راهنمای ثبت سفارش | پاپیروس',
  description: 'مرحله به مرحله ثبت سفارش محصولات آماده و چاپ اختصاصی در پاپیروس.',
};

export default function GuidePage() {
  const { html } = renderPage('guide', {
    title: metadata.title,
    description: metadata.description,
    active: 'support',
    breadcrumbs: [
      { label: 'خانه', url: '/' },
      { label: 'راهنمای ثبت سفارش', url: '' },
    ],
  });
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}
