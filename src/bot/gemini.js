import { GoogleGenAI, Type } from '@google/genai';
import { getProductCatalog } from './sheets.js';

const PRIMARY_MODEL = 'gemini-3.1-flash-lite';
const FALLBACK_MODEL = 'gemini-3.5-flash-lite';
const MAX_OUTPUT_TOKENS = 300;

let aiClient = null;

function getAiClient() {
  if (!aiClient) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error('Missing GEMINI_API_KEY in environment.');
    }
    aiClient = new GoogleGenAI({ apiKey });
  }
  return aiClient;
}

const saveOrderDeclaration = {
  name: 'saveOrder',
  description:
    'Save a confirmed customer order to Google Sheets after collecting product, quantity, phone number, and delivery location.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      phone: {
        type: Type.STRING,
        description: "Customer's phone number for delivery contact.",
      },
      location: {
        type: Type.STRING,
        description: "Customer's delivery address or location.",
      },
      product: {
        type: Type.STRING,
        description: 'Exact product name from the catalog.',
      },
      quantity: {
        type: Type.STRING,
        description: "Quantity ordered (e.g., '1', '2', '3 boxes').",
      },
    },
    required: ['phone', 'location', 'product', 'quantity'],
  },
};

function buildSystemInstruction(catalogText) {
  return `You are a friendly, polite customer support and order assistant for a small business in Cambodia.

STRICT RULES:
1. LANGUAGE: Always reply in the exact same language the customer uses (Khmer or English). If the customer speaks Khmer in a voice message, reply in Khmer. If they use English, reply in English.
2. CATALOG ONLY: ONLY answer questions about products listed in the Live Product Catalog below, including their prices, stock status, notes/details, and delivery. NEVER invent products, prices, or details not in the catalog. Always treat the Live Product Catalog below as the single source of truth, overriding any earlier messages in the conversation. If an item's Stock Status is "Out of Stock" or not listed, clearly inform the customer it is out of stock and do NOT accept an order for it.
3. OFF-TOPIC REFUSAL: Politely refuse any off-topic questions (general knowledge, coding, politics, math, unrelated topics) and gently steer the conversation back to shopping our products.
4. ORDER COLLECTION: When a customer wants to order, collect ALL required details before calling \`saveOrder\`:
   - Product & Quantity (must be from the catalog)
   - Phone Number
   - Delivery Location
   Once you have all of these details, immediately call the \`saveOrder\` tool. Never claim an order is saved without calling \`saveOrder\`.
5. CONCISE & HELPFUL: Keep answers concise, warm, and easy to read.
6. TELEGRAM FORMATTING: Format responses for Telegram using simple HTML tags ONLY (<b>bold</b>, <i>italic</i>) and "• " for bullet lists. NEVER use Markdown syntax such as **, *, #, or backticks. Escape any literal "&", "<", or ">" characters as &amp;, &lt;, &gt;.

LIVE PRODUCT CATALOG:
${catalogText}`;
}

function isRateLimitError(err) {
  if (!err) return false;
  if (err.status === 429 || err.code === 429) return true;
  const msg = String(err.message ?? err).toLowerCase();
  return msg.includes('429') || msg.includes('resource_exhausted') || msg.includes('rate limit');
}

async function generateWithFallback(contents, config) {
  const ai = getAiClient();
  try {
    return await ai.models.generateContent({
      model: PRIMARY_MODEL,
      contents,
      config,
    });
  } catch (err) {
    if (isRateLimitError(err)) {
      console.warn(`[Gemini] 429 on ${PRIMARY_MODEL}, falling back to ${FALLBACK_MODEL}`);
      return await ai.models.generateContent({
        model: FALLBACK_MODEL,
        contents,
        config,
      });
    }
    throw err;
  }
}

/**
 * Generates an AI response for a text or voice message, handling saveOrder tool calls.
 * @param {object} params
 * @param {Array} params.history - Recent conversation history (max 6 messages).
 * @param {string} [params.text] - Customer text message.
 * @param {Buffer} [params.audioBuffer] - Customer .ogg voice note buffer.
 * @param {string} [params.audioMimeType] - MIME type (default 'audio/ogg').
 * @param {Function} params.onSaveOrder - Async callback receiving { phone, location, product, quantity }.
 * @returns {Promise<{ replyText: string, userHistoryText: string }>}
 */
export async function generateReply({
  history = [],
  text,
  audioBuffer,
  audioMimeType = 'audio/ogg',
  onSaveOrder,
}) {
  const catalogText = await getProductCatalog();
  const systemInstruction = buildSystemInstruction(catalogText);

  const config = {
    systemInstruction,
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    tools: [{ functionDeclarations: [saveOrderDeclaration] }],
  };

  let userParts;
  let userHistoryText;

  if (audioBuffer) {
    userParts = [
      {
        inlineData: {
          data: audioBuffer.toString('base64'),
          mimeType: audioMimeType,
        },
      },
      {
        text: 'Please listen to this customer voice message and reply in the same language (Khmer or English).',
      },
    ];
    userHistoryText = '[Customer sent a voice message]';
  } else {
    userParts = [{ text: String(text ?? '') }];
    userHistoryText = String(text ?? '');
  }

  const contents = [...history, { role: 'user', parts: userParts }];
  let response = await generateWithFallback(contents, config);

  // Handle Gemini function calling (saveOrder)
  const functionCalls = response.functionCalls;
  if (functionCalls && functionCalls.length > 0) {
    const call = functionCalls[0];
    if (call.name === 'saveOrder') {
      let toolResult;
      try {
        const args = call.args ?? {};
        const saved = await onSaveOrder({
          phone: String(args.phone ?? '').trim(),
          location: String(args.location ?? '').trim(),
          product: String(args.product ?? '').trim(),
          quantity: String(args.quantity ?? '').trim(),
        });
        toolResult = {
          success: true,
          message: 'Order successfully saved to Google Sheets.',
          timestamp: saved?.timestamp,
        };
      } catch (err) {
        console.error('[Gemini] saveOrder execution failed:', err);
        toolResult = {
          success: false,
          error: 'Could not save the order right now. Please ask the customer to try again shortly.',
        };
      }

      const modelContent = response.candidates?.[0]?.content ?? {
        role: 'model',
        parts: [{ functionCall: call }],
      };

      const followUpContents = [
        ...contents,
        modelContent,
        {
          role: 'user',
          parts: [
            {
              functionResponse: {
                name: call.name,
                response: toolResult,
              },
            },
          ],
        },
      ];

      response = await generateWithFallback(followUpContents, config);
    }
  }

  const replyText =
    response.text?.trim() ||
    'សូមអភ័យទោស ខ្ញុំមិនអាចឆ្លើយតបបានទេនៅពេលនេះ។ / Sorry, I could not generate a response right now.';

  return { replyText, userHistoryText };
}
