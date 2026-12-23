import { GoogleGenAI } from '@google/genai';
import type { RiskAnalysisResult } from './riskEngine.ts';

const apiKey = process.env.GEMINI_API_KEY;

const ai = apiKey
  ? new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

const LANGUAGE_NAMES: Record<string, string> = {
  en: 'English',
  ta: 'Tamil',
  hi: 'Hindi',
  te: 'Telugu',
  ml: 'Malayalam',
  kn: 'Kannada',
  bn: 'Bengali',
  mr: 'Marathi',
  gu: 'Gujarati',
  pa: 'Punjabi',
  or: 'Odia',
  ur: 'Urdu',
};

export async function generateRiskExplanationWithAI(
  result: RiskAnalysisResult,
  language: string,
  amount: number
): Promise<{ explanation: string; usedGemini: boolean; error?: string }> {
  if (!ai) {
    return { explanation: result.aiExplanation, usedGemini: false };
  }

  const langName = LANGUAGE_NAMES[language] || 'English';
  const prompt = `Explain this digital wallet payment risk assessment in simple, calm, accessible ${langName} for everyday and elderly users. Keep it to 2 concise sentences. Do NOT claim to be a trained ML classifier — refer to the checks honestly.

Amount: ₹${amount}
Recipient: ${result.recipientInfo.name} (${result.recipientInfo.mobile})
Risk Score: ${result.riskScore}/100 (${result.riskStatus})
Key Factors: ${result.features.map((f) => `${f.name}: ${f.impact >= 0 ? '+' : ''}${f.impact} (${f.value})`).join('; ')}
Alerts: ${result.alerts.join(' | ') || 'None'}
Action: ${result.blocked ? 'Transfer BLOCKED for safety' : 'Allowed with user confirmation & PIN'}`;

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      system_instruction:
        'You are the safety explainer for AccessiblePay AI, an inclusive demo payment wallet. Speak clearly, warmly, and without jargon. Never declare unverified community reports as proven fraud.',
      generation_config: { thinking_level: 'low' },
      store: false,
    });
    const text = interaction.output_text?.trim();
    if (text) {
      return { explanation: text, usedGemini: true };
    }
    return { explanation: result.aiExplanation, usedGemini: false };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gemini API unavailable';
    return { explanation: result.aiExplanation, usedGemini: false, error: msg };
  }
}

export interface ParsedVoiceCommand {
  intent:
    | 'send_money'
    | 'check_balance'
    | 'show_history'
    | 'open_wallet'
    | 'receive_money'
    | 'search_recipient'
    | 'explain_risk'
    | 'change_language'
    | 'navigate'
    | 'unknown';
  amount: number | null;
  recipientMobile: string | null;
  recipientName: string | null;
  targetScreen: string | null;
  targetLanguage: string | null;
  reply: string;
  usedGemini: boolean;
  requiresConfirmation: boolean;
}

function deterministicVoiceFallback(
  transcript: string,
  language: string,
  contacts: Array<{ full_name: string; mobile: string }>
): ParsedVoiceCommand {
  const lower = transcript.toLowerCase();
  const digitsMatch = transcript.match(/\b(\d{10})\b/);
  const amountMatch = transcript.match(/(?:₹|rs\.?|rupees?|inr|\bsend\b|\bpay\b|அனுப்பு|भेजो)\s*(\d+(?:\.\d{1,2})?)|(\d+(?:\.\d{1,2})?)\s*(?:₹|rs\.?|rupees?|ரூபாய்|रुपये)/i);
  const parsedAmount = amountMatch ? Number(amountMatch[1] || amountMatch[2]) : null;
  const matchedContact = contacts.find((c) => lower.includes(c.full_name.toLowerCase().split(' ')[0]));

  if (lower.includes('balance') || lower.includes('இருப்பு') || lower.includes('बैलेंस') || lower.includes('money left')) {
    return {
      intent: 'check_balance',
      amount: null,
      recipientMobile: null,
      recipientName: null,
      targetScreen: 'wallet',
      targetLanguage: null,
      reply: language === 'ta' ? 'உங்கள் வாலட் இருப்பை இப்போது காண்பிக்கிறேன்.' : 'Let me show your current wallet balance.',
      usedGemini: false,
      requiresConfirmation: false,
    };
  }

  if (lower.includes('history') || lower.includes('transaction') || lower.includes('வரலாறு') || lower.includes('इतिहास') || lower.includes('last five')) {
    return {
      intent: 'show_history',
      amount: null,
      recipientMobile: null,
      recipientName: null,
      targetScreen: 'history',
      targetLanguage: null,
      reply: language === 'ta' ? 'உங்கள் பரிவர்த்தனை வரலாற்றை திறக்கிறேன்.' : 'Opening your recent transaction history.',
      usedGemini: false,
      requiresConfirmation: false,
    };
  }

  if (lower.includes('receive') || lower.includes('qr') || lower.includes('பெறு') || lower.includes('प्राप्त')) {
    return {
      intent: 'receive_money',
      amount: null,
      recipientMobile: null,
      recipientName: null,
      targetScreen: 'receive',
      targetLanguage: null,
      reply: 'Opening your Receive Money screen and personal QR code.',
      usedGemini: false,
      requiresConfirmation: false,
    };
  }

  if (lower.includes('safe') || lower.includes('risk') || lower.includes('fraud') || lower.includes('பாதுகாப்பு')) {
    return {
      intent: 'explain_risk',
      amount: null,
      recipientMobile: digitsMatch ? digitsMatch[1] : null,
      recipientName: matchedContact ? matchedContact.full_name : null,
      targetScreen: 'scam_alerts',
      targetLanguage: null,
      reply: 'You can review recipient safety ratings and AI risk scores here before entering your PIN.',
      usedGemini: false,
      requiresConfirmation: false,
    };
  }

  if (lower.includes('tamil') || lower.includes('தமிழ்')) {
    return {
      intent: 'change_language',
      amount: null,
      recipientMobile: null,
      recipientName: null,
      targetScreen: null,
      targetLanguage: 'ta',
      reply: 'மொழியை தமிழுக்கு மாற்றுகிறேன்.',
      usedGemini: false,
      requiresConfirmation: false,
    };
  }

  if (lower.includes('hindi') || lower.includes('हिन्दी') || lower.includes('हिंदी')) {
    return {
      intent: 'change_language',
      amount: null,
      recipientMobile: null,
      recipientName: null,
      targetScreen: null,
      targetLanguage: 'hi',
      reply: 'भाषा को हिन्दी में बदला जा रहा है।',
      usedGemini: false,
      requiresConfirmation: false,
    };
  }

  if (lower.includes('english')) {
    return {
      intent: 'change_language',
      amount: null,
      recipientMobile: null,
      recipientName: null,
      targetScreen: null,
      targetLanguage: 'en',
      reply: 'Switching language to English.',
      usedGemini: false,
      requiresConfirmation: false,
    };
  }

  if (
    lower.includes('send') ||
    lower.includes('pay') ||
    lower.includes('transfer') ||
    lower.includes('அனுப்பு') ||
    lower.includes('பணம்') ||
    lower.includes('भेज')
  ) {
    const mobile = digitsMatch ? digitsMatch[1] : matchedContact ? matchedContact.mobile : null;
    const name = matchedContact ? matchedContact.full_name : null;
    return {
      intent: 'send_money',
      amount: parsedAmount && parsedAmount > 0 ? parsedAmount : null,
      recipientMobile: mobile,
      recipientName: name,
      targetScreen: 'send',
      targetLanguage: null,
      reply:
        mobile && parsedAmount
          ? language === 'ta'
            ? `${mobile} என்ற எண்ணிற்கு ₹${parsedAmount} அனுப்ப தயாராக உள்ளேன். உறுதிப்படுத்தி PIN உள்ளிடவும்.`
            : `I prepared a draft payment of ₹${parsedAmount} to ${name || mobile}. Please review the AI risk check and enter your PIN to confirm.`
          : 'Opening Send Money. Please specify the recipient mobile number and amount.',
      usedGemini: false,
      requiresConfirmation: true,
    };
  }

  if (lower.includes('wallet')) {
    return {
      intent: 'open_wallet',
      amount: null,
      recipientMobile: null,
      recipientName: null,
      targetScreen: 'wallet',
      targetLanguage: null,
      reply: 'Opening your digital wallet.',
      usedGemini: false,
      requiresConfirmation: false,
    };
  }

  return {
    intent: 'unknown',
    amount: null,
    recipientMobile: null,
    recipientName: null,
    targetScreen: null,
    targetLanguage: null,
    reply:
      'I did not catch that payment command. Try saying "Check my wallet balance", "Send 100 rupees to 9123456780", or "Show my transaction history".',
    usedGemini: false,
    requiresConfirmation: false,
  };
}

export async function parseVoiceCommandWithAI(
  transcript: string,
  language: string,
  contacts: Array<{ full_name: string; mobile: string }>
): Promise<ParsedVoiceCommand> {
  if (!ai) {
    return deterministicVoiceFallback(transcript, language, contacts);
  }

  const langName = LANGUAGE_NAMES[language] || 'English';
  const contactList = contacts.map((c) => `${c.full_name}: ${c.mobile}`).join(', ');

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: `Parse this user voice command for AccessiblePay AI payment wallet.
Current Language: ${langName} (${language})
Known Demo Contacts: ${contactList}
Transcript: "${transcript}"

Allowed intents: send_money, check_balance, show_history, open_wallet, receive_money, search_recipient, explain_risk, change_language, navigate, unknown.
Allowed targetScreen values: home, wallet, send, receive, scan_qr, my_qr, history, cards, scam_alerts, converter, offline, analytics, notifications, profile, accessibility, languages.
Allowed targetLanguage codes: en, ta, hi, te, ml, kn, bn, mr, gu, pa, or, ur.
IMPORTANT: Never execute payment automatically. If intent is send_money, set requiresConfirmation=true and remind user in 'reply' (in ${langName}) to review AI risk check and enter PIN.`,
      system_instruction:
        'You are the multilingual NLP voice router for AccessiblePay AI. Support Tamil, English, Hindi, and other Indian languages seamlessly. Respond strictly matching the JSON schema.',
      generation_config: { thinking_level: 'low' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            intent: { type: 'string' },
            amount: { type: ['number', 'null'] },
            recipientMobile: { type: ['string', 'null'] },
            recipientName: { type: ['string', 'null'] },
            targetScreen: { type: ['string', 'null'] },
            targetLanguage: { type: ['string', 'null'] },
            reply: { type: 'string' },
            requiresConfirmation: { type: 'boolean' },
          },
          required: ['intent', 'reply', 'requiresConfirmation'],
        },
      },
    });

    const raw = interaction.output_text?.trim();
    if (!raw) return deterministicVoiceFallback(transcript, language, contacts);
    const parsed = JSON.parse(raw);
    return {
      intent: parsed.intent || 'unknown',
      amount: typeof parsed.amount === 'number' && parsed.amount > 0 ? parsed.amount : null,
      recipientMobile: typeof parsed.recipientMobile === 'string' && parsed.recipientMobile.trim() ? parsed.recipientMobile.replace(/\D/g, '').slice(-10) : null,
      recipientName: typeof parsed.recipientName === 'string' ? parsed.recipientName : null,
      targetScreen: typeof parsed.targetScreen === 'string' ? parsed.targetScreen : null,
      targetLanguage: typeof parsed.targetLanguage === 'string' ? parsed.targetLanguage : null,
      reply: typeof parsed.reply === 'string' ? parsed.reply : 'Command understood.',
      usedGemini: true,
      requiresConfirmation: Boolean(parsed.requiresConfirmation) || parsed.intent === 'send_money',
    };
  } catch {
    return deterministicVoiceFallback(transcript, language, contacts);
  }
}
