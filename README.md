This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy ke Cloudflare Workers & Pages

Proyek ini memakai Next.js 16, sedangkan `@cloudflare/next-on-pages` hanya mendukung Next.js 13–14. Karena aplikasi ini sepenuhnya statis, deploy dilakukan sebagai static export (`output: "export"` di `next.config.ts`), lalu `out/` disajikan sebagai static assets.

### Worker (Workers Builds)

`wrangler.jsonc` sudah dikonfigurasi untuk menyajikan `out/` sebagai static assets tanpa Worker script.

Di dashboard Cloudflare **Workers & Pages** → Worker → **Settings** → **Build**:

| Setting | Value |
| --- | --- |
| Build command | `bun run build` |
| Deploy command | `npx wrangler deploy` |

Jika nama Worker yang sudah ada berbeda, sesuaikan `name` di `wrangler.jsonc`.

### Pages

Gunakan framework preset **Next.js (Static HTML Export)**:

| Setting | Value |
| --- | --- |
| Build command | `npx next build` |
| Build output directory | `out` |

`bun run build` menghasilkan folder `out/` yang siap di-deploy ke keduanya.

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
