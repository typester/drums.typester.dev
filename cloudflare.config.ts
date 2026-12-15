import { bindings, defineConfig } from "cf/config";

// Set when the databases are created (publishing, step B).
export const DB_ID = "00000000-0000-4000-8000-000000000000";
export const PREVIEW_DB_ID = "00000000-0000-4000-8000-000000000001";

// Clerk's public keys (PEM) for checking session tokens. The development instance serves local runs, the tests and
// the previews; the production instance, drums.typester.dev (set in step B).
const CLERK_DEV_JWT_KEY = `-----BEGIN PUBLIC KEY-----
MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEA7Ft8h+SrI/FCSzSojrm+
nzRextmkey+5A0iooD1x7XgyhEha7c0bpTcJ9N68cCmKTbvyTFJEavg/akM47ANC
mmr615S+QmI0IU4Kq9I3PIFkkOP7AiKpvTuFxn6xAjenPaMzzlkbaD63+wyO/EQp
2Rb31e9mKv9V/jgqVwv0noNX+nMBpfWyo4I9h0F+r/TlCsR6h7E8qOYbq3p9IjXw
/7T52ZHxZp5Sqrm5r+t2Z8vkpFlNd8gfq+px2us7CUdxXJin3WU7t0btSivzfC6V
ObJG1coRZe1I/4BTKzkMhvFOhqaMewiM8gVvtHbK7KnP1hTGjdxl4Xm4QD38HdO9
hpevQhssoB1IeNmnqNmUaZN0zVlh8aapRNhxiiCtwVXzdlJPs2Bk7bOy8+FRTgcU
vKaTkq97Jxe9oP+TJbEM3nWXibODBuHIumC71KZJHJNkBNTE+TrEL6KnpRLAJ9Ge
C4CebRaaa80dnvkYDNx8vFbtkWqVglvjWOIYO1gKuZrZAgMBAAE=
-----END PUBLIC KEY-----`;
const CLERK_PROD_JWT_KEY = "";

export default defineConfig(({ isPreview, mode }) => ({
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
      CLERK_JWT_KEY: bindings.text(mode === "production" && !isPreview ? CLERK_PROD_JWT_KEY : CLERK_DEV_JWT_KEY),
      IP_SALT: bindings.secret(),
    },
  },
}));
