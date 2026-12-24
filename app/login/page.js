import { renderPage } from '@/lib/site';

export const metadata = {
  title: 'ورود و ثبت‌نام | پاپیروس',
  description: 'ورود به حساب کاربری پاپیروس یا ساخت حساب جدید.',
};

export default function LoginPage() {
  const { html } = renderPage('login', {
    title: metadata.title,
    description: metadata.description,
    active: 'account',
    breadcrumbs: [
      { label: 'خانه', url: '/' },
      { label: 'ورود و ثبت‌نام', url: '' },
    ],
  });
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}
