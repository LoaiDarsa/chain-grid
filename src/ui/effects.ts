/** Sounds, chips flying off tiles, haptics. Purely cosmetic: nothing here touches the rules. */
import { settings } from "../store";

export const still = () => settings.still || matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---- sounds: struck wood and stone, made live (no files) ----
let audio: AudioContext | null = null;
let hiss: AudioBuffer | null = null;
function withAudio(play: (a: AudioContext, t: number) => void) {
  if (!settings.sound) return;
  try {
    audio ??= new AudioContext();
    if (audio.state !== "running") void audio.resume(); // phones pause sound when the game goes to the background
    play(audio, audio.currentTime);
  } catch {
    /* no audio available */
  }
}
function ring(a: AudioContext, freq: number, at: number, dur: number, vol: number, type: OscillatorType = "sine") {
  const osc = a.createOscillator(), g = a.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.connect(g).connect(a.destination);
  osc.start(at);
  osc.stop(at + dur + 0.02);
}
function clack(a: AudioContext, at: number, vol: number, freq: number) {
  if (!hiss) {
    hiss = a.createBuffer(1, a.sampleRate * 0.1, a.sampleRate);
    const d = hiss.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; // sound only, never the game
  }
  const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  src.buffer = hiss;
  f.type = "bandpass";
  f.frequency.value = freq;
  f.Q.value = 2.5;
  g.gain.setValueAtTime(vol, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + 0.05);
  src.connect(f).connect(g).connect(a.destination);
  src.start(at);
  src.stop(at + 0.06);
}
/** A struck bar: a low note with a short, higher overtone. */
function bar(a: AudioContext, freq: number, at: number, vol = 0.16) {
  ring(a, freq, at, 0.32, vol);
  ring(a, freq * 3.93, at, 0.07, vol * 0.35);
}
const SCALE = [0, 2, 3, 7, 8, 12, 14, 15, 19, 20, 24]; // the notes merges climb through
const note = (step: number) => 294 * Math.pow(2, SCALE[Math.max(0, Math.min(SCALE.length - 1, step))] / 12);

/** Tiles sliding to a stop. */
export const slideSound = () => withAudio((a, t) => clack(a, t, 0.1, 1500));
/** A merge; a longer chain rings higher. */
export const mergeSound = (step: number) =>
  withAudio((a, t) => {
    clack(a, t, 0.16, 2300);
    bar(a, note(step), t);
  });
export const thud = () =>
  withAudio((a, t) => {
    clack(a, t, 0.2, 500);
    ring(a, 95, t, 0.22, 0.22);
  });
export const crack = () =>
  withAudio((a, t) => {
    clack(a, t, 0.25, 3200);
    clack(a, t + 0.035, 0.18, 1800);
  });
/** The rush begins: one deep drum. */
export const drum = () =>
  withAudio((a, t) => {
    ring(a, 72, t, 0.55, 0.32);
    clack(a, t, 0.2, 300);
  });
export const tick = () => withAudio((a, t) => clack(a, t, 0.13, 4200));
/** Something good: a short run up the scale. */
export const fanfare = () => withAudio((a, t) => [2, 4, 6, 8].forEach((s, i) => bar(a, note(s), t + i * 0.09, 0.13)));
export const chime = () => withAudio((a, t) => [5, 8].forEach((s, i) => bar(a, note(s), t + i * 0.08, 0.12)));

export function vibrate(pattern: number | number[]): void {
  if (!settings.buzz) return;
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* not supported */
  }
}

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

// ---- chips flying off the tiles, on a canvas over the board ----
interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; color: string; spin: number; rot: number; }

export class Particles {
  private ctx: CanvasRenderingContext2D | null;
  private items: Particle[] = [];
  private running = false;
  private dpr = 1;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext("2d");
    const ro = new ResizeObserver(() => this.resize());
    ro.observe(canvas);
    this.resize();
  }

  private resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.canvas.clientWidth * this.dpr);
    this.canvas.height = Math.round(this.canvas.clientHeight * this.dpr);
  }

  /** Burst at (x, y) in canvas CSS pixels. */
  burst(x: number, y: number, colors: string[], count: number, power = 1): void {
    if (still() || !this.ctx) return;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const speed = (1.5 + Math.random() * 4) * power;
      this.items.push({
        x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed - 1.5 * power,
        life: 0, max: 35 + Math.random() * 25, size: 3 + Math.random() * 5 * power,
        color: colors[i % colors.length], spin: (Math.random() - 0.5) * 0.4, rot: Math.random() * 6,
      });
    }
    this.start();
  }

  /** Chips raining from the top across the full width, in the colours of the tiles in play. */
  rain(colors: string[], count = 90): void {
    if (still() || !this.ctx) return;
    const w = this.canvas.clientWidth;
    for (let i = 0; i < count; i++) {
      this.items.push({
        x: Math.random() * w, y: -10 - Math.random() * 60, vx: (Math.random() - 0.5) * 2, vy: 2 + Math.random() * 3,
        life: 0, max: 90 + Math.random() * 40, size: 5 + Math.random() * 5,
        color: colors[i % colors.length], spin: (Math.random() - 0.5) * 0.3, rot: Math.random() * 6,
      });
    }
    this.start();
  }

  private start() {
    if (this.running) return;
    this.running = true;
    const step = () => {
      const ctx = this.ctx!;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.clearRect(0, 0, this.canvas.clientWidth, this.canvas.clientHeight);
      this.items = this.items.filter((p) => p.life < p.max);
      for (const p of this.items) {
        p.life++;
        p.vy += 0.15;
        p.vx *= 0.985;
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.spin;
        ctx.globalAlpha = Math.max(0, 1 - p.life / p.max);
        ctx.fillStyle = p.color;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.7);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
      if (this.items.length) requestAnimationFrame(step);
      else this.running = false;
    };
    requestAnimationFrame(step);
  }
}
