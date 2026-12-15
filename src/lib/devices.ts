import { type InstrumentKey, type Rows, STEPS, cellLevel, cellRoll, usedInstruments } from "./pattern";

export interface LaneKey {
  lane: string;
  black: number;
}

/**
 * Skiff's DRUM kit (Learn Skiff, chapters 3 and 6): lanes BD SD CP CH OH TM RS CB, picked by black keys 1-8.
 * Checked in Try Skiff 2.8.
 */
const SKIFF: Partial<Record<InstrumentKey, LaneKey>> = {
  BD: { lane: "BD", black: 1 },
  SD: { lane: "SD", black: 2 },
  CP: { lane: "CP", black: 3 },
  CH: { lane: "CH", black: 4 },
  OH: { lane: "OH", black: 5 },
  LT: { lane: "TM", black: 6 },
  MT: { lane: "TM", black: 6 },
  HT: { lane: "TM", black: 6 },
  RS: { lane: "RS", black: 7 },
  CB: { lane: "CB", black: 8 },
};

export interface KeyRow {
  key: InstrumentKey;
  fam: string;
  lane: LaneKey | null;
  bars: number[][];
}

export interface SkiffKeys {
  steps: number;
  rows: KeyRow[];
  sharedTom: InstrumentKey[];
  noLane: InstrumentKey[];
  accents: { key: InstrumentKey; steps: number[] }[];
  rolls: { step: number; roll: number }[];
}

export function skiffKeys(rows: Rows, bars: number): SkiffKeys {
  const used = usedInstruments(rows);
  const keyRows: KeyRow[] = used.map((inst) => {
    const a = rows[inst.key] ?? [];
    const perBar: number[][] = [];
    for (let b = 0; b < bars; b++) {
      const keys: number[] = [];
      for (let i = 0; i < STEPS; i++) if (a[b * STEPS + i]) keys.push(i + 1);
      perBar.push(keys);
    }
    return { key: inst.key, fam: inst.fam, lane: SKIFF[inst.key] ?? null, bars: perBar };
  });
  const accents = used
    .map((inst) => ({
      key: inst.key,
      steps: (rows[inst.key] ?? []).flatMap((c, i) => (cellLevel(c) === 2 ? [i] : [])),
    }))
    .filter((a) => a.steps.length);
  const rollAt = new Map<number, number>();
  for (const inst of used) {
    (rows[inst.key] ?? []).forEach((c, i) => {
      const r = cellRoll(c);
      if (r > 1) rollAt.set(i, Math.max(rollAt.get(i) ?? 0, r));
    });
  }
  return {
    steps: bars * STEPS,
    rows: keyRows,
    sharedTom: used.filter((i) => SKIFF[i.key]?.lane === "TM").map((i) => i.key).length > 1
      ? used.filter((i) => SKIFF[i.key]?.lane === "TM").map((i) => i.key)
      : [],
    noLane: used.filter((i) => !SKIFF[i.key]).map((i) => i.key),
    accents,
    rolls: [...rollAt.entries()].sort((a, b) => a[0] - b[0]).map(([step, roll]) => ({ step, roll })),
  };
}

export function stepLabel(i: number, bars: number): string {
  return String((i % STEPS) + 1) + (bars > 1 ? ` (bar ${Math.floor(i / STEPS) + 1})` : "");
}
