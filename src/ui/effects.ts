/** Juice: sounds, pops, toasts, screen shake. Purely cosmetic. */
let audio: AudioContext | null = null;
let muted = false;

export function setMuted(value: boolean): void {
  muted = value;
}

/** Short rising blip; higher `step` = higher pitch (used for chains). */
export function blip(step: number): void {
  if (muted) return;
  try {
    audio ??= new AudioContext();
    const t = audio.currentTime;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = "triangle";
    osc.frequency.value = 330 * Math.pow(1.26, step);
    gain.gain.setValueAtTime(0.1, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    osc.connect(gain).connect(audio.destination);
    osc.start(t);
    osc.stop(t + 0.22);
  } catch {
    /* no audio available */
  }
}

function restartAnimation(el: HTMLElement, cls: string): void {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

export const pop = (el: HTMLElement) => restartAnimation(el, "pop");
export const shake = (el: HTMLElement) => restartAnimation(el, "shake");

let toastTimer = 0;
export function toast(el: HTMLElement, text: string): void {
  el.textContent = text;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.classList.remove("show"), 700);
}

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
