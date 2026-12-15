// Applies the D1 migrations to the production database, or with --preview to the previews' database;
// --local applies them to the local one that `npm run dev` uses.
import { execFileSync } from "node:child_process";
import { DB_ID, PREVIEW_DB_ID } from "../cloudflare.config.ts";

const args = process.argv.slice(2);
const id = args.includes("--preview") ? PREVIEW_DB_ID : DB_ID;
execFileSync("npx", ["cf", "d1", "migrations", "apply", id, ...(args.includes("--local") ? ["--local"] : [])], {
  stdio: "inherit",
});
