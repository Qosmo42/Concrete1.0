"use client";

import { useActionState } from "react";
import { login } from "@/app/admin/actions";

export default function LoginForm() {
  const [error, action, pending] = useActionState(login, null);

  return (
    <main className="admin-login">
      <form action={action}>
        <p className="brand">AF<span>.</span></p>
        <h1 className="admin-title">Masuk ke dashboard</h1>
        <p className="admin-hint">Ubah teks, foto, dan titik peta di web portofolio.</p>
        {/* Nama pengguna tersembunyi membantu pengelola password menyimpan login ini. */}
        <input type="text" name="username" autoComplete="username" defaultValue="admin" hidden readOnly />
        <label htmlFor="password" className="admin-label">Password</label>
        <input id="password" type="password" name="password" autoComplete="current-password" required autoFocus />
        {error && <p className="admin-error" role="alert">{error}</p>}
        <button type="submit" className="admin-save" disabled={pending}>{pending ? "Memeriksa…" : "Masuk"}</button>
      </form>
    </main>
  );
}
