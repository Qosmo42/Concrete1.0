import { renderPage } from '@/lib/site';

export const metadata = {
  title: 'درباره پاپیروس | پاپیروس',
  description: 'داستان پاپیروس، رویکرد ما در تولید و بسته‌بندی و تیم پشت برند.',
};

export default function AboutPage() {
  const { html } = renderPage('about', {
    title: metadata.title,
    description: metadata.description,
    active: 'about',
    breadcrumbs: [
      { label: 'خانه', url: '/' },
      { label: 'درباره پاپیروس', url: '' },
    ],
  });
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}
