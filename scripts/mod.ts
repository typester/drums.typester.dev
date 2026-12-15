// Moderation from the command line, on the production database unless --local:
//   npm run mod -- reported          patterns with reports, hidden ones first, and the reasons given
//   npm run mod -- hide <id>         hide a pattern
//   npm run mod -- unhide <id>       show it again and forget its reports
//   npm run mod -- delete <id>       delete it with its likes and reports
import { execFileSync } from "node:child_process";
import { DB_ID } from "../cloudflare.config.ts";

const args = process.argv.slice(2);
const local = args.includes("--local");
const [cmd, id] = args.filter((a) => !a.startsWith("--"));

// cf has no local `d1 query`, so both use `d1 raw`, which returns columns and rows.
function sql(query: string): Record<string, unknown>[] {
  const out = execFileSync("npx", ["cf", "d1", "raw", DB_ID, "--sql", query, ...(local ? ["--local"] : [])], {
    encoding: "utf8",
  });
  const parsed = JSON.parse(out) as { results?: { columns: string[]; rows: unknown[][] } }[];
  return parsed.flatMap(({ results }) =>
    (results?.rows ?? []).map((row) => Object.fromEntries(results!.columns.map((c, i) => [c, row[i]]))),
  );
}

function needId(): string {
  if (!id || !/^[0-9A-Za-z]{1,40}$/.test(id)) {
    console.error("Give the pattern's id (the part after /p/ in its address).");
    process.exit(1);
  }
  return id;
}

switch (cmd) {
  case "reported": {
    const rows = sql(
      "SELECT p.id, p.name, u.name AS author, p.genre, p.reports, p.hidden, datetime(p.created_at / 1000, 'unixepoch') AS created FROM patterns p JOIN users u ON u.id = p.user_id WHERE p.reports > 0 OR p.hidden = 1 ORDER BY p.hidden DESC, p.reports DESC",
    );
    if (!rows.length) console.log("Nothing reported.");
    for (const r of rows) {
      console.log(`${r.hidden ? "HIDDEN " : "       "}${r.id}  ${r.reports} report(s)  "${r.name}" by ${r.author} (${r.genre}, ${r.created})`);
      for (const why of sql(`SELECT reason FROM reports WHERE pattern_id = '${r.id}' AND reason != ''`)) {
        console.log(`         - ${why.reason}`);
      }
    }
    break;
  }
  case "hide":
    sql(`UPDATE patterns SET hidden = 1 WHERE id = '${needId()}'`);
    console.log(`Hidden: ${id}`);
    break;
  case "unhide":
    sql(`UPDATE patterns SET hidden = 0, reports = 0 WHERE id = '${needId()}'; DELETE FROM reports WHERE pattern_id = '${id}'`);
    console.log(`Shown again: ${id}`);
    break;
  case "delete":
    sql(`DELETE FROM likes WHERE pattern_id = '${needId()}'; DELETE FROM reports WHERE pattern_id = '${id}'; DELETE FROM patterns WHERE id = '${id}'`);
    console.log(`Deleted: ${id}`);
    break;
  default:
    console.log("Usage: npm run mod -- reported | hide <id> | unhide <id> | delete <id>  [--local]");
}
