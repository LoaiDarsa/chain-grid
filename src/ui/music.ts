/**
 * Adaptive background music, synthesized live with Web Audio (no files).
 * A four-chord loop in A minor; the mood sets tempo and which layers play:
 *   calm, breather: soft bass + slow arpeggio
 *   build: + a hand drum playing maqsum (dum tek, tek dum, tek), a little faster
 *   rush:  the full drum with fills, 16th-note arpeggio, fastest, + lead melody
 * Changes take effect on the next beat, so it never stutters.
 */
export type Mood = "off" | "calm" | "build" | "rush" | "breather";

const TEMPO: Record<Exclude<Mood, "off">, number> = { calm: 90, breather: 88, build: 108, rush: 138 };
/** Maqsum over 16 steps: D = the deep stroke, T = the rim, t = a light fill (rush only). */
const MAQSUM = "D.T...T.D...T.tt";
// Am, F, C, G as (bass root, chord tones) in Hz.
const CHORDS: Array<[number, number[]]> = [
  [110, [220, 261.63, 329.63]],
  [87.31, [174.61, 220, 261.63]],
  [130.81, [261.63, 329.63, 392]],
  [98, [196, 246.94, 293.66]],
];
const LEAD = [659.25, 587.33, 523.25, 587.33, 659.25, 783.99, 659.25, 523.25];

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;
let mood: Mood = "off";
let enabled = true;
let timer = 0;
let step = 0; // 16th notes
let nextTime = 0;

function ensure(): boolean {
  if (ctx) return true;
  try {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = 0.32;
    master.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 0.2, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1; // sound only: the drum's rim
    return true;
  } catch {
    return false;
  }
}

function note(freq: number, at: number, dur: number, vol: number, type: OscillatorType) {
  const osc = ctx!.createOscillator();
  const g = ctx!.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.connect(g).connect(master!);
  osc.start(at);
  osc.stop(at + dur + 0.05);
}

/** The deep stroke. */
function doum(at: number) {
  const osc = ctx!.createOscillator();
  const g = ctx!.createGain();
  osc.frequency.setValueAtTime(130, at);
  osc.frequency.exponentialRampToValueAtTime(45, at + 0.14);
  g.gain.setValueAtTime(0.5, at);
  g.gain.exponentialRampToValueAtTime(0.001, at + 0.18);
  osc.connect(g).connect(master!);
  osc.start(at);
  osc.stop(at + 0.2);
}

/** The rim stroke of the hand drum. */
function tek(at: number, vol: number) {
  const src = ctx!.createBufferSource();
  src.buffer = noise;
  const bp = ctx!.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = 3400;
  bp.Q.value = 1.4;
  const g = ctx!.createGain();
  g.gain.setValueAtTime(vol, at);
  g.gain.exponentialRampToValueAtTime(0.001, at + 0.07);
  src.connect(bp).connect(g).connect(master!);
  src.start(at);
  src.stop(at + 0.08);
}

/** Schedule one 16th-note step. */
function play(at: number, s: number) {
  if (mood === "off") return;
  const sixteenth = 60 / TEMPO[mood] / 4;
  const bar = Math.floor(s / 16) % CHORDS.length;
  const [root, tones] = CHORDS[bar];
  const inBar = s % 16;
  const busy = mood === "rush";
  // Bass: on beats (8ths when busy).
  if (inBar % (busy ? 2 : 4) === 0) note(root, at, sixteenth * (busy ? 1.8 : 3.6), 0.22, "triangle");
  // Arpeggio: 8ths normally, 16ths when busy.
  if (busy || inBar % 2 === 0) {
    const t = tones[(busy ? s : s / 2) % tones.length | 0] * (busy && inBar % 4 === 2 ? 2 : 1);
    note(t, at, sixteenth * 1.6, 0.07, "sine");
  }
  if (mood === "build" || busy) {
    const stroke = MAQSUM[inBar];
    if (stroke === "D") doum(at);
    else if (stroke === "T") tek(at, 0.22);
    else if (stroke === "t" && busy) tek(at, 0.1);
  }
  if (busy && inBar % 2 === 0) note(LEAD[(s / 2) % LEAD.length | 0], at, sixteenth * 1.8, 0.07, "triangle");
}

function tick() {
  if (!ctx) return;
  while (nextTime < ctx.currentTime + 0.12) {
    play(nextTime, step);
    nextTime += 60 / TEMPO[mood === "off" ? "calm" : mood] / 4;
    step++;
  }
}

/** Set the music's mood (call freely; only changes on a real change). Needs a user gesture first. */
export function setMood(next: Mood): void {
  if (!enabled) next = "off";
  if (next === mood) return;
  mood = next;
  if (mood === "off") {
    clearInterval(timer);
    timer = 0;
    return;
  }
  if (!ensure()) return;
  void ctx!.resume();
  if (!timer) {
    nextTime = ctx!.currentTime + 0.05;
    timer = window.setInterval(tick, 25);
  }
}

export function setMusicEnabled(on: boolean, current: Mood): void {
  enabled = on;
  setMood(on ? current : "off");
}
