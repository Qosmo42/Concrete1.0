import { notFound } from 'next/navigation';
import { renderPage } from '@/lib/site';
import { getProduct, getProducts } from '@/lib/db';

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const product = getProduct(slug);
  if (!product) return {};
  return { title: `${product.name} | پاپیروس`, description: product.short };
}

export default async function ProductPage({ params }) {
  const { slug } = await params;
  const product = getProduct(slug);
  if (!product) notFound();
  const related = getProducts()
    .filter((item) => item.category === product.category && item.slug !== product.slug)
    .slice(0, 3);
  const { html } = renderPage('product', {
    title: `${product.name} | پاپیروس`,
    description: product.short,
    active: 'shop',
    data: { product, related },
    breadcrumbs: [
      { label: 'خانه', url: '/' },
      { label: 'فروشگاه', url: '/shop' },
      { label: product.categoryShort, url: product.categoryUrl },
      { label: product.name, url: '' },
    ],
  });
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}
