import { useState } from "react";
import { type Tool, toolTarget } from "@/components/pattern-grid";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { type Cell, type FullRows, type InstrumentKey, INSTRUMENTS, STEPS, cellLevel, cellRoll, hasHits } from "@/lib/pattern";
import { cn } from "@/lib/utils";

interface Props {
  rows: FullRows;
  bars: number;
  playStep: number;
  tool: Tool;
  muted: ReadonlySet<InstrumentKey>;
  onToggleMute: (key: InstrumentKey) => void;
  onPaint: (key: InstrumentKey, i: number, value: Cell) => void;
}

/**
 * The editor's grid on a phone, which can't fit sixteen steps a finger can hit. As on Skiff: the bar at a glance, where
 * a row picks the lane, and the picked lane's sixteen steps as buttons big enough to tap.
 */
export function StepPad({ rows, bars, playStep, tool, muted, onToggleMute, onPaint }: Props) {
  const [lane, setLane] = useState<InstrumentKey>(() => INSTRUMENTS.find((i) => hasHits(rows[i.key]))?.key ?? "BD");
  const [bar, setBar] = useState(0);
  const shownBar = Math.min(bar, bars - 1);
  const from = shownBar * STEPS;
  const inst = INSTRUMENTS.find((i) => i.key === lane) ?? INSTRUMENTS[0];

  function tap(i: number) {
    const cur = rows[lane][i];
    const target = toolTarget(tool, cur);
    onPaint(lane, i, cur === target ? 0 : target);
  }

  return (
    <div className="grid gap-3">
      <div className="grid gap-[3px] rounded-xl border bg-background p-2">
        {INSTRUMENTS.map((it) => {
          const isMuted = muted.has(it.key);
          const picked = it.key === lane;
          return (
            <div
              key={it.key}
              role="button"
              tabIndex={0}
              aria-label={it.name}
              aria-pressed={picked}
              onClick={() => setLane(it.key)}
              onKeyDown={(e) => {
                if (e.key !== "Enter" && e.key !== " ") return;
                e.preventDefault();
                setLane(it.key);
              }}
              className={cn(
                "flex cursor-pointer items-center gap-[3px] rounded-md py-0.5 pr-1 outline-none",
                `fam-${it.fam}`,
                picked && "bg-(--c)/10 ring-1 ring-(--c)",
              )}
            >
              <button
                type="button"
                title={`${it.name}: tap to mute`}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleMute(it.key);
                }}
                className={cn(
                  "w-8 shrink-0 px-1 text-left font-mono text-[11px] font-semibold text-(--c)",
                  isMuted && "line-through opacity-45",
                )}
              >
                {it.key}
              </button>
              {rows[it.key].slice(from, from + STEPS).map((c, k) => (
                <span
                  key={k}
                  className={cn(
                    "h-3.5 min-w-0 flex-1 rounded-[3px]",
                    k % 4 === 0 ? "bg-cell-beat" : "bg-cell",
                    k % 4 === 0 && k > 0 && "ml-[3px]",
                    c !== 0 && "bg-(--c) opacity-75",
                    cellLevel(c) === 2 && "opacity-100 shadow-[inset_0_0_0_1.5px_rgba(255,255,255,0.8)]",
                    isMuted && c !== 0 && "opacity-25",
                    playStep === from + k && "outline-[1.5px] outline-white/90 outline-solid",
                  )}
                />
              ))}
            </div>
          );
        })}
      </div>

      <div className={cn("flex min-h-8 items-center gap-2", `fam-${inst.fam}`)}>
        <span className="font-mono text-sm font-semibold text-(--c)">{inst.key}</span>
        <span className="truncate text-sm text-muted-foreground">{inst.name}</span>
        {bars > 1 && (
          <div className="ml-auto flex items-center gap-2">
            <span className="text-xs text-muted-foreground">Bar</span>
            <ToggleGroup
              variant="outline"
              spacing={0}
              value={[String(shownBar)]}
              onValueChange={(v: unknown[]) => v[0] !== undefined && setBar(Number(v[0]))}
            >
              {Array.from({ length: bars }, (_, b) => (
                <ToggleGroupItem key={b} value={String(b)} className="min-w-9">
                  {b + 1}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
        )}
      </div>

      <div className={cn("grid gap-2", `fam-${inst.fam}`)}>
        {[0, 8].map((half) => (
          <div key={half} className="flex gap-1.5">
            {Array.from({ length: 8 }, (_, k) => {
              const step = half + k;
              const i = from + step;
              const c = rows[lane][i];
              const roll = cellRoll(c);
              return (
                <button
                  key={k}
                  type="button"
                  aria-label={`Step ${step + 1}`}
                  aria-pressed={c !== 0}
                  onClick={() => tap(i)}
                  className={cn(
                    "relative grid aspect-square min-w-0 flex-1 touch-manipulation place-items-center rounded-lg font-mono text-xs font-semibold tabular-nums",
                    k === 4 && "ml-2",
                    step % 4 === 0 ? "bg-cell-beat" : "bg-cell",
                    c === 0 ? "text-muted-foreground" : "bg-(--c) text-black/75 opacity-80",
                    cellLevel(c) === 2 && "opacity-100 shadow-[inset_0_0_0_2.5px_rgba(255,255,255,0.85)]",
                    muted.has(lane) && c !== 0 && "opacity-35",
                    playStep === i && "outline-2 outline-offset-2 outline-white/90 outline-solid",
                  )}
                >
                  {step + 1}
                  {roll > 1 && <span className="absolute right-1 bottom-0.5 text-[10px]">x{roll}</span>}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
