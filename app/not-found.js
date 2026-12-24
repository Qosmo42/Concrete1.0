import { renderPage } from '@/lib/site';

export default function NotFound() {
  const { html } = renderPage('404', {
    title: 'صفحه پیدا نشد | پاپیروس',
    description: 'این صفحه در پاپیروس وجود ندارد.',
    active: '',
  });
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}
