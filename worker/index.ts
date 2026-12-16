import { and, asc, desc, eq, gt, lt, ne, or, sql, type SQL } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { Hono, type Context } from "hono";
import type {
  LibraryChange,
  LibraryPage,
  LikeResult,
  Me,
  PatternDetail,
  PatternPage,
  PublicPattern,
  PublishResult,
  Sort,
} from "../src/lib/api-types";
import { isGenre } from "../src/lib/genres";
import { LIBRARY_MAX, LIBRARY_MAX_ROWS, LIBRARY_PAGE, sanitizeLibraryPattern } from "../src/lib/library-pattern";
import { userNameKey } from "../src/lib/user-name";
import { verifyClerkUser, type User, type UserVerifier } from "./auth";
import { library, likes, patterns, reports, users, type LibraryRow, type PatternRow } from "./db/schema";
import { withPatternMeta } from "./og";
import { clientIp, ipHash, randomId } from "./security";
import { firstIssue, libraryPush, meInput, patternInput, reportInput } from "./validate";

const PAGE = 50;
const DAILY_PUBLISHES = 20;
const REPORTS_TO_HIDE = 3;
const DAY = 24 * 60 * 60 * 1000;

type AppEnv = { Bindings: Env };
type Ctx = Context<AppEnv>;

function toPublic(r: PatternRow, author: string): PublicPattern {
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
    author,
    likes: r.likes,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

/** A row that can't be read is left out rather than sent as deleted, which would take it out of the browser. */
function toLibraryChange(r: LibraryRow): LibraryChange | null {
  if (r.deleted) return { id: r.id, pattern: null, changedAt: r.changedAt, rev: r.rev };
  try {
    const pattern = sanitizeLibraryPattern({ ...(JSON.parse(r.data) as object), id: r.id });
    return pattern && { id: r.id, pattern, changedAt: r.changedAt, rev: r.rev };
  } catch {
    return null;
  }
}

function fail(c: Ctx, status: 400 | 401 | 403 | 404 | 409 | 429, error: string) {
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

/** A pattern with its author's current name: names live in `users`, so a rename shows everywhere at once. */
function withAuthor(db: ReturnType<typeof drizzle>) {
  return db.select({ p: patterns, author: users.name }).from(patterns).innerJoin(users, eq(users.id, patterns.userId));
}

export function createApp(deps: { verifyUser: UserVerifier } = { verifyUser: verifyClerkUser }) {
  const app = new Hono<AppEnv>();

  app.use("/api/*", async (c, next) => {
    await next();
    c.header("cache-control", "no-store");
  });

  async function requireUser(c: Ctx): Promise<User | Response> {
    return (await deps.verifyUser(c.req.raw, c.env)) ?? fail(c, 401, "Sign in to do that");
  }

  app.get("/api/me", async (c) => {
    const user = await requireUser(c);
    if (user instanceof Response) return user;
    const [row] = await drizzle(c.env.DB).select().from(users).where(eq(users.id, user.id)).limit(1);
    return c.json<Me>({ name: row?.name ?? null, agreed: !!row?.agreedAt });
  });

  app.put("/api/me", async (c) => {
    const user = await requireUser(c);
    if (user instanceof Response) return user;
    const { success } = await c.env.PUBLISH_LIMIT.limit({ key: user.id });
    if (!success) return fail(c, 429, "Too many changes at once. Try again in a minute.");
    const parsed = meInput.safeParse(await readJson(c));
    if (!parsed.success) return fail(c, 400, firstIssue(parsed.error));
    const { name, madeIt, cc0 } = parsed.data;
    const db = drizzle(c.env.DB);
    const [row] = await db.select().from(users).where(eq(users.id, user.id)).limit(1);
    if (!row?.agreedAt && !(madeIt === true && cc0 === true)) return fail(c, 400, "Confirm both before you publish");
    const key = userNameKey(name);
    const [taken] = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.nameKey, key), ne(users.id, user.id)))
      .limit(1);
    if (taken) return fail(c, 409, "That name is taken");
    const now = Date.now();
    const agreedAt = row?.agreedAt ?? now;
    try {
      await db
        .insert(users)
        .values({ id: user.id, name, nameKey: key, agreedAt, createdAt: now, updatedAt: now })
        .onConflictDoUpdate({ target: users.id, set: { name, nameKey: key, agreedAt, updatedAt: now } });
    } catch (e) {
      // Someone took the name between the check and the write.
      if (String(e).includes("UNIQUE")) return fail(c, 409, "That name is taken");
      throw e;
    }
    return c.json<Me>({ name, agreed: true });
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
      conds.push(sql`(${patterns.name} LIKE ${p} ESCAPE '\\' OR ${users.name} LIKE ${p} ESCAPE '\\')`);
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
    const rows = await withAuthor(db)
      .where(and(...conds))
      .orderBy(...order)
      .limit(PAGE + 1);
    const items = rows.slice(0, PAGE).map((r) => toPublic(r.p, r.author));
    const last = rows.length > PAGE ? rows[PAGE - 1].p : null;
    const next = last
      ? encodeCursor(sort === "popular" ? { l: last.likes, c: last.createdAt, i: last.id } : { c: last.createdAt, i: last.id })
      : null;
    return c.json<PatternPage>({ items, next });
  });

  app.get("/api/patterns/:id", async (c) => {
    const db = drizzle(c.env.DB);
    const id = c.req.param("id");
    const [row] = await withAuthor(db)
      .where(and(eq(patterns.id, id), eq(patterns.hidden, 0)))
      .limit(1);
    if (!row) return fail(c, 404, "This pattern isn't here (it may have been taken down)");
    const voter = await ipHash(clientIp(c.req.raw), c.env.IP_SALT);
    const [liked] = await db
      .select({ v: likes.voterHash })
      .from(likes)
      .where(and(eq(likes.patternId, id), eq(likes.voterHash, voter)))
      .limit(1);
    const user = c.req.header("authorization") ? await deps.verifyUser(c.req.raw, c.env) : null;
    return c.json<PatternDetail>({ ...toPublic(row.p, row.author), liked: !!liked, mine: user?.id === row.p.userId });
  });

  app.post("/api/patterns", async (c) => {
    const user = await requireUser(c);
    if (user instanceof Response) return user;
    const { success } = await c.env.PUBLISH_LIMIT.limit({ key: user.id });
    if (!success) return fail(c, 429, "Too many patterns at once. Try again in a minute.");
    const db = drizzle(c.env.DB);
    const [me] = await db.select({ agreedAt: users.agreedAt }).from(users).where(eq(users.id, user.id)).limit(1);
    if (!me?.agreedAt) return fail(c, 403, "Choose your name before you publish");
    const input = patternInput.safeParse(await readJson(c));
    if (!input.success) return fail(c, 400, firstIssue(input.error));
    const now = Date.now();
    const [{ n }] = await db
      .select({ n: sql<number>`count(*)` })
      .from(patterns)
      .where(and(eq(patterns.userId, user.id), gt(patterns.createdAt, now - DAY)));
    if (n >= DAILY_PUBLISHES) return fail(c, 429, "That's the most patterns for one day. Try again tomorrow.");
    const v = input.data;
    const id = randomId();
    await db.insert(patterns).values({
      id,
      userId: user.id,
      name: v.name,
      genre: v.genre,
      bpm: v.bpm,
      swing: v.swing,
      bars: v.bars,
      rows: JSON.stringify(v.rows),
      notes: v.notes,
      createdAt: now,
      updatedAt: now,
    });
    return c.json<PublishResult>({ id }, 201);
  });

  async function ownedRow(c: Ctx, user: User): Promise<PatternRow | Response> {
    const db = drizzle(c.env.DB);
    const [row] = await db.select().from(patterns).where(eq(patterns.id, c.req.param("id") ?? "")).limit(1);
    if (!row) return fail(c, 404, "This pattern isn't here");
    if (row.userId !== user.id) return fail(c, 403, "Only the one who published it can change it");
    return row;
  }

  app.put("/api/patterns/:id", async (c) => {
    const user = await requireUser(c);
    if (user instanceof Response) return user;
    const { success } = await c.env.PUBLISH_LIMIT.limit({ key: user.id });
    if (!success) return fail(c, 429, "Too many changes at once. Try again in a minute.");
    const row = await ownedRow(c, user);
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
        updatedAt: Date.now(),
      })
      .where(eq(patterns.id, row.id))
      .returning();
    const [me] = await db.select({ name: users.name }).from(users).where(eq(users.id, user.id)).limit(1);
    return c.json(toPublic(updated, me?.name ?? ""));
  });

  app.delete("/api/patterns/:id", async (c) => {
    const user = await requireUser(c);
    if (user instanceof Response) return user;
    const row = await ownedRow(c, user);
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

  app.get("/api/library", async (c) => {
    const user = await requireUser(c);
    if (user instanceof Response) return user;
    const { success } = await c.env.LIBRARY_LIMIT.limit({ key: user.id });
    if (!success) return fail(c, 429, "Too many syncs at once. Try again in a minute.");
    const since = Math.max(0, Math.floor(Number(c.req.query("since") ?? 0)) || 0);
    const rows = await drizzle(c.env.DB)
      .select()
      .from(library)
      .where(and(eq(library.userId, user.id), gt(library.rev, since)))
      .orderBy(asc(library.rev))
      .limit(LIBRARY_PAGE + 1);
    const page = rows.slice(0, LIBRARY_PAGE);
    return c.json<LibraryPage>({
      changes: page.map(toLibraryChange).filter((ch): ch is LibraryChange => !!ch),
      rev: page.length ? page[page.length - 1].rev : since,
      more: rows.length > LIBRARY_PAGE,
    });
  });

  app.post("/api/library", async (c) => {
    const user = await requireUser(c);
    if (user instanceof Response) return user;
    const { success } = await c.env.LIBRARY_LIMIT.limit({ key: user.id });
    if (!success) return fail(c, 429, "Too many syncs at once. Try again in a minute.");
    const parsed = libraryPush.safeParse(await readJson(c));
    if (!parsed.success) return fail(c, 400, firstIssue(parsed.error));
    // Each pattern's latest change; a time ahead of the Worker's clock counts as now, so it can't outlast later changes.
    const now = Date.now();
    const byId = new Map<string, { id: string; changedAt: number; deleted: boolean; data: string }>();
    for (const ch of parsed.data.changes) {
      const changedAt = Math.min(ch.changedAt, now);
      const prev = byId.get(ch.id);
      if (prev && prev.changedAt > changedAt) continue;
      const deleted = !!ch.deleted;
      const data = deleted ? "" : JSON.stringify(sanitizeLibraryPattern({ ...ch.pattern, id: ch.id }));
      byId.set(ch.id, { id: ch.id, changedAt, deleted, data });
    }
    const changes = [...byId.values()];
    const db = drizzle(c.env.DB);
    const [counts] = await db
      .select({ total: sql<number>`count(*)`, live: sql<number>`coalesce(sum(${library.deleted} = 0), 0)` })
      .from(library)
      .where(eq(library.userId, user.id));
    const ids = JSON.stringify(changes.map((ch) => ch.id));
    const existing = await db
      .select({ id: library.id, deleted: library.deleted })
      .from(library)
      .where(and(eq(library.userId, user.id), sql`${library.id} IN (SELECT value FROM json_each(${ids}))`));
    const wasLive = new Map(existing.map((r) => [r.id, r.deleted === 0]));
    let { total, live } = counts;
    for (const ch of changes) {
      const was = wasLive.get(ch.id);
      if (was === undefined) total++;
      if (!ch.deleted && !was) live++;
      if (ch.deleted && was) live--;
    }
    if (live > LIBRARY_MAX || total > LIBRARY_MAX_ROWS) {
      return fail(c, 409, `Your library is full (${LIBRARY_MAX.toLocaleString("en-US")} patterns)`);
    }
    const upserts = changes.map((ch) =>
      db
        .insert(library)
        .values({
          userId: user.id,
          id: ch.id,
          data: ch.data,
          deleted: ch.deleted ? 1 : 0,
          changedAt: ch.changedAt,
          rev: sql`(SELECT coalesce(max(${library.rev}), 0) + 1 FROM ${library} WHERE ${library.userId} = ${user.id})`,
        })
        .onConflictDoUpdate({
          target: [library.userId, library.id],
          set: {
            data: sql`excluded.data`,
            deleted: sql`excluded.deleted`,
            changedAt: sql`excluded.changed_at`,
            rev: sql`excluded.rev`,
          },
          setWhere: sql`excluded.changed_at > ${library.changedAt}`,
        }),
    );
    const [first, ...rest] = upserts;
    if (first) await db.batch([first, ...rest]);
    return c.body(null, 204);
  });

  app.all("/api/*", (c) => fail(c, 404, "Not found"));

  app.get("/p/:id", async (c) => {
    const page = await c.env.ASSETS.fetch(new Request(new URL("/", c.req.url), c.req.raw));
    const [row] = await withAuthor(drizzle(c.env.DB))
      .where(and(eq(patterns.id, c.req.param("id")), eq(patterns.hidden, 0)))
      .limit(1);
    if (!row) return page;
    return withPatternMeta(page, { name: row.p.name, genre: row.p.genre, bpm: row.p.bpm, author: row.author, url: c.req.url });
  });

  return app;
}

const app = createApp();

export default {
  fetch: app.fetch,
} satisfies ExportedHandler<Env>;
