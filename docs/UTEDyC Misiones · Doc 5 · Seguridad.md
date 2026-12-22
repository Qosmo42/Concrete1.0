&#91;image: tacuara · Doc 5 · Seguridad · Quién entra y qué toca\]

# Seguridad: quién entra y qué puede tocar cada uno

19 dic 2026 · @Hernán Gonzalez

El sistema guarda datos sensibles: la afiliación sindical lo es según la Ley 25.326, y las conversaciones pueden tener información laboral o personal. Las reglas de este documento valen para todo el código, sin excepciones: cada persona ve solo lo que necesita, cada organización está aislada en la base y cada acceso a datos sensibles queda registrado.

## Roles y permisos

| Acción | Plataforma (Tacuara) | Admin institucional | Operadora (titular y suplente) | Responsable de área | Comisión |
| --- | --- | --- | --- | --- | --- |
| Ver la bandeja y conversaciones | No | Sí | Sí | No | No |
| Ver consultas derivadas a su área | No | Sí | Sí | Sí | No |
| Responder al afiliado | No | Sí | Sí | No (devuelve a la operadora) | No |
| Ver la ficha completa (DNI enmascarado) | No | Sí | Sí | Solo nombre y consulta | No |
| Enviar avisos | No | Sí | Sí | No | No |
| Configurar temas, áreas, horarios, textos | No | Sí | No | No | No |
| Gestionar usuarios | Alta del primer admin | Sí | No | No | No |
| Ver indicadores | Uso agregado | Sí | Sí | Su área | Sí, sin contenido |
| Exportar datos | No | Sí, queda auditado | No | No | No |
| Ver auditoría | No | Sí | No | No | No |
| Dar de alta organizaciones y ver uso | Sí | No | No | No | No |

Tacuara no ve el contenido de las conversaciones en el uso normal. Si necesita entrar para resolver un problema, lo hace con un acceso temporal que habilita la administración institucional y que queda auditado.

## Autenticación y sesiones

- Usuario con correo y contraseña (Better Auth), con segundo factor TOTP obligatorio para todos los roles.
- Contraseñas con hash Argon2id; mínimo 12 caracteres y bloqueo progresivo ante intentos fallidos.
- Sesiones con cookie `HttpOnly`, `Secure` y `SameSite=Lax`; vencen a las 12 horas o a los 30 minutos sin actividad.
- Al dar de baja a un usuario o cambiar su rol, sus sesiones se revocan en el momento.
- Recuperación de cuenta solo por la administración institucional, nunca por chat.

## Aislamiento entre organizaciones

- Cada tabla de negocio tiene `org_id` y una política RLS forzada (ver Doc 4).
- Toda transacción fija `app.org_id` con la organización del usuario o, en el worker, con la de la cuenta que recibió el evento.
- El rol de base que usa la aplicación no puede saltear RLS, en la API, el worker, las tareas programadas y los exportes.
- Pruebas automáticas intentan leer y escribir datos de otra organización en cada cambio (ver Doc 7).

## Datos sensibles

| Dato | Protección |
| --- | --- |
| DNI | Cifrado en columna (pgcrypto) + hash para buscar; se muestra enmascarado (\*\*\*\*\*123) |
| Teléfono | Cifrado + hash |
| Tokens de Meta | Cifrados en la base, descifrados solo en el worker |
| Mensajes y adjuntos | En la base y el disco del servidor, cifrado de disco del proveedor |
| Afiliación sindical | Implícita en todo el sistema: nada sale del servidor salvo a Meta, que es necesario para el canal |

- Las claves de cifrado viven fuera de la base, en variables de entorno del servidor, con procedimiento escrito de rotación y de recuperación.
- No se piden datos de salud por el chat.
- Los logs nunca guardan texto de mensajes, DNI, teléfonos ni tokens; se usan identificadores internos.

## Ley 25.326

- UTEDyC es responsable de la base y Tacuara la trata como encargado, con convenio de confidencialidad.
- La base de afiliados se inscribe en el Registro Nacional de Bases de Datos de la AAIP, si no lo está.
- Consentimiento libre, expreso e informado, por separado para atención y avisos, con el texto aprobado por el asesor legal.
- Derechos de acceso, rectificación y supresión: el panel permite exportar o borrar los datos de un afiliado, y queda auditado.
- Cada consentimiento guarda la versión del texto aceptado.

## Meta y webhooks

- Cada llamada al webhook se valida con la firma `X-Hub-Signature-256` y el secreto de la app; sin firma válida, se rechaza.
- El token de verificación del webhook y el secreto de la app están en variables de entorno.
- Se usa un token de usuario del sistema por organización, con los permisos mínimos.
- Las URLs de adjuntos de Meta no se exponen al navegador: el sistema descarga el archivo y lo sirve con su propio control de acceso.

## Página pública de validación

- Enlace con token aleatorio de 32 bytes, guardado como hash, de un solo uso y válido por 30 minutos.
- Máximo 5 intentos de DNI por enlace y límite de pedidos por IP.
- La respuesta no revela si un DNI existe en el padrón: siempre dice “Recibimos tus datos” y la operadora ve el resultado.
- HTTPS con HSTS y sin scripts de terceros.

## Adjuntos

- Tipos permitidos: imágenes, PDF, audio y video comunes; el resto se rechaza.
- Tamaño máximo de 16 MB por archivo, salvo los límites propios de Meta.
- Se verifica el tipo real del archivo, no solo la extensión.
- Se sirven con `Content-Disposition: attachment` y nunca se ejecutan.
- El escaneo antivirus se suma más adelante en un servicio aparte.

## Auditoría

Se registra quién, qué, cuándo y desde dónde para: apertura de una ficha, exportes, descargas de adjuntos, cambios de configuración, altas y bajas de usuarios, cambios de rol, accesos temporales de Tacuara y borrados por pedido del afiliado. La auditoría no se puede editar desde el panel y se conserva 2 años.

## Servidor

- Firewall con solo los puertos 80 y 443 abiertos; SSH con clave, sin contraseña ni usuario root, y en un puerto restringido por IP.
- Actualizaciones de seguridad automáticas del sistema operativo.
- La base y Valkey solo aceptan conexiones de la red interna de Docker.
- Secretos en variables de entorno, nunca en el repositorio; un archivo `.env.example` sin valores reales.
- Dependencias revisadas con `pnpm audit` en cada integración y actualizaciones semanales automáticas.

## Copias y recuperación

| Indicador | Objetivo |
| --- | --- |
| Pérdida máxima de datos (RPO) | 15 minutos, con archivado continuo de la base |
| Tiempo máximo sin servicio (RTO) | 4 horas, en un servidor alternativo |

Copias cifradas fuera del servidor, diarias por 14 días y mensuales por 6 meses. Cada mes se prueba una restauración completa, incluida la recuperación a un momento puntual: una copia solo cuenta si se pudo restaurar.

## Incidentes

1. **Detectar y contener:** cortar el acceso comprometido (revocar sesiones, rotar tokens y claves).
2. **Avisar:** informar a la administración de UTEDyC dentro de las 24 horas.
3. **Evaluar:** qué datos y cuántos afiliados se vieron afectados, con la auditoría.
4. **Notificar:** si corresponde, a la AAIP y a los afiliados afectados, en acuerdo con UTEDyC.
5. **Corregir y registrar:** arreglar la causa y dejar un informe escrito.

## Lista de control antes de cada entrega

- [ ] Pruebas de aislamiento entre organizaciones en verde
- [ ] Ningún log con datos personales
- [ ] Segundo factor activo para todos los usuarios
- [ ] Restauración de prueba del último mes hecha
- [ ] `pnpm audit` sin vulnerabilidades altas
- [ ] Secretos fuera del repositorio

## Documentos del proyecto

- [Propuesta · Canal de atención por WhatsApp](https://claude.ai/artifact/VKBixzz9T3t3facsiPMn4v)
- [Doc 1 · Producto (PRD)](https://claude.ai/artifact/AuE54WFGdsqBdx1pgKyPa8)
- [Doc 2 · Diseño](https://claude.ai/artifact/3czSkiZUUFsAoNQLAi4Ene)
- [Doc 3 · Arquitectura](https://claude.ai/artifact/KcBHS1NKahM1ca2q6D4LHd)
- [Doc 4 · Base de datos](https://claude.ai/artifact/CYEFswsr2XaW72jkKM5HHp)
- [Doc 5 · Seguridad](https://claude.ai/artifact/EsZ4u1XYHYLuKJL9WyK9gE)
- [Doc 6 · Estilo de código](https://claude.ai/artifact/GtdopVCExpc8Pep8odQKqs)
- [Doc 7 · Pruebas](https://claude.ai/artifact/WWgLxWWbRkkE6TmNjvdsVe)
- [Doc 8 · AGENTS.md](https://claude.ai/artifact/Y2e8bKgdbBtcyvy8KW4bgX)

&#91;image: tacuara · Un solo equipo · Tu proyecto, bien sostenido · tacuara.com.ar\]
