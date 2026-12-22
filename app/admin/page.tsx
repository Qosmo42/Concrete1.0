import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import Dashboard from "@/components/admin/Dashboard";
import LoginForm from "@/components/admin/LoginForm";
import { hasSession } from "@/lib/auth";
import { readContent } from "@/lib/content-store";
import "./admin.css";
import "./preview.css";

export const metadata: Metadata = {
  title: "Admin — Alfian Firdaus",
  robots: { index: false, follow: false },
};

async function Admin() {
  // Sesi dan isi terbaru hanya boleh dibaca saat halaman benar-benar diminta, bukan saat prerender.
  await connection();
  if (!(await hasSession())) return <LoginForm />;
  return <Dashboard initialContent={await readContent()} />;
}

export default function AdminPage() {
  return (
    <Suspense fallback={<p className="admin-loading">Memuat…</p>}>
      <Admin />
    </Suspense>
  );
}
