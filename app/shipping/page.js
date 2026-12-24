import { renderPage } from '@/lib/site';

export const metadata = {
  title: 'شرایط ارسال و مرجوعی | پاپیروس',
  description: 'زمان‌بندی ارسال، هزینه‌ها و شرایط مرجوعی سفارش‌های پاپیروس.',
};

export default function ShippingPage() {
  const { html } = renderPage('shipping', {
    title: metadata.title,
    description: metadata.description,
    active: 'support',
    breadcrumbs: [
      { label: 'خانه', url: '/' },
      { label: 'شرایط ارسال و مرجوعی', url: '' },
    ],
  });
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}
