/** Everything the game remembers on this device (localStorage): progress, the free game in play, settings. */
import type { Dir, Gift } from "./engine/swipe";
import { cleanProgress, emptyProgress, openSets, type DayRecord, type Progress } from "./engine/progress";
import { dailyNumber, DAILY_VERSION } from "./engine/swipe-daily";
import { decodeSwipes, encodeSwipes } from "./engine/verify";

export function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
export function write(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private mode or full storage: kept for this visit only */
  }
}

// ---- progress ----
const PROGRESS = "cg-progress";
/** Saves from before Dec 25 lived under other names. */
function fromOldSaves(): Progress {
  const p = emptyProgress();
  const best = read<Progress["best"]>("cg-swipe-best");
  if (best) p.best = best;
  type Old = { dirs?: Dir[]; done?: boolean; score?: number; stars?: number; top?: number; bestChain?: number };
  for (const [k, d] of Object.entries(read<Record<string, Old>>("cg-swipe-daily") ?? {}))
    if (d.done) p.days[k] = { done: true, score: d.score ?? 0, stars: d.stars ?? 0, top: d.top ?? 0, chain: d.bestChain ?? 1, v: 1 };
  return cleanProgress(p);
}
export let progress: Progress = (() => {
  const saved = read<unknown>(PROGRESS);
  return saved ? cleanProgress(saved) : fromOldSaves();
})();
const listeners = new Set<() => void>();
export const onProgress = (f: () => void) => void listeners.add(f);
/** `quiet` while a game is going on: kept on this device now, sent online when the game ends or is left. */
export function saveProgress(quiet = false) {
  write(PROGRESS, progress);
  if (!quiet) listeners.forEach((f) => f());
}
export function replaceProgress(p: Progress) {
  progress = cleanProgress(p);
  if (!openSets(progress).includes(progress.set)) progress.set = "house";
  write(PROGRESS, progress);
}

/** Today's (or another day's) Daily record; one played under older rules doesn't count as today's. */
export function dayRecord(n: number): DayRecord | null {
  const d = progress.days[String(n)];
  return d && d.v === DAILY_VERSION ? d : null;
}
export const dayDirs = (d: DayRecord | null) => (d?.s ? ((decodeSwipes(d.s) ?? []) as Dir[]) : []);
export function putDay(n: number, dirs: readonly Dir[], r: Omit<DayRecord, "s" | "v">) {
  progress.days[String(n)] = { ...r, s: encodeSwipes(dirs), v: DAILY_VERSION };
  saveProgress(!r.done);
}
/** A Daily left unfinished counts with the score it had once its day is over. */
export function closeOldDays() {
  const today = dailyNumber(new Date());
  let changed = false;
  for (const [k, d] of Object.entries(progress.days))
    if (!d.done && Number(k) < today) {
      if (d.s) d.done = true;
      else delete progress.days[k];
      changed = true;
    }
  if (changed) saveProgress();
}

// ---- the free game in play ----
export interface FreeRun {
  seed: number;
  /** What happened, in order: swipes, "x" for a tile that dropped on the beat, and gifts that were used. */
  dirs: (Dir | "x" | Gift)[];
  /** The rules it was started under (FREE_RULES_VERSION). */
  v: number;
  /** Seconds played. */
  t: number;
  /** The best score before this game began. */
  b: number;
}
export const loadFree = (): FreeRun | null => {
  const r = read<Partial<FreeRun>>("cg-swipe-free");
  return r && r.seed && Array.isArray(r.dirs) && r.v ? { seed: r.seed, dirs: r.dirs, v: r.v, t: r.t ?? 0, b: r.b ?? 0 } : null;
};
export const saveFree = (r: FreeRun | null) => write("cg-swipe-free", r);

// ---- settings ----
export interface Settings {
  sound: boolean;
  music: boolean;
  buzz: boolean;
  /** Less motion: no shaking, no flying chips. */
  still: boolean;
}
export const settings: Settings = (() => {
  const off = read<{ on: boolean }>("cg-swipe-muted")?.on === true; // the old single sound switch
  return { sound: !off, music: !off, buzz: true, still: false, ...read<Partial<Settings>>("cg-settings") };
})();
export const saveSettings = () => write("cg-settings", settings);

/** How often a short hint has been shown, so each one stops once it has been read a few times. */
const seen = read<Record<string, number>>("cg-seen") ?? {};
export const seenCount = (k: string) => seen[k] ?? 0;
export function markSeen(k: string) {
  seen[k] = seenCount(k) + 1;
  write("cg-seen", seen);
}

/** Signing out: this device starts fresh (the account keeps everything). */
export function clearDevice() {
  replaceProgress(emptyProgress());
  for (const k of ["cg-swipe-free", "cg-swipe-best", "cg-swipe-daily", "cg-pending", "cg-sent", "cg-sent-days", "cg-synced", "cg-nick", "cg-account", "cg-sets"]) write(k, null);
}
