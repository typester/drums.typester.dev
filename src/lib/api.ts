import type {
  LikeResult,
  PatternPage,
  PublicPattern,
  PublishInput,
  PublishRequest,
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

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
  });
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
  return call<PublicPattern & { liked: boolean }>(`/api/patterns/${encodeURIComponent(id)}`);
}

export function publishPattern(body: PublishRequest) {
  return call<PublishResult>("/api/patterns", { method: "POST", body: JSON.stringify(body) });
}

export function updatePattern(id: string, ownerKey: string, body: PublishInput) {
  return call<PublicPattern>(`/api/patterns/${encodeURIComponent(id)}`, {
    method: "PUT",
    headers: { "x-owner-key": ownerKey },
    body: JSON.stringify(body),
  });
}

export function unpublishPattern(id: string, ownerKey: string) {
  return call<void>(`/api/patterns/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: { "x-owner-key": ownerKey },
  });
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
