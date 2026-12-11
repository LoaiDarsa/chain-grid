/** Juice: sounds, particles, floating points, pops, toasts, shake, haptics. Purely cosmetic. */
let audio: AudioContext | null = null;
let muted = false;
const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export function setMuted(value: boolean): void {
  muted = value;
}

function tone(freq: number, start: number, dur: number, vol = 0.09, type: OscillatorType = "triangle") {
  if (!audio) return;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(vol, start);
  gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
  osc.connect(gain).connect(audio.destination);
  osc.start(start);
  osc.stop(start + dur + 0.02);
}

function withAudio(play: (t: number) => void) {
  if (muted) return;
  try {
    audio ??= new AudioContext();
    play(audio.currentTime);
  } catch {
    /* no audio available */
  }
}

/** Short blip; higher `step` = higher pitch (used for chains and streaks). */
export function blip(step: number): void {
  withAudio((t) => tone(330 * Math.pow(1.26, step), t, 0.2));
}

/** Sparkly rising chime for rewards. */
export function chime(): void {
  withAudio((t) => [784, 988, 1175, 1568].forEach((f, i) => tone(f, t + i * 0.06, 0.3, 0.07, "triangle")));
}

/** Deep boom for the Bomb. */
export function boom(): void {
  withAudio((t) => {
    tone(80, t, 0.5, 0.22, "sine");
    tone(55, t + 0.03, 0.6, 0.18, "sine");
    tone(300, t, 0.12, 0.08, "sawtooth");
  });
}

/** Little rising arpeggio for level-ups and unlocks. */
export function fanfare(): void {
  withAudio((t) => [523, 659, 784, 1047].forEach((f, i) => tone(f, t + i * 0.08, 0.25, 0.08, "square")));
}

/** Low thud when a rock lands. */
export function thud(): void {
  withAudio((t) => {
    tone(110, t, 0.25, 0.16, "sine");
    tone(70, t + 0.02, 0.3, 0.12, "sine");
  });
}

/** Crunchy crack when a rock is smashed. */
export function crack(): void {
  withAudio((t) => {
    tone(900, t, 0.06, 0.06, "sawtooth");
    tone(520, t + 0.03, 0.1, 0.06, "square");
  });
}

/** Two soft beats, played each move while the board is in danger. */
export function heartbeat(): void {
  withAudio((t) => {
    tone(60, t, 0.14, 0.2, "sine");
    tone(55, t + 0.18, 0.16, 0.16, "sine");
  });
}

/** Tick for the rock countdown. */
export function tick(urgent: boolean): void {
  withAudio((t) => tone(urgent ? 1200 : 800, t, 0.05, 0.05, "square"));
}

export function vibrate(pattern: number | number[]): void {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* not supported */
  }
}

function restartAnimation(el: HTMLElement, cls: string): void {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

export const pop = (el: HTMLElement) => restartAnimation(el, "pop");
export const shake = (el: HTMLElement) => restartAnimation(el, "shake");
export const bump = (el: HTMLElement) => restartAnimation(el, "bump");
export const drop = (el: HTMLElement) => restartAnimation(el, "drop");

let toastTimer = 0;
export function toast(el: HTMLElement, text: string, ms = 750): void {
  el.textContent = text;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.classList.remove("show"), ms);
}

/** Big announcements play one at a time, in order, so they never overlap. */
const bannerQueue: Array<{ el: HTMLElement; title: string; text: string; ms: number; iconSvg?: string; hot?: boolean }> = [];
let bannerBusy = false;
/** `iconSvg` must be one of our own static icons (never user or remote content). */
export function banner(el: HTMLElement, title: string, text: string, ms = 1600, iconSvg?: string, hot = false): void {
  bannerQueue.push({ el, title, text, ms, iconSvg, hot });
  if (!bannerBusy) nextBanner();
}
function nextBanner() {
  const item = bannerQueue.shift();
  if (!item) {
    bannerBusy = false;
    return;
  }
  bannerBusy = true;
  const { el, title, text, ms, iconSvg, hot } = item;
  el.classList.toggle("rush", !!hot);
  el.replaceChildren();
  if (iconSvg) el.insertAdjacentHTML("afterbegin", iconSvg);
  const b = document.createElement("b");
  b.textContent = title;
  el.append(b, text);
  el.classList.add("show");
  window.setTimeout(() => {
    el.classList.remove("show");
    window.setTimeout(nextBanner, 260);
  }, ms);
}
/** Drop queued announcements (new game). */
export function clearBanners(el: HTMLElement): void {
  bannerQueue.length = 0;
  el.classList.remove("show");
}

/** "+120" rising from a point inside `host` (coordinates relative to host). */
export function floatText(host: HTMLElement, x: number, y: number, text: string, big = false): void {
  const el = document.createElement("span");
  el.className = big ? "float big" : "float";
  el.textContent = text;
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  host.append(el);
  setTimeout(() => el.remove(), 950);
}

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/* ---------- Particles on a canvas over the board ---------- */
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
  burst(x: number, y: number, color: string, count: number, power = 1): void {
    if (reducedMotion() || !this.ctx) return;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const speed = (1.5 + Math.random() * 4) * power;
      this.items.push({
        x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed - 1.5 * power,
        life: 0, max: 35 + Math.random() * 25, size: 3 + Math.random() * 5 * power,
        color: Math.random() < 0.25 ? "#ffffff" : color, spin: (Math.random() - 0.5) * 0.4, rot: Math.random() * 6,
      });
    }
    this.start();
  }

  /** Confetti raining from the top across the full width. */
  confetti(count = 90): void {
    if (reducedMotion() || !this.ctx) return;
    const w = this.canvas.clientWidth;
    const colors = ["#7be0b5", "#6cc6ff", "#b79cff", "#ff9bd0", "#ffd84d", "#ff7f6e"];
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
