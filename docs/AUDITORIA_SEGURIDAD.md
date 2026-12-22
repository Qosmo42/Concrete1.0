# Auditoría de seguridad · Incidencias360

Guía: skill `security-audit` de Cloudflare, en **modo orientación** (revisión de código enfocada). La auditoría completa de la skill, con decenas de agentes, no se ha ejecutado. Fecha: 20-12-2026.

## Bloquean la venta (sin resolver)

| Nº | Hallazgo | Evidencia | Impacto | Corrección |
|---|---|---|---|---|
| 1 | El inicio de sesión ocurre solo en el navegador | `src/app/core/services/auth.service.ts`: cuentas y hashes en el código, token `alg: none` | Cualquiera puede escribir un token en `localStorage` y entrar como administrador (así se hicieron las capturas de la landing, en local) | Autenticación real (p. ej. Supabase Auth) y roles comprobados en servidor |
| 2 | La base de datos acepta lecturas y cambios anónimos | `supabase/schema.sql`: políticas `to anon` con `using (true)` | Con Supabase activado, quien tenga la clave pública puede leer y modificar cualquier incidencia | Políticas solo para `authenticated`, filtradas por empresa y rol; depende del punto 1 |

## Corregidos

| Hallazgo | Corrección | Comprobación |
|---|---|---|
| Inyección de fórmulas en el CSV exportado | `report-export.service.ts` antepone `'` a `= + - @` | Test nuevo; 47/47 pasan |
| `jspdf` 3 con avisos críticos conocidos | Actualizado a 4.2.1 | Tests, build y descarga desde el panel |
| `websocket-driver` vulnerable (transitivo) | `npm audit fix` | `npm audit` |
| Sin Content-Security-Policy ni HSTS | Añadidas en `vercel.json` | Probado con `scripts/serve.mjs`: sin violaciones al entrar al panel y exportar |

## Pendiente menor

`npm audit --omit=dev` sigue marcando 4 avisos altos de `@grpc/grpc-js`, que llega a través de `firebase`. Es código de servidor/Node que la web no usa y Firebase no está configurado. Si no se va a usar, lo limpio es quitar la dependencia `firebase`.
