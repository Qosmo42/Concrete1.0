import { renderPage } from '@/lib/site';
import { getProducts } from '@/lib/db';

export const metadata = {
  title: 'سفارش چاپ اختصاصی | پاپیروس',
  description: 'محصول چاپی خود را انتخاب کنید، مشخصات را تعیین کنید و قیمت را پیش از ثبت سفارش ببینید.',
};

export default function CustomPage() {
  const customProducts = getProducts().filter((product) => product.type === 'custom');
  const { html } = renderPage('custom', {
    title: metadata.title,
    description: metadata.description,
    active: 'custom',
    data: { customProducts },
    breadcrumbs: [
      { label: 'خانه', url: '/' },
      { label: 'سفارش چاپ اختصاصی', url: '' },
    ],
  });
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}
