# AgroBrokerIA — aplicación web

## Desarrollo local con Next.js

```bash
npm ci
npm run dev
```

## Cloudflare Workers con vinext

La aplicación conserva `app/`, `next.config.ts` y los componentes Next.js. Para ejecutar el proyecto en Cloudflare Workers se utiliza vinext sobre Vite.

```bash
npm run dev:vinext
npm run build:vinext
npm run start:vinext
```

Antes de publicar, validar los comandos:

```bash
npm run deploy:vinext -- --dry-run
npm run deploy:vinext -- --preview --dry-run
```

Comandos de despliegue:

```bash
npm run deploy:vinext -- --preview
npm run deploy:vinext
```

No utilizar `npx wrangler preview` como comando de despliegue de esta aplicación: ese comando no sustituye al despliegue de vinext.

### Configuración de Workers Builds

- Build command: `npm run build:vinext`
- Production deploy command: `npm run deploy:vinext`
- Preview deploy command: `npm run deploy:vinext -- --preview`
- Root directory: `apps/web`

Las variables públicas deben estar presentes durante la compilación de Workers Builds:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`

Estas dos variables se incorporan al código del navegador. La clave anon es pública por diseño; la seguridad de los datos depende de las políticas RLS de Supabase. No colocar aquí la clave de servicio.

### Secretos y variables del Worker

Configurar los secretos de runtime en Cloudflare, sin guardarlos en Git:

- `CRON_SECRET`
- `SUPABASE_SECRET_KEY` (o `SUPABASE_SERVICE_ROLE_KEY`)
- `ARCA_CUIT`
- `ARCA_CERTIFICATE_BASE64`
- `ARCA_PRIVATE_KEY_BASE64`
- `ARCA_CERTIFICATE_HOMO_BASE64`
- `ARCA_PRIVATE_KEY_HOMO_BASE64`
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `GOOGLE_REFRESH_TOKEN`
- `TRANSLATION_API_URL`
- `TRANSLATION_API_KEY`
- `TRANSLATION_PROVIDER`
- `TRANSLATION_MODEL`

Variables de texto:

- `ARCA_ENVIRONMENT=HOMOLOGACION`
- `GOOGLE_OAUTH_REDIRECT_URI=https://agrobrokeria.com.ar/api/videollamadas/google/callback`

La URL de retorno de Google también debe estar registrada en el proyecto OAuth de Google. Las credenciales de Adobe Sign son utilizadas por la Edge Function de Supabase y deben configurarse allí, no como secretos del Worker.

### Caché, imágenes y tareas programadas

- ISR y caché de datos: Workers Response Store en modo autónomo.
- Imágenes: binding de Cloudflare Images `IMAGES`.
- Sincronización de mercado: lunes a viernes, 12:00 UTC.
- Sincronización de verificaciones: lunes a viernes, 12:30 UTC.

Las tareas programadas se desactivan en los despliegues de previsualización. Ambas rutas exigen `CRON_SECRET`.

### ARCA

Mantener `ARCA_ENVIRONMENT=HOMOLOGACION` hasta completar las pruebas autenticadas de WSAA/WSFE/WSCPE y aprobar expresamente el cambio a producción. No emitir comprobantes reales durante las pruebas de migración.
