/** First-visit "How to play": short cards with tiny tile demos. */
interface Card {
  title: string;
  text: string;
  /** Tiles to show; 0 = empty cell, -1 = arrow, -2 = rock. */
  demo: number[];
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
    title: "Chain it, streak it",
    text: "A new tile can merge again for a chain. Merge on moves in a row to build a streak worth up to ×3 points.",
    demo: [2, 2, 1, -1, 3],
  },
  {
    title: "Watch out for rocks",
    text: "From Level 2 rocks fall, faster every level. The pulsing square shows where the next one lands. Merge right next to a rock to smash it. Fill the board and it's game over.",
    demo: [-2, 1, 1, 1, -1, 2],
  },
  {
    title: "Goals, tools and a growing board",
    text: "Goals pop up as you play. Beat one before its moves run out to win a Hammer (smash any rock or tile) or a Swap (trade Now and Next). The board grows bigger twice, and each time you pick a perk.",
    demo: [3, 3, 3, -1, 4],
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
