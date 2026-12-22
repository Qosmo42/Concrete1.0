import crypto from 'crypto';

interface VercelRequestLike {
  method?: string;
  body?: unknown;
}

interface VercelResponseLike {
  status: (code: number) => VercelResponseLike;
  setHeader: (name: string, value: string) => void;
  json: (body: unknown) => void;
  end: () => void;
}

export default function handler(req: VercelRequestLike, res: VercelResponseLike) {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ matched: false, error: 'Method not allowed' });
    return;
  }

  try {
    const rawBody =
      typeof req.body === 'string'
        ? (JSON.parse(req.body || '{}') as { email?: string; password?: string })
        : ((req.body || {}) as { email?: string; password?: string });

    const emailRaw = String(rawBody.email || '').trim().toLowerCase();
    const passRaw = String(rawBody.password || '');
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
      res.status(200).json({ matched: false });
      return;
    }

    res.status(200).json({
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
    });
  } catch {
    res.status(400).json({ matched: false });
  }
}
