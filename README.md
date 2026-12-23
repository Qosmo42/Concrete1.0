# Payment Control

MVP de gestión multitenant para controlar el acceso de sistemas de empresas según el estado de sus pagos.

## Ejecutar

1. Copia `.env.example` como `.env` y cambia `JWT_SECRET` y `ADMIN_PASSWORD`.
2. Ejecuta `npm install`.
3. Ejecuta `npm run dev` y abre `http://localhost:3100`.

## Despliegue en Ubuntu + Dokploy + ngrok

El proyecto incluye `Dockerfile` y `docker-compose.yml`. En Dokploy se puede desplegar como Compose y configurar estas variables en el entorno:

```env
JWT_SECRET=una-clave-larga-y-aleatoria-de-produccion
ADMIN_EMAIL=tu-correo
ADMIN_PASSWORD=una-clave-segura
ALLOWED_ORIGINS=https://tu-dominio-asignado.ngrok-free.app
NGROK_AUTHTOKEN=token-generado-en-el-dashboard-de-ngrok
NGROK_DOMAIN=tu-dominio-asignado.ngrok-free.app
```

En ngrok reserva o identifica el dominio gratuito asignado a tu cuenta. El contenedor `ngrok` publica `https://${NGROK_DOMAIN}` y apunta internamente a `http://payment-control:3100`; no se debe usar `localhost` entre contenedores. Copia el authtoken y el dominio en las variables de Dokploy. Ambos contenedores tienen reinicio automático; el volumen `payment_data` conserva la base SQLite entre despliegues.

Para producción con más tráfico conviene sustituir SQLite por PostgreSQL administrado y hacer backups.

## Flujo de integración

- El panel crea una empresa y muestra una única vez su `apiKey`.
- El backend de la empresa debe llamar `GET /api/v1/tenant/status` enviando `X-Company-Api-Key`.
- Si la respuesta es `200` y `allowed: true`, permite operar.
- Si recibe `423 ACCOUNT_BLOCKED`, debe cortar el acceso a sus rutas protegidas.
- El bloqueo se ejecuta desde `POST /api/companies/:id/block`; desbloqueo desde `POST /api/companies/:id/unblock`.

### WebSocket en tiempo real

Cada backend de empresa puede abrir `wss://tu-dominio/api/v1/tenant/ws`? No: la ruta WebSocket actual es `wss://tu-dominio/ws`. Después de conectar, autentica enviando:

```json
{"type":"authenticate","apiKey":"pc_live_..."}
```

La conexión recibe `connection.ready`, `company.blocked`, `company.unblocked` y `company.settings.updated`. El WebSocket reduce el polling, pero el backend cliente debe consultar `/api/v1/tenant/status` al reconectarse y antes de operaciones críticas.

La clave se almacena únicamente como SHA-256; el JWT solo protege el panel administrativo. Para producción se debe servir detrás de HTTPS, guardar secretos fuera del repositorio, usar una base gestionada con backups, rotación de claves, auditoría y una política de disponibilidad para el endpoint de estado.
"# ServicioDePagosAdrian" 
