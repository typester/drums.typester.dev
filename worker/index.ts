import { and, desc, eq, gt, lt, or, sql, type SQL } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { Hono, type Context } from "hono";
import type { LikeResult, PatternPage, PublicPattern, Sort } from "../src/lib/api-types";
import { isGenre } from "../src/lib/genres";
import { likes, patterns, reports, type PatternRow } from "./db/schema";
import { withPatternMeta } from "./og";
import {
  clientIp,
  ipHash,
  randomId,
  randomKey,
  sameHex,
  sha256Hex,
  verifyTurnstile,
  type TurnstileVerifier,
} from "./security";
import { firstIssue, patternInput, publishInput, reportInput } from "./validate";

const PAGE = 50;
const DAILY_PUBLISHES = 20;
const REPORTS_TO_HIDE = 3;
const DAY = 24 * 60 * 60 * 1000;

type AppEnv = { Bindings: Env };
type Ctx = Context<AppEnv>;

function toPublic(r: PatternRow): PublicPattern {
  let rows = {};
  try {
    rows = JSON.parse(r.rows) as PublicPattern["rows"];
  } catch {
    rows = {};
  }
  return {
    id: r.id,
    name: r.name,
    genre: isGenre(r.genre) ? r.genre : "other",
    bpm: r.bpm,
    swing: r.swing,
    bars: r.bars,
    rows,
    notes: r.notes,
    author: r.author,
    likes: r.likes,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

function fail(c: Ctx, status: 400 | 403 | 404 | 429, error: string) {
  return c.json({ error }, status);
}

function encodeCursor(v: unknown): string {
  return btoa(JSON.stringify(v)).replace(/=+$/, "");
}

function decodeCursor(s: string | undefined): Record<string, unknown> | null {
  if (!s) return null;
  try {
    const v = JSON.parse(atob(s)) as unknown;
    return v && typeof v === "object" ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function likePattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
}

async function readJson(c: Ctx): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    return null;
  }
}

export function createApp(deps: { verifyTurnstile: TurnstileVerifier } = { verifyTurnstile }) {
  const app = new Hono<AppEnv>();

  app.use("/api/*", async (c, next) => {
    await next();
    c.header("cache-control", "no-store");
  });

  app.get("/api/patterns", async (c) => {
    const db = drizzle(c.env.DB);
    const sort: Sort = c.req.query("sort") === "popular" ? "popular" : "new";
    const genre = c.req.query("genre");
    const q = (c.req.query("q") ?? "").trim().slice(0, 60);
    const cur = decodeCursor(c.req.query("cursor"));
    const conds: SQL[] = [eq(patterns.hidden, 0)];
    if (genre && isGenre(genre)) conds.push(eq(patterns.genre, genre));
    if (q) {
      const p = likePattern(q);
      conds.push(sql`(${patterns.name} LIKE ${p} ESCAPE '\\' OR ${patterns.author} LIKE ${p} ESCAPE '\\')`);
    }
    if (cur) {
      const ca = Number(cur.c);
      const id = String(cur.i ?? "");
      const after = or(lt(patterns.createdAt, ca), and(eq(patterns.createdAt, ca), lt(patterns.id, id)));
      if (sort === "popular") {
        const l = Number(cur.l);
        conds.push(or(lt(patterns.likes, l), and(eq(patterns.likes, l), after))!);
      } else {
        conds.push(after!);
      }
    }
    const order =
      sort === "popular"
        ? [desc(patterns.likes), desc(patterns.createdAt), desc(patterns.id)]
        : [desc(patterns.createdAt), desc(patterns.id)];
    const rows = await db
      .select()
      .from(patterns)
      .where(and(...conds))
      .orderBy(...order)
      .limit(PAGE + 1);
    const items = rows.slice(0, PAGE).map(toPublic);
    const last = rows.length > PAGE ? rows[PAGE - 1] : null;
    const next = last
      ? encodeCursor(sort === "popular" ? { l: last.likes, c: last.createdAt, i: last.id } : { c: last.createdAt, i: last.id })
      : null;
    return c.json<PatternPage>({ items, next });
  });

  app.get("/api/patterns/:id", async (c) => {
    const db = drizzle(c.env.DB);
    const id = c.req.param("id");
    const [row] = await db
      .select()
      .from(patterns)
      .where(and(eq(patterns.id, id), eq(patterns.hidden, 0)))
      .limit(1);
    if (!row) return fail(c, 404, "This pattern isn't here (it may have been taken down)");
    const voter = await ipHash(clientIp(c.req.raw), c.env.IP_SALT);
    const [liked] = await db
      .select({ v: likes.voterHash })
      .from(likes)
      .where(and(eq(likes.patternId, id), eq(likes.voterHash, voter)))
      .limit(1);
    return c.json({ ...toPublic(row), liked: !!liked });
  });

  app.post("/api/patterns", async (c) => {
    const ip = clientIp(c.req.raw);
    const ipH = await ipHash(ip, c.env.IP_SALT);
    const { success } = await c.env.PUBLISH_LIMIT.limit({ key: ipH });
    if (!success) return fail(c, 429, "Too many patterns at once. Try again in a minute.");
    const body = await readJson(c);
    const confirm = publishInput.safeParse(body);
    if (!confirm.success) return fail(c, 400, firstIssue(confirm.error));
    const input = patternInput.safeParse(body);
    if (!input.success) return fail(c, 400, firstIssue(input.error));
    const db = drizzle(c.env.DB);
    const now = Date.now();
    const [{ n }] = await db
      .select({ n: sql<number>`count(*)` })
      .from(patterns)
      .where(and(eq(patterns.ipHash, ipH), gt(patterns.createdAt, now - DAY)));
    if (n >= DAILY_PUBLISHES) return fail(c, 429, "That's the most patterns for one day. Try again tomorrow.");
    if (!(await deps.verifyTurnstile(c.env.TURNSTILE_SECRET, confirm.data.turnstileToken, ip))) {
      return fail(c, 403, "The human check failed. Try it again.");
    }
    const v = input.data;
    const ownerKey = randomKey();
    const id = randomId();
    await db.insert(patterns).values({
      id,
      name: v.name,
      genre: v.genre,
      bpm: v.bpm,
      swing: v.swing,
      bars: v.bars,
      rows: JSON.stringify(v.rows),
      notes: v.notes,
      author: v.author,
      ownerKeyHash: await sha256Hex(ownerKey),
      ipHash: ipH,
      createdAt: now,
      updatedAt: now,
    });
    return c.json({ id, ownerKey }, 201);
  });

  async function ownedRow(c: Ctx): Promise<PatternRow | Response> {
    const key = c.req.header("x-owner-key") ?? "";
    const db = drizzle(c.env.DB);
    const [row] = await db.select().from(patterns).where(eq(patterns.id, c.req.param("id") ?? "")).limit(1);
    if (!row) return fail(c, 404, "This pattern isn't here");
    if (!key || !sameHex(await sha256Hex(key), row.ownerKeyHash)) return fail(c, 403, "Only the one who published it can change it");
    return row;
  }

  app.put("/api/patterns/:id", async (c) => {
    const ipH = await ipHash(clientIp(c.req.raw), c.env.IP_SALT);
    const { success } = await c.env.PUBLISH_LIMIT.limit({ key: ipH });
    if (!success) return fail(c, 429, "Too many changes at once. Try again in a minute.");
    const row = await ownedRow(c);
    if (row instanceof Response) return row;
    const input = patternInput.safeParse(await readJson(c));
    if (!input.success) return fail(c, 400, firstIssue(input.error));
    const v = input.data;
    const db = drizzle(c.env.DB);
    const [updated] = await db
      .update(patterns)
      .set({
        name: v.name,
        genre: v.genre,
        bpm: v.bpm,
        swing: v.swing,
        bars: v.bars,
        rows: JSON.stringify(v.rows),
        notes: v.notes,
        author: v.author,
        updatedAt: Date.now(),
      })
      .where(eq(patterns.id, row.id))
      .returning();
    return c.json(toPublic(updated));
  });

  app.delete("/api/patterns/:id", async (c) => {
    const row = await ownedRow(c);
    if (row instanceof Response) return row;
    const db = drizzle(c.env.DB);
    await db.batch([
      db.delete(likes).where(eq(likes.patternId, row.id)),
      db.delete(reports).where(eq(reports.patternId, row.id)),
      db.delete(patterns).where(eq(patterns.id, row.id)),
    ]);
    return c.body(null, 204);
  });

  async function vote(c: Ctx, on: boolean) {
    const voter = await ipHash(clientIp(c.req.raw), c.env.IP_SALT);
    const { success } = await c.env.VOTE_LIMIT.limit({ key: voter });
    if (!success) return fail(c, 429, "Too many clicks. Try again in a minute.");
    const id = c.req.param("id") ?? "";
    const db = drizzle(c.env.DB);
    const [row] = await db.select({ id: patterns.id }).from(patterns).where(and(eq(patterns.id, id), eq(patterns.hidden, 0))).limit(1);
    if (!row) return fail(c, 404, "This pattern isn't here");
    if (on) {
      const r = await db.insert(likes).values({ patternId: id, voterHash: voter, createdAt: Date.now() }).onConflictDoNothing().run();
      if (r.meta.changes > 0) await db.update(patterns).set({ likes: sql`${patterns.likes} + 1` }).where(eq(patterns.id, id)).run();
    } else {
      const r = await db.delete(likes).where(and(eq(likes.patternId, id), eq(likes.voterHash, voter))).run();
      if (r.meta.changes > 0) await db.update(patterns).set({ likes: sql`max(${patterns.likes} - 1, 0)` }).where(eq(patterns.id, id)).run();
    }
    const [after] = await db.select({ likes: patterns.likes }).from(patterns).where(eq(patterns.id, id)).limit(1);
    return c.json<LikeResult>({ likes: after?.likes ?? 0, liked: on });
  }

  app.post("/api/patterns/:id/like", (c) => vote(c, true));
  app.delete("/api/patterns/:id/like", (c) => vote(c, false));

  app.post("/api/patterns/:id/report", async (c) => {
    const reporter = await ipHash(clientIp(c.req.raw), c.env.IP_SALT);
    const { success } = await c.env.VOTE_LIMIT.limit({ key: reporter });
    if (!success) return fail(c, 429, "Too many clicks. Try again in a minute.");
    const parsed = reportInput.safeParse((await readJson(c)) ?? {});
    if (!parsed.success) return fail(c, 400, firstIssue(parsed.error));
    const id = c.req.param("id") ?? "";
    const db = drizzle(c.env.DB);
    const [row] = await db.select({ id: patterns.id }).from(patterns).where(eq(patterns.id, id)).limit(1);
    if (!row) return fail(c, 404, "This pattern isn't here");
    const r = await db
      .insert(reports)
      .values({ patternId: id, reporterHash: reporter, reason: parsed.data.reason.trim(), createdAt: Date.now() })
      .onConflictDoNothing()
      .run();
    if (r.meta.changes > 0) {
      await db
        .update(patterns)
        .set({
          reports: sql`${patterns.reports} + 1`,
          hidden: sql`CASE WHEN ${patterns.reports} + 1 >= ${REPORTS_TO_HIDE} THEN 1 ELSE ${patterns.hidden} END`,
        })
        .where(eq(patterns.id, id))
        .run();
    }
    return c.json({ ok: true });
  });

  app.all("/api/*", (c) => fail(c, 404, "Not found"));

  app.get("/p/:id", async (c) => {
    const page = await c.env.ASSETS.fetch(new Request(new URL("/", c.req.url), c.req.raw));
    const db = drizzle(c.env.DB);
    const [row] = await db
      .select()
      .from(patterns)
      .where(and(eq(patterns.id, c.req.param("id")), eq(patterns.hidden, 0)))
      .limit(1);
    if (!row) return page;
    return withPatternMeta(page, { name: row.name, genre: row.genre, bpm: row.bpm, author: row.author, url: c.req.url });
  });

  return app;
}

const app = createApp();

export default {
  fetch: app.fetch,
} satisfies ExportedHandler<Env>;
