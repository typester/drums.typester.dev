import type { InstrumentKey } from "./pattern";

type Voice = (ctx: BaseAudioContext, out: AudioNode, t: number, v: number) => void;

const noiseBufs = new WeakMap<BaseAudioContext, AudioBuffer>();

function noiseBuf(ctx: BaseAudioContext): AudioBuffer {
  let b = noiseBufs.get(ctx);
  if (!b) {
    b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 2), ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    noiseBufs.set(ctx, b);
  }
  return b;
}

function noiseSrc(ctx: BaseAudioContext, t: number, dur: number): AudioBufferSourceNode {
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf(ctx);
  s.loop = true;
  s.start(t, Math.random() * 1.5);
  s.stop(t + dur);
  return s;
}

function envGain(ctx: BaseAudioContext, t: number, peak: number, decay: number, attack = 0.001): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  return g;
}

function filt(ctx: BaseAudioContext, type: BiquadFilterType, f: number, q?: number): BiquadFilterNode {
  const b = ctx.createBiquadFilter();
  b.type = type;
  b.frequency.value = f;
  if (q != null) b.Q.value = q;
  return b;
}

function osc(ctx: BaseAudioContext, type: OscillatorType, f: number): OscillatorNode {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.value = f;
  return o;
}

const METAL = [205.3, 304.4, 369.6, 522.7, 540, 800];

function metal(ctx: BaseAudioContext, t: number, dur: number): GainNode {
  const mix = ctx.createGain();
  mix.gain.value = 0.18;
  for (const f of METAL) {
    const o = osc(ctx, "square", f);
    o.connect(mix);
    o.start(t);
    o.stop(t + dur);
  }
  return mix;
}

function hat(ctx: BaseAudioContext, out: AudioNode, t: number, peak: number, decay: number) {
  const dur = decay + 0.05;
  const bp = filt(ctx, "bandpass", 10000, 0.7);
  metal(ctx, t, dur).connect(bp);
  const ng = ctx.createGain();
  ng.gain.value = 0.35;
  noiseSrc(ctx, t, dur).connect(ng).connect(bp);
  bp.connect(filt(ctx, "highpass", 7000)).connect(envGain(ctx, t, peak, decay)).connect(out);
}

interface OpenHat {
  gain: GainNode;
  start: number;
  end: number;
}
const openHats = new WeakMap<BaseAudioContext, OpenHat[]>();

function chokeOpenHats(ctx: BaseAudioContext, t: number) {
  const list = openHats.get(ctx) ?? [];
  for (const h of list) {
    if (h.start < t && h.end > t) {
      h.gain.gain.setValueAtTime(1, t);
      h.gain.gain.linearRampToValueAtTime(0, t + 0.01);
      h.end = t;
    }
  }
  openHats.set(
    ctx,
    list.filter((h) => h.end > t),
  );
}

function tom(ctx: BaseAudioContext, out: AudioNode, t: number, v: number, f: number, decay: number) {
  const o = osc(ctx, "sine", f);
  o.frequency.setValueAtTime(f * 1.4, t);
  o.frequency.exponentialRampToValueAtTime(f, t + 0.09);
  o.connect(envGain(ctx, t, 0.8 * v, decay)).connect(out);
  o.start(t);
  o.stop(t + decay + 0.06);
  noiseSrc(ctx, t, 0.04)
    .connect(filt(ctx, "bandpass", f * 4, 1))
    .connect(envGain(ctx, t, 0.08 * v, 0.02))
    .connect(out);
}

export const VOICES: Record<InstrumentKey, Voice> = {
  BD(ctx, out, t, v) {
    const o = osc(ctx, "sine", 160);
    o.frequency.setValueAtTime(160, t);
    o.frequency.exponentialRampToValueAtTime(48, t + 0.13);
    o.connect(envGain(ctx, t, 0.95 * v, 0.45)).connect(out);
    o.start(t);
    o.stop(t + 0.55);
    noiseSrc(ctx, t, 0.03)
      .connect(filt(ctx, "highpass", 1800))
      .connect(envGain(ctx, t, 0.22 * v, 0.012))
      .connect(out);
  },
  SD(ctx, out, t, v) {
    const o = osc(ctx, "triangle", 195);
    o.frequency.setValueAtTime(195, t);
    o.frequency.exponentialRampToValueAtTime(155, t + 0.1);
    o.connect(envGain(ctx, t, 0.5 * v, 0.12)).connect(out);
    o.start(t);
    o.stop(t + 0.2);
    noiseSrc(ctx, t, 0.3)
      .connect(filt(ctx, "highpass", 1300))
      .connect(envGain(ctx, t, 0.6 * v, 0.19))
      .connect(out);
  },
  CP(ctx, out, t, v) {
    const g = ctx.createGain();
    const pk = 0.9 * v;
    g.gain.setValueAtTime(0.0001, t);
    for (const d of [0, 0.011, 0.022]) {
      g.gain.setValueAtTime(pk, t + d);
      g.gain.exponentialRampToValueAtTime(pk * 0.08, t + d + 0.009);
    }
    g.gain.setValueAtTime(pk * 0.75, t + 0.033);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.21);
    noiseSrc(ctx, t, 0.3).connect(filt(ctx, "bandpass", 1150, 1.2)).connect(g).connect(out);
  },
  CH(ctx, out, t, v) {
    chokeOpenHats(ctx, t);
    hat(ctx, out, t, 1.1 * v, 0.05);
  },
  OH(ctx, out, t, v) {
    chokeOpenHats(ctx, t);
    const choke = ctx.createGain();
    choke.gain.value = 1;
    choke.connect(out);
    hat(ctx, choke, t, 0.8 * v, 0.34);
    const list = openHats.get(ctx) ?? [];
    list.push({ gain: choke, start: t, end: t + 0.42 });
    openHats.set(ctx, list);
  },
  LT: (ctx, out, t, v) => tom(ctx, out, t, v, 92, 0.34),
  MT: (ctx, out, t, v) => tom(ctx, out, t, v, 132, 0.3),
  HT: (ctx, out, t, v) => tom(ctx, out, t, v, 180, 0.26),
  RS(ctx, out, t, v) {
    const o = osc(ctx, "triangle", 1700);
    o.connect(envGain(ctx, t, 0.55 * v, 0.028)).connect(out);
    o.start(t);
    o.stop(t + 0.06);
    const o2 = osc(ctx, "square", 480);
    o2.connect(filt(ctx, "bandpass", 480, 2))
      .connect(envGain(ctx, t, 0.18 * v, 0.035))
      .connect(out);
    o2.start(t);
    o2.stop(t + 0.06);
  },
  CB(ctx, out, t, v) {
    const mix = ctx.createGain();
    mix.gain.value = 0.5;
    for (const f of [545, 815]) {
      const o = osc(ctx, "square", f);
      o.connect(mix);
      o.start(t);
      o.stop(t + 0.4);
    }
    const g = ctx.createGain();
    const pk = 0.55 * v;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(pk, t + 0.002);
    g.gain.exponentialRampToValueAtTime(pk * 0.3, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
    mix.connect(filt(ctx, "bandpass", 800, 1.4)).connect(g).connect(out);
  },
  CY(ctx, out, t, v) {
    const dur = 1.3;
    const hp = filt(ctx, "highpass", 5200);
    noiseSrc(ctx, t, dur).connect(hp);
    metal(ctx, t, dur).connect(hp);
    hp.connect(envGain(ctx, t, 0.24 * v, 1.15)).connect(out);
  },
  SH(ctx, out, t, v) {
    noiseSrc(ctx, t, 0.15)
      .connect(filt(ctx, "bandpass", 6500, 1.6))
      .connect(envGain(ctx, t, 0.55 * v, 0.07, 0.012))
      .connect(out);
  },
};

export function makeMaster(ctx: BaseAudioContext): GainNode {
  const input = ctx.createGain();
  input.gain.value = 0.8;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -10;
  comp.knee.value = 6;
  comp.ratio.value = 12;
  comp.attack.value = 0.002;
  comp.release.value = 0.15;
  const out = ctx.createGain();
  out.gain.value = 0.9;
  input.connect(comp).connect(out).connect(ctx.destination);
  return input;
}
