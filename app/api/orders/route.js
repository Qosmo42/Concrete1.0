import { NextResponse } from 'next/server';
import { getOrders, getOrder, insertOrder } from '@/lib/db';
import { faNum, money, site } from '@/lib/site';
import { deliveryMethods } from '@/lib/data.mjs';

function persianDate(date = new Date()) {
  const parts = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const part = (type) => parts.find((item) => item.type === type)?.value || '';
  return `${part('year')}/${part('month')}/${part('day')}`;
}

export async function GET() {
  const orders = getOrders().map((order) => ({
    id: order.id,
    date: order.date,
    status: order.status,
    statusLabel: order.statusLabel,
    total: order.total,
    totalLabel: order.totalLabel,
    itemCount: order.itemCount,
    items: order.items,
  }));
  return NextResponse.json({ count: orders.length, orders });
}

export async function POST(request) {
  try {
    const body = await request.json();
    const items = Array.isArray(body.items) ? body.items : [];
    if (!items.length) {
      return NextResponse.json({ ok: false, error: 'سبد خرید خالی است.' }, { status: 400 });
    }

    const cleanItems = items.map((item) => {
      const qty = Math.max(1, Math.round(Number(item.qty) || 1));
      const price = Math.max(0, Math.round(Number(item.price) || 0));
      return {
        slug: String(item.slug || ''),
        name: String(item.name || ''),
        image: String(item.image || ''),
        url: String(item.url || ''),
        unit: String(item.unit || 'عدد'),
        qty,
        price,
        qtyLabel: faNum(qty),
        priceLabel: money(price),
        lineLabel: `${money(price * qty)} تومان`,
        options: String(item.optionsText || ''),
      };
    });

    const subtotal = cleanItems.reduce((sum, item) => sum + item.price * item.qty, 0);
    const method = deliveryMethods.find((entry) => entry.id === body.delivery) || deliveryMethods[0];
    let shipping = method.price || 0;
    if (method.freeOver && subtotal >= site.shippingThreshold) shipping = 0;
    const total = subtotal + shipping;
    const date = persianDate();

    let id;
    do {
      id = `PAP-${Math.floor(10000 + Math.random() * 89999)}`;
    } while (getOrder(id));

    const itemCount = cleanItems.reduce((sum, item) => sum + item.qty, 0);
    const tracking = [
      { title: 'ثبت سفارش', date, done: true },
      { title: 'تأیید فایل و پیش‌فاکتور', date: 'در انتظار بررسی', done: false, current: true },
      { title: 'در حال تولید', date: '—', done: false },
      { title: 'ارسال', date: '—', done: false },
      { title: 'تحویل', date: '—', done: false },
    ];

    const order = {
      id,
      date,
      status: 'in-production',
      statusLabel: 'در حال تولید',
      statusTone: 'progress',
      total,
      totalLabel: `${money(total)} تومان`,
      subtotal,
      shipping,
      shippingLabel: shipping === 0 ? 'رایگان' : `${money(shipping)} تومان`,
      itemCount,
      itemCountLabel: `${faNum(itemCount)} عدد`,
      delivery: method.id,
      deliveryTitle: method.title,
      payment: String(body.payment || 'online'),
      paymentLabel: String(body.paymentLabel || 'پرداخت آنلاین'),
      customer: body.customer || {},
      note: String(body.note || ''),
      items: cleanItems,
      tracking,
    };

    insertOrder(order);
    return NextResponse.json({
      ok: true,
      order: { id: order.id, totalLabel: order.totalLabel, paymentLabel: order.paymentLabel },
    });
  } catch {
    return NextResponse.json({ ok: false, error: 'خطا در ثبت سفارش.' }, { status: 500 });
  }
}
