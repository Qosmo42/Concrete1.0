import { NextResponse } from 'next/server';
import { getOrder } from '@/lib/db';

export async function GET(_request, { params }) {
  const { id } = await params;
  const order = getOrder(id);
  if (!order) {
    return NextResponse.json({ ok: false, error: 'سفارش پیدا نشد.' }, { status: 404 });
  }
  return NextResponse.json({ ok: true, order });
}
