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

export interface PatternDetail extends PublicPattern {
  liked: boolean;
  /** The signed-in account published it. */
  mine: boolean;
}

export interface PublishInput {
  name: string;
  genre: GenreId;
  notes: string;
  bpm: number;
  swing: number;
  bars: number;
  rows: Rows;
}

export interface PublishResult {
  id: string;
}

/** The signed-in account: no name until it has chosen one, which is also when it agrees to the rules. */
export interface Me {
  name: string | null;
  agreed: boolean;
}

export interface MeInput {
  name: string;
  madeIt?: true;
  cc0?: true;
}

export interface LikeResult {
  likes: number;
  liked: boolean;
}

export interface ApiError {
  error: string;
}
