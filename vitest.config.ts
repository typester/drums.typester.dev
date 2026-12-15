import path from "node:path";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

const root = import.meta.dirname;

export default defineConfig(async () => {
  const migrations = await readD1Migrations(path.join(root, "migrations"));
  return {
    test: {
      projects: [
        {
          resolve: { alias: { "@": path.join(root, "src") } },
          test: { name: "unit", include: ["src/**/*.test.ts"], environment: "node" },
        },
        {
          plugins: [
            cloudflareTest({
              wrangler: { configPath: "./wrangler.jsonc" },
              miniflare: {
                bindings: { TEST_MIGRATIONS: migrations, TURNSTILE_SECRET: "test-secret", IP_SALT: "test-salt" },
              },
            }),
          ],
          test: { name: "worker", include: ["worker/**/*.test.ts"], setupFiles: ["./worker/test/apply-migrations.ts"] },
        },
      ],
    },
  };
});
