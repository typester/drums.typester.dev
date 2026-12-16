import { describe, expect, it } from "vitest";
import type { LibraryChange } from "./api-types";
import { type AccountLibrary, applyRemote, moveIn, pendingChanges, settlePushed } from "./library-merge";
import { type LibraryPattern, examplePattern } from "./library-pattern";

const DAY_ONE = "2026-12-15T00:00:00.000Z";

function pat(id: string, extra: Partial<LibraryPattern> = {}): LibraryPattern {
  const bd = Array.from({ length: 16 }, (_, i) => (i % 4 ? 0 : 1));
  return {
    id,
    name: id,
    section: "",
    source: "",
    notes: "",
    bpm: 120,
    swing: 0,
    bars: 1,
    rows: { BD: bd },
    favorite: false,
    created: DAY_ONE,
    updated: DAY_ONE,
    ...extra,
  };
}

const lib = (patterns: LibraryPattern[], pending: AccountLibrary["pending"] = {}, rev = 0): AccountLibrary => ({ patterns, pending, rev });
const change = (id: string, changedAt: number, rev: number, p: LibraryPattern | null): LibraryChange => ({ id, pattern: p, changedAt, rev });

describe("taking the account's changes", () => {
  it("takes another browser's change, but keeps a later one of this browser's still to send", () => {
    const start = lib([pat("a"), pat("b")], { b: { changed: 300 } }, 5);
    const next = applyRemote(
      start,
      [change("a", 200, 6, pat("a", { name: "A2" })), change("b", 200, 7, pat("b", { name: "B2" })), change("c", 200, 8, pat("c"))],
      8,
    );
    expect(next.patterns.map((p) => p.name)).toEqual(["A2", "b", "c"]);
    expect(next.pending).toEqual({ b: { changed: 300 } });
    expect(next.rev).toBe(8);
  });

  it("clears this browser's change once the account has it, and removes what was deleted", () => {
    const next = applyRemote(lib([pat("a"), pat("b")], { a: { changed: 100 } }), [change("a", 100, 1, pat("a")), change("b", 50, 2, null)], 2);
    expect(next.patterns.map((p) => p.id)).toEqual(["a"]);
    expect(next.pending).toEqual({});
  });

  it("keeps a pattern changed here after another browser deleted it", () => {
    const next = applyRemote(lib([pat("a")], { a: { changed: 500 } }), [change("a", 400, 1, null)], 1);
    expect(next.patterns.map((p) => p.id)).toEqual(["a"]);
    expect(next.pending).toEqual({ a: { changed: 500 } });
  });
});

describe("moving this browser's own library into the account", () => {
  it("moves each pattern as changed when it was last saved, but not the untouched example", () => {
    const own = [examplePattern(), pat("a", { updated: "2026-12-14T10:00:00.000Z" })];
    const { lib: next, moved } = moveIn(lib([pat("b")], {}, 9), own);
    expect(moved).toBe(1);
    expect(next.patterns.map((p) => p.id)).toEqual(["b", "a"]);
    expect(next.pending).toEqual({ a: { changed: Date.parse("2026-12-14T10:00:00.000Z") } });
    // Read from the start again, so the account's own copy of a pattern settles against the one moved in.
    expect(next.rev).toBe(0);
  });

  it("moves an example that was changed", () => {
    const ex = { ...examplePattern(), bpm: 90 };
    expect(moveIn(lib([]), [ex]).moved).toBe(1);
  });

  it("leaves a copy this browser changed later in the account", () => {
    const start = lib([pat("a", { name: "Newer" })], { a: { changed: Date.parse("2026-12-15T12:00:00.000Z") } }, 3);
    const { lib: next, moved } = moveIn(start, [pat("a", { name: "Older", updated: "2026-12-15T01:00:00.000Z" })]);
    expect(moved).toBe(0);
    expect(next).toBe(start);
  });
});

describe("sending", () => {
  it("sends deletions first, and clears only what did not change again on the way", () => {
    const start = lib([pat("a"), pat("b")], { a: { changed: 10 }, gone: { changed: 11, deleted: true }, b: { changed: 12 } });
    const sent = pendingChanges(start);
    expect(sent.map((ch) => [ch.id, !!ch.deleted])).toEqual([
      ["gone", true],
      ["a", false],
      ["b", false],
    ]);
    const after = settlePushed({ ...start, pending: { ...start.pending, b: { changed: 13 } } }, sent);
    expect(after.pending).toEqual({ b: { changed: 13 } });
  });
});
