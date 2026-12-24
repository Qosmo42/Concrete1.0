# Historiador Chile · Buk Copiloto (v8.0)

Aplicación web full-stack diseñada para **Google AI Studio** que homologa Libros de Remuneraciones heredados (ERP / LRE DT Chile) en los **5 templates oficiales de Carga Masiva Histórica de Buk**, conservando la lógica de negocio y cuadratura matemática de `chile_tool.ipynb` (v8.0).

**Repositorio Dedicado:** [bukhr/Carga-Historica-Chile-Test](https://github.com/bukhr/Carga-Historica-Chile-Test)

---

## 1. Novedades y Correcciones Críticas para Google AI Studio

1. **Autenticación Híbrida Anti-Bloqueo de Iframe (`PasswordAuthGate.tsx`):**
   - Google AI Studio ejecuta las aplicaciones web incrustadas dentro de un `iframe` seguro. Los navegadores modernos bloquean automáticamente las ventanas emergentes (*popups*) de Google SSO y las cookies de terceros dentro de un iframe.
   - Esta versión implementa acceso directo mediante contraseña de equipo (`PASSWORD_ADMIN`) que viaja por petición interna (`POST /api/verify-password`), permitiendo ingresar sin fricción ni bloqueos de pantalla.
   - Conserva la opción de Google SSO con correo `@buk.cl` cuando se accede directamente fuera de un iframe.

2. **Servidor y Empaquetado para Cloud Run / Google AI Studio:**
   - Incorpora `esbuild` en devDependencies para compilar `server.ts` en un bundle ejecutable optimizado (`dist/server.cjs`).
   - Comandos estándar en `package.json`:
     - `"build": "vite build && esbuild server.ts --bundle --platform=node --format=cjs --packages=external --sourcemap --outfile=dist/server.cjs"`
     - `"start": "node dist/server.cjs"`

3. **Cálculo Laboral y Cuadratura Matemática Chilena (v8.0):**
   - Validación estricta de RUT con dígito verificador Módulo 11.
   - Redondeo legal chileno (*Half-Up*) a enteros sin decimales (`redondearMontoChile`).
   - Generación de las 5 hojas oficiales de Buk Chile (`Liquidaciones` [45 columnas], `Haberes Imponibles`, `Haberes No Imponibles`, `Descuentos`, `Líneas de Finiquito`) y libro de auditoría ($|\Delta| < 0.05$).

---

## 2. Configuración en Google AI Studio (Variables de Entorno / Secrets)

En la interfaz de Google AI Studio, abre el panel de **Secrets** (icono de engranaje / variables de entorno) y configura:

| Variable | Descripción | Valor de Ejemplo |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | Clave de API de Gemini para la asistencia inteligente de mapeo de ítems. | Auto-inyectada por AI Studio o tu clave de API. |
| `PASSWORD_ADMIN` | Contraseña de acceso para los consultores dentro de AI Studio. | `BukHistorico2025!` |
| `APP_URL` | URL pública donde corre la aplicación en Cloud Run / AI Studio. | Auto-inyectada por AI Studio. |

---

## 3. Flujo Funcional (4 Pasos)

1. **Configuración e Ítems Buk (`StepConfigAndItems.tsx`):** Carga de la `Estructura Ítems` oficial (catálogo permitido en Buk) y configuración de empresa/período.
2. **Carga de Archivos ERP / LRE (`StepErpUpload.tsx`):** Ingesta de planillas mensuales o consolidados (Excel/CSV) con detección automática de encabezados normales e invertidos.
3. **Mapeo Semántico (`StepChileMapping.tsx`):** Cruce de conceptos del ERP/LRE contra ítems permitidos de Buk asistido por Gemini AI, con interfaz de revisión y ajuste manual.
4. **Consolidación y Exportación (`StepChileExport.tsx`):** Validación matemática en 4 frentes y descarga de los 5 archivos/hojas oficiales de Buk Chile.

---

## 4. Estructura del Repositorio

```text
├── server.ts                          # Servidor Express + Vite y endpoints backend (auth, Gemini proxy)
├── package.json                       # Scripts de build, start, lint y test
├── vite.config.ts                     # Configuración de compilación Vite y React
├── tsconfig.json                      # Tipado TypeScript estricto
├── firebase-applet-config.json        # Configuración Firebase / OAuth Client
├── metadata.json                      # Metadatos del applet para Google AI Studio
├── .env.example                       # Documentación de variables requeridas
└── src/
    ├── App.tsx                        # Orquestación de pasos y estado global
    ├── chileLogic.ts                  # Motor de negocio Chile v8.0 (RUT, LRE, mapeo, cierre matemático)
    ├── types.ts                       # Tipos TypeScript del pipeline
    ├── __tests__/
    │   └── chileLogic.test.ts         # Suite de pruebas unitarias (Vitest, 7 tests aprobados)
    ├── components/
    │   ├── PasswordAuthGate.tsx       # Gate de autenticación compatible con iframe y Google SSO
    │   ├── SSOMetricsModal.tsx        # Modal de métricas y trazabilidad de uso
    │   ├── StepConfigAndItems.tsx     # Paso 1: Estructura Ítems y configuración
    │   ├── StepErpUpload.tsx          # Paso 2: Carga y detección de archivos ERP/LRE
    │   ├── StepChileMapping.tsx       # Paso 3: Mapeo semántico con Gemini
    │   └── StepChileExport.tsx        # Paso 4: Auditoría y exportación oficial Buk
    ├── services/
    │   ├── firebase.ts                # Inicialización Firebase
    │   ├── googleAuth.ts              # Autenticación OAuth Google
    │   └── sheetsService.ts           # Lectura/exportación de hojas de cálculo
    └── utils/
        └── fileReader.ts              # Utilidades de lectura de archivos en navegador
```

---

## 5. Ejecución y Pruebas Locales

```bash
# 1. Instalar dependencias
npm install

# 2. Ejecutar suite de pruebas unitarias
npm test

# 3. Comprobar tipado TypeScript
npm run lint

# 4. Compilar aplicación completa (Vite bundle + Server bundle con esbuild)
npm run build

# 5. Iniciar servidor de desarrollo
npm run dev
```
