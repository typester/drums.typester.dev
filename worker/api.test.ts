import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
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
  await env.DB.exec("DELETE FROM likes; DELETE FROM reports; DELETE FROM patterns; DELETE FROM users;");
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
