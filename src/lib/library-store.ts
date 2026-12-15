import { useSyncExternalStore } from "react";
import { type GenreId, isGenre } from "./genres";
import {
  type PatternBody,
  type Rows,
  LIMITS,
  MAX_BARS,
  STEPS,
  clampInt,
  cleanRows,
} from "./pattern";

/** The same key and format as the sandbox page, so its exports import as they are. */
const STORE_KEY = "drumPatterns.v1";
const PREFS_KEY = "drumPatterns.ui.v1";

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

export interface Prefs {
  filter: string;
  sort: "added" | "name";
}

type Listener = () => void;

function newId(): string {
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
    name: str(r.name, 120) || "Untitled",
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

function examplePattern(): LibraryPattern {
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

class LibraryStore {
  private patterns: LibraryPattern[] = [];
  private prefs: Prefs = { filter: "all", sort: "added" };
  private listeners = new Set<Listener>();
  private loaded = false;
  saveError: string | null = null;

  private load() {
    if (this.loaded) return;
    this.loaded = true;
    try {
      const p = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "null") as Partial<Prefs> | null;
      if (p) {
        if (typeof p.filter === "string") this.prefs.filter = p.filter;
        if (p.sort === "name") this.prefs.sort = "name";
      }
    } catch {
      /* defaults */
    }
    const raw = localStorage.getItem(STORE_KEY);
    if (raw === null) {
      this.patterns = [examplePattern()];
      this.persist();
      return;
    }
    try {
      const data = JSON.parse(raw) as { patterns?: unknown[] };
      this.patterns = (data.patterns ?? []).map(sanitizeLibraryPattern).filter((p): p is LibraryPattern => !!p);
    } catch {
      localStorage.setItem(`${STORE_KEY}.unreadable`, raw);
      this.patterns = [];
    }
  }

  private persist(): boolean {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({ version: 1, patterns: this.patterns }));
      this.saveError = null;
      return true;
    } catch (e) {
      this.saveError = e instanceof Error ? e.message : String(e);
      return false;
    }
  }

  private emit() {
    this.snapshot = null;
    for (const l of this.listeners) l();
  }

  subscribe = (l: Listener) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };

  private snapshot: { patterns: LibraryPattern[]; prefs: Prefs } | null = null;

  getSnapshot = () => {
    this.load();
    if (!this.snapshot) this.snapshot = { patterns: this.patterns, prefs: this.prefs };
    return this.snapshot;
  };

  get(id: string): LibraryPattern | undefined {
    this.load();
    return this.patterns.find((p) => p.id === id);
  }

  findByPublished(publicId: string): LibraryPattern | undefined {
    this.load();
    return this.patterns.find((p) => p.published?.id === publicId);
  }

  put(p: LibraryPattern): boolean {
    this.load();
    const i = this.patterns.findIndex((x) => x.id === p.id);
    this.patterns = i >= 0 ? this.patterns.map((x, j) => (j === i ? p : x)) : [...this.patterns, p];
    const ok = this.persist();
    this.emit();
    return ok;
  }

  remove(id: string) {
    this.load();
    this.patterns = this.patterns.filter((p) => p.id !== id);
    this.persist();
    this.emit();
  }

  newId = newId;

  setPrefs(p: Partial<Prefs>) {
    this.load();
    this.prefs = { ...this.prefs, ...p };
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(this.prefs));
    } catch {
      /* not kept */
    }
    this.emit();
  }

  importText(text: string): { added: number; replaced: number } {
    this.load();
    const data = JSON.parse(text) as unknown;
    const arr = Array.isArray(data)
      ? data
      : data && typeof data === "object" && Array.isArray((data as { patterns?: unknown }).patterns)
        ? (data as { patterns: unknown[] }).patterns
        : null;
    if (!arr) throw new Error("No patterns in that file");
    let added = 0;
    let replaced = 0;
    const next = [...this.patterns];
    for (const p of arr.map(sanitizeLibraryPattern)) {
      if (!p) continue;
      const i = next.findIndex((x) => x.id === p.id);
      if (i >= 0) {
        next[i] = { ...p, published: p.published ?? next[i].published };
        replaced++;
      } else {
        next.push(p);
        added++;
      }
    }
    this.patterns = next;
    this.persist();
    this.emit();
    return { added, replaced };
  }

  exportJson(): string {
    this.load();
    return JSON.stringify({ app: "drum-patterns", version: 1, exported: new Date().toISOString(), patterns: this.patterns });
  }
}

export const library = new LibraryStore();

export function useLibrary() {
  return useSyncExternalStore(library.subscribe, library.getSnapshot);
}
