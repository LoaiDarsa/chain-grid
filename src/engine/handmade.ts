/**
 * Hand-designed Journey levels. Each teaches one thing, every tile you
 * place takes part in a merge, and like every level the board is a mirror pattern. The build step solves each one to set its par
 * and checks the design rules, exactly like generated levels.
 *
 * Picture key: "." empty, digit = tile, "#" rock, "@" numbered rock (2 hits), "x" not part of the board.
 * `glow` (optional) marks glowing squares with "*".
 */
import type { GuideStep, PuzzleGoal } from "./puzzle";

export interface HandmadeLevel {
  level: number;
  /** What this level teaches (for us, not shown in the game). */
  lesson: string;
  picture: string[];
  /** Glowing squares ("*") for a glow goal. */
  glow?: string[];
  /** Guided steps: where the hand points for each move, and one short line. */
  guide?: GuideStep[];
  queue: number[];
  goals: PuzzleGoal[];
}

export const HANDMADE: HandmadeLevel[] = [
  {
    level: 1,
    lesson: "Your first merge: three 1s make a 2, right where you tap. Then three 2s make a 3.",
    picture: [
      ".....",
      ".....",
      ".1.1.",
      "..2..",
      ".....",
    ],
    queue: [1, 2, 1, 2, 1, 2],
    goals: [{ kind: "make", tile: 3 }],
    guide: [
      { at: 12, text: "Tap here: three 1s merge into a 2!" },
      { at: 7, text: "Now three 2s in a line make a 3." },
    ],
  },
  {
    level: 2,
    lesson: "Your first chain: a merge that lands next to two equal numbers merges again.",
    picture: [
      ".....",
      "..2..",
      ".3.3.",
      ".1.1.",
      ".....",
    ],
    queue: [1, 2, 1, 2, 1, 2],
    goals: [{ kind: "make", tile: 4 }],
    guide: [
      { at: 17, text: "Three 1s make a 2, right where you tap." },
      { at: 12, text: "A 2 in the middle sets off a chain: 2s make a 3, then 3s make a 4!" },
    ],
  },
  {
    level: 21,
    lesson: "A merge next to a rock smashes it.",
    picture: [
      "..#..",
      ".1.1.",
      ".....",
      ".2.2.",
      "..#..",
    ],
    queue: [1, 2, 1, 2, 1, 2],
    goals: [{ kind: "rocks" }],
    guide: [
      { at: 7, text: "Merge right next to a rock to smash it." },
      { at: 17, text: "One more merge, one more rock." },
    ],
  },
  {
    level: 31,
    lesson: "A merge lights the glowing squares its tiles sit on.",
    picture: [
      ".....",
      ".1.1.",
      ".....",
      "..2..",
      ".....",
    ],
    glow: [
      ".....",
      ".***.",
      "..*..",
      "..*..",
      ".....",
    ],
    queue: [1, 2, 1, 2, 1, 2],
    goals: [{ kind: "glow" }],
    guide: [
      { at: 7, text: "A merge lights the glowing squares under its tiles." },
      { at: 12, text: "Light the rest of the picture!" },
    ],
  },
];
