import { renderPage } from '@/lib/site';

export const metadata = {
  title: 'سوالات متداول | پاپیروس',
  description: 'پاسخ پرسش‌های رایج درباره سفارش، فایل چاپی، ارسال و پرداخت.',
};

export default function FaqPage() {
  const { html } = renderPage('faq', {
    title: metadata.title,
    description: metadata.description,
    active: 'support',
    breadcrumbs: [
      { label: 'خانه', url: '/' },
      { label: 'سوالات متداول', url: '' },
    ],
  });
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}
