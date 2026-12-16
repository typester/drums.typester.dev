import { Link } from "@tanstack/react-router";
import { GlobeIcon, HeartIcon, StarIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { MiniGrid } from "@/components/mini-grid";
import { PlayButton } from "@/components/play-button";
import type { PublicPattern } from "@/lib/api-types";
import { genreLabel } from "@/lib/genres";
import type { LibraryPattern } from "@/lib/library-store";
import { shownName } from "@/lib/pattern";
import { usePlayhead } from "@/lib/player";
import { cn } from "@/lib/utils";

function Meta({ bpm, swing, bars, children }: { bpm: number; swing: number; bars: number; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-muted-foreground">
      {children}
      <span>{bpm} BPM</span>
      {swing > 0 && <span>Swing {swing}</span>}
      {bars > 1 && <span>{bars} bars</span>}
    </div>
  );
}

export function PublicCard({ p, liked }: { p: PublicPattern; liked: boolean }) {
  const source = `pub:${p.id}`;
  const step = usePlayhead(source);
  return (
    <Link
      to="/p/$id"
      params={{ id: p.id }}
      className={cn(
        "block rounded-xl border bg-card p-3.5 transition-colors hover:border-foreground/20",
        step >= 0 && "border-primary hover:border-primary",
      )}
    >
      <div className="flex items-center gap-3">
        <PlayButton
          source={source}
          get={() => p}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2">
            <span className={cn("truncate font-semibold", !p.name && "text-muted-foreground")}>{shownName(p.name)}</span>
          </div>
          <Meta bpm={p.bpm} swing={p.swing} bars={p.bars}>
            <span>by {p.author}</span>
          </Meta>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <Badge variant="secondary">{genreLabel(p.genre)}</Badge>
          <span className={cn("flex items-center gap-1 text-xs tabular-nums", liked ? "text-kick" : "text-muted-foreground")}>
            <HeartIcon className={cn("size-3.5", liked && "fill-current")} />
            {p.likes}
          </span>
        </div>
      </div>
      <MiniGrid rows={p.rows} bars={p.bars} playStep={step} className="mt-3" />
    </Link>
  );
}

export function LibraryCard({ p, onOpen, onToggleFavorite }: { p: LibraryPattern; onOpen: () => void; onToggleFavorite: () => void }) {
  const source = `lib:${p.id}`;
  const step = usePlayhead(source);
  const foot = [p.source, p.notes].filter(Boolean).join(" - ");
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter") onOpen();
      }}
      className={cn(
        "cursor-pointer rounded-xl border bg-card p-3.5 text-left transition-colors outline-none hover:border-foreground/20 focus-visible:ring-3 focus-visible:ring-ring/50",
        step >= 0 && "border-primary hover:border-primary",
      )}
    >
      <div className="flex items-center gap-3">
        <PlayButton source={source} get={() => p} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className={cn("truncate font-semibold", !p.name && "text-muted-foreground")}>{shownName(p.name)}</span>
            {p.published && (
              <GlobeIcon aria-label="Public" className="size-3.5 shrink-0 text-primary" />
            )}
          </div>
          <Meta bpm={p.bpm} swing={p.swing} bars={p.bars} />
        </div>
        <button
          type="button"
          aria-label="Favorite"
          aria-pressed={p.favorite}
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite();
          }}
          className="grid size-8 shrink-0 place-items-center rounded-lg hover:bg-muted"
        >
          <StarIcon className={cn("size-4.5", p.favorite ? "fill-amber-300 text-amber-300" : "text-muted-foreground")} />
        </button>
      </div>
      <MiniGrid rows={p.rows} bars={p.bars} playStep={step} className="mt-3" />
      {foot && <p className="mt-2.5 truncate text-xs text-muted-foreground">{foot}</p>}
    </div>
  );
}
