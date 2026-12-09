/** First-visit "How to play": short cards with tiny tile demos and icons. */
import { icon, type IconName } from "./icons";

interface Card {
  title: string;
  text: string;
  /** Tiles to show; 0 = empty cell, -1 = arrow, -2 = rock, or an icon name. */
  demo: Array<number | IconName>;
}

const CARDS: Card[] = [
  {
    title: "Place your tile",
    text: "Tap any empty square to place the tile shown under Now. Next shows the one after it.",
    demo: [1, -1, 0],
  },
  {
    title: "Match three to merge",
    text: "Three or more equal tiles that touch (up, down, left, right) merge into one bigger tile.",
    demo: [1, 1, 1, -1, 2],
  },
  {
    title: "Chain it, combo it",
    text: "A new tile can merge again for a chain. Merge on several moves in a row for a Combo: up to ×3 points.",
    demo: [2, 2, 1, -1, 3, "flame"],
  },
  {
    title: "Watch out for rocks",
    text: "From Level 2 rocks fall, faster every level. A pulsing red square shows where the next one lands. Merge right next to a rock to smash it. Fill the board and it's over.",
    demo: [-2, 1, 1, 1, -1, 2],
  },
  {
    title: "Win tools from goals",
    text: "Beat a goal before its moves run out to win a tool. Hammer smashes one square, Bomb blows up a 3×3 area, Swap trades Now and Next. The board also grows twice, and each time you pick a perk.",
    demo: ["target", -1, "hammer", "bomb", "swap"],
  },
];

export function showTutorial(
  overlay: HTMLElement,
  els: { step: HTMLElement; title: HTMLElement; demo: HTMLElement; text: HTMLElement; next: HTMLButtonElement },
  tileColor: (v: number) => string,
  onDone: () => void,
): void {
  let i = 0;
  const show = () => {
    const card = CARDS[i];
    els.step.textContent = `${i + 1} of ${CARDS.length}`;
    els.title.textContent = card.title;
    els.text.textContent = card.text;
    els.demo.replaceChildren(
      ...card.demo.map((v) => {
        const el = document.createElement("span");
        if (typeof v === "string") {
          el.innerHTML = icon(v, 48);
          return el;
        }
        if (v === -1) {
          el.className = "arrow";
          el.textContent = "→";
        } else if (v === -2) {
          el.className = "tile rock";
        } else {
          el.className = "tile";
          el.textContent = v ? String(v) : "";
          el.style.background = v ? tileColor(v) : "var(--well)";
        }
        return el;
      }),
    );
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
