import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import type { LibraryPage } from "../src/lib/api-types";
import { createApp } from "./index";

// A token here is "test:<user id>"; worker/auth.test.ts checks the real Clerk verification.
const app = createApp({
  verifyUser: async (req) => {
    const h = req.headers.get("authorization") ?? "";
    return h.startsWith("Bearer test:") ? { id: h.slice("Bearer test:".length) } : null;
  },
});

const row = (steps: number[]) => Array.from({ length: 16 }, (_, i) => (steps.includes(i + 1) ? 1 : 0));
const body = {
  name: "Test beat",
  genre: "house",
  notes: "",
  bpm: 124,
  swing: 0,
  bars: 1,
  rows: { BD: row([1, 5, 9, 13]), SD: row([5, 13]) },
};
let n = 0;
const ip = () => ({ "cf-connecting-ip": `10.1.${Math.floor(++n / 250)}.${n % 250}` });
// Rate limits count per account, so each test takes accounts of its own.
const newUser = () => `user_${++n}`;
const as = (user: string) => ({ authorization: `Bearer test:${user}` });

function call(method: string, path: string, init: { body?: unknown; headers?: Record<string, string> } = {}) {
  return app.request(
    path,
    {
      method,
      headers: { "content-type": "application/json", ...ip(), ...init.headers },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    },
    env,
  );
}

function setName(user: string, name: string, agree = true) {
  return call("PUT", "/api/me", { body: agree ? { name, madeIt: true, cc0: true } : { name }, headers: as(user) });
}

async function publisher(name: string) {
  const user = newUser();
  expect((await setName(user, name)).status).toBe(200);
  return user;
}

function publish(user: string, extra: Record<string, unknown> = {}) {
  return call("POST", "/api/patterns", { body: { ...body, ...extra }, headers: as(user) });
}

async function publishedId(user: string): Promise<string> {
  const res = await publish(user);
  expect(res.status).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

beforeEach(async () => {
  await env.DB.exec("DELETE FROM likes; DELETE FROM reports; DELETE FROM patterns; DELETE FROM users; DELETE FROM library;");
});

describe("accounts", () => {
  it("chooses a name once with both confirmations, then renames with the name alone", async () => {
    const user = newUser();
    expect((await call("GET", "/api/me")).status).toBe(401);
    expect(await (await call("GET", "/api/me", { headers: as(user) })).json()).toEqual({ name: null, agreed: false });
    expect((await setName(user, "drummer", false)).status).toBe(400);
    // Each try counts against the account's rate limit, so the bad names go to accounts of their own.
    for (const bad of ["ab", "has space", "\u540d\u524d", "x".repeat(31), "dot.ted"]) {
      expect((await setName(newUser(), bad)).status).toBe(400);
    }
    expect(await (await setName(user, "drummer")).json()).toEqual({ name: "drummer", agreed: true });
    expect(await (await call("GET", "/api/me", { headers: as(user) })).json()).toEqual({ name: "drummer", agreed: true });
    expect(await (await setName(user, "Drummer_2", false)).json()).toEqual({ name: "Drummer_2", agreed: true });
  });

  it("keeps names unique regardless of case, first come, and frees a name on rename", async () => {
    const first = await publisher("beatmaker");
    const second = newUser();
    expect((await setName(second, "BeatMaker")).status).toBe(409);
    expect((await setName(first, "groover", false)).status).toBe(200);
    expect((await setName(second, "BeatMaker")).status).toBe(200);
  });
});

describe("publishing", () => {
  it("needs a signed-in account that has chosen its name", async () => {
    const user = newUser();
    expect((await call("POST", "/api/patterns", { body })).status).toBe(401);
    expect((await publish(user)).status).toBe(403);
    await setName(user, "newcomer");
    expect((await publish(user)).status).toBe(201);
  });

  it("publishes, lists and reads a pattern with the author's name and whose it is", async () => {
    const user = await publisher("tester");
    const res = await publish(user);
    expect(res.status).toBe(201);
    const created = (await res.json()) as { id: string };
    expect(Object.keys(created)).toEqual(["id"]);
    expect(created.id).toMatch(/^[0-9A-Za-z]{10}$/);
    const list = (await (await call("GET", "/api/patterns")).json()) as { items: { id: string; author: string }[] };
    expect(list.items).toEqual([expect.objectContaining({ id: created.id, author: "tester" })]);
    const path = `/api/patterns/${created.id}`;
    expect(await (await call("GET", path)).json()).toMatchObject({ name: "Test beat", author: "tester", liked: false, mine: false });
    expect(await (await call("GET", path, { headers: as(user) })).json()).toMatchObject({ mine: true });
    expect(await (await call("GET", path, { headers: as(newUser()) })).json()).toMatchObject({ mine: false });
    const stored = await env.DB.prepare("SELECT * FROM patterns WHERE id = ?").bind(created.id).first<Record<string, unknown>>();
    expect(stored?.user_id).toBe(user);
    expect(Object.keys(stored ?? {}).some((k) => k.includes("ip") || k.includes("author"))).toBe(false);
  });

  it("shows a new name on every pattern at once", async () => {
    const user = await publisher("oldname");
    const id = await publishedId(user);
    await setName(user, "newname", false);
    const list = (await (await call("GET", "/api/patterns")).json()) as { items: { author: string }[] };
    expect(list.items.map((i) => i.author)).toEqual(["newname"]);
    expect(await (await call("GET", `/api/patterns/${id}`)).json()).toMatchObject({ author: "newname" });
  });

  it("publishes without a name, and without a genre as Other", async () => {
    const user = await publisher("nameless");
    const res = await call("POST", "/api/patterns", { body: { ...body, name: "", genre: undefined }, headers: as(user) });
    expect(res.status).toBe(201);
    const { id } = (await res.json()) as { id: string };
    expect(await (await call("GET", `/api/patterns/${id}`)).json()).toMatchObject({ name: "", genre: "other", author: "nameless" });
  });

  it("refuses a link, no hits or an unknown genre", async () => {
    const user = await publisher("careful");
    expect((await publish(user, { name: "go to www.example.com" })).status).toBe(400);
    expect((await publish(user, { rows: { BD: row([]) } })).status).toBe(400);
    expect((await publish(user, { genre: "polka" })).status).toBe(400);
    const count = await env.DB.prepare("SELECT count(*) AS n FROM patterns").first<{ n: number }>();
    expect(count?.n).toBe(0);
  });

  it("stops one account at twenty a day, and only that account", async () => {
    const busy = await publisher("busybee");
    const now = Date.now();
    const stmts = Array.from({ length: 20 }, (_, i) =>
      env.DB.prepare(
        "INSERT INTO patterns (id, user_id, name, genre, bpm, swing, bars, rows, notes, created_at, updated_at) VALUES (?, ?, 'x', 'house', 120, 0, 1, '{}', '', ?, ?)",
      ).bind(`seed${i}`, busy, now - i * 1000, now),
    );
    await env.DB.batch(stmts);
    expect((await publish(busy)).status).toBe(429);
    expect((await publish(await publisher("calmone"))).status).toBe(201);
  });
});

describe("changing a published pattern", () => {
  it("updates and unpublishes only for the account that published it", async () => {
    const owner = await publisher("owner");
    const other = await publisher("someone");
    const id = await publishedId(owner);
    const path = `/api/patterns/${id}`;
    expect((await call("PUT", path, { body: { ...body, name: "Other" } })).status).toBe(401);
    expect((await call("PUT", path, { body: { ...body, name: "Other" }, headers: as(other) })).status).toBe(403);
    const ok = await call("PUT", path, { body: { ...body, name: "Renamed", bpm: 90 }, headers: as(owner) });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ name: "Renamed", bpm: 90, author: "owner" });
    expect((await call("DELETE", path, { headers: as(other) })).status).toBe(403);
    expect((await call("DELETE", path, { headers: as(owner) })).status).toBe(204);
    expect((await call("GET", path)).status).toBe(404);
  });
});

describe("likes and reports", () => {
  it("counts one like per address, signed in or not", async () => {
    const id = await publishedId(await publisher("liked"));
    const a = { "cf-connecting-ip": "10.5.5.1" };
    const b = { "cf-connecting-ip": "10.5.5.2" };
    expect(await (await call("POST", `/api/patterns/${id}/like`, { headers: a })).json()).toEqual({ likes: 1, liked: true });
    expect(await (await call("POST", `/api/patterns/${id}/like`, { headers: a })).json()).toEqual({ likes: 1, liked: true });
    expect(await (await call("POST", `/api/patterns/${id}/like`, { headers: b })).json()).toEqual({ likes: 2, liked: true });
    expect(await (await call("DELETE", `/api/patterns/${id}/like`, { headers: a })).json()).toEqual({ likes: 1, liked: false });
    const one = (await (await call("GET", `/api/patterns/${id}`, { headers: b })).json()) as { liked: boolean; likes: number };
    expect(one).toMatchObject({ liked: true, likes: 1 });
  });

  it("hides a pattern after three different reports", async () => {
    const id = await publishedId(await publisher("reported"));
    for (const n of [1, 2]) {
      await call("POST", `/api/patterns/${id}/report`, { body: { reason: "copied" }, headers: { "cf-connecting-ip": `10.6.6.${n}` } });
    }
    await call("POST", `/api/patterns/${id}/report`, { body: {}, headers: { "cf-connecting-ip": "10.6.6.2" } });
    expect((await call("GET", `/api/patterns/${id}`)).status).toBe(200);
    await call("POST", `/api/patterns/${id}/report`, { body: {}, headers: { "cf-connecting-ip": "10.6.6.3" } });
    expect((await call("GET", `/api/patterns/${id}`)).status).toBe(404);
    const list = (await (await call("GET", "/api/patterns")).json()) as { items: unknown[] };
    expect(list.items).toHaveLength(0);
  });
});

describe("listing", () => {
  it("pages by fifty, filters by genre and search, and sorts by likes", async () => {
    const now = Date.now();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO users (id, name, name_key, agreed_at, created_at, updated_at) VALUES ('u1', 'someone', 'someone', 1, 1, 1)"),
      env.DB.prepare("INSERT INTO users (id, name, name_key, agreed_at, created_at, updated_at) VALUES ('u2', 'otherbody', 'otherbody', 1, 1, 1)"),
      ...Array.from({ length: 55 }, (_, i) =>
        env.DB.prepare(
          "INSERT INTO patterns (id, user_id, name, genre, bpm, swing, bars, rows, notes, likes, created_at, updated_at) VALUES (?, ?, ?, ?, 120, 0, 1, '{}', '', ?, ?, ?)",
        ).bind(`id${String(i).padStart(3, "0")}`, i === 3 ? "u2" : "u1", `Beat ${i}${i === 7 ? " 100%" : ""}`, i % 2 ? "techno" : "house", i % 5, now - i * 1000, now),
      ),
    ]);
    const first = (await (await call("GET", "/api/patterns")).json()) as { items: { id: string }[]; next: string };
    expect(first.items).toHaveLength(50);
    expect(first.items[0].id).toBe("id000");
    const second = (await (await call("GET", `/api/patterns?cursor=${first.next}`)).json()) as { items: { id: string }[]; next: string | null };
    expect(second.items).toHaveLength(5);
    expect(second.next).toBeNull();
    const techno = (await (await call("GET", "/api/patterns?genre=techno")).json()) as { items: unknown[] };
    expect(techno.items).toHaveLength(27);
    const found = (await (await call("GET", `/api/patterns?q=${encodeURIComponent("100%")}`)).json()) as { items: { id: string }[] };
    expect(found.items.map((i) => i.id)).toEqual(["id007"]);
    const byAuthor = (await (await call("GET", "/api/patterns?q=otherbody")).json()) as { items: { id: string; author: string }[] };
    expect(byAuthor.items).toEqual([expect.objectContaining({ id: "id003", author: "otherbody" })]);
    const popular = (await (await call("GET", "/api/patterns?sort=popular")).json()) as { items: { likes: number }[]; next: string };
    expect(popular.items[0].likes).toBe(4);
    const rest = (await (await call("GET", `/api/patterns?sort=popular&cursor=${popular.next}`)).json()) as { items: { likes: number }[] };
    expect([...popular.items, ...rest.items].map((i) => i.likes)).toEqual([...popular.items, ...rest.items].map((i) => i.likes).sort((a, b) => b - a));
    expect(popular.items.length + rest.items.length).toBe(55);
  });
});

const DAY_ONE = "2026-12-15T00:00:00.000Z";
const mine = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  name: "Mine",
  section: "Book",
  source: "p. 12",
  notes: "",
  bpm: 100,
  swing: 0,
  bars: 1,
  rows: { BD: row([1, 9]) },
  favorite: false,
  created: DAY_ONE,
  updated: DAY_ONE,
  ...extra,
});
const many = (from: number, n: number, changedAt = 1000) =>
  Array.from({ length: n }, (_, i) => ({ id: `p${from + i}`, changedAt, pattern: mine(`p${from + i}`) }));

function push(user: string, changes: unknown[]) {
  return call("POST", "/api/library", { body: { changes }, headers: as(user) });
}

async function pull(user: string, since = 0): Promise<LibraryPage> {
  const res = await call("GET", `/api/library?since=${since}`, { headers: as(user) });
  expect(res.status).toBe(200);
  return (await res.json()) as LibraryPage;
}

describe("library", () => {
  it("needs an account", async () => {
    expect((await call("GET", "/api/library")).status).toBe(401);
    expect((await call("POST", "/api/library", { body: { changes: [] } })).status).toBe(401);
  });

  it("keeps an account's patterns for that account alone", async () => {
    const user = newUser();
    expect((await push(user, [{ id: "a", changedAt: 1000, pattern: mine("a") }])).status).toBe(204);
    const page = await pull(user);
    expect(page.more).toBe(false);
    expect(page.changes).toEqual([
      { id: "a", changedAt: 1000, rev: page.rev, pattern: expect.objectContaining({ name: "Mine", section: "Book", source: "p. 12" }) },
    ]);
    expect((await pull(newUser())).changes).toEqual([]);
  });

  it("keeps the later change of a pattern, whichever browser sent it first", async () => {
    const user = newUser();
    await push(user, [{ id: "a", changedAt: 2000, pattern: mine("a", { name: "Later" }) }]);
    await push(user, [{ id: "a", changedAt: 1000, pattern: mine("a", { name: "Earlier" }) }]);
    expect((await pull(user)).changes.map((ch) => ch.pattern?.name)).toEqual(["Later"]);
    await push(user, [{ id: "a", changedAt: 3000, deleted: true }]);
    await push(user, [{ id: "a", changedAt: 2500, pattern: mine("a", { name: "Stale" }) }]);
    const page = await pull(user);
    expect(page.changes).toEqual([{ id: "a", pattern: null, changedAt: 3000, rev: page.rev }]);
  });

  it("returns what changed after the rev asked from, five hundred at a time", async () => {
    const user = newUser();
    for (let b = 0; b < 6; b++) expect((await push(user, many(b * 100, 100))).status).toBe(204);
    const first = await pull(user);
    expect(first.changes).toHaveLength(500);
    expect(first.more).toBe(true);
    const second = await pull(user, first.rev);
    expect(second.changes).toHaveLength(100);
    expect(second.more).toBe(false);
    expect(await pull(user, second.rev)).toEqual({ changes: [], rev: second.rev, more: false });
    await push(user, [{ id: "p3", changedAt: 2000, pattern: mine("p3", { name: "Changed" }) }]);
    expect((await pull(user, second.rev)).changes.map((ch) => [ch.id, ch.pattern?.name])).toEqual([["p3", "Changed"]]);
  });

  it("counts a time ahead of the Worker's clock as now", async () => {
    const user = newUser();
    const before = Date.now();
    await push(user, [{ id: "a", changedAt: before + 3_600_000, pattern: mine("a") }]);
    const [ch] = (await pull(user)).changes;
    expect(ch.changedAt).toBeGreaterThanOrEqual(before);
    expect(ch.changedAt).toBeLessThan(before + 60_000);
  });

  it("tidies a pattern as the browser does, and refuses changes it can't read", async () => {
    const user = newUser();
    const odd = { id: "other", name: "x".repeat(500), bpm: 9999, rows: { BD: [1, 7, 0] }, notes: 5 };
    await push(user, [{ id: "a", changedAt: 1, pattern: odd }]);
    const [ch] = (await pull(user)).changes;
    expect(ch.pattern).toMatchObject({ id: "a", name: "x".repeat(120), bpm: 300, notes: "" });
    expect(ch.pattern?.rows.BD?.slice(0, 3)).toEqual([1, 0, 0]);
    const bad = [
      { changes: [{ id: "a", changedAt: 1 }] },
      { changes: [{ id: "", changedAt: 1, deleted: true }] },
      { changes: [{ id: "a", changedAt: -1, deleted: true }] },
      { changes: Array.from({ length: 101 }, (_, i) => ({ id: `x${i}`, changedAt: 1, deleted: true })) },
      { nothing: true },
    ];
    for (const body of bad) expect((await call("POST", "/api/library", { body, headers: as(user) })).status).toBe(400);
  });

  it("stops at two thousand patterns, and takes deletions sent with new ones", async () => {
    const user = newUser();
    for (let b = 0; b < 20; b++) expect((await push(user, many(b * 100, 100, 1))).status).toBe(204);
    expect((await push(user, [{ id: "new", changedAt: 2, pattern: mine("new") }])).status).toBe(409);
    const room = [
      { id: "p0", changedAt: 2, deleted: true },
      { id: "new", changedAt: 2, pattern: mine("new") },
    ];
    expect((await push(user, room)).status).toBe(204);
  });
});
