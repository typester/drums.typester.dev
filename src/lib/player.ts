import { useSyncExternalStore } from "react";
import { makeMaster, VOICES } from "./audio";
import { type InstrumentKey, type Rows, STEPS, cellLevel, cellRoll, isInstrumentKey } from "./pattern";

export interface Playable {
  bpm: number;
  swing: number;
  bars: number;
  rows: Rows;
}

interface Scheduled {
  step: number;
  time: number;
}

type Listener = () => void;

/** One pattern plays at a time. `source` names what is playing (a card, the editor) so only its grid lights up. */
class Player {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private timer = 0;
  private raf = 0;
  private get: (() => Playable | null) | null = null;
  private muted: ReadonlySet<InstrumentKey> = new Set();
  private next = 0;
  private stepIndex = 0;
  private queue: Scheduled[] = [];
  private listeners = new Set<Listener>();
  source: string | null = null;
  step = -1;

  subscribe = (l: Listener) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };

  private emit() {
    for (const l of this.listeners) l();
  }

  private ensure(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = makeMaster(this.ctx);
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
    return this.ctx;
  }

  start(source: string, get: () => Playable | null, muted?: ReadonlySet<InstrumentKey>) {
    this.stop();
    const ctx = this.ensure();
    this.source = source;
    this.get = get;
    this.muted = muted ?? new Set();
    this.stepIndex = 0;
    this.next = ctx.currentTime + 0.06;
    this.queue = [];
    this.timer = window.setInterval(() => this.tick(), 25);
    this.tick();
    const loop = () => {
      this.frame();
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
    this.emit();
  }

  setMuted(muted: ReadonlySet<InstrumentKey>) {
    this.muted = muted;
  }

  toggle(source: string, get: () => Playable | null, muted?: ReadonlySet<InstrumentKey>) {
    if (this.source === source) this.stop();
    else this.start(source, get, muted);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    if (this.raf) cancelAnimationFrame(this.raf);
    const wasPlaying = this.source !== null;
    this.timer = 0;
    this.raf = 0;
    this.get = null;
    this.queue = [];
    this.source = null;
    this.step = -1;
    if (wasPlaying) this.emit();
  }

  private tick() {
    const p = this.get?.();
    const ctx = this.ctx;
    if (!p || !ctx || !this.master) {
      this.stop();
      return;
    }
    const n = p.bars * STEPS;
    const dur = 60 / p.bpm / 4;
    if (this.next < ctx.currentTime - 0.25) this.next = ctx.currentTime + 0.05;
    while (this.next < ctx.currentTime + 0.12) {
      const s = this.stepIndex % n;
      const t = this.next + (s % 2 === 1 ? ((p.swing / 100) * dur) / 3 : 0);
      this.schedule(ctx, this.master, p, s, t, dur);
      this.queue.push({ step: s, time: t });
      this.next += dur;
      this.stepIndex = (s + 1) % n;
    }
  }

  private schedule(ctx: AudioContext, out: AudioNode, p: Playable, s: number, t: number, dur: number) {
    for (const [key, a] of Object.entries(p.rows)) {
      if (!isInstrumentKey(key) || this.muted.has(key) || !a) continue;
      const c = a[s];
      if (!c) continue;
      const v = cellLevel(c) === 2 ? 1 : 0.6;
      const r = cellRoll(c);
      for (let k = 0; k < r; k++) VOICES[key](ctx, out, t + (k * dur) / r, k === 0 ? v : v * 0.8);
    }
  }

  private frame() {
    const ctx = this.ctx;
    if (!ctx) return;
    let cur: Scheduled | null = null;
    while (this.queue.length && this.queue[0].time <= ctx.currentTime) cur = this.queue.shift() ?? null;
    if (cur && cur.step !== this.step) {
      this.step = cur.step;
      this.emit();
    }
  }
}

export const player = new Player();

/** The step playing in `source`, or -1. */
export function usePlayhead(source: string): number {
  return useSyncExternalStore(player.subscribe, () => (player.source === source ? player.step : -1));
}

export function useIsPlaying(source: string): boolean {
  return useSyncExternalStore(player.subscribe, () => player.source === source);
}
