import { cn } from "@/lib/utils";
import { type Rows, STEPS, cellLevel, cellRoll, usedInstruments } from "@/lib/pattern";

export function MiniGrid({ rows, bars, playStep = -1, className }: { rows: Rows; bars: number; playStep?: number; className?: string }) {
  const used = usedInstruments(rows);
  if (!used.length) return <p className={cn("text-xs text-muted-foreground", className)}>No hits</p>;
  return (
    <div className={cn("flex flex-wrap gap-x-4 gap-y-2", className)}>
      {Array.from({ length: bars }, (_, b) => (
        <div key={b} className="flex flex-col gap-[3px]">
          {used.map((inst) => {
            const a = rows[inst.key] ?? [];
            return (
              <div key={inst.key} className={cn("flex items-center gap-[2px]", `fam-${inst.fam}`)}>
                <span className="w-6 font-mono text-[10px] font-semibold text-(--c) opacity-85">{inst.key}</span>
                {Array.from({ length: STEPS }, (_, i) => {
                  const s = b * STEPS + i;
                  const c = a[s] ?? 0;
                  return (
                    <span
                      key={i}
                      className={cn(
                        "size-[11px] shrink-0 rounded-[2px]",
                        i % 4 === 0 ? "bg-cell-beat" : "bg-cell",
                        i % 4 === 0 && i > 0 && "ml-[3px]",
                        c !== 0 && "bg-(--c) opacity-75",
                        cellLevel(c) === 2 && "opacity-100 shadow-[inset_0_0_0_1.5px_rgba(255,255,255,0.65)]",
                        cellRoll(c) > 1 &&
                          "bg-[repeating-linear-gradient(90deg,rgba(0,0,0,0.45)_0_2px,transparent_2px_4px)]",
                        playStep === s && "outline outline-[1.5px] outline-white",
                      )}
                    />
                  );
                })}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
