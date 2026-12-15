export const GENRES = [
  { id: "house", label: "House" },
  { id: "techno", label: "Techno" },
  { id: "hip-hop", label: "Hip-hop" },
  { id: "dnb", label: "Drum & bass" },
  { id: "breakbeat", label: "Breakbeat" },
  { id: "electro", label: "Electro" },
  { id: "funk-soul", label: "Funk / Soul" },
  { id: "rock-pop", label: "Rock / Pop" },
  { id: "latin-afro", label: "Latin / Afro" },
  { id: "reggae-dub", label: "Reggae / Dub" },
  { id: "trap", label: "Trap" },
  { id: "other", label: "Other" },
] as const;

export type GenreId = (typeof GENRES)[number]["id"];

export const GENRE_IDS = GENRES.map((g) => g.id) as GenreId[];

export function isGenre(v: unknown): v is GenreId {
  return typeof v === "string" && (GENRE_IDS as string[]).includes(v);
}

export function genreLabel(id: string): string {
  return GENRES.find((g) => g.id === id)?.label ?? "Other";
}
