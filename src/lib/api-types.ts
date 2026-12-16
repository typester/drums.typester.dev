import type { GenreId } from "./genres";
import type { LibraryPattern } from "./library-pattern";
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

/** A pattern of a signed-in library as the Worker has it; `pattern` is null once deleted. */
export interface LibraryChange {
  id: string;
  pattern: LibraryPattern | null;
  changedAt: number;
  rev: number;
}

export interface LibraryPage {
  changes: LibraryChange[];
  /** The last rev in `changes`, or the one asked from when there are none: ask from here next time. */
  rev: number;
  more: boolean;
}

/** A change a browser made: the pattern as it is now, or `deleted`. */
export interface LibraryChangeInput {
  id: string;
  changedAt: number;
  pattern?: LibraryPattern;
  deleted?: true;
}

export interface LibraryPushInput {
  changes: LibraryChangeInput[];
}

export interface ApiError {
  error: string;
}
