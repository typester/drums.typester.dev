import { useSyncExternalStore } from "react";

/** What this browser liked or reported, so the buttons show it without asking the server for every card. */
const KEY = "drumPatterns.votes.v1";

interface Votes {
  liked: string[];
  reported: string[];
}

type Listener = () => void;
const listeners = new Set<Listener>();
let cache: Votes | null = null;

function read(): Votes {
  if (cache) return cache;
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Votes> | null;
    cache = {
      liked: Array.isArray(v?.liked) ? v.liked.filter((x) => typeof x === "string") : [],
      reported: Array.isArray(v?.reported) ? v.reported.filter((x) => typeof x === "string") : [],
    };
  } catch {
    cache = { liked: [], reported: [] };
  }
  return cache;
}

function write(v: Votes) {
  cache = v;
  try {
    localStorage.setItem(KEY, JSON.stringify(v));
  } catch {
    /* not kept */
  }
  for (const l of listeners) l();
}

export function setLiked(id: string, liked: boolean) {
  const v = read();
  const set = new Set(v.liked);
  if (liked) set.add(id);
  else set.delete(id);
  write({ ...v, liked: [...set].slice(-2000) });
}

export function setReported(id: string) {
  const v = read();
  if (v.reported.includes(id)) return;
  write({ ...v, reported: [...v.reported, id].slice(-500) });
}

function subscribe(l: Listener) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useVotes(): Votes {
  return useSyncExternalStore(subscribe, read);
}
