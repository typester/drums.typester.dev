import {
  type Cell,
  type InstrumentKey,
  type Rows,
  INSTRUMENTS,
  MAX_BARS,
  STEPS,
  cellLevel,
  cellRoll,
  hasHits,
  makeCell,
} from "./pattern";

const ALIASES: Record<string, InstrumentKey> = {};
(
  [
    ["BD", "BD KICK KD BASS BASSDRUM"],
    ["SD", "SD SN SNARE SNR"],
    ["CP", "CP CL CLAP HC HANDCLAP"],
    ["CH", "CH HH CHH HAT HIHAT CLOSEDHAT"],
    ["OH", "OH OHH OPEN OPENHAT"],
    ["LT", "LT LOWTOM"],
    ["MT", "MT TM TOM MIDTOM"],
    ["HT", "HT HIGHTOM HITOM"],
    ["RS", "RS RIM RIMSHOT"],
    ["CB", "CB COWBELL COW BELL"],
    ["CY", "CY CYM CYMBAL CR CRASH RD RIDE"],
    ["SH", "SH SHAKER MA MARACAS"],
  ] as const
).forEach(([key, names]) => names.split(" ").forEach((n) => (ALIASES[n] = key)));

export interface QuickEntryError {
  line: number;
  msg: string;
}

export interface QuickEntryResult {
  rows: Partial<Record<InstrumentKey, Map<number, Cell>>>;
  errors: QuickEntryError[];
  maxStep: number;
}

export function parseQuickEntry(text: string): QuickEntryResult {
  const rows: QuickEntryResult["rows"] = {};
  const errors: QuickEntryError[] = [];
  let maxStep = 0;
  const lastStep = STEPS * MAX_BARS;
  text.split(/\r?\n/).forEach((line, li) => {
    const t = line.trim();
    if (!t || t.startsWith("#") || t.startsWith("//")) return;
    const parts = t.split(/[\s,;]+/).filter(Boolean);
    const label = parts[0].toUpperCase().replace(/[^A-Z]/g, "");
    const key = ALIASES[label];
    if (!key) {
      errors.push({ line: li + 1, msg: `Unknown instrument "${parts[0]}"` });
      return;
    }
    const row = rows[key] ?? (rows[key] = new Map());
    const rest = parts.slice(1);
    if (!rest.length) return;
    const joined = rest.join("");
    if (/^[xXoO.\-_|]+$/.test(joined)) {
      const chars = joined.replace(/\|/g, "");
      if (chars.length % STEPS !== 0 || chars.length > lastStep) {
        errors.push({ line: li + 1, msg: `A step string needs 16, 32, 48 or 64 steps; this one has ${chars.length}` });
        return;
      }
      for (let i = 0; i < chars.length; i++) {
        const ch = chars[i];
        if (ch === "x" || ch === "o") row.set(i, 1);
        else if (ch === "X" || ch === "O") row.set(i, 2);
      }
      maxStep = Math.max(maxStep, chars.length);
      return;
    }
    for (const tok of rest) {
      const m = /^(\d{1,2})(\^?)(?:[xX]([1-4]))?(\^?)$/.exec(tok);
      if (!m) {
        errors.push({ line: li + 1, msg: `Can't read "${tok}"` });
        continue;
      }
      const n = parseInt(m[1], 10);
      if (n < 1 || n > lastStep) {
        errors.push({ line: li + 1, msg: `Step ${n} is out of range (1-${lastStep})` });
        continue;
      }
      const level = m[2] || m[4] ? 2 : 1;
      const roll = m[3] ? parseInt(m[3], 10) : 1;
      row.set(n - 1, makeCell(level, roll));
      maxStep = Math.max(maxStep, n);
    }
  });
  return { rows, errors, maxStep };
}

export function toQuickEntry(rows: Rows): string {
  const lines: string[] = [];
  for (const inst of INSTRUMENTS) {
    const a = rows[inst.key];
    if (!a || !hasHits(a)) continue;
    const toks: string[] = [];
    a.forEach((c, i) => {
      if (!c) return;
      let s = String(i + 1);
      if (cellLevel(c) === 2) s += "^";
      const r = cellRoll(c);
      if (r > 1) s += `x${r}`;
      toks.push(s);
    });
    lines.push(`${inst.key} ${toks.join(" ")}`);
  }
  return lines.join("\n");
}
