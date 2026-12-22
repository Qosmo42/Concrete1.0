interface CfEnv {
  ADMIN_EMAIL?: string;
  ADMIN_PASSWORD?: string;
}

interface CfContext {
  request: Request;
  env: CfEnv;
}

function timingSafeEqualString(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const aBytes = enc.encode(a);
  const bBytes = enc.encode(b);
  if (aBytes.length !== bBytes.length) return false;
  let diff = 0;
  for (let i = 0; i < aBytes.length; i++) {
    diff |= aBytes[i] ^ bBytes[i];
  }
  return diff === 0;
}

const CORS_HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export async function onRequestOptions(): Promise<Response> {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function onRequestPost(context: CfContext): Promise<Response> {
  try {
    const parsed = (await context.request.json().catch(() => ({}))) as {
      email?: string;
      password?: string;
    };
    const emailRaw = String(parsed.email || '').trim().toLowerCase();
    const passRaw = String(parsed.password || '');
    const expectedEmail = (context.env?.ADMIN_EMAIL || 'vivekchoudhary5606@gmail.com')
      .trim()
      .toLowerCase();
    const expectedPass = context.env?.ADMIN_PASSWORD || 'monu5454';

    const emailMatch = timingSafeEqualString(emailRaw, expectedEmail);
    const passMatch = timingSafeEqualString(passRaw, expectedPass);

    if (!emailMatch || !passMatch) {
      return new Response(JSON.stringify({ matched: false }), {
        status: 200,
        headers: CORS_HEADERS,
      });
    }

    return new Response(
      JSON.stringify({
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
      { status: 200, headers: CORS_HEADERS }
    );
  } catch {
    return new Response(JSON.stringify({ matched: false }), {
      status: 400,
      headers: CORS_HEADERS,
    });
  }
}
