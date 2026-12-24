import { renderPage } from '@/lib/site';

export const metadata = {
  title: 'حساب کاربری | پاپیروس',
  description: 'اطلاعات حساب، تاریخچه سفارش‌ها و پیگیری وضعیت سفارش.',
};

export default function AccountPage() {
  const { html } = renderPage('account', {
    title: metadata.title,
    description: metadata.description,
    active: 'account',
    breadcrumbs: [
      { label: 'خانه', url: '/' },
      { label: 'حساب کاربری', url: '' },
    ],
  });
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}
