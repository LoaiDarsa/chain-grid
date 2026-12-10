/**
 * The on-screen board, shared by Endless and the Daily puzzle: builds the
 * squares, paints tiles / rocks / warnings, and plays merge animations.
 */
import { ROCK, sizeOf, type Board, type MergeStep } from "../engine/board";
import { blip, crack, floatText, Particles, pop, shake, sleep, toast, vibrate } from "./effects";

export const TILE_COLORS = ["", "#7be0b5", "#6cc6ff", "#b79cff", "#ff9bd0", "#ff7f6e", "#ffab52", "#ffd84d", "#bfe86b", "#56d6c9", "#ffffff"];
export const tileColor = (v: number) => TILE_COLORS[Math.min(Math.max(v, 0), TILE_COLORS.length - 1)];
export const ROCK_COLOR = "#8d8499";

export function paintTile(el: HTMLElement, v: number) {
  el.textContent = v > 0 ? String(v) : "";
  el.style.background = v > 0 ? tileColor(v) : "";
}

export interface PaintOptions {
  /** Squares where rocks will land, and in how many moves. */
  targets?: number[];
  rockIn?: number | null;
  /** A square to highlight as a hint. */
  hint?: number | null;
  /** Swap: the picked tile and the squares it can trade with. */
  picked?: number | null;
  mates?: number[];
}

export class BoardView {
  cells: HTMLButtonElement[] = [];

  constructor(
    readonly el: HTMLElement,
    /** The console: floating text and shakes happen here. */
    readonly host: HTMLElement,
    readonly fx: Particles,
    readonly toastEl: HTMLElement,
  ) {}

  build(n: number) {
    this.el.style.setProperty("--n", String(n));
    this.el.innerHTML = Array.from({ length: n * n }, (_, i) => `<button class="cell" data-i="${i}"></button>`).join("");
    this.cells = [...this.el.children] as HTMLButtonElement[];
  }

  paint(board: Board, o: PaintOptions = {}) {
    if (this.cells.length !== board.length) this.build(sizeOf(board));
    const n = sizeOf(board);
    board.forEach((v, i) => {
      const c = this.cells[i];
      const rock = v === ROCK;
      paintTile(c, v);
      c.classList.toggle("on", v !== 0);
      c.classList.toggle("rock", rock);
      const warn = v === 0 && !!o.targets?.includes(i);
      c.classList.toggle("warn", warn);
      if (warn && o.rockIn != null) c.dataset.n = String(o.rockIn);
      else delete c.dataset.n;
      c.classList.toggle("hint", o.hint === i);
      c.classList.toggle("picked", o.picked === i);
      c.classList.toggle("mate", !!o.mates?.includes(i));
      const what = rock ? "rock" : v ? `tile ${v}` : warn ? `empty, a rock lands here in ${o.rockIn}` : "empty";
      c.setAttribute("aria-label", `Row ${Math.floor(i / n) + 1}, column ${(i % n) + 1}, ${what}`);
    });
  }

  /** Centre of a square relative to the console (for floating text). */
  center(i: number) {
    const c = this.cells[i].getBoundingClientRect();
    const h = this.host.getBoundingClientRect();
    return { x: c.left - h.left + c.width / 2, y: c.top - h.top + c.height / 2 };
  }

  /** Centre of a square in the particle canvas (which overhangs the board by 40px). */
  fxAt(i: number) {
    const c = this.cells[i].getBoundingClientRect();
    const w = this.el.parentElement!.getBoundingClientRect();
    return { x: c.left - w.left + c.width / 2 + 40, y: c.top - w.top + c.height / 2 + 40 };
  }

  /**
   * Play merge steps one by one on `shown` (mutated in place).
   * `onStep` runs after each step lands, e.g. to update the score.
   */
  async playSteps(shown: Board, steps: MergeStep[], o: { multiplier?: number; streak?: number; onStep?: (step: MergeStep) => void } = {}) {
    const mult = o.multiplier ?? 1;
    for (const step of steps) {
      await sleep(80);
      step.group.forEach((i) => this.cells[i].classList.add("hit"));
      await sleep(110);
      step.group.forEach((i) => {
        this.cells[i].classList.remove("hit");
        shown[i] = 0;
      });
      step.smashed.forEach((i) => (shown[i] = 0));
      shown[step.at] = step.to;
      o.onStep?.(step);
      this.paint(shown);
      pop(this.cells[step.at]);
      blip(step.chain + Math.min(o.streak ?? 0, 5));
      vibrate(step.chain > 1 ? [20, 30, 30] : 15);
      const p = this.fxAt(step.at);
      this.fx.burst(p.x, p.y, tileColor(step.to), 12 + step.chain * 10, 1 + 0.35 * (step.chain - 1));
      const isLast = step === steps[steps.length - 1];
      const pts = Math.round(step.points * mult);
      const fp = this.center(step.at);
      floatText(this.host, fp.x, fp.y, `+${pts}${isLast && mult > 1 ? ` ×${mult}` : ""}`, step.chain > 1 || mult > 1);
      if (step.chain > 1) {
        toast(this.toastEl, `Chain ×${step.chain}!`);
        shake(this.host);
        await sleep(120); // a tiny hit-stop so big moments land
      }
      for (const r of step.smashed) {
        const rp = this.fxAt(r);
        this.fx.burst(rp.x, rp.y, ROCK_COLOR, 22, 1.3);
        const rf = this.center(r);
        floatText(this.host, rf.x, rf.y, "Smash!", true);
      }
      if (step.smashed.length) {
        crack();
        vibrate([10, 20, 40]);
      }
    }
  }

  /** Pop in the new squares after the board grows. */
  growIn(n: number, kept: Set<number>) {
    this.cells.forEach((c, i) => {
      if (kept.has(i)) return;
      c.style.animationDelay = `${(i % n) * 30 + Math.floor(i / n) * 20}ms`;
      c.classList.add("fresh");
      setTimeout(() => {
        c.classList.remove("fresh");
        c.style.animationDelay = "";
      }, 900);
    });
  }

  /** Every non-empty square bursts, rippling out from the middle. Resolves when done. */
  async wipe(board: Board) {
    const n = sizeOf(board);
    const mid = (n - 1) / 2;
    let longest = 0;
    board.forEach((v, i) => {
      if (v === 0) return;
      const d = Math.hypot((i % n) - mid, Math.floor(i / n) - mid);
      const delay = d * 70;
      longest = Math.max(longest, delay);
      const c = this.cells[i];
      c.style.animationDelay = `${delay}ms`;
      c.classList.add("vanish");
      setTimeout(() => {
        const p = this.fxAt(i);
        this.fx.burst(p.x, p.y, v === ROCK ? ROCK_COLOR : tileColor(v), 14, 1.5);
      }, delay + 150);
    });
    await sleep(longest + 520);
    for (const c of this.cells) {
      c.classList.remove("vanish");
      c.style.animationDelay = "";
    }
  }
}
