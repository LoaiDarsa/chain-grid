/**
 * Hand-designed Journey levels. Each teaches one thing, and every tile you
 * place takes part in a merge. The build step solves each one to set its par
 * and checks the design rules, exactly like generated levels.
 *
 * Picture key: "." empty, digit = tile, "#" rock, "x" not part of the board.
 */
import type { PuzzleGoal } from "./puzzle";

export interface HandmadeLevel {
  level: number;
  /** What this level teaches (for us, not shown in the game). */
  lesson: string;
  picture: string[];
  queue: number[];
  goals: PuzzleGoal[];
}

export const HANDMADE: HandmadeLevel[] = [
  {
    level: 1,
    lesson: "Three 1s make a 2, and the 2 appears where you tapped. Put it next to the other 2, then finish with a 2.",
    picture: [
      ".....",
      ".11..",
      "...2.",
      ".....",
      ".....",
    ],
    queue: [1, 2, 2, 1, 1],
    goals: [{ kind: "make", tile: 3 }],
  },
  {
    level: 2,
    lesson: "Your first chain: place the 1 so its 2 lands beside the other 2; then one 2 sets off 2→3→4.",
    picture: [
      ".....",
      ".3.1.",
      ".3..1",
      "...2.",
      ".....",
    ],
    queue: [1, 2, 1, 2, 3],
    goals: [{ kind: "make", tile: 4 }],
  },
  {
    level: 11,
    lesson: "Rocks break when a merge lands right next to them. Two symmetric merges, two rocks.",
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
    lesson: "Build the pair first, then set off a chain: the 1s become a 2 that lands next to two 2s.",
    picture: [
      ".1...",
      "1.2..",
      "...1.",
      "...1.",
      ".....",
    ],
    queue: [1, 1, 2, 1, 2],
    goals: [{ kind: "chain", length: 2 }],
  },
];
