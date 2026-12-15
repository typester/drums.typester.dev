import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "./index";

const verdicts: boolean[] = [];
const app = createApp({ verifyTurnstile: async () => verdicts.shift() ?? true });

const row = (steps: number[]) => Array.from({ length: 16 }, (_, i) => (steps.includes(i + 1) ? 1 : 0));
const body = {
  name: "Test beat",
  genre: "house",
  author: "tester",
  notes: "",
  bpm: 124,
  swing: 0,
  bars: 1,
  rows: { BD: row([1, 5, 9, 13]), SD: row([5, 13]) },
};
let n = 0;
const ip = () => ({ "cf-connecting-ip": `10.1.${Math.floor(++n / 250)}.${n % 250}` });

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

async function publish(extra: Record<string, unknown> = {}, headers?: Record<string, string>) {
  return call("POST", "/api/patterns", {
    body: { ...body, madeIt: true, cc0: true, turnstileToken: "t", ...extra },
    headers,
  });
}

beforeEach(async () => {
  await env.DB.exec("DELETE FROM likes; DELETE FROM reports; DELETE FROM patterns;");
  verdicts.length = 0;
});

describe("publishing", () => {
  it("publishes, lists and reads a pattern", async () => {
    const res = await publish();
    expect(res.status).toBe(201);
    const { id, ownerKey } = (await res.json()) as { id: string; ownerKey: string };
    expect(id).toMatch(/^[0-9A-Za-z]{10}$/);
    expect(ownerKey.length).toBeGreaterThan(40);
    const list = (await (await call("GET", "/api/patterns")).json()) as { items: { id: string }[] };
    expect(list.items.map((i) => i.id)).toEqual([id]);
    const one = (await (await call("GET", `/api/patterns/${id}`)).json()) as { name: string; liked: boolean };
    expect(one).toMatchObject({ name: "Test beat", liked: false });
    const stored = await env.DB.prepare("SELECT owner_key_hash, ip_hash FROM patterns WHERE id = ?").bind(id).first<Record<string, string>>();
    expect(stored?.owner_key_hash).not.toBe(ownerKey);
    expect(stored?.ip_hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("refuses without both confirmations, a link, no hits or a failed human check", async () => {
    expect((await publish({ madeIt: false })).status).toBe(400);
    expect((await publish({ cc0: undefined })).status).toBe(400);
    expect((await publish({ name: "go to www.example.com" })).status).toBe(400);
    expect((await publish({ author: "http://x" })).status).toBe(400);
    expect((await publish({ rows: { BD: row([]) } })).status).toBe(400);
    expect((await publish({ genre: "polka" })).status).toBe(400);
    verdicts.push(false);
    expect((await publish()).status).toBe(403);
    const count = await env.DB.prepare("SELECT count(*) AS n FROM patterns").first<{ n: number }>();
    expect(count?.n).toBe(0);
  });

  it("stops at twenty a day from one address", async () => {
    const same = { "cf-connecting-ip": "10.9.9.9" };
    const salted = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("test-salt:10.9.9.9"));
    const hash = [...new Uint8Array(salted)].map((b) => b.toString(16).padStart(2, "0")).join("");
    const now = Date.now();
    const stmts = Array.from({ length: 20 }, (_, i) =>
      env.DB.prepare(
        "INSERT INTO patterns (id, name, genre, bpm, swing, bars, rows, notes, author, owner_key_hash, ip_hash, created_at, updated_at) VALUES (?, 'x', 'house', 120, 0, 1, '{}', '', 'a', 'k', ?, ?, ?)",
      ).bind(`seed${i}`, hash, now - i * 1000, now),
    );
    await env.DB.batch(stmts);
    const res = await publish({}, same);
    expect(res.status).toBe(429);
  });
});

describe("the owner's key", () => {
  it("updates and unpublishes only with the key", async () => {
    const { id, ownerKey } = (await (await publish()).json()) as { id: string; ownerKey: string };
    expect((await call("PUT", `/api/patterns/${id}`, { body: { ...body, name: "Other" }, headers: { "x-owner-key": "wrong" } })).status).toBe(403);
    const ok = await call("PUT", `/api/patterns/${id}`, { body: { ...body, name: "Renamed", bpm: 90 }, headers: { "x-owner-key": ownerKey } });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ name: "Renamed", bpm: 90 });
    expect((await call("DELETE", `/api/patterns/${id}`, { headers: { "x-owner-key": "wrong" } })).status).toBe(403);
    expect((await call("DELETE", `/api/patterns/${id}`, { headers: { "x-owner-key": ownerKey } })).status).toBe(204);
    expect((await call("GET", `/api/patterns/${id}`)).status).toBe(404);
  });
});

describe("likes and reports", () => {
  it("counts one like per address", async () => {
    const { id } = (await (await publish()).json()) as { id: string };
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
    const { id } = (await (await publish()).json()) as { id: string };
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
    const stmts = Array.from({ length: 55 }, (_, i) =>
      env.DB.prepare(
        "INSERT INTO patterns (id, name, genre, bpm, swing, bars, rows, notes, author, owner_key_hash, ip_hash, likes, created_at, updated_at) VALUES (?, ?, ?, 120, 0, 1, '{}', '', 'someone', 'k', 'h', ?, ?, ?)",
      ).bind(`id${String(i).padStart(3, "0")}`, `Beat ${i}${i === 7 ? " 100%" : ""}`, i % 2 ? "techno" : "house", i % 5, now - i * 1000, now),
    );
    await env.DB.batch(stmts);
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
    const popular = (await (await call("GET", "/api/patterns?sort=popular")).json()) as { items: { likes: number }[]; next: string };
    expect(popular.items[0].likes).toBe(4);
    const rest = (await (await call("GET", `/api/patterns?sort=popular&cursor=${popular.next}`)).json()) as { items: { likes: number }[] };
    expect([...popular.items, ...rest.items].map((i) => i.likes)).toEqual([...popular.items, ...rest.items].map((i) => i.likes).sort((a, b) => b - a));
    expect(popular.items.length + rest.items.length).toBe(55);
  });
});
