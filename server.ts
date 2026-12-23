import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { generateOrderReference } from './src/utils/commerce';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface StoredOrder {
  orderNumber: string;
  type: 'standard' | 'custom';
  createdAt: string;
  customerName: string;
  email: string;
  phone: string;
  fulfillment: 'delivery' | 'pickup';
  addressOrOutlet: string;
  deliveryDate: string;
  deliveryWindow: string;
  paymentMethod: string;
  paymentStatus: 'Awaiting Confirmation' | 'Awaiting Payment' | 'Payment Confirmed' | 'Paid' | 'Pending Verification' | 'Pay on Delivery';
  status:
    | 'Booking Initiated'
    | 'Awaiting Business Confirmation'
    | 'Awaiting Payment'
    | 'Payment Confirmed'
    | 'Order Processing'
    | 'Ready for Pickup'
    | 'Out for Delivery'
    | 'Completed'
    | 'Cancelled'
    | 'Confirmed'
    | 'Baking & Decorating'
    | 'Quality Check'
    | 'Delivered';
  items: Array<{
    title: string;
    size?: string;
    flavour?: string;
    decoration?: string;
    quantity: number;
    unitPrice: number;
    inscription?: string;
  }>;
  subtotal: number;
  discountAmount: number;
  deliveryFee: number;
  total: number;
  specialInstructions?: string;
  customSpecs?: Record<string, string>;
}

interface StoredReview {
  id: string;
  author: string;
  location: string;
  rating: number;
  date: string;
  comment: string;
  productHandle?: string;
}

const DATA_FILE = path.resolve(__dirname, '.onebakevilla-store-data.json');

interface PersistedStore {
  orders: StoredOrder[];
  reviews: StoredReview[];
  contacts: Array<{ id: string; name: string; email: string; phone: string; message: string; createdAt: string }>;
  newsletter: string[];
}

const SEED_ORDERS: StoredOrder[] = [
  {
    orderNumber: 'OBV-2026-1042',
    type: 'standard',
    createdAt: '2026-12-14T09:15:00Z',
    customerName: 'Tunde Bakare',
    email: 'tunde@example.com',
    phone: '08031234567',
    fulfillment: 'delivery',
    addressOrOutlet: '12 Guroman Drive, Everleigh Estate, Greenbank QLD 4124',
    deliveryDate: '2026-12-14',
    deliveryWindow: '2:00 PM – 4:00 PM',
    paymentMethod: 'WhatsApp Booking',
    paymentStatus: 'Payment Confirmed',
    status: 'Out for Delivery',
    items: [
      {
        title: 'OneBakeVilla Premium',
        size: 'Single 10" (12–18 guests)',
        flavour: 'Red Velvet & Chocolate',
        quantity: 1,
        unitPrice: 99,
        inscription: 'Happy Birthday Amaka!',
      },
    ],
    subtotal: 99,
    discountAmount: 0,
    deliveryFee: 12,
    total: 111,
  },
  {
    orderNumber: 'OBV-2026-2088',
    type: 'standard',
    createdAt: '2026-12-13T16:40:00Z',
    customerName: 'Zainab Adeyemi',
    email: 'zainab@example.com',
    phone: '08098765432',
    fulfillment: 'pickup',
    addressOrOutlet: 'OneBakeVilla Studio — Everleigh Estate Greenbank, Australia',
    deliveryDate: '2026-12-15',
    deliveryWindow: '11:00 AM – 1:00 PM',
    paymentMethod: 'WhatsApp Booking',
    paymentStatus: 'Awaiting Payment',
    status: 'Awaiting Business Confirmation',
    items: [
      {
        title: 'Custom Celebration Cake (Double 10" Heart)',
        size: 'Double 10" (30–40 guests)',
        flavour: 'Double Delight',
        quantity: 1,
        unitPrice: 210,
        inscription: 'Happy 5th Anniversary',
      },
    ],
    subtotal: 210,
    discountAmount: 0,
    deliveryFee: 0,
    total: 210,
  },
];

function loadStore(): PersistedStore {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8')) as PersistedStore;
      if (parsed && Array.isArray(parsed.orders)) {
        return parsed;
      }
    }
  } catch {
    // fallback to seed
  }
  return {
    orders: SEED_ORDERS,
    reviews: [],
    contacts: [],
    newsletter: [],
  };
}

function saveStore(store: PersistedStore) {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(store, null, 2));
  } catch {
    // ignore read-only disk environments gracefully
  }
}

async function startServer() {
  const app = express();
  app.use(express.json());

  const store = loadStore();

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', brand: 'OneBakeVilla' });
  });

  app.get('/api/orders', (_req, res) => {
    res.json({ orders: store.orders.slice(0, 20) });
  });

  app.post('/api/orders', (req, res) => {
    const body = req.body ?? {};
    if (!body.customerName || !body.phone || !Array.isArray(body.items) || body.items.length === 0) {
      res.status(400).json({ error: 'Customer name, WhatsApp phone number, and at least one cake item are required.' });
      return;
    }

    const incomingRef = typeof body.orderNumber === 'string' && /^OBV-\d{4}-\d+$/.test(body.orderNumber.trim())
      ? body.orderNumber.trim()
      : '';
    const existing = incomingRef
      ? store.orders.find((o) => o.orderNumber.toUpperCase() === incomingRef.toUpperCase())
      : undefined;
    if (existing) {
      res.status(200).json({ order: existing });
      return;
    }

    const orderNumber = incomingRef || generateOrderReference('OBV');
    const newOrder: StoredOrder = {
      orderNumber,
      type: 'standard',
      createdAt: new Date().toISOString(),
      customerName: String(body.customerName).trim(),
      email: String(body.email || '').trim(),
      phone: String(body.phone).trim(),
      fulfillment: body.fulfillment === 'pickup' ? 'pickup' : 'delivery',
      addressOrOutlet: String(body.addressOrOutlet || 'Everleigh Estate Greenbank, Australia'),
      deliveryDate: String(body.deliveryDate || new Date().toISOString().slice(0, 10)),
      deliveryWindow: String(body.deliveryWindow || '2:00 PM – 4:00 PM'),
      paymentMethod: 'WhatsApp Booking',
      paymentStatus: 'Awaiting Confirmation',
      status: 'Awaiting Business Confirmation',
      items: body.items,
      subtotal: Number(body.subtotal || 0),
      discountAmount: Number(body.discountAmount || 0),
      deliveryFee: Number(body.deliveryFee || 0),
      total: Number(body.total || 0),
      specialInstructions: body.specialInstructions ? String(body.specialInstructions).trim() : undefined,
    };

    store.orders.unshift(newOrder);
    saveStore(store);
    res.status(201).json({ order: newOrder });
  });

  app.post('/api/custom-orders', (req, res) => {
    const body = req.body ?? {};
    if (!body.customerName || !body.email || !body.phone) {
      res.status(400).json({ error: 'Please provide your name, email, and phone number.' });
      return;
    }
    const orderNumber = generateOrderReference('OBV');
    const newOrder: StoredOrder = {
      orderNumber,
      type: 'custom',
      createdAt: new Date().toISOString(),
      customerName: String(body.customerName).trim(),
      email: String(body.email).trim(),
      phone: String(body.phone).trim(),
      fulfillment: body.fulfillment === 'pickup' ? 'pickup' : 'delivery',
      addressOrOutlet: String(body.addressOrOutlet || 'Everleigh Estate Greenbank, Australia'),
      deliveryDate: String(body.deliveryDate || ''),
      deliveryWindow: String(body.deliveryWindow || '12:00 PM – 2:00 PM'),
      paymentMethod: 'Studio Quote / USD Deposit',
      paymentStatus: 'Pending Verification',
      status: 'Confirmed',
      items: [
        {
          title: `Custom ${body.occasionLabel || 'Celebration'} Cake`,
          size: body.sizeLabel,
          flavour: body.flavourLabel,
          quantity: 1,
          unitPrice: Number(body.basePrice || 0),
          inscription: body.message || undefined,
        },
      ],
      subtotal: Number(body.basePrice || 0),
      discountAmount: 0,
      deliveryFee: Number(body.deliveryFee || 0),
      total: Number(body.total || 0),
      customSpecs: body.specs || {},
    };

    store.orders.unshift(newOrder);
    saveStore(store);
    res.status(201).json({ order: newOrder });
  });

  app.get('/api/orders/track', (req, res) => {
    const orderNumber = String(req.query.orderNumber || '').trim().toUpperCase();
    const contact = String(req.query.contact || '').trim().toLowerCase();

    if (!orderNumber || !contact) {
      res.status(400).json({ error: 'Please enter both your order number and email or phone.' });
      return;
    }

    const match = store.orders.find((o) => {
      const numOk = o.orderNumber.toUpperCase() === orderNumber;
      const emailOk = Boolean(o.email) && o.email.toLowerCase() === contact;
      const phoneOk = o.phone.replace(/\D/g, '') !== '' && o.phone.replace(/\D/g, '') === contact.replace(/\D/g, '');
      return numOk && (emailOk || phoneOk);
    });

    if (!match) {
      res.status(404).json({
        error: 'We could not find an order matching that number and email or phone. Try sample order OBV-2026-1042 with tunde@example.com.',
      });
      return;
    }

    res.json({ order: match });
  });

  app.get('/api/reviews', (_req, res) => {
    res.json({ reviews: store.reviews });
  });

  app.post('/api/reviews', (req, res) => {
    const body = req.body ?? {};
    const rating = Math.min(5, Math.max(1, Number(body.rating || 5)));
    if (!body.author || !body.comment) {
      res.status(400).json({ error: 'Name and review comment are required.' });
      return;
    }
    const review: StoredReview = {
      id: `rev-${Date.now()}`,
      author: String(body.author).trim(),
      location: String(body.location || 'Greenbank, QLD').trim(),
      rating,
      date: 'December 2026',
      comment: String(body.comment).trim(),
      productHandle: body.productHandle ? String(body.productHandle) : undefined,
    };
    store.reviews.unshift(review);
    saveStore(store);
    res.status(201).json({ review });
  });

  app.post('/api/contact', (req, res) => {
    const body = req.body ?? {};
    if (!body.name || !body.email || !body.message) {
      res.status(400).json({ error: 'Name, email, and message are required.' });
      return;
    }
    const entry = {
      id: `msg-${Date.now()}`,
      name: String(body.name).trim(),
      email: String(body.email).trim(),
      phone: String(body.phone || '').trim(),
      message: String(body.message).trim(),
      createdAt: new Date().toISOString(),
    };
    store.contacts.unshift(entry);
    saveStore(store);
    res.status(201).json({ success: true, reference: entry.id });
  });

  app.post('/api/newsletter', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email || !email.includes('@')) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (!store.newsletter.includes(email)) {
      store.newsletter.push(email);
      saveStore(store);
    }
    res.status(201).json({ success: true, message: 'Subscribed! Enjoy code VILLA10 for 10% off your next cake.' });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`OneBakeVilla server running on http://localhost:${PORT}`);
  });
}

startServer();
