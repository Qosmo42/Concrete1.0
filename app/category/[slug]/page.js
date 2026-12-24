import { notFound } from 'next/navigation';
import { renderPage } from '@/lib/site';
import { getCategory, getCategories, getProductsByCategory } from '@/lib/db';

function build(slug) {
  const category = getCategory(slug);
  if (!category) return null;
  return {
    category,
    categoryProducts: getProductsByCategory(slug),
    categories: getCategories(),
  };
}

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const category = getCategory(slug);
  if (!category) return {};
  return { title: `${category.name} | فروشگاه پاپیروس`, description: category.description };
}

export default async function CategoryPage({ params }) {
  const { slug } = await params;
  const data = build(slug);
  if (!data) notFound();
  const { html } = renderPage('category', {
    title: `${data.category.name} | فروشگاه پاپیروس`,
    description: data.category.description,
    active: 'shop',
    data,
    breadcrumbs: [
      { label: 'خانه', url: '/' },
      { label: 'فروشگاه', url: '/shop' },
      { label: data.category.name, url: '' },
    ],
  });
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}
