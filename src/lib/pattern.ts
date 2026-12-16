export const STEPS = 16;
export const MAX_BARS = 4;

export const INSTRUMENT_KEYS = ["BD", "SD", "CP", "CH", "OH", "LT", "MT", "HT", "RS", "CB", "CY", "SH"] as const;
export type InstrumentKey = (typeof INSTRUMENT_KEYS)[number];
export type Family = "kick" | "snare" | "hat" | "tom" | "perc";

export interface Instrument {
  key: InstrumentKey;
  name: string;
  fam: Family;
}

export const INSTRUMENTS: readonly Instrument[] = [
  { key: "BD", name: "Bass drum", fam: "kick" },
  { key: "SD", name: "Snare", fam: "snare" },
  { key: "CP", name: "Clap", fam: "snare" },
  { key: "CH", name: "Closed hat", fam: "hat" },
  { key: "OH", name: "Open hat", fam: "hat" },
  { key: "LT", name: "Low tom", fam: "tom" },
  { key: "MT", name: "Mid tom", fam: "tom" },
  { key: "HT", name: "High tom", fam: "tom" },
  { key: "RS", name: "Rim shot", fam: "perc" },
  { key: "CB", name: "Cowbell", fam: "perc" },
  { key: "CY", name: "Cymbal", fam: "hat" },
  { key: "SH", name: "Shaker", fam: "hat" },
];

export function isInstrumentKey(v: unknown): v is InstrumentKey {
  return typeof v === "string" && (INSTRUMENT_KEYS as readonly string[]).includes(v);
}

/** 0 off, 1 hit, 2 accent; a roll of 2 to 4 is 10 * roll + level (32: an accent played 3 times in its step). */
export type Cell = number;
export type Rows = Partial<Record<InstrumentKey, Cell[]>>;
export type FullRows = Record<InstrumentKey, Cell[]>;

const VALID_CELLS = new Set([0, 1, 2, 21, 22, 31, 32, 41, 42]);

export function cellLevel(c: Cell): number {
  return c % 10;
}
export function cellRoll(c: Cell): number {
  return c >= 10 ? Math.floor(c / 10) : c ? 1 : 0;
}
export function makeCell(level: number, roll: number): Cell {
  return level ? (roll > 1 ? roll * 10 + level : level) : 0;
}
export function validCell(c: unknown): c is Cell {
  return typeof c === "number" && VALID_CELLS.has(c);
}
export function hasHits(a: Cell[] | undefined): boolean {
  return !!a && a.some((c) => c !== 0);
}

export interface PatternBody {
  name: string;
  bpm: number;
  swing: number;
  bars: number;
  rows: Rows;
  notes: string;
}

export const LIMITS = {
  name: 60,
  notes: 300,
  section: 60,
  source: 200,
  libraryNotes: 2000,
  bpmMin: 40,
  bpmMax: 300,
} as const;

export function clampInt(v: unknown, lo: number, hi: number, dflt: number): number {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return dflt;
  return Math.min(hi, Math.max(lo, n));
}

/** Keeps the known instruments with valid cells, cut or padded to the bars. Rows without a hit are dropped. */
export function cleanRows(raw: unknown, bars: number): Rows {
  const n = bars * STEPS;
  const rows: Rows = {};
  if (!raw || typeof raw !== "object") return rows;
  for (const [key, src] of Object.entries(raw as Record<string, unknown>)) {
    const k = key.toUpperCase();
    if (!isInstrumentKey(k) || !Array.isArray(src)) continue;
    const a: Cell[] = new Array(n).fill(0);
    for (let i = 0; i < n && i < src.length; i++) {
      const v = Number(src[i]);
      a[i] = validCell(v) ? v : 0;
    }
    if (hasHits(a)) rows[k] = a;
  }
  return rows;
}

export function fullRows(rows: Rows, bars: number): FullRows {
  const n = bars * STEPS;
  const out = {} as FullRows;
  for (const inst of INSTRUMENTS) {
    const src = rows[inst.key] ?? [];
    const a: Cell[] = new Array(n).fill(0);
    for (let i = 0; i < n && i < src.length; i++) a[i] = src[i] || 0;
    out[inst.key] = a;
  }
  return out;
}

export function sparseRows(rows: Rows): Rows {
  const out: Rows = {};
  for (const inst of INSTRUMENTS) {
    const a = rows[inst.key];
    if (a && hasHits(a)) out[inst.key] = a.slice();
  }
  return out;
}

export function usedInstruments(rows: Rows): Instrument[] {
  return INSTRUMENTS.filter((i) => hasHits(rows[i.key]));
}

const URL_RE = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|dev|app|xyz|ru|cn|info|biz)\b)/i;

export function containsUrl(s: string): boolean {
  return URL_RE.test(s);
}

/** A pattern may have no name; this is what shows in its place. */
export const UNTITLED = "Untitled";

export function shownName(name: string): string {
  return name || UNTITLED;
}

export function oneLine(s: unknown, max: number): string {
  return typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, max) : "";
}
