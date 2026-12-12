import { bindings, defineConfig, defineWorker, triggers } from "cf/config";

export default defineConfig(({ isPreview }) => ({
  accountId: "0e423e4533c621daf0ae211b45603638",
  worker: defineWorker({
    name: "agrobrokeria-platform",
    entrypoint: "./worker/index.ts",
    compatibilityDate: "2026-12-12",
    compatibilityFlags: ["global_fetch_strictly_public"],
    triggers: isPreview ? [] : [
      triggers.scheduled({ schedule: "0 12 * * 1-5" }),
      triggers.scheduled({ schedule: "30 12 * * 1-5" }),
    ],
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      IMAGES: bindings.images(),
      CRON_SECRET: bindings.secret(),
      NEXT_PUBLIC_SUPABASE_URL: bindings.secret(),
      NEXT_PUBLIC_SUPABASE_ANON_KEY: bindings.secret(),
      SUPABASE_SECRET_KEY: bindings.secret(),
      ARCA_CERTIFICATE_BASE64: bindings.secret(),
      ARCA_CERTIFICATE_HOMO_BASE64: bindings.secret(),
      ARCA_PRIVATE_KEY_BASE64: bindings.secret(),
      ARCA_PRIVATE_KEY_HOMO_BASE64: bindings.secret(),
      CUIT_ARCA: bindings.secret(),
      ARCA_ENVIRONMENT: bindings.text("HOMOLOGACION"),
      GOOGLE_CLIENT_ID: bindings.secret(),
      GOOGLE_CLIENT_SECRET: bindings.secret(),
      GOOGLE_REFRESH_TOKEN: bindings.secret(),
      GOOGLE_OAUTH_REDIRECT_URI: bindings.text("https://agrobrokeria.com.ar/api/videollamadas/google/callback"),
      TRANSLATION_API_URL: bindings.secret(),
      TRANSLATION_API_KEY: bindings.secret(),
      TRANSLATION_PROVIDER: bindings.secret(),
      TRANSLATION_MODEL: bindings.secret(),
    },
  }),
}));
