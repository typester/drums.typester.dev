import { cn } from "@/lib/utils";
import { skiffKeys, stepLabel } from "@/lib/devices";
import type { Rows } from "@/lib/pattern";

export function SkiffKeys({ rows, bars }: { rows: Rows; bars: number }) {
  const k = skiffKeys(rows, bars);
  if (!k.rows.length) return <p className="text-sm text-muted-foreground">No hits yet.</p>;
  return (
    <div className="space-y-2 text-sm">
      <p className="text-muted-foreground">
        A black key picks the lane; the white keys are the steps.{" "}
        {bars === 1 ? "16 steps." : `${k.steps} steps: SEQ > PATTERN, KNOB 1 (LENGTH) ${k.steps}.`}
      </p>
      <table className="w-full border-collapse">
        <tbody>
          {k.rows.map((r) => (
            <tr key={r.key} className={cn(`fam-${r.fam}`, !r.lane && "text-muted-foreground")}>
              <th className="w-9 py-1 pr-2 text-left align-top font-mono text-xs font-semibold text-(--c)">{r.key}</th>
              <td className="w-32 py-1 pr-3 align-top font-mono text-xs whitespace-nowrap text-muted-foreground">
                {r.lane ? `black ${r.lane.black}${r.lane.lane !== r.key ? ` (${r.lane.lane})` : ""}` : "no lane"}
              </td>
              <td className="py-1 align-top font-mono text-xs">
                {r.bars.map((keys, b) =>
                  keys.length ? (
                    <div key={b}>
                      {bars > 1 ? `bar ${b + 1}: ` : "white "}
                      {keys.join(" ")}
                    </div>
                  ) : null,
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {k.sharedTom.length > 0 && (
        <p className="text-muted-foreground">{k.sharedTom.join(", ")} share Skiff's one tom lane (TM).</p>
      )}
      {k.noLane.length > 0 && (
        <p className="text-muted-foreground">
          {k.noLane.join(", ")}: Skiff's DRUM kit has no lane for {k.noLane.length > 1 ? "these" : "this"}.
        </p>
      )}
      {k.accents.length > 0 && (
        <p className="text-muted-foreground">
          <span className="font-medium text-foreground">Accents</span> (on the grid: PRESETS to the step, KNOB 1 the lane,
          KNOB 3 ACC): {k.accents.map((a) => `${a.key} ${a.steps.map((s) => stepLabel(s, bars)).join(", ")}`).join("; ")}
        </p>
      )}
      {k.rolls.length > 0 && (
        <p className="text-muted-foreground">
          <span className="font-medium text-foreground">Rolls</span> (SEQ &gt; FEEL, KNOB 2 RATCHET; the whole step):{" "}
          {k.rolls.map((r) => `${stepLabel(r.step, bars)} x${r.roll}`).join(", ")}
        </p>
      )}
    </div>
  );
}
