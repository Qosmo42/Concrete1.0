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

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

<!-- from here is what i needed to do before deoployment -->
The codebase builds and runs cleanly, so you can host it right away—as long as you complete the production checklist below depending on where you deploy:

1. Choose Your Hosting Setup

If deploying to Vercel or another serverless host (Important): Serverless hosts have read-only/temporary filesystems, so local SQLite (prisma/dev.db) and public/uploads/ will not persist across deployments or restarts. Before deploying there, you must:

Switch to PostgreSQL (e.g., Neon or Supabase) in prisma/schema.prisma (provider = "postgresql"), set DATABASE_URL in your host's environment variables, and run:
bash
npx prisma generate
npx prisma db push
npm run db:seed
Enable Cloudinary by adding CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET in your host's environment variables so uploaded images and MP4/WebM videos persist in Cloudinary instead of public/uploads/. (Note: Vercel also caps single serverless request bodies at ~4.5 MB, so for large videos on Vercel, either upload via YouTube/Vimeo links or keep video files small.)

If deploying to a VPS / persistent Node.js server (e.g., DigitalOcean, Railway with Volume, Render Disk):

You can run npm run build && npm run start directly, though switching to PostgreSQL + Cloudinary is still recommended for backups and reliability.
2. Required Security & Configuration Steps Before Going Live
Generate a real SESSION_SECRET: Replace the development value in your hosting environment variables with a fresh 32+ byte random string (openssl rand -hex 32).
Change the default Admin Password immediately against your production database:
bash
node scripts/create-admin.mjs your@email.com "YourStrongUniquePassword!" "Administrator Name"
Set NEXT_PUBLIC_SITE_URL to your real domain (e.g. https://www.crescentandco.law) so sitemap.ts, robots.ts, and Open Graph metadata point to your live URL instead of http://localhost:3000.
Add Your Real Firm Content in /admin:
Update address, phone, email, offices, and social links in Website Settings (/admin/settings).
Upload your real lawyer portraits, firm photos, and homepage section banners in Media Library (/admin/media) and Our People (/admin/lawyers).

For step-by-step commands (including switching to XAMPP MySQL or PostgreSQL), see DEPLOYMENT.md.