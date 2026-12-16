import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import {
  type Cell,
  type FullRows,
  type InstrumentKey,
  INSTRUMENTS,
  STEPS,
  cellLevel,
  cellRoll,
  hasHits,
  makeCell,
} from "@/lib/pattern";

export type Tool = "hit" | "accent" | "roll2" | "roll3" | "roll4";

export function toolTarget(tool: Tool, cur: Cell): Cell {
  if (tool === "hit") return makeCell(1, 1);
  if (tool === "accent") return makeCell(2, cur ? cellRoll(cur) : 1);
  return makeCell(cur ? cellLevel(cur) : 1, Number(tool.slice(4)));
}

interface Props {
  rows: FullRows;
  bars: number;
  playStep?: number;
  /** Editable when given: called for each cell a click or a mouse drag changes; a finger only taps, so it can scroll. */
  onPaint?: (key: InstrumentKey, i: number, value: Cell) => void;
  onPaintEnd?: () => void;
  tool?: Tool;
  muted?: ReadonlySet<InstrumentKey>;
  onToggleMute?: (key: InstrumentKey) => void;
  allRows?: boolean;
}

/** A read-only grid shrinks on phones so that a whole bar fits; the editor keeps cells big enough to tap. */
function sizes(compact: boolean) {
  return compact
    ? { cell: "size-[15px] rounded-[3px] sm:size-6.5 sm:rounded-[5px]", num: "w-[15px] text-[9px] sm:w-6.5 sm:text-[11px]", label: "w-8 sm:w-11", grp: "ml-[2px] sm:ml-[5px]" }
    : { cell: "size-6.5 rounded-[5px]", num: "w-6.5 text-[11px]", label: "w-11", grp: "ml-[5px]" };
}

function colClass(i: number, grp: string) {
  return cn(i > 0 && i % STEPS === 0 ? "ml-4" : i > 0 && i % 4 === 0 && grp);
}

export function PatternGrid({ rows, bars, playStep = -1, onPaint, onPaintEnd, tool = "hit", muted, onToggleMute, allRows }: Props) {
  const n = bars * STEPS;
  const editable = !!onPaint;
  const drag = useRef<{ clear: boolean } | null>(null);
  const touched = useRef(false);
  const shown = allRows ? INSTRUMENTS : INSTRUMENTS.filter((i) => hasHits(rows[i.key]));
  const sz = sizes(!editable);

  useEffect(() => {
    if (!editable) return;
    const end = () => {
      if (!drag.current) return;
      drag.current = null;
      onPaintEnd?.();
    };
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    return () => {
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
    };
  }, [editable, onPaintEnd]);

  function cellAt(target: EventTarget) {
    const el = (target as HTMLElement).closest<HTMLElement>("[data-cell]");
    return el ? { el, key: el.dataset.inst as InstrumentKey, i: Number(el.dataset.i) } : null;
  }

  function toggle(key: InstrumentKey, i: number) {
    const cur = rows[key][i];
    const target = toolTarget(tool, cur);
    const next = cur === target ? 0 : target;
    onPaint?.(key, i, next);
    return next;
  }

  function onDown(e: React.PointerEvent<HTMLDivElement>) {
    // A finger waits for the click, which the browser sends only for a tap: a swipe scrolls instead of painting.
    touched.current = e.pointerType === "touch";
    if (touched.current) return;
    const cell = cellAt(e.target);
    if (!cell || !onPaint) return;
    e.preventDefault();
    if (cell.el.hasPointerCapture(e.pointerId)) cell.el.releasePointerCapture(e.pointerId);
    drag.current = { clear: toggle(cell.key, cell.i) === 0 };
  }

  function onTap(e: React.MouseEvent<HTMLDivElement>) {
    if (!touched.current) return;
    const cell = cellAt(e.target);
    if (!cell) return;
    toggle(cell.key, cell.i);
    onPaintEnd?.();
  }

  function onOver(e: React.PointerEvent<HTMLDivElement>) {
    if (!drag.current || !onPaint) return;
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-cell]");
    if (!el) return;
    const key = el.dataset.inst as InstrumentKey;
    const i = Number(el.dataset.i);
    const value = drag.current.clear ? 0 : toolTarget(tool, rows[key][i]);
    if (rows[key][i] !== value) onPaint(key, i, value);
  }

  return (
    <div className="overflow-x-auto rounded-xl border bg-background">
      <div
        className={cn("inline-flex min-w-full flex-col gap-1 select-none", editable ? "p-3" : "p-2.5 sm:p-3")}
        onPointerDown={editable ? onDown : undefined}
        onPointerOver={editable ? onOver : undefined}
        onClick={editable ? onTap : undefined}
      >
        <div className="flex items-center gap-[3px]">
          <span className={cn(sz.label, "shrink-0")} />
          {Array.from({ length: n }, (_, i) => (
            <span
              key={i}
              className={cn(
                sz.num,
                "shrink-0 text-center tabular-nums",
                i % 4 === 0 ? "text-muted-foreground" : "text-muted-foreground/40",
                playStep === i && "text-foreground",
                colClass(i, sz.grp),
              )}
            >
              {i % 4 === 0 ? i + 1 : "."}
            </span>
          ))}
        </div>
        {shown.map((inst) => {
          const isMuted = muted?.has(inst.key) ?? false;
          return (
            <div key={inst.key} className={cn("flex items-center gap-[3px]", `fam-${inst.fam}`)}>
              {onToggleMute ? (
                <button
                  type="button"
                  title={`${inst.name}: click to mute`}
                  onClick={() => onToggleMute(inst.key)}
                  className={cn(
                    sz.label,
                    "shrink-0 px-1 text-left font-mono text-xs font-semibold text-(--c)",
                    isMuted && "line-through opacity-45",
                  )}
                >
                  {inst.key}
                </button>
              ) : (
                <span title={inst.name} className={cn(sz.label, "shrink-0 px-1 font-mono text-xs font-semibold text-(--c)")}>
                  {inst.key}
                </span>
              )}
              {rows[inst.key].slice(0, n).map((c, i) => {
                const roll = cellRoll(c);
                return (
                  <span
                    key={i}
                    data-cell=""
                    data-inst={inst.key}
                    data-i={i}
                    className={cn(
                      sz.cell,
                      "grid shrink-0 place-items-center font-mono text-[9px] font-bold text-black/75",
                      i % 4 === 0 ? "bg-cell-beat" : "bg-cell",
                      editable && "cursor-pointer touch-manipulation hover:bg-cell-hover",
                      c !== 0 && "bg-(--c) opacity-75 hover:bg-(--c)",
                      cellLevel(c) === 2 && "opacity-100 shadow-[inset_0_0_0_2px_rgba(255,255,255,0.8)]",
                      isMuted && c !== 0 && "opacity-25",
                      playStep === i && "outline-2 outline-offset-1 outline-white/90",
                      colClass(i, sz.grp),
                    )}
                  >
                    {roll > 1 ? `x${roll}` : ""}
                  </span>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
