import { PlayIcon, SquareIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { type Playable, player, useIsPlaying } from "@/lib/player";
import type { InstrumentKey } from "@/lib/pattern";
import { cn } from "@/lib/utils";

export function PlayButton({
  source,
  get,
  muted,
  label,
  className,
}: {
  source: string;
  get: () => Playable | null;
  muted?: ReadonlySet<InstrumentKey>;
  label?: boolean;
  className?: string;
}) {
  const playing = useIsPlaying(source);
  const Icon = playing ? SquareIcon : PlayIcon;
  if (label) {
    return (
      <Button
        variant={playing ? "default" : "outline"}
        onClick={(e) => {
          e.stopPropagation();
          player.toggle(source, get, muted);
        }}
        className={className}
      >
        <Icon className="fill-current" />
        {playing ? "Stop" : "Play"}
      </Button>
    );
  }
  return (
    <button
      type="button"
      aria-label={playing ? "Stop" : "Play"}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        player.toggle(source, get, muted);
      }}
      className={cn(
        "grid size-9 shrink-0 place-items-center rounded-full transition-colors",
        playing ? "bg-primary text-primary-foreground" : "bg-secondary text-foreground hover:bg-accent",
        className,
      )}
    >
      <Icon className="size-4 fill-current" />
    </button>
  );
}
