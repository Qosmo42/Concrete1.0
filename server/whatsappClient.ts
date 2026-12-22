import path from 'node:path';
import fs from 'node:fs';
import QRCode from 'qrcode';
import makeWASocket, {
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
  type WASocket,
} from '@whiskeysockets/baileys';

export type WhatsAppConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'qr'
  | 'connected';

export interface WhatsAppState {
  status: WhatsAppConnectionStatus;
  qrDataUrl: string;
  phoneNumber: string;
  lastError: string;
}

const AUTH_DIR = path.resolve(process.cwd(), 'data', 'whatsapp-auth');

let sock: WASocket | null = null;
let state: WhatsAppState = {
  status: 'disconnected',
  qrDataUrl: '',
  phoneNumber: '',
  lastError: '',
};

export function getWhatsAppStatus(): WhatsAppState {
  return { ...state };
}

export async function startWhatsAppConnection(): Promise<WhatsAppState> {
  if (state.status === 'connected' && sock) {
    return getWhatsAppStatus();
  }
  if (state.status === 'connecting' || state.status === 'qr') {
    return getWhatsAppStatus();
  }

  fs.mkdirSync(AUTH_DIR, { recursive: true });
  state = {
    status: 'connecting',
    qrDataUrl: '',
    phoneNumber: '',
    lastError: '',
  };

  try {
    const { state: authState, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
    const { version } = await fetchLatestBaileysVersion();

    sock = makeWASocket({
      version,
      auth: authState,
      printQRInTerminal: false,
      browser: ['Big Boss CRM', 'Chrome', '120.0.0'],
      syncFullHistory: false,
    });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', async (update) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        try {
          const qrDataUrl = await QRCode.toDataURL(qr, {
            width: 300,
            margin: 2,
          });
          state = {
            status: 'qr',
            qrDataUrl,
            phoneNumber: '',
            lastError: '',
          };
        } catch (err: any) {
          state.lastError = err?.message || 'QR generation failed';
        }
      }

      if (connection === 'open') {
        const jid = sock?.user?.id || '';
        const phone = jid.split(':')[0] || jid.split('@')[0] || '';
        state = {
          status: 'connected',
          qrDataUrl: '',
          phoneNumber: phone ? `+${phone}` : 'Connected',
          lastError: '',
        };
      } else if (connection === 'close') {
        const statusCode = (lastDisconnect?.error as any)?.output?.statusCode;
        const loggedOut = statusCode === DisconnectReason.loggedOut;
        sock = null;
        if (loggedOut) {
          fs.rmSync(AUTH_DIR, { recursive: true, force: true });
          state = {
            status: 'disconnected',
            qrDataUrl: '',
            phoneNumber: '',
            lastError: 'WhatsApp logged out. Scan QR again to reconnect.',
          };
        } else {
          state = {
            status: 'disconnected',
            qrDataUrl: '',
            phoneNumber: '',
            lastError: 'Connection closed. Click Connect to reconnect.',
          };
          // Auto-reconnect if credentials already exist
          if (fs.existsSync(path.join(AUTH_DIR, 'creds.json'))) {
            setTimeout(() => {
              startWhatsAppConnection().catch(() => {});
            }, 2500);
          }
        }
      }
    });
  } catch (err: any) {
    state = {
      status: 'disconnected',
      qrDataUrl: '',
      phoneNumber: '',
      lastError: err?.message || 'Failed to start WhatsApp session',
    };
  }

  return getWhatsAppStatus();
}

export async function disconnectWhatsApp(): Promise<WhatsAppState> {
  try {
    if (sock) {
      await sock.logout().catch(() => {});
      sock = null;
    }
  } finally {
    fs.rmSync(AUTH_DIR, { recursive: true, force: true });
    state = {
      status: 'disconnected',
      qrDataUrl: '',
      phoneNumber: '',
      lastError: '',
    };
  }
  return getWhatsAppStatus();
}

export async function sendWhatsAppDirect(
  rawPhone: string,
  message: string
): Promise<{ ok: boolean; error?: string }> {
  if (state.status !== 'connected' || !sock) {
    return { ok: false, error: 'WhatsApp is not connected. Scan QR first.' };
  }
  const digits = rawPhone.replace(/\D/g, '');
  const normalized = digits.length === 10 ? `91${digits}` : digits;
  if (!normalized) {
    return { ok: false, error: 'Invalid phone number.' };
  }
  const jid = `${normalized}@s.whatsapp.net`;
  await sock.sendMessage(jid, { text: message });
  return { ok: true };
}

export function autoResumeWhatsAppIfPaired(): void {
  if (process.env.VITEST) return;
  if (fs.existsSync(path.join(AUTH_DIR, 'creds.json'))) {
    startWhatsAppConnection().catch(() => {});
  }
}
