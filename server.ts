import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { z } from 'zod';
import { GoogleGenAI } from '@google/genai';
import { createCarDataSource } from './src/lib/data-source.ts';
import type { CarFilterParams, LeadInquiry, TestDriveBooking } from './src/types/index.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT ?? 3000);
const isProduction = process.env.NODE_ENV === 'production';
const carRepo = createCarDataSource(process.env.DATA_SOURCE ?? 'seed');

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function getCloudinaryConfig(): { cloudName: string; apiKey: string; apiSecret: string } | null {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
  if (!cloudName || !apiKey || !apiSecret) return null;
  return { cloudName, apiKey, apiSecret };
}

export const SHOWROOM_TIME_SLOTS = [
  '09:30 AM',
  '11:00 AM',
  '12:30 PM',
  '02:00 PM',
  '03:30 PM',
  '05:00 PM',
  '06:30 PM',
];

// Runtime in-memory records synced with n8n MCP tools when N8N_WEBHOOK_URL is configured.
const testDriveBookings: TestDriveBooking[] = [];
const leadInquiries: LeadInquiry[] = [];

const testDriveSchema = z
  .object({
    carId: z.string().trim().min(1, 'Please select a vehicle'),
    date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Please choose a valid date'),
    timeSlot: z.string().trim().min(2, 'Please pick a time slot').optional(),
    slot: z.string().trim().min(2, 'Please pick a time slot').optional(),
    name: z.string().trim().min(2, 'Full name is required').max(120),
    phone: z.string().trim().min(7, 'Valid phone number is required').max(30),
    email: z.string().trim().email('Valid email address is required').max(160),
    notes: z.string().trim().max(600).optional(),
  })
  .refine((d) => Boolean(d.timeSlot || d.slot), {
    message: 'Please pick a time slot',
    path: ['timeSlot'],
  });

const leadSchema = z
  .object({
    name: z.string().trim().min(2, 'Full name is required').max(120),
    email: z.string().trim().email('Valid email address is required').max(160),
    phone: z.string().trim().max(30).optional().default(''),
    interestedCar: z.string().trim().max(180).optional().default(''),
    budget: z.string().trim().max(80).optional().default(''),
    subject: z.string().trim().max(140).optional().default(''),
    notes: z.string().trim().max(2000).optional().default(''),
    message: z.string().trim().max(2000).optional().default(''),
    source: z.enum(['contact', 'finance', 'assistant']).default('contact'),
  })
  .refine((d) => (d.notes || d.message).trim().length >= 3, {
    message: 'Please include a short note or message',
    path: ['notes'],
  });

const researchSchema = z.object({
  query: z.string().trim().min(2, 'Enter a car or research question').max(220),
});

function isBlockedWebhookHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    host === 'localhost' ||
    host === '::1' ||
    host === '0.0.0.0' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
  }
  return false;
}

function getValidWebhookUrl(): string | null {
  const raw = process.env.N8N_WEBHOOK_URL?.trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    const allowedProtocol = isProduction
      ? parsed.protocol === 'https:'
      : parsed.protocol === 'http:' || parsed.protocol === 'https:';
    if (!allowedProtocol || isBlockedWebhookHost(parsed.hostname)) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function isSafeImageUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  return /^(https:\/\/|\/src\/assets\/)[^\s]+$/.test(trimmed);
}

interface RateBucket {
  count: number;
  resetAt: number;
}

function createRateLimiter(maxRequests: number, windowMs: number) {
  const buckets = new Map<string, RateBucket>();
  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(key);
    }
  }, windowMs);
  cleanup.unref?.();

  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const existing = buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (existing.count >= maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: 'Too many requests. Please wait a moment and try again.',
      });
    }
    existing.count += 1;
    return next();
  };
}

/**
 * Forwards flat, Google-Sheet-aligned JSON payloads to n8n MCP workflows:
 * - Bookings tab: Timestamp | Event | CarId | Date | Slot | Name | Phone | Email | Notes
 * - Leads tab:    Date | Name | Phone | Email | InterestedCar | Budget | Notes
 * Plus structured `calendarEvent` and `confirmationEmail` metadata for downstream nodes.
 */
async function forwardToN8n(
  eventType: string,
  flatPayload: Record<string, unknown>,
  nestedData: unknown,
  onComplete?: (delivered: boolean) => void,
): Promise<boolean> {
  const webhookUrl = getValidWebhookUrl();
  if (!webhookUrl) {
    return false;
  }

  const controller = new AbortController();
  const timeoutMs = 15000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const sentAt = new Date().toISOString();
    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      redirect: 'error',
      body: JSON.stringify({
        event: eventType,
        Event: eventType,
        sentAt,
        Timestamp: sentAt,
        ...flatPayload,
        data: nestedData,
      }),
      signal: controller.signal,
    });
    if (!response.ok) {
      console.info(
        `Webhook delivery skipped for ${eventType}: endpoint returned HTTP ${response.status}`,
      );
      onComplete?.(false);
      return false;
    }
    onComplete?.(true);
    return true;
  } catch (err) {
    const isAbort =
      err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError');
    console.info(
      isAbort
        ? `Webhook delivery timed out after ${timeoutMs / 1000}s for ${eventType}; submission was saved locally.`
        : `Webhook endpoint unreachable for ${eventType}; submission was saved locally.`,
    );
    onComplete?.(false);
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function parseNumber(val: unknown): number | undefined {
  if (typeof val !== 'string' || val.trim() === '') return undefined;
  const n = Number(val);
  return Number.isFinite(n) ? n : undefined;
}

function buildSlotIsoRange(date: string, slot: string): { startIso: string; endIso: string } {
  const match = slot.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  let hours = 11;
  let minutes = 0;
  if (match) {
    hours = Number(match[1]) % 12;
    if (match[3].toUpperCase() === 'PM') hours += 12;
    minutes = Number(match[2]);
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  const startIso = `${date}T${pad(hours)}:${pad(minutes)}:00`;
  const endHours = hours + 1;
  const endIso = `${date}T${pad(endHours)}:${pad(minutes)}:00`;
  return { startIso, endIso };
}

async function createServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  const apiPostLimiter = createRateLimiter(40, 60_000);
  const webhookTestLimiter = createRateLimiter(10, 60_000);
  const aiSuggestLimiter = createRateLimiter(20, 60_000);
  const uploadLimiter = createRateLimiter(30, 60_000);

  // Route-scoped higher limit strictly for image uploads to Cloudinary CDN
  const uploadImageSchema = z.object({
    carId: z
      .string()
      .trim()
      .min(2)
      .max(32)
      .regex(/^[a-zA-Z0-9_-]+$/),
    dataUrl: z
      .string()
      .trim()
      .refine(
        (v) => /^data:image\/(jpeg|jpg|png|webp|avif);base64,[A-Za-z0-9+/=]+$/.test(v),
        'Please upload a valid JPEG, PNG, WebP, or AVIF image.',
      ),
  });

  app.post(
    '/api/upload-image',
    uploadLimiter,
    express.json({ limit: '8mb' }),
    async (req, res) => {
      const cfg = getCloudinaryConfig();
      if (!cfg) {
        return res.status(503).json({
          configured: false,
          error:
            'Cloudinary is not configured yet. Add CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET in Settings > Secrets to enable direct file uploads.',
        });
      }

      const parsed = uploadImageSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          configured: true,
          error: parsed.error.issues[0]?.message || 'Invalid image upload payload.',
        });
      }

      const base64Part = parsed.data.dataUrl.split(',')[1] ?? '';
      const approxBytes = Math.ceil((base64Part.length * 3) / 4);
      if (approxBytes > 6 * 1024 * 1024) {
        return res.status(413).json({
          configured: true,
          error: 'Image file is too large. Please keep each photo under 6 MB.',
        });
      }

      const timestamp = Math.floor(Date.now() / 1000);
      const safeFolder = `autovista/${parsed.data.carId.toUpperCase()}`;
      const paramsToSign = `folder=${safeFolder}&timestamp=${timestamp}${cfg.apiSecret}`;
      const signature = crypto.createHash('sha1').update(paramsToSign).digest('hex');

      const form = new URLSearchParams();
      form.append('file', parsed.data.dataUrl);
      form.append('api_key', cfg.apiKey);
      form.append('timestamp', String(timestamp));
      form.append('folder', safeFolder);
      form.append('signature', signature);

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 20_000);
      try {
        const cldRes = await fetch(
          `https://api.cloudinary.com/v1_1/${encodeURIComponent(cfg.cloudName)}/image/upload`,
          {
            method: 'POST',
            body: form,
            signal: controller.signal,
          },
        );
        const cldJson = (await cldRes.json()) as {
          secure_url?: string;
          public_id?: string;
          error?: { message?: string };
        };
        if (!cldRes.ok || !cldJson.secure_url) {
          return res.status(502).json({
            configured: true,
            error: cldJson.error?.message || 'Cloudinary rejected the upload. Check your credentials.',
          });
        }
        // Serve auto-format WebP/AVIF + auto quality + max 1280px width for fast showroom loading
        const optimizedUrl = cldJson.secure_url.replace(
          '/upload/',
          '/upload/f_auto,q_auto,w_1280,c_limit/',
        );
        return res.status(201).json({
          configured: true,
          url: optimizedUrl,
          publicId: cldJson.public_id ?? '',
        });
      } catch {
        return res.status(504).json({
          configured: true,
          error: 'Image upload timed out. Please try again with a smaller file.',
        });
      } finally {
        clearTimeout(timer);
      }
    },
  );

  app.use(express.json({ limit: '100kb' }));

  app.use('/api', (req, res, next) => {
    if (req.method === 'POST' && req.path !== '/upload-image') {
      return apiPostLimiter(req, res, next);
    }
    return next();
  });

  // Server-side Gemini AI vehicle data & copywriter suggestion endpoint
  const aiCarSuggestSchema = z.object({
    mode: z.enum(['full', 'description', 'features', 'specs']).default('full'),
    make: z.string().trim().min(1, 'Enter a vehicle make first').max(80),
    model: z.string().trim().min(1, 'Enter a vehicle model first').max(120),
    year: z.coerce.number().int().min(1990).max(2035).optional(),
    bodyType: z.string().trim().max(40).optional().default(''),
    fuel: z.string().trim().max(40).optional().default(''),
    transmission: z.string().trim().max(40).optional().default(''),
    color: z.string().trim().max(80).optional().default(''),
    mileage: z.coerce.number().min(0).optional(),
    price: z.coerce.number().min(0).optional(),
    trim: z.string().trim().max(80).optional().default(''),
    extraNotes: z.string().trim().max(400).optional().default(''),
  });

  app.post('/api/ai/suggest-car', aiSuggestLimiter, async (req, res) => {
    const parsed = aiCarSuggestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Please enter the car make and model first.',
      });
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured yet. Please select or add your key in Settings > Secrets.',
      });
    }

    const d = parsed.data;
    const contextLines = [
      `Make: ${d.make}`,
      `Model: ${d.model}`,
      d.year ? `Year: ${d.year}` : '',
      d.trim ? `Trim: ${d.trim}` : '',
      d.bodyType ? `Body Type: ${d.bodyType}` : '',
      d.fuel ? `Fuel: ${d.fuel}` : '',
      d.transmission ? `Transmission: ${d.transmission}` : '',
      d.color ? `Exterior Color: ${d.color}` : '',
      typeof d.mileage === 'number' ? `Mileage: ${d.mileage} miles` : '',
      typeof d.price === 'number' && d.price > 0 ? `Price: $${d.price}` : '',
      d.extraNotes ? `Admin notes: ${d.extraNotes}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const modeGoal =
      d.mode === 'description'
        ? 'Focus especially on crafting a polished 2-sentence luxury showroom description highlighting condition, driving character, and appeal.'
        : d.mode === 'features'
          ? 'Focus especially on returning 6 realistic, concise factory equipment & safety highlights (3-6 words each).'
          : d.mode === 'specs'
            ? 'Focus especially on accurate trim, bodyType, fuel, transmission, engine, horsepower, drivetrain, seats, acceleration (0-60 mph format like "6.2s (0–60 mph)"), interiorColor, and realistic market suggestedPrice.'
            : 'Fill in accurate specs, realistic USD market suggestedPrice, a refined 2-sentence luxury showroom description, and 6 concise key features.';

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction:
          'You are an expert luxury automotive catalog editor for AutoVista Motors. Return strictly valid JSON matching the schema with accurate, realistic manufacturer specifications and refined concise showroom copy (no hype clichés, no emojis, no markdown).',
        input: `Vehicle details:\n${contextLines}\n\nTask: ${modeGoal}`,
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              trim: { type: 'string', description: 'Concise trim or variant label, e.g. M Sport or Hybrid' },
              bodyType: {
                type: 'string',
                enum: ['SUV', 'Sedan', 'Hatchback', 'Coupe', 'Electric', 'Pickup'],
              },
              fuel: {
                type: 'string',
                enum: ['Petrol', 'Diesel', 'Hybrid', 'Electric'],
              },
              transmission: {
                type: 'string',
                enum: ['Automatic', 'Manual'],
              },
              engine: { type: 'string', description: 'Accurate engine/motor summary, e.g. 2.0L Turbo I4' },
              horsepower: { type: 'number', description: 'Estimated horsepower as a whole number' },
              drivetrain: { type: 'string', description: 'e.g. All-Wheel Drive, 4WD, Front-Wheel Drive, Rear-Wheel Drive' },
              seats: { type: 'integer', description: 'Seating capacity between 2 and 9' },
              acceleration: { type: 'string', description: '0-60 mph time, e.g. 5.6s (0–60 mph)' },
              interiorColor: { type: 'string', description: 'Realistic matching cabin material & color' },
              suggestedPrice: { type: 'number', description: 'Realistic retail USD price as whole number' },
              description: { type: 'string', description: '2 crisp, refined showroom sentences' },
              features: {
                type: 'array',
                items: { type: 'string' },
                description: 'Exactly 6 concise key features (3-6 words each)',
              },
            },
            required: [
              'trim',
              'bodyType',
              'fuel',
              'transmission',
              'engine',
              'horsepower',
              'drivetrain',
              'seats',
              'acceleration',
              'interiorColor',
              'suggestedPrice',
              'description',
              'features',
            ],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        return res.status(502).json({ error: 'AI returned an empty response. Please try again.' });
      }
      const suggestion = JSON.parse(rawText);
      return res.json({ suggestion });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not generate AI suggestions right now.';
      console.error('POST /api/ai/suggest-car error:', msg);
      const isAuthErr = /403|401|API_KEY_INVALID|PERMISSION_DENIED/i.test(msg);
      const isQuotaErr = /429|RESOURCE_EXHAUSTED/i.test(msg);
      return res.status(isAuthErr ? 403 : isQuotaErr ? 429 : 502).json({
        error: isAuthErr
          ? 'Gemini API key is invalid or unauthorized. Please check Settings > Secrets.'
          : isQuotaErr
            ? 'Gemini API quota reached. Please wait a moment or check your billing key in Settings > Secrets.'
            : 'AI suggestion service encountered an error. Please try again.',
      });
    }
  });

  // 1. Read Google Sheet-compatible Inventory (`read: sheet`)
  app.get('/api/cars', async (req, res) => {
    try {
      const sortRaw = typeof req.query.sort === 'string' ? req.query.sort : undefined;
      const validSorts = new Set([
        'price_asc',
        'price_desc',
        'year_desc',
        'mileage_asc',
        'featured',
      ]);

      const params: CarFilterParams = {
        q: typeof req.query.q === 'string' ? req.query.q : undefined,
        make: typeof req.query.make === 'string' ? req.query.make : undefined,
        model: typeof req.query.model === 'string' ? req.query.model : undefined,
        bodyType: typeof req.query.bodyType === 'string' ? req.query.bodyType : undefined,
        fuel: typeof req.query.fuel === 'string' ? req.query.fuel : undefined,
        transmission:
          typeof req.query.transmission === 'string' ? req.query.transmission : undefined,
        status: typeof req.query.status === 'string' ? req.query.status : undefined,
        minYear: parseNumber(req.query.minYear),
        maxYear: parseNumber(req.query.maxYear),
        minPrice: parseNumber(req.query.minPrice),
        maxPrice: parseNumber(req.query.maxPrice),
        featured: req.query.featured === 'true',
        sort: sortRaw && validSorts.has(sortRaw) ? (sortRaw as CarFilterParams['sort']) : 'featured',
        page: parseNumber(req.query.page) ?? 1,
        limit: parseNumber(req.query.limit) ?? 6,
      };

      const data = await carRepo.list(params);
      res.json(data);
    } catch (error) {
      console.error('GET /api/cars error:', error);
      res.status(500).json({ error: 'Failed to load inventory' });
    }
  });

  app.get('/api/cars/:id', async (req, res) => {
    try {
      const car = await carRepo.getById(req.params.id);
      if (!car) {
        return res.status(404).json({ error: 'Vehicle not found' });
      }
      const all = await carRepo.getAll();
      const similar = all
        .filter(
          (item) => item.id !== car.id && (item.bodyType === car.bodyType || item.fuel === car.fuel),
        )
        .slice(0, 3);
      return res.json({ car, similar });
    } catch (error) {
      console.error('GET /api/cars/:id error:', error);
      return res.status(500).json({ error: 'Failed to load vehicle details' });
    }
  });

  // 2. Live Test Drive Calendar Availability Check (`check_test_drive`)
  app.get('/api/availability', (req, res) => {
    const date = typeof req.query.date === 'string' ? req.query.date.trim() : '';
    const carId = typeof req.query.carId === 'string' ? req.query.carId.trim() : '';

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({ error: 'Valid date (YYYY-MM-DD) is required' });
    }

    const bookedForDate = testDriveBookings.filter(
      (b) => b.date === date && (!carId || b.carId.toLowerCase() === carId.toLowerCase()),
    );
    const bookedSlots = new Set(bookedForDate.map((b) => b.timeSlot));

    const slots = SHOWROOM_TIME_SLOTS.map((slot) => ({
      slot,
      available: !bookedSlots.has(slot),
    }));

    return res.json({
      date,
      carId: carId || null,
      totalAvailable: slots.filter((s) => s.available).length,
      slots,
    });
  });

  // 3. Book Test Drive + Create Calendar Event + Send Confirmation (`book_test_drive` + `send_confirmation`)
  app.post('/api/test-drive', async (req, res) => {
    const parsed = testDriveSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Validation failed',
        issues: parsed.error.flatten().fieldErrors,
      });
    }

    const slot = (parsed.data.timeSlot || parsed.data.slot || '').trim();
    const conflict = testDriveBookings.find(
      (b) =>
        b.date === parsed.data.date &&
        b.timeSlot === slot &&
        b.carId.toLowerCase() === parsed.data.carId.toLowerCase(),
    );
    if (conflict) {
      return res.status(409).json({
        error: `The ${slot} slot on ${parsed.data.date} is already booked for this vehicle. Please select another available time.`,
      });
    }

    const car = await carRepo.getById(parsed.data.carId);
    const carLabel = car ? `${car.year} ${car.make} ${car.model}` : parsed.data.carId;
    const nowIso = new Date().toISOString();
    const { startIso, endIso } = buildSlotIsoRange(parsed.data.date, slot);

    const booking: TestDriveBooking = {
      id: `TD-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      carId: parsed.data.carId,
      carLabel,
      date: parsed.data.date,
      timeSlot: slot,
      name: parsed.data.name,
      phone: parsed.data.phone,
      email: parsed.data.email,
      notes: parsed.data.notes ?? '',
      createdAt: nowIso,
      webhookForwarded: false,
    };

    const confirmationEmail = {
      to: booking.email,
      subject: `AutoVista Motors — Test Drive Confirmed (${booking.id})`,
      body: `Hi ${booking.name},\n\nYour private test drive is confirmed:\n- Reference: ${booking.id}\n- Vehicle: ${booking.carId} (${booking.carLabel})\n- Date: ${booking.date}\n- Time Slot: ${booking.timeSlot}\n- Location: 8420 Sunset Blvd, West Hollywood, CA 90069\n\nPlease bring a valid driver's license. We look forward to welcoming you.\n\nAutoVista Motors Concierge`,
    };

    const calendarEvent = {
      summary: `Test Drive: ${booking.carLabel} — ${booking.name}`,
      location: '8420 Sunset Boulevard, West Hollywood, CA 90069',
      description: `Ref: ${booking.id} | CarId: ${booking.carId} | Phone: ${booking.phone} | Email: ${booking.email}${booking.notes ? ` | Notes: ${booking.notes}` : ''}`,
      start: startIso,
      end: endIso,
    };

    testDriveBookings.unshift(booking);

    const slotKey = `${booking.carId.replace(/[^a-zA-Z0-9_-]/g, '')}_${booking.date}_${booking.timeSlot.replace(/[^a-zA-Z0-9]/g, '').toUpperCase()}`;

    void forwardToN8n(
      'test_drive_booked',
      {
        Timestamp: nowIso,
        Event: 'test_drive_booked',
        docId: booking.id,
        slotKey,
        firestorePath: `bookings/${booking.id}`,
        CarID: booking.carId,
        CarId: booking.carId,
        CarLabel: booking.carLabel,
        Date: booking.date,
        Slot: booking.timeSlot,
        Name: booking.name,
        Phone: booking.phone,
        Email: booking.email,
        InterestedCar: booking.carLabel,
        Budget: '',
        Notes: booking.notes ?? '',
        carId: booking.carId,
        date: booking.date,
        slot: booking.timeSlot,
        timeSlot: booking.timeSlot,
        name: booking.name,
        phone: booking.phone,
        email: booking.email,
        notes: booking.notes ?? '',
        calendarEvent,
        confirmationEmail,
      },
      { booking, slotKey, calendarEvent, confirmationEmail },
      (delivered) => {
        booking.webhookForwarded = delivered;
      },
    );

    return res.status(201).json({
      success: true,
      booking,
      calendarEvent,
      confirmationEmail,
    });
  });

  // 4. Save Customer Lead + Confirmation (`save_customer_lead` + `send_confirmation`)
  app.post('/api/lead', async (req, res) => {
    const parsed = leadSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Validation failed',
        issues: parsed.error.flatten().fieldErrors,
      });
    }

    const nowIso = new Date().toISOString();
    const todayDate = nowIso.split('T')[0];
    const notesText = (parsed.data.notes || parsed.data.message || '').trim();
    const interestedCar = (parsed.data.interestedCar || parsed.data.subject || '').trim();
    const budget = (parsed.data.budget || '').trim();

    const lead: LeadInquiry = {
      id: `LD-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      date: todayDate,
      name: parsed.data.name,
      phone: parsed.data.phone ?? '',
      email: parsed.data.email,
      interestedCar,
      budget,
      notes: notesText,
      subject: parsed.data.subject || interestedCar,
      message: notesText,
      source: parsed.data.source,
      createdAt: nowIso,
      webhookForwarded: false,
    };

    const confirmationEmail = {
      to: lead.email,
      subject: `AutoVista Motors — Inquiry Received (${lead.id})`,
      body: `Hi ${lead.name},\n\nThank you for contacting AutoVista Motors. Our concierge team received your inquiry:\n- Reference: ${lead.id}\n- Interested Vehicle: ${lead.interestedCar || 'General Inquiry'}\n- Budget: ${lead.budget || 'Flexible'}\n- Notes: ${lead.notes}\n\nWe will reply shortly during showroom hours (Mon–Sat 9–8, Sun 11–6).`,
    };

    leadInquiries.unshift(lead);

    void forwardToN8n(
      'lead_created',
      {
        Timestamp: nowIso,
        Event: 'lead_created',
        docId: lead.id,
        slotKey: '',
        firestorePath: `leads/${lead.id}`,
        Date: lead.date,
        Name: lead.name,
        Phone: lead.phone ?? '',
        Email: lead.email,
        InterestedCar: lead.interestedCar ?? '',
        Budget: lead.budget ?? '',
        Notes: lead.notes,
        CarID: lead.interestedCar ?? '',
        CarId: lead.interestedCar ?? '',
        Slot: '',
        date: lead.date,
        name: lead.name,
        phone: lead.phone ?? '',
        email: lead.email,
        interestedCar: lead.interestedCar ?? '',
        budget: lead.budget ?? '',
        notes: lead.notes,
        subject: lead.subject ?? '',
        message: lead.notes,
        source: lead.source,
        confirmationEmail,
      },
      { lead, confirmationEmail },
      (delivered) => {
        lead.webhookForwarded = delivered;
      },
    );

    return res.status(201).json({
      success: true,
      lead,
      confirmationEmail,
    });
  });

  // 4b. Mirror live Firestore inventory changes (add/edit/delete) to n8n -> Google Sheet Inventory tab
  const inventorySyncSchema = z.object({
    action: z.enum(['upsert', 'delete']),
    car: z.object({
      id: z.string().trim().min(2).max(32),
      make: z.string().trim().max(80).optional().default(''),
      model: z.string().trim().max(120).optional().default(''),
      year: z.number().int().min(1990).max(2035).optional(),
      bodyType: z.string().trim().max(40).optional().default(''),
      price: z.number().min(0).optional(),
      mileage: z.number().min(0).optional(),
      fuel: z.string().trim().max(40).optional().default(''),
      transmission: z.string().trim().max(40).optional().default(''),
      color: z.string().trim().max(80).optional().default(''),
      status: z.enum(['Available', 'Reserved', 'Sold']).optional().default('Available'),
      imageUrl: z
        .string()
        .trim()
        .max(500)
        .optional()
        .default('')
        .refine(isSafeImageUrl, 'Image URL must use https:// or /src/assets/'),
      images: z
        .array(
          z
            .string()
            .trim()
            .max(500)
            .refine(isSafeImageUrl, 'Image URL must use https:// or /src/assets/'),
        )
        .max(6)
        .optional(),
      trim: z.string().trim().max(80).optional(),
      engine: z.string().trim().max(120).optional(),
      horsepower: z.number().min(0).max(3000).optional(),
      drivetrain: z.string().trim().max(80).optional(),
      seats: z.number().int().min(1).max(12).optional(),
      acceleration: z.string().trim().max(40).optional(),
      interiorColor: z.string().trim().max(80).optional(),
      description: z.string().trim().max(2000).optional(),
      features: z.array(z.string().trim().max(120)).max(12).optional(),
      featured: z.boolean().optional(),
      hidden: z.boolean().optional(),
    }),
  });

  app.post('/api/inventory-sync', (req, res) => {
    const parsed = inventorySyncSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid inventory payload' });
    }
    const { action, car } = parsed.data;
    const eventType = action === 'delete' ? 'inventory_deleted' : 'inventory_updated';
    const nowIso = new Date().toISOString();

    void forwardToN8n(
      eventType,
      {
        Timestamp: nowIso,
        Event: eventType,
        docId: car.id,
        firestorePath: `inventory/${car.id}`,
        CarID: car.id,
        CarId: car.id,
        Make: car.make,
        Model: car.model,
        Year: car.year ?? '',
        BodyType: car.bodyType,
        Price: car.price ?? '',
        Mileage: car.mileage ?? '',
        Fuel: car.fuel,
        Transmission: car.transmission,
        Color: car.color,
        Status: car.status,
        ImageURL: car.imageUrl,
      },
      { action, car },
    );

    return res.json({ success: true, event: eventType });
  });

  // 4c. Mirror live Firestore showroom_info updates to n8n -> Google Sheet ShowroomInfo tab
  const showroomInfoSyncSchema = z.object({
    id: z.string().trim().min(2).max(32).default('main'),
    name: z.string().trim().min(1).max(120),
    address: z.string().trim().min(1).max(240),
    phone: z.string().trim().min(1).max(40),
    whatsapp: z.string().trim().max(30).default(''),
    email: z.string().trim().email().max(160),
    hoursWeekday: z.string().trim().min(1).max(120),
    hoursSunday: z.string().trim().min(1).max(120),
    financingSummary: z.string().trim().max(600).default(''),
    returnPolicy: z.string().trim().max(600).default(''),
    inspectionSummary: z.string().trim().max(600).default(''),
    deliveryPolicy: z.string().trim().max(600).default(''),
  });

  app.post('/api/showroom-info-sync', (req, res) => {
    const parsed = showroomInfoSyncSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid showroom info payload' });
    }
    const info = parsed.data;
    const nowIso = new Date().toISOString();

    void forwardToN8n(
      'showroom_info_updated',
      {
        Timestamp: nowIso,
        Event: 'showroom_info_updated',
        docId: info.id,
        firestorePath: `showroom_info/${info.id}`,
        Name: info.name,
        Address: info.address,
        Phone: info.phone,
        WhatsApp: info.whatsapp,
        Email: info.email,
        HoursWeekday: info.hoursWeekday,
        HoursSunday: info.hoursSunday,
        FinancingSummary: info.financingSummary,
        ReturnPolicy: info.returnPolicy,
        InspectionSummary: info.inspectionSummary,
        DeliveryPolicy: info.deliveryPolicy,
      },
      { showroomInfo: info },
    );

    return res.json({ success: true, event: 'showroom_info_updated' });
  });

  // 4d. Safe integration check endpoints (booleans only, never exposes secrets or URLs)
  app.get('/api/integrations/status', (_req, res) => {
    return res.json({
      n8nWebhookConfigured: Boolean(getValidWebhookUrl()),
      tavilyConfigured: Boolean(process.env.TAVILY_API_KEY?.trim()),
      cloudinaryConfigured: Boolean(getCloudinaryConfig()),
      geminiConfigured: Boolean(getGeminiClient()),
    });
  });

  app.post('/api/integrations/test-webhook', webhookTestLimiter, async (_req, res) => {
    const configured = Boolean(getValidWebhookUrl());
    if (!configured) {
      return res.json({
        configured: false,
        delivered: false,
        message: 'N8N_WEBHOOK_URL is not configured yet in environment secrets.',
      });
    }
    const delivered = await forwardToN8n(
      'webhook_ping',
      {
        test: true,
        source: 'admin_dashboard',
        message: 'AutoVista Motors Admin Dashboard connectivity check',
      },
      { test: true, source: 'admin_dashboard' },
    );
    return res.json({
      configured: true,
      delivered,
      message: delivered
        ? 'Webhook ping delivered cleanly to your n8n workflow.'
        : 'n8n endpoint did not return a 2xx response. Check that your webhook workflow is published.',
    });
  });

  // 5. Web Research Search (`web_search` via Tavily when configured, catalog synthesis otherwise)
  app.post('/api/research', async (req, res) => {
    const parsed = researchSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please enter a valid search query' });
    }

    const query = parsed.data.query;
    const tavilyKey = process.env.TAVILY_API_KEY?.trim();

    if (tavilyKey) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      try {
        const tavilyRes = await fetch('https://api.tavily.com/search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            api_key: tavilyKey,
            query: `${query} car review specs reliability price`,
            search_depth: 'basic',
            include_answer: true,
            max_results: 4,
          }),
          signal: controller.signal,
        });
        if (tavilyRes.ok) {
          const data = (await tavilyRes.json()) as {
            answer?: string;
            results?: { title: string; url: string; content: string }[];
          };
          const allCars = await carRepo.getAll();
          const lower = query.toLowerCase();
          const relatedCars = allCars
            .filter((c) => lower.includes(c.make.toLowerCase()) || lower.includes(c.model.toLowerCase()))
            .slice(0, 3);
          return res.json({
            source: 'live',
            summary: data.answer || `Latest web results for "${query}".`,
            results: (data.results ?? []).map((r) => ({
              title: r.title,
              url: r.url,
              snippet: r.content,
            })),
            relatedCars,
          });
        }
      } catch {
        // Fall through to local catalog research synthesis
      } finally {
        clearTimeout(timer);
      }
    }

    const allCars = await carRepo.getAll();
    const tokens = query
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length >= 2);
    const matched = allCars.filter((car) => {
      const hay = `${car.id} ${car.make} ${car.model} ${car.year} ${car.bodyType} ${car.fuel} ${car.transmission} ${car.color} ${car.features.join(' ')}`.toLowerCase();
      return tokens.some((token) => hay.includes(token));
    });

    const selected = (matched.length > 0 ? matched : allCars.slice(0, 3)).slice(0, 4);
    const avgPrice = Math.round(
      selected.reduce((sum, c) => sum + c.price, 0) / Math.max(1, selected.length),
    );
    const summary =
      matched.length > 0
        ? `Found ${matched.length} matching showroom vehicle${matched.length > 1 ? 's' : ''} for "${query}". Average listed price is $${avgPrice.toLocaleString('en-US')}, spanning ${Array.from(new Set(selected.map((c) => c.fuel))).join(', ')} powertrains.`
        : `No exact inventory match for "${query}". Showing top showroom benchmarks for quick spec and pricing comparison (average $${avgPrice.toLocaleString('en-US')}).`;

    return res.json({
      source: 'catalog',
      summary,
      results: selected.map((car) => ({
        title: `${car.year} ${car.make} ${car.model} — ${car.fuel} ${car.bodyType}`,
        url: `/cars/${car.id}`,
        snippet: `Listed at $${car.price.toLocaleString('en-US')} with ${car.mileage.toLocaleString('en-US')} miles (${car.horsepower} hp, ${car.acceleration}, ${car.drivetrain}). Key highlights: ${car.features.slice(0, 3).join(', ')}.`,
      })),
      relatedCars: selected.slice(0, 3),
    });
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      const assetsImagesDir = path.join(distDir, 'src', 'assets', 'images');
      if (fs.existsSync(assetsImagesDir)) {
        app.use(
          '/src/assets/images',
          express.static(assetsImagesDir, {
            maxAge: '7d',
            immutable: true,
          }),
        );
      }
      app.use(
        express.static(distDir, {
          maxAge: '1h',
        }),
      );
      app.use('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AutoVista Motors server listening on http://localhost:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
