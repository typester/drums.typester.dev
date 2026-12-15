import type { GenreId } from "./genres";
import type { Rows } from "./pattern";

export type Sort = "new" | "popular";

export interface PublicPattern {
  id: string;
  name: string;
  genre: GenreId;
  bpm: number;
  swing: number;
  bars: number;
  rows: Rows;
  notes: string;
  author: string;
  likes: number;
  createdAt: number;
  updatedAt: number;
}

export interface PatternPage {
  items: PublicPattern[];
  next: string | null;
}

export interface PublishInput {
  name: string;
  genre: GenreId;
  author: string;
  notes: string;
  bpm: number;
  swing: number;
  bars: number;
  rows: Rows;
}

export interface PublishRequest extends PublishInput {
  madeIt: true;
  cc0: true;
  turnstileToken: string;
}

export interface PublishResult {
  id: string;
  ownerKey: string;
}

export interface LikeResult {
  likes: number;
  liked: boolean;
}

export interface ApiError {
  error: string;
}
