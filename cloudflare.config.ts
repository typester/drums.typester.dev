import { bindings, defineConfig } from "cf/config";

// Set when the databases are created (publishing, step B).
export const DB_ID = "00000000-0000-4000-8000-000000000000";
export const PREVIEW_DB_ID = "00000000-0000-4000-8000-000000000001";

export default defineConfig(({ isPreview }) => ({
  worker: {
    name: "drums",
    entrypoint: "./worker/index.ts",
    compatibilityDate: "2026-12-15",
    assets: { notFoundHandling: "single-page-application", runWorkerFirst: ["/api/*", "/p/*"] },
    observability: { enabled: true },
    domains: ["drums.typester.dev"],
    previewUrls: true,
    env: {
      ASSETS: bindings.assets(),
      DB: bindings.d1({ id: isPreview ? PREVIEW_DB_ID : DB_ID }),
      PUBLISH_LIMIT: bindings.rateLimit({ namespace: isPreview ? "4201" : "4101", simple: { limit: 5, period: 60 } }),
      VOTE_LIMIT: bindings.rateLimit({ namespace: isPreview ? "4202" : "4102", simple: { limit: 30, period: 60 } }),
      TURNSTILE_SECRET: bindings.secret(),
      IP_SALT: bindings.secret(),
    },
  },
}));
