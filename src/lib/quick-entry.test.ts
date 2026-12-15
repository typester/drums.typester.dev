import { describe, expect, it } from "vitest";
import { parseQuickEntry, toQuickEntry } from "./quick-entry";
import { cleanRows, fullRows } from "./pattern";

const entries = (m: Map<number, number> | undefined) => [...(m ?? new Map()).entries()];

describe("parseQuickEntry", () => {
  it("reads steps, accents, rolls and aliases", () => {
    const r = parseQuickEntry("BD 1 5 9 13\nSN 5 13^\nhh 3 7 11 15x3\ncl: 4, 12\n# a comment\nOH 16^x2");
    expect(r.errors).toEqual([]);
    expect(entries(r.rows.BD)).toEqual([[0, 1], [4, 1], [8, 1], [12, 1]]);
    expect(entries(r.rows.SD)).toEqual([[4, 1], [12, 2]]);
    expect(entries(r.rows.CH)).toEqual([[2, 1], [6, 1], [10, 1], [14, 31]]);
    expect(entries(r.rows.CP)).toEqual([[3, 1], [11, 1]]);
    expect(entries(r.rows.OH)).toEqual([[15, 22]]);
    expect(r.maxStep).toBe(16);
  });

  it("reads step strings across bars", () => {
    const r = parseQuickEntry("BD x...x...x...x...|x.x.X...x...x...");
    expect(r.errors).toEqual([]);
    expect(r.maxStep).toBe(32);
    expect(entries(r.rows.BD).filter(([i]) => i >= 16)).toEqual([[16, 1], [18, 1], [20, 2], [24, 1], [28, 1]]);
  });

  it("explains what it can't read", () => {
    const r = parseQuickEntry("ZZ 1 2\nBD 0 65 3y\nCH x..x");
    expect(r.errors.map((e) => e.msg)).toEqual([
      'Unknown instrument "ZZ"',
      "Step 0 is out of range (1-64)",
      "Step 65 is out of range (1-64)",
      `Can't read "3y"`,
      "A step string needs 16, 32, 48 or 64 steps; this one has 4",
    ]);
  });

  it("round-trips through toQuickEntry", () => {
    const rows = fullRows({ BD: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 2, 0, 31, 0] }, 1);
    rows.SD[4] = 22;
    const text = toQuickEntry(rows);
    expect(text).toBe("BD 1 5 9 13^ 15x3\nSD 5^x2");
    const back = parseQuickEntry(text);
    expect(entries(back.rows.BD)).toEqual([[0, 1], [4, 1], [8, 1], [12, 2], [14, 31]]);
  });
});

describe("cleanRows", () => {
  it("drops unknown rows and invalid cells, and cuts to the bars", () => {
    const rows = cleanRows({ BD: [1, 7, 2, ...new Array(30).fill(1)], XX: [1], sd: [0, 0, 0, 0, 1] }, 1);
    expect(Object.keys(rows)).toEqual(["BD", "SD"]);
    expect(rows.BD).toHaveLength(16);
    expect(rows.BD?.slice(0, 3)).toEqual([1, 0, 2]);
  });
});
