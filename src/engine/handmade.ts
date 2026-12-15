/**
 * Hand-designed Journey levels. Each teaches one thing, every tile you
 * place takes part in a merge, and like every level the board is a mirror pattern. The build step solves each one to set its par
 * and checks the design rules, exactly like generated levels.
 *
 * Picture key: "." empty, digit = tile, "#" rock, "@" numbered rock (2 hits), "x" not part of the board.
 * `glow` (optional) marks glowing squares with "*".
 */
import type { PuzzleGoal } from "./puzzle";

export interface HandmadeLevel {
  level: number;
  /** What this level teaches (for us, not shown in the game). */
  lesson: string;
  picture: string[];
  /** Glowing squares ("*") for a glow goal. */
  glow?: string[];
  queue: number[];
  goals: PuzzleGoal[];
}

export const HANDMADE: HandmadeLevel[] = [
  {
    level: 1,
    lesson: "Three 1s make a 2, and the 2 appears where you tapped: between the 1s, right above the other 2. Then finish with a 2.",
    picture: [
      ".....",
      ".....",
      ".1.1.",
      "..2..",
      ".....",
    ],
    queue: [1, 2, 1, 2, 1],
    goals: [{ kind: "make", tile: 3 }],
  },
  {
    level: 2,
    lesson: "Your first chain: the 1 between the 1s makes a 2 under the middle; then one 2 in the middle sets off 2→3→4.",
    picture: [
      ".....",
      "..2..",
      ".3.3.",
      ".1.1.",
      ".....",
    ],
    queue: [1, 2, 1, 1, 2],
    goals: [{ kind: "make", tile: 4 }],
  },
  {
    level: 11,
    lesson: "Rocks break when any merging tile touches them. Two merges, two rocks.",
    picture: [
      "..#..",
      ".1.1.",
      ".....",
      ".2.2.",
      "..#..",
    ],
    queue: [1, 2, 1, 2, 3],
    goals: [{ kind: "rocks" }],
  },
  {
    level: 21,
    lesson: "Merges light the glowing squares their tiles sit on. The 1s light the top of the T, then the 2 drops down its stem.",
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
    queue: [1, 2, 1, 2],
    goals: [{ kind: "glow" }],
  },
];
