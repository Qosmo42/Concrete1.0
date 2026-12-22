import { ImapFlow } from 'imapflow';
import nodemailer from 'nodemailer';
import type { EmailPanelState, EmailSummaryItem } from '../src/types';
import { APP_MODE, GMAIL_APP_PASSWORD, GMAIL_USER } from './config';

function isEmailConfigured(): boolean {
  return Boolean(GMAIL_USER && GMAIL_APP_PASSWORD);
}

export async function readInboxSummary(limit = 8): Promise<EmailPanelState> {
  if (APP_MODE === 'DEMO') {
    return {
      unreadCount: 3,
      lastChecked: Date.now(),
      configured: true,
      items: [
        {
          id: 'demo-mail-1',
          from: 'Tariq Mahmood <tariq@northstar.pk>',
          subject: 'Q4 Design Sprint Review Notes',
          date: '09:42 AM',
          snippet: 'Salam, please check the updated slides before our 3 PM sync.',
          unread: true,
        },
        {
          id: 'demo-mail-2',
          from: 'Ayesha Khan <ayesha@studioflow.io>',
          subject: 'Client feedback on prototype v2',
          date: '08:15 AM',
          snippet: 'They loved the dark HUD direction and asked for mobile refinements.',
          unread: true,
        },
        {
          id: 'demo-mail-3',
          from: 'GitHub <noreply@github.com>',
          subject: '[jarvis-pc] Build succeeded on main',
          date: 'Yesterday',
          snippet: 'All checks passed cleanly in 42 seconds.',
          unread: true,
        },
        {
          id: 'demo-mail-4',
          from: 'Cloud Digest <digest@cloudhost.example>',
          subject: 'Monthly usage summary',
          date: 'Dec 18',
          snippet: 'Your December estimate is within the free tier.',
          unread: false,
        },
      ],
    };
  }

  if (!isEmailConfigured()) {
    return {
      unreadCount: 0,
      items: [],
      lastChecked: Date.now(),
      configured: false,
      error: 'Set GMAIL_USER and GMAIL_APP_PASSWORD in .env to read your Gmail inbox.',
    };
  }

  const client = new ImapFlow({
    host: 'imap.gmail.com',
    port: 993,
    secure: true,
    auth: {
      user: GMAIL_USER,
      pass: GMAIL_APP_PASSWORD,
    },
    logger: false,
  });

  try {
    await client.connect();
    const lock = await client.getMailboxLock('INBOX', { readOnly: true });
    try {
      const status = await client.status('INBOX', { unseen: true, messages: true });
      const total = status && typeof status === 'object' ? status.messages || 0 : 0;
      const unseenCount = status && typeof status === 'object' ? status.unseen || 0 : 0;
      const items: EmailSummaryItem[] = [];

      if (total > 0) {
        const start = Math.max(1, total - limit + 1);
        for await (const msg of client.fetch(`${start}:${total}`, {
          envelope: true,
          flags: true,
          uid: true,
        })) {
          const fromObj = msg.envelope?.from?.[0];
          const fromLabel = fromObj
            ? fromObj.name
              ? `${fromObj.name} <${fromObj.address || ''}>`
              : fromObj.address || 'Unknown'
            : 'Unknown';
          const unread = !msg.flags?.has('\\Seen');
          items.unshift({
            id: String(msg.uid),
            from: fromLabel,
            subject: msg.envelope?.subject || '(No subject)',
            date: msg.envelope?.date
              ? new Date(msg.envelope.date).toLocaleString([], {
                  month: 'short',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : '',
            snippet: unread ? 'Unread message (read-only header fetch).' : 'Read message.',
            unread,
          });
        }
      }

      return {
        unreadCount: unseenCount,
        items,
        lastChecked: Date.now(),
        configured: true,
      };
    } finally {
      lock.release();
    }
  } catch (err) {
    return {
      unreadCount: 0,
      items: [],
      lastChecked: Date.now(),
      configured: true,
      error: `Gmail IMAP error: ${(err as Error).message}`,
    };
  } finally {
    await client.logout().catch(() => {});
  }
}

export async function sendEmailSmtp(
  to: string,
  subject: string,
  body: string
): Promise<{ ok: boolean; message: string }> {
  const cleanTo = to.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanTo)) {
    return { ok: false, message: 'Invalid recipient email address.' };
  }

  if (APP_MODE === 'DEMO') {
    return {
      ok: true,
      message: `[DEMO] Email to ${cleanTo} ("${subject}") simulated after approval.`,
    };
  }

  if (!isEmailConfigured()) {
    return {
      ok: false,
      message: 'GMAIL_USER or GMAIL_APP_PASSWORD is missing in .env.',
    };
  }

  try {
    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: GMAIL_USER,
        pass: GMAIL_APP_PASSWORD,
      },
    });

    await transporter.sendMail({
      from: GMAIL_USER,
      to: cleanTo,
      subject: subject.trim(),
      text: body,
    });
    return { ok: true, message: `Email sent to ${cleanTo}.` };
  } catch (err) {
    return { ok: false, message: `Gmail SMTP send failed: ${(err as Error).message}` };
  }
}
