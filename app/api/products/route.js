import { NextResponse } from 'next/server';
import { getProducts } from '@/lib/db';

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const category = searchParams.get('category');
  const type = searchParams.get('type');
  let products = getProducts();
  if (category) products = products.filter((product) => product.category === category);
  if (type) products = products.filter((product) => product.type === type);
  return NextResponse.json({
    count: products.length,
    products: products.map((product) => ({
      slug: product.slug,
      name: product.name,
      category: product.category,
      type: product.type,
      price: product.price,
      unit: product.unit,
      minQty: product.minQty,
      stock: product.stock,
      url: product.url,
      image: product.image,
    })),
  });
}
