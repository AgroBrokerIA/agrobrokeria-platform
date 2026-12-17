# AgroBrokerIA — aplicación web

## Desarrollo local con Next.js

```bash
npm ci
npm run dev
```

## Cloudflare Workers con vinext

La aplicación conserva `app/`, `next.config.ts` y los componentes Next.js. Para ejecutarla en Cloudflare Workers utiliza vinext sobre Vite.

```bash
npm run dev:vinext
npm run build:vinext
npm run start:vinext
```

Validaciones locales sin publicar:

```bash
npm run deploy:vinext -- --dry-run
npm run preview:vinext -- --help
```

Despliegue directo:

```bash
npm run deploy:vinext
npm run preview:vinext
```

`npm run preview:vinext` crea un Worker Preview real. La opción `--preview` de `deploy:vinext` solamente selecciona el modo Vite y no crea por sí misma una URL de Preview.

### Configuración de Cloudflare Workers Builds

Configurar el Worker con raíz `apps/web` y estos comandos:

- Build command: **vacío**. El comando de despliegue ya compila la aplicación.
- Production deploy command: `npm run deploy:vinext`
- Preview command: `npm run preview:vinext`

No utilizar `npx wrangler preview`: ese comando no lee `cloudflare.config.ts` y no despliega esta aplicación vinext. Los ajustes de Workers Builds se guardan en Cloudflare, no en este repositorio.

Las variables públicas deben estar presentes durante la compilación de Workers Builds:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`

Estas dos variables deben configurarse tanto en el entorno de compilación de Workers Builds como en las variables de runtime del Worker, porque también las leen rutas del servidor. Se incorporan al código del navegador: la clave anon es pública por diseño y la seguridad de los datos depende de las políticas RLS de Supabase. No colocar aquí la clave de servicio.

### Secretos y variables del Worker

Configurar los secretos de runtime en Cloudflare, sin guardarlos en Git:

- `CRON_SECRET`
- `SUPABASE_SECRET_KEY` (o `SUPABASE_SERVICE_ROLE_KEY`)
- `CUIT_ARCA` (nombre del secreto que ya está configurado en el Worker productivo; la aplicación también acepta `CUIT_ARCA` (nombre ya configurado en el Worker productivo; el lector también admite `ARCA_CUIT`) en entornos nuevos)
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

Pendiente de confirmar: el `vercel.json` de la raíz del repositorio también define una tarea diaria `contratos-vencidos` a las 03:15 UTC. No se activó en Cloudflare porque no figura en `apps/web/vercel.json`; primero hay que confirmar si la configuración raíz formaba parte del despliegue efectivo.

Configurar también las variables y secretos del entorno Preview. Para probar escrituras desde una previsualización, utilizar un proyecto Supabase de pruebas; no conectar una previsualización a la clave de servicio de producción.

### ARCA

Mantener `ARCA_ENVIRONMENT=HOMOLOGACION` hasta completar las pruebas autenticadas de WSAA/WSFE/WSCPE y aprobar expresamente el cambio a producción. No emitir comprobantes reales durante las pruebas de migración.

### Dominio canónico

El dominio oficial es `agrobrokeria.com.ar`. El Worker redirige permanentemente los hosts heredados `agrobrokeria.online` y `www.agrobrokeria.online`, además de `www.agrobrokeria.com.ar`, al dominio canónico, conservando ruta y parámetros.
