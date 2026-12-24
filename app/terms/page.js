import { renderPage } from '@/lib/site';

export const metadata = {
  title: 'قوانین و مقررات | پاپیروس',
  description: 'قوانین خرید، سفارش و استفاده از خدمات پاپیروس.',
};

export default function TermsPage() {
  const { html } = renderPage('terms', {
    title: metadata.title,
    description: metadata.description,
    active: 'support',
    breadcrumbs: [
      { label: 'خانه', url: '/' },
      { label: 'قوانین و مقررات', url: '' },
    ],
  });
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}
