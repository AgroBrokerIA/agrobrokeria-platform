import { bindings, defineConfig, defineWorker, triggers } from "cf/config";

export default defineConfig(({ isPreview }) => ({
  accountId: "0e423e4533c621daf0ae211b45603638",
  worker: defineWorker({
    name: "agrobrokeria-platform",
    entrypoint: "./worker/index.ts",
    compatibilityDate: "2026-12-12",
    compatibilityFlags: ["global_fetch_strictly_public"],
    triggers: isPreview ? [] : [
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
      WORKER_SELF_REFERENCE: isPreview ? false : bindings.worker({ worker: "agrobrokeria-platform" }),
                                                                                    },
  }),
}));
