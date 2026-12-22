# Hindustan Enterprises – Product Showcase Website

**Seller:** Mr. Anil Pandey  
**Business:** Hindustan Enterprises – All Product Advertiser  
**Address:** Geeda, Sector No. 13, E Sahjanwa, Gorakhpur  
**Type:** Single Page Static Website (Red + White Theme)

एक आधुनिक, मोबाइल-फ्रेंडली Product Showcase वेबसाइट जिसमें सभी Products को Categories के अनुसार दिखाया गया है। किसी भी Product की **कीमत वेबसाइट पर नहीं दिखाई जाती**।

---

## Technology

| Technology | Purpose |
|---|---|
| Next.js 15 | Frontend Framework (App Router + Static Export) |
| React 19 | UI Components |
| JavaScript | Application Functionality |
| CSS | Website Styling (`app/globals.css`) |
| Lucide React | Icons |

## Features

- Single Page with smooth scrolling navigation (Home / Products / About / Contact)
- Hero banner with "Explore Products" button
- 5 Product Categories: Electronics, Home Appliances, Kitchen Appliances, Mobile & Accessories, Other Products
- Product grid with category filter + optional search
- Product Details **Popup** (image, name, category, description, features, close button) – no new page
- About Seller section (Mr. Anil Pandey)
- Contact section (address, mobile/WhatsApp/email – auto-hidden until filled)
- Footer with seller details and copyright
- Responsive: Desktop, Tablet, Mobile
- SEO: title, meta description, keywords, semantic HTML, image `alt` text

## Folder Structure

```text
hindustan-enterprises/        (D:\Anil_pandey)
│
├── app/
│   ├── layout.js             # SEO metadata + root layout
│   ├── page.js               # Single page (all sections)
│   └── globals.css           # Complete Red + White theme
│
├── components/
│   ├── Navbar.js             # Sticky header + mobile menu
│   ├── Hero.js               # Banner section
│   ├── Categories.js         # Category cards
│   ├── ProductCard.js        # Individual product card
│   ├── ProductGrid.js        # Filter + search + grid + modal
│   ├── ProductModal.js       # Product details popup
│   ├── AboutSeller.js        # About section
│   ├── Contact.js            # Contact section
│   └── Footer.js             # Footer
│
├── data/
│   ├── products.js           # All product data (edit this to add products)
│   └── site.js               # Business / seller / contact info
│
├── scripts/
│   └── gen-images.mjs        # Regenerates product SVG images
│
├── public/
│   ├── images/               # Product images (SVG)
│   └── logo/                 # Logo
│
├── next.config.mjs           # output: 'export' (static hosting ready)
└── package.json
```

## Commands

```bash
npm install          # dependencies install करें
npm run dev          # local development  ->  http://localhost:3000
npm run build        # production static export -> out/
npm run images       # public/images/ में product images फिर से generate करें
npx serve out        # exported site को locally देखें
```

## Product कैसे जोड़ें / हटाएँ

1. `data/products.js` में `products` array में एक object जोड़ें या हटाएँ:

```js
{
  id: 25,
  name: 'नया Product नाम',
  category: 'electronics',          // electronics | home-appliances |
                                    // kitchen-appliances | mobile-accessories |
                                    // other-products
  image: '/images/new-product.svg',
  description: 'Product की छोटी जानकारी…',
  features: ['Feature 1', 'Feature 2'],
}
```

2. Image `public/images/` में रखें (SVG/JPG/PNG जो भी हो)।
3. Category में कोई बदलाव नहीं? बस `npm run build` करें।

> **ध्यान दें:** यहाँ कभी भी Price/कीमत field न जोड़ें – यह केवल Showcase वेबसाइट है।

## Contact Information जोड़ें

`data/site.js` में mobile / whatsapp / email भरें:

```js
mobile: '+919876543210',
whatsapp: '919876543210',
email: 'hindustanenterprises@example.com',
```

खाली रहने पर वे Contact Section में दिखेंगे ही नहीं – Call / WhatsApp बटन अपने आप दिख जाएँगे।

## Deployment (Static Hosting)

```bash
npm run build
```

इसके बाद `out/` folder किसी भी static host पर upload करें:

- **Netlify / Vercel:** `out` as publish directory (build command: `npm run build`)
- **Hostinger / cPanel / Shared Hosting:** `out/` के सभी फ़ाइलों को `public_html/` में copy करें
- **GitHub Pages:** `out/` को `gh-pages` branch में push करें

Domain + SSL certificate hosting provider से enable करें।
