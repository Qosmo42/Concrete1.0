import { renderPage } from '@/lib/site';

export const metadata = {
  title: 'تماس با پاپیروس | پاپیروس',
  description: 'راه‌های ارتباط با پاپیروس، آدرس کارگاه و فرم ارسال پیام.',
};

export default function ContactPage() {
  const { html } = renderPage('contact', {
    title: metadata.title,
    description: metadata.description,
    active: 'contact',
    breadcrumbs: [
      { label: 'خانه', url: '/' },
      { label: 'تماس با ما', url: '' },
    ],
  });
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}
