import { renderPage } from '@/lib/site';

export const metadata = {
  title: 'تسویه حساب | پاپیروس',
  description: 'تکمیل اطلاعات و ثبت سفارش پاپیروس.',
};

export default function CheckoutPage() {
  const { html } = renderPage('checkout', {
    title: metadata.title,
    description: metadata.description,
    active: 'cart',
    breadcrumbs: [
      { label: 'خانه', url: '/' },
      { label: 'سبد خرید', url: '/cart' },
      { label: 'تسویه حساب', url: '' },
    ],
  });
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}
