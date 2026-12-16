import { useAuth } from "@clerk/react";
import { useEffect, useSyncExternalStore } from "react";
import { ApiRequestError, pullLibrary, pushLibrary } from "./api";
import { LIBRARY_PUSH_MAX } from "./library-pattern";
import { library } from "./library-store";

/** How the library shown stands with the account; `local` when signed out. */
export type SyncStatus = "local" | "syncing" | "saved" | "waiting" | "full";

/** While the page is in sight, other browsers' changes are asked for this often. */
const PULL_EVERY = 30_000;
/** A change goes to the account after this pause, so a burst of changes goes at once. */
const PUSH_AFTER = 1000;
/** Bounds one sync, should a change never settle or the Worker keep saying there is more. */
const MAX_REQUESTS = 100;

let status: SyncStatus = "local";
const statusListeners = new Set<() => void>();

function setStatus(s: SyncStatus) {
  if (s === status) return;
  status = s;
  for (const l of statusListeners) l();
}

function subscribeStatus(l: () => void) {
  statusListeners.add(l);
  return () => statusListeners.delete(l);
}

/** Before Clerk has loaded, the last account's library is shown already: it counts as syncing, not as local. */
export function useLibrarySync(): SyncStatus {
  const s = useSyncExternalStore(subscribeStatus, () => status);
  return s === "local" && library.shownAccount ? "syncing" : s;
}

/** Brings other browsers' changes in, then sends this browser's, one sync at a time. */
class LibrarySync {
  private account: string | null = null;
  private running = false;
  private again = false;
  private pulled = false;
  private error: "full" | "failed" | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  start(account: string) {
    this.account = account;
    this.pulled = false;
    this.error = null;
    this.show();
    this.soon(0);
  }

  stop() {
    this.account = null;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.show();
  }

  soon(ms: number) {
    if (!this.account) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.run();
    }, ms);
  }

  /** The library changed: a change of this browser's goes to the account after a short pause. */
  changed() {
    const account = this.account;
    if (!account) return;
    if (library.pendingCount(account)) {
      if (this.running) this.again = true;
      else this.soon(PUSH_AFTER);
    }
    this.show();
  }

  private show() {
    const account = this.account;
    if (!account) return setStatus("local");
    const pending = library.pendingCount(account) > 0;
    if (pending && this.error) setStatus(this.error === "full" ? "full" : "waiting");
    else if (pending || !this.pulled) setStatus("syncing");
    else setStatus("saved");
  }

  private async run() {
    const account = this.account;
    if (!account) return;
    if (this.running) {
      this.again = true;
      return;
    }
    this.running = true;
    this.again = false;
    try {
      await this.sync(account);
      if (this.account === account) this.error = null;
    } catch (e) {
      if (this.account === account) this.error = e instanceof ApiRequestError && e.status === 409 ? "full" : "failed";
    } finally {
      this.running = false;
      this.show();
      if (this.again) this.soon(0);
    }
  }

  private async sync(account: string) {
    let requests = 0;
    let sent = true;
    while (sent && requests < MAX_REQUESTS) {
      sent = false;
      for (let more = true; more && requests < MAX_REQUESTS; requests++) {
        const page = await pullLibrary(library.syncRev(account));
        if (this.account !== account) return;
        library.applyRemote(account, page.changes, page.rev);
        more = page.more;
      }
      this.pulled = true;
      this.show();
      // What went up is read back once more, with anything another browser sent meanwhile.
      for (; requests < MAX_REQUESTS; requests++) {
        const batch = library.changesToSend(account).slice(0, LIBRARY_PUSH_MAX);
        if (!batch.length) break;
        await pushLibrary(batch);
        if (this.account !== account) return;
        library.settlePushed(account, batch);
        sent = true;
      }
    }
  }
}

const sync = new LibrarySync();

/** Follows Clerk: the signed-in account's library is shown and kept in sync; signed out, this browser's own. */
export function LibrarySyncBridge() {
  const { isLoaded, isSignedIn, userId } = useAuth();
  const account = !isLoaded ? undefined : isSignedIn && userId ? userId : null;

  useEffect(() => {
    if (account === undefined) return;
    library.setAccount(account);
    if (!account) {
      sync.stop();
      return;
    }
    sync.start(account);
    const unsubscribe = library.subscribe(() => sync.changed());
    const wake = () => {
      if (document.visibilityState === "visible") sync.soon(0);
    };
    const tick = setInterval(wake, PULL_EVERY);
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("focus", wake);
    window.addEventListener("online", wake);
    return () => {
      unsubscribe();
      clearInterval(tick);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("focus", wake);
      window.removeEventListener("online", wake);
      sync.stop();
    };
  }, [account]);

  return null;
}
