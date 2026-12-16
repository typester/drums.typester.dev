import { bindings, defineConfig } from "cf/config";

export const DB_ID = "baa3b3d9-f143-405a-a212-c201d9e6ee16";
export const PREVIEW_DB_ID = "628e07e6-8969-40c4-8c99-8a0e51068473";

// Clerk's public keys (PEM) for checking session tokens. The development instance serves local runs, the tests and
// the previews; the production instance, drums.typester.dev.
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
const CLERK_PROD_JWT_KEY = `-----BEGIN PUBLIC KEY-----
MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAsrAp6jqChSUVaXAc6tIA
pYJaIOq5cA50u2BN8Dy52dDTyXvD7oEOfvbSmOJCVP4im/hhX67FTN/M2MzSYGDC
VQuB48kJ19eNoV+vxw0jF6LBE3IzpT0PsZea2+engKcHhEvs9AkRuVmgp53qZNY8
jWobcFxVGnsa2qhCh5G8tTRfbPUaBHmphrcuH6CfsWI1HMFIueFrjWd77rkRKD1f
CX7Ddj5te8zZiKjNyUTwmwtPXIA+DxUiaafKTyPcVC+lME4a3Lsuak+jp+40Vfkz
/eT2d6O7/q/Z1vDvP5xKiIUtvgbZCzz6MzgZsIeO0/oe95Z7q57wguZIo0pnPUOm
lprdkoclj0dVcp9jOmNMKxq0paSY+irL97rbFADnjML+SWgZ8eg3mNMPpiWLLLnf
FIHX2CHhQ39/aT7ZSf8FGtH4CmoaeCxTIHHbNHuU+P4za8xgTFOgiYgUqe6Vs5eu
TO56zhxNyCQctpOLP+NoRp92LAhTEuNeSa9TnXw75dXhAgMBAAE=
-----END PUBLIC KEY-----`;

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
      LIBRARY_LIMIT: bindings.rateLimit({ namespace: isPreview ? "4203" : "4103", simple: { limit: 60, period: 60 } }),
      CLERK_JWT_KEY: bindings.text(mode === "production" && !isPreview ? CLERK_PROD_JWT_KEY : CLERK_DEV_JWT_KEY),
      IP_SALT: bindings.secret(),
    },
  },
}));
