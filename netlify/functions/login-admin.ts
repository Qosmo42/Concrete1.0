import crypto from 'crypto';

interface NetlifyEvent {
  httpMethod?: string;
  body?: string | null;
}

export async function handler(event: NetlifyEvent) {
  const headers = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  };

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers, body: '' };
  }

  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      headers,
      body: JSON.stringify({ matched: false, error: 'Method not allowed' }),
    };
  }

  try {
    const parsed = JSON.parse(event.body || '{}') as { email?: string; password?: string };
    const emailRaw = String(parsed.email || '').trim().toLowerCase();
    const passRaw = String(parsed.password || '');
    const expectedEmail = (process.env.ADMIN_EMAIL || 'vivekchoudhary5606@gmail.com')
      .trim()
      .toLowerCase();
    const expectedPass = process.env.ADMIN_PASSWORD || 'monu5454';

    const emailMatch =
      emailRaw.length === expectedEmail.length &&
      crypto.timingSafeEqual(Buffer.from(emailRaw), Buffer.from(expectedEmail));
    const passMatch =
      passRaw.length === expectedPass.length &&
      crypto.timingSafeEqual(Buffer.from(passRaw), Buffer.from(expectedPass));

    if (!emailMatch || !passMatch) {
      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({ matched: false }),
      };
    }

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        matched: true,
        user: {
          id: 'admin_cremastamp',
          name: 'Platform Admin',
          email: expectedEmail,
          phone: '',
          role: 'super_admin',
          active: true,
          createdAt: new Date().toISOString(),
        },
      }),
    };
  } catch {
    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({ matched: false }),
    };
  }
}
