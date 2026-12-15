// Moderation from the command line, on the production database unless --local:
//   npm run mod -- reported          patterns with reports, hidden ones first, and the reasons given
//   npm run mod -- hide <id>         hide a pattern
//   npm run mod -- unhide <id>       show it again and forget its reports
//   npm run mod -- delete <id>       delete it with its likes and reports
import { execFileSync } from "node:child_process";

const args = process.argv.slice(2);
const local = args.includes("--local");
const [cmd, id] = args.filter((a) => !a.startsWith("--"));

function sql(query: string): Record<string, unknown>[] {
  const out = execFileSync("npx", ["wrangler", "d1", "execute", "DB", local ? "--local" : "--remote", "--json", "--command", query], {
    encoding: "utf8",
    env: { ...process.env, WRANGLER_HIDE_BANNER: "true" },
  });
  const parsed = JSON.parse(out) as { results: Record<string, unknown>[] }[];
  return parsed.flatMap((r) => r.results ?? []);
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
      "SELECT id, name, author, genre, reports, hidden, datetime(created_at / 1000, 'unixepoch') AS created FROM patterns WHERE reports > 0 OR hidden = 1 ORDER BY hidden DESC, reports DESC",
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
