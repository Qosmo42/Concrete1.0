import { NextResponse } from 'next/server';
import { insertMessage } from '@/lib/db';

export async function POST(request) {
  try {
    const body = await request.json();
    const name = String(body.name || '').trim();
    const phone = String(body.phone || '').trim();
    const text = String(body.body || '').trim();
    if (!name || !phone || !text) {
      return NextResponse.json({ ok: false, error: 'نام، شماره تماس و متن پیام الزامی است.' }, { status: 400 });
    }
    const saved = insertMessage({
      type: String(body.type || 'contact'),
      name,
      phone,
      email: String(body.email || ''),
      subject: String(body.subject || ''),
      body: text,
    });
    return NextResponse.json({ ok: true, id: saved.id });
  } catch {
    return NextResponse.json({ ok: false, error: 'خطا در ثبت پیام.' }, { status: 500 });
  }
}
