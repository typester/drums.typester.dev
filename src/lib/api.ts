import type {
  LibraryChangeInput,
  LibraryPage,
  LikeResult,
  Me,
  MeInput,
  PatternDetail,
  PatternPage,
  PublicPattern,
  PublishInput,
  PublishResult,
  Sort,
} from "./api-types";

export class ApiRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

type TokenGetter = () => Promise<string | null>;
let getToken: TokenGetter = async () => null;

/** Set from inside Clerk's provider (`ClerkTokenBridge`), so calls can carry the session token. */
export function setTokenGetter(fn: TokenGetter) {
  getToken = fn;
}

async function call<T>(path: string, init?: RequestInit & { auth?: boolean }): Promise<T> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (init?.auth) {
    const token = await getToken();
    if (token) headers.authorization = `Bearer ${token}`;
  }
  const res = await fetch(path, { ...init, headers: { ...headers, ...(init?.headers as Record<string, string> | undefined) } });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body.error) msg = body.error;
    } catch {
      /* not JSON */
    }
    throw new ApiRequestError(msg, res.status);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export function listPatterns(params: { genre?: string; q?: string; sort: Sort; cursor?: string | null }) {
  const sp = new URLSearchParams();
  if (params.genre) sp.set("genre", params.genre);
  if (params.q) sp.set("q", params.q);
  sp.set("sort", params.sort);
  if (params.cursor) sp.set("cursor", params.cursor);
  return call<PatternPage>(`/api/patterns?${sp}`);
}

export function getPattern(id: string) {
  return call<PatternDetail>(`/api/patterns/${encodeURIComponent(id)}`, { auth: true });
}

export function getMe() {
  return call<Me>("/api/me", { auth: true });
}

export function putMe(body: MeInput) {
  return call<Me>("/api/me", { method: "PUT", body: JSON.stringify(body), auth: true });
}

export function publishPattern(body: PublishInput) {
  return call<PublishResult>("/api/patterns", { method: "POST", body: JSON.stringify(body), auth: true });
}

export function updatePattern(id: string, body: PublishInput) {
  return call<PublicPattern>(`/api/patterns/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(body), auth: true });
}

export function unpublishPattern(id: string) {
  return call<void>(`/api/patterns/${encodeURIComponent(id)}`, { method: "DELETE", auth: true });
}

export function setLike(id: string, liked: boolean) {
  return call<LikeResult>(`/api/patterns/${encodeURIComponent(id)}/like`, { method: liked ? "POST" : "DELETE" });
}

export function reportPattern(id: string, reason: string) {
  return call<{ ok: true }>(`/api/patterns/${encodeURIComponent(id)}/report`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

export function pullLibrary(since: number) {
  return call<LibraryPage>(`/api/library?since=${since}`, { auth: true });
}

export function pushLibrary(changes: LibraryChangeInput[]) {
  return call<void>("/api/library", { method: "POST", body: JSON.stringify({ changes }), auth: true });
}
