import { useSyncExternalStore } from "react";
import type { LibraryChange, LibraryChangeInput } from "./api-types";
import { type LibraryPattern, examplePattern, newId, sanitizeLibraryPattern } from "./library-pattern";
import { type AccountLibrary, type Pending, applyRemote, moveIn, pendingChanges, settlePushed } from "./library-merge";

export type { LibraryPattern, Published } from "./library-pattern";

/** This browser's own library, signed out: the same key and format as the sandbox page, so its exports import as they are. */
const STORE_KEY = "drumPatterns.v1";
const PREFS_KEY = "drumPatterns.ui.v1";
/** The account whose library this browser showed last, so a reload shows it before Clerk has loaded. */
const ACCOUNT_KEY = "drumPatterns.account";
/** What this browser's own library held when it last moved into an account, kept in case. */
const MOVED_KEY = `${STORE_KEY}.moved`;

function accountKey(account: string) {
  return `${STORE_KEY}.account.${account}`;
}

export interface Prefs {
  filter: string;
  sort: "added" | "name";
}

type Listener = () => void;

function readPatterns(raw: string): LibraryPattern[] {
  const data = JSON.parse(raw) as { patterns?: unknown[] };
  return (data.patterns ?? []).map(sanitizeLibraryPattern).filter((p): p is LibraryPattern => !!p);
}

function readPending(v: unknown): Record<string, Pending> {
  const out: Record<string, Pending> = {};
  if (!v || typeof v !== "object") return out;
  for (const [id, raw] of Object.entries(v as Record<string, unknown>)) {
    const p = raw as Partial<Pending> | null;
    if (p && typeof p.changed === "number") out[id] = p.deleted ? { changed: p.changed, deleted: true } : { changed: p.changed };
  }
  return out;
}

class LibraryStore {
  private patterns: LibraryPattern[] = [];
  private prefs: Prefs = { filter: "all", sort: "added" };
  /** Whose library is shown: a signed-in account's, or null for this browser's own. */
  private account: string | null = null;
  private rev = 0;
  private pending: Record<string, Pending> = {};
  private lastChanged = 0;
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
    this.open(localStorage.getItem(ACCOUNT_KEY));
  }

  private open(account: string | null) {
    this.account = account;
    this.patterns = [];
    this.rev = 0;
    this.pending = {};
    const key = account ? accountKey(account) : STORE_KEY;
    const raw = localStorage.getItem(key);
    if (raw === null) {
      // A new browser starts with an example; a new account starts empty, as this browser's patterns move into it.
      if (!account) {
        this.patterns = [examplePattern()];
        this.persist();
      }
      return;
    }
    try {
      this.patterns = readPatterns(raw);
      if (account) {
        const sync = (JSON.parse(raw) as { sync?: { rev?: unknown; pending?: unknown } }).sync;
        this.rev = typeof sync?.rev === "number" ? sync.rev : 0;
        this.pending = readPending(sync?.pending);
      }
    } catch {
      localStorage.setItem(`${key}.unreadable`, raw);
      this.patterns = [];
    }
  }

  private persist(): boolean {
    try {
      if (this.account) {
        const data = { version: 1, patterns: this.patterns, sync: { rev: this.rev, pending: this.pending } };
        localStorage.setItem(accountKey(this.account), JSON.stringify(data));
      } else {
        localStorage.setItem(STORE_KEY, JSON.stringify({ version: 1, patterns: this.patterns }));
      }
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

  /** A change of the account's library, to send: later than any before it, even within one millisecond. */
  private mark(id: string, deleted = false) {
    if (!this.account) return;
    this.lastChanged = Math.max(Date.now(), this.lastChanged + 1);
    this.pending = { ...this.pending, [id]: deleted ? { changed: this.lastChanged, deleted: true } : { changed: this.lastChanged } };
  }

  private get state(): AccountLibrary {
    return { patterns: this.patterns, rev: this.rev, pending: this.pending };
  }

  private set state(lib: AccountLibrary) {
    this.patterns = lib.patterns;
    this.rev = lib.rev;
    this.pending = lib.pending;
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

  /**
   * Shows the signed-in account's library, into which this browser's own patterns move, or this browser's own when
   * signed out. The account's copy stays in the browser after signing out, with any changes not yet sent.
   */
  setAccount(account: string | null) {
    this.load();
    if (account !== this.account) this.open(account);
    if (account) this.moveOwnIn();
    try {
      if (account) localStorage.setItem(ACCOUNT_KEY, account);
      else localStorage.removeItem(ACCOUNT_KEY);
    } catch {
      /* the next load waits for Clerk instead */
    }
    this.emit();
  }

  private moveOwnIn() {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw === null) return;
    let own: LibraryPattern[];
    try {
      own = readPatterns(raw);
    } catch {
      return;
    }
    if (!own.length) return;
    const { lib, moved } = moveIn(this.state, own);
    if (moved) {
      this.state = lib;
      if (!this.persist()) return;
      try {
        localStorage.setItem(MOVED_KEY, raw);
      } catch {
        /* only a spare copy */
      }
    }
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({ version: 1, patterns: [] }));
    } catch {
      /* moved again on the next load, which changes nothing */
    }
  }

  /** The signed-in account whose library is shown, or null for this browser's own. */
  get shownAccount(): string | null {
    this.load();
    return this.account;
  }

  pendingCount(account: string): number {
    return account === this.account ? Object.keys(this.pending).length : 0;
  }

  syncRev(account: string): number {
    return account === this.account ? this.rev : 0;
  }

  changesToSend(account: string): LibraryChangeInput[] {
    return account === this.account ? pendingChanges(this.state) : [];
  }

  applyRemote(account: string, changes: readonly LibraryChange[], rev: number) {
    if (account !== this.account || (!changes.length && rev <= this.rev)) return;
    this.state = applyRemote(this.state, changes, rev);
    this.persist();
    if (changes.length) this.emit();
  }

  settlePushed(account: string, sent: readonly LibraryChangeInput[]) {
    if (account !== this.account) return;
    this.state = settlePushed(this.state, sent);
    this.persist();
    this.emit();
  }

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
    this.mark(p.id);
    const ok = this.persist();
    this.emit();
    return ok;
  }

  remove(id: string) {
    this.load();
    this.patterns = this.patterns.filter((p) => p.id !== id);
    this.mark(id, true);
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
      this.mark(p.id);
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
