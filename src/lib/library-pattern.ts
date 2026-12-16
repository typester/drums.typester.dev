import { type GenreId, isGenre } from "./genres";
import { type PatternBody, type Rows, LIMITS, MAX_BARS, STEPS, UNTITLED, clampInt, cleanRows, sparseRows } from "./pattern";

/** A signed-in account keeps at most this many patterns in its library. */
export const LIBRARY_MAX = 2000;
/** Rows an account may hold with its deleted patterns, which stay as rows so other browsers learn of the delete. */
export const LIBRARY_MAX_ROWS = 10000;
/** Changes a browser sends at once. */
export const LIBRARY_PUSH_MAX = 100;
/** Changes the Worker returns at once. */
export const LIBRARY_PAGE = 500;

export interface Published {
  id: string;
  at: string;
}

export interface LibraryPattern extends PatternBody {
  id: string;
  section: string;
  source: string;
  favorite: boolean;
  created: string;
  updated: string;
  /** Needed to publish; set in the editor. */
  genre?: GenreId;
  published?: Published;
}

export function newId(): string {
  return "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function str(v: unknown, max: number): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

function isoOr(v: unknown, dflt: string): string {
  return typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : dflt;
}

function cleanPublished(v: unknown): Published | undefined {
  if (!v || typeof v !== "object") return undefined;
  const p = v as Record<string, unknown>;
  if (typeof p.id !== "string" || !p.id) return undefined;
  return { id: p.id.slice(0, 40), at: isoOr(p.at, new Date().toISOString()) };
}

/** The genre is the pattern's own; earlier, only the published copy had one. */
function cleanGenre(r: Record<string, unknown>): GenreId | undefined {
  if (isGenre(r.genre)) return r.genre;
  const pub = r.published as Record<string, unknown> | undefined;
  return pub && isGenre(pub.genre) ? pub.genre : undefined;
}

export function sanitizeLibraryPattern(raw: unknown): LibraryPattern | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const bars = clampInt(r.bars, 1, MAX_BARS, 1);
  const now = new Date().toISOString();
  return {
    id: typeof r.id === "string" && r.id ? r.id.slice(0, 64) : newId(),
    // Earlier versions saved a missing name as "Untitled": that reads as no name now.
    name: str(r.name, 120) === UNTITLED ? "" : str(r.name, 120),
    section: str(r.section, LIMITS.section),
    source: str(r.source, LIMITS.source),
    notes: str(r.notes, LIMITS.libraryNotes),
    bpm: clampInt(r.bpm, LIMITS.bpmMin, LIMITS.bpmMax, 120),
    swing: clampInt(r.swing, 0, 100, 0),
    bars,
    rows: cleanRows(r.rows, bars),
    favorite: r.favorite === true,
    created: isoOr(r.created, now),
    updated: isoOr(r.updated, now),
    genre: cleanGenre(r),
    published: cleanPublished(r.published),
  };
}

export function examplePattern(): LibraryPattern {
  const now = new Date().toISOString();
  const row = (steps: number[]) => {
    const a = new Array(STEPS).fill(0);
    for (const s of steps) a[s - 1] = 1;
    return a;
  };
  const rows: Rows = { BD: row([1, 5, 9, 13]), SD: row([5, 13]), CH: row([3, 7, 11, 15]) };
  return {
    id: newId(),
    name: "Example",
    section: "Examples",
    source: "",
    notes: "",
    bpm: 120,
    swing: 0,
    bars: 1,
    rows,
    favorite: false,
    created: now,
    updated: now,
  };
}

/** The Example a new browser starts with, never saved since: not worth carrying into an account. */
export function isUntouchedExample(p: LibraryPattern): boolean {
  const e = examplePattern();
  const same = (a: LibraryPattern) => JSON.stringify(sparseRows(cleanRows(a.rows, a.bars)));
  return (
    p.name === e.name &&
    p.section === e.section &&
    !p.source &&
    !p.notes &&
    p.bpm === e.bpm &&
    p.swing === e.swing &&
    p.bars === e.bars &&
    !p.favorite &&
    !p.genre &&
    !p.published &&
    p.created === p.updated &&
    same(p) === same(e)
  );
}
