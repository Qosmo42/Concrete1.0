import { renderPage } from '@/lib/site';

export const metadata = {
  title: 'سبد خرید | پاپیروس',
  description: 'مشاهده و ویرایش سبد خرید پاپیروس.',
};

export default function CartPage() {
  const { html } = renderPage('cart', {
    title: metadata.title,
    description: metadata.description,
    active: 'cart',
    breadcrumbs: [
      { label: 'خانه', url: '/' },
      { label: 'سبد خرید', url: '' },
    ],
  });
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}
