import { renderPage } from '@/lib/site';

export const metadata = {
  title: 'وبلاگ پاپیروس | راهنمای چاپ و بسته‌بندی',
  description: 'مقالات پاپیروس درباره بسته‌بندی، انتخاب کاغذ، چاپ اختصاصی و طراحی اقلام برند.',
};

export default function BlogPage() {
  const { html } = renderPage('blog', {
    title: metadata.title,
    description: metadata.description,
    active: 'blog',
    breadcrumbs: [
      { label: 'خانه', url: '/' },
      { label: 'وبلاگ', url: '' },
    ],
  });
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}
