import type { LibraryChange, LibraryChangeInput } from "./api-types";
import { type LibraryPattern, isUntouchedExample, sanitizeLibraryPattern } from "./library-pattern";

/** A change made in this browser and not yet taken by the Worker. `changed` orders it against other browsers'. */
export interface Pending {
  changed: number;
  deleted?: true;
}

/** A signed-in account's library as this browser keeps it. */
export interface AccountLibrary {
  patterns: LibraryPattern[];
  /** The last of the account's changes this browser has seen. */
  rev: number;
  pending: Record<string, Pending>;
}

/** Takes the Worker's changes, except where this browser has a later change of its own still to send. */
export function applyRemote(lib: AccountLibrary, changes: readonly LibraryChange[], rev: number): AccountLibrary {
  const byId = new Map(lib.patterns.map((p) => [p.id, p] as const));
  const pending = { ...lib.pending };
  for (const ch of changes) {
    const mine = pending[ch.id];
    if (mine && mine.changed > ch.changedAt) continue;
    delete pending[ch.id];
    const p = ch.pattern && sanitizeLibraryPattern({ ...ch.pattern, id: ch.id });
    if (p) byId.set(ch.id, p);
    else byId.delete(ch.id);
  }
  return { patterns: [...byId.values()], rev: Math.max(lib.rev, rev), pending };
}

/**
 * Brings the patterns of this browser's own library into the account's, as changes made when each was last saved.
 * Reading the account's changes again from the start then settles each one against the account's copy.
 */
export function moveIn(lib: AccountLibrary, own: readonly LibraryPattern[]): { lib: AccountLibrary; moved: number } {
  const byId = new Map(lib.patterns.map((p) => [p.id, p] as const));
  const pending = { ...lib.pending };
  let moved = 0;
  for (const p of own) {
    if (isUntouchedExample(p)) continue;
    const changed = Date.parse(p.updated) || 0;
    const mine = pending[p.id];
    if (mine && mine.changed >= changed) continue;
    byId.set(p.id, p);
    pending[p.id] = { changed };
    moved++;
  }
  if (!moved) return { lib, moved };
  return { lib: { patterns: [...byId.values()], rev: 0, pending }, moved };
}

/** The changes to send, deletions first, so a full library can make room before it takes new patterns. */
export function pendingChanges(lib: AccountLibrary): LibraryChangeInput[] {
  const byId = new Map(lib.patterns.map((p) => [p.id, p] as const));
  const deletes: LibraryChangeInput[] = [];
  const puts: LibraryChangeInput[] = [];
  for (const [id, mine] of Object.entries(lib.pending)) {
    const p = byId.get(id);
    if (mine.deleted || !p) deletes.push({ id, changedAt: mine.changed, deleted: true });
    else puts.push({ id, changedAt: mine.changed, pattern: p });
  }
  return [...deletes, ...puts];
}

/** Clears what the Worker took, unless the pattern changed again while it was on its way. */
export function settlePushed(lib: AccountLibrary, sent: readonly LibraryChangeInput[]): AccountLibrary {
  const pending = { ...lib.pending };
  for (const ch of sent) {
    if (pending[ch.id]?.changed === ch.changedAt) delete pending[ch.id];
  }
  return { ...lib, pending };
}
