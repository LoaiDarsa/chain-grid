/**
 * "How to play": five short cards. Each lesson is shown as a tiny board that
 * looks like the real one, BEFORE and AFTER one tap, so the rule is seen, not read.
 */
import { icon, type IconName } from "./icons";
import { miniBoard, type Picture } from "./miniboard";

interface Card {
  title: string;
  text: string;
  /** The tile you are holding. */
  now?: number;
  before?: Picture;
  after?: Picture;
  tap?: [number, number];
  /** Or: a row of labelled icons. */
  icons?: Array<[IconName, string]>;
}

const CARDS: Card[] = [
  {
    title: "Place your tile",
    text: "Tap any empty square to place the tile you're holding (Now). Next shows the one after it.",
    now: 1,
    before: ["2..", "...", "..3"],
    tap: [1, 1],
    after: ["2..", ".1.", "..3"],
  },
  {
    title: "Match 3 to merge",
    text: "When 3 or more of the same number touch (up, down, left or right), they merge into one bigger tile where you tapped.",
    now: 1,
    before: ["...", "1.1", "..."],
    tap: [1, 1],
    after: ["...", ".2.", "..."],
  },
  {
    title: "Chains and Combos",
    text: "The new tile can merge again: that's a chain. Merge on moves in a row for a Combo; 3 in a row starts Fever, with double points until you miss.",
    now: 1,
    before: [".2.", "1.1", ".2."],
    tap: [1, 1],
    after: ["...", ".3.", "..."],
  },
  {
    title: "Rocks come in waves",
    text: "Calm, Build-up, Rush, Breather, and again a bit harder. Rocks creep in from the edges; a red square shows where the next one lands. Any merge that touches a rock smashes it. Board full = game over.",
    now: 1,
    before: [".#.", "1.1", "..w"],
    tap: [1, 1],
    after: ["...", ".2.", "..w"],
  },
  {
    title: "Charge your tools",
    text: "Smashing rocks charges the Hammer, chains charge the Bomb, merges charge Swap. Fill the Supernova bar to wipe the whole board for big points.",
    icons: [
      ["hammer", "Hammer: smash 1 square"],
      ["bomb", "Bomb: blow up 3×3"],
      ["swap", "Swap 2 neighbours"],
      ["nova", "Supernova: clear all"],
    ],
  },
];

function renderDemo(card: Card): HTMLElement[] {
  if (card.icons) {
    return card.icons.map(([name, label]) => {
      const fig = document.createElement("figure");
      fig.className = "demoicon";
      fig.innerHTML = icon(name, 48);
      const cap = document.createElement("figcaption");
      cap.textContent = label;
      fig.append(cap);
      return fig;
    });
  }
  const parts: HTMLElement[] = [];
  if (card.now) {
    const hold = document.createElement("div");
    hold.className = "hold";
    const tile = document.createElement("span");
    tile.className = "tile";
    tile.textContent = String(card.now);
    tile.style.background = ["", "#7be0b5", "#6cc6ff", "#b79cff"][card.now] ?? "#fff";
    const lab = document.createElement("small");
    lab.textContent = "Now";
    hold.append(lab, tile);
    parts.push(hold);
  }
  if (card.before) parts.push(miniBoard(card.before, card.tap, "Before"));
  const arrow = document.createElement("span");
  arrow.className = "arrow";
  arrow.textContent = "→";
  parts.push(arrow);
  if (card.after) parts.push(miniBoard(card.after, undefined, "After"));
  return parts;
}

export function showTutorial(
  overlay: HTMLElement,
  els: { step: HTMLElement; title: HTMLElement; demo: HTMLElement; text: HTMLElement; next: HTMLButtonElement },
  onDone: () => void,
): void {
  let i = 0;
  const show = () => {
    const card = CARDS[i];
    els.step.textContent = `${i + 1} of ${CARDS.length}`;
    els.title.textContent = card.title;
    els.text.textContent = card.text;
    els.demo.replaceChildren(...renderDemo(card));
    els.next.textContent = i === CARDS.length - 1 ? "Let's play" : "Next";
  };
  els.next.onclick = () => {
    if (i < CARDS.length - 1) {
      i++;
      show();
    } else {
      overlay.hidden = true;
      onDone();
    }
  };
  show();
  overlay.hidden = false;
  els.next.focus();
}
