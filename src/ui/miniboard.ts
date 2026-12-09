/**
 * Tiny 3×3 boards that look exactly like the real one, for the tutorial and
 * the home screen. A picture is a list of rows:
 *   "." empty square, "1"–"9" a tile, "#" a rock, "w" a red "rock lands here" square.
 */
export type Picture = string[];

const TILE_COLORS = ["", "#7be0b5", "#6cc6ff", "#b79cff", "#ff9bd0", "#ff7f6e", "#ffab52", "#ffd84d", "#bfe86b", "#56d6c9"];

/** Build a mini board element. `tap` marks the square to tap with a pulsing ring. */
export function miniBoard(pic: Picture, tap?: [row: number, col: number], label?: string): HTMLElement {
  const board = document.createElement("div");
  board.className = "mini";
  board.style.setProperty("--n", String(pic[0].length));
  if (label) board.setAttribute("aria-label", label);
  pic.forEach((row, r) =>
    [...row].forEach((ch, c) => {
      const cell = document.createElement("span");
      cell.className = "mcell";
      if (ch === "#") cell.classList.add("rock");
      else if (ch === "w") {
        cell.classList.add("warn");
        cell.textContent = "2";
      } else if (ch !== ".") {
        cell.classList.add("on");
        cell.textContent = ch;
        cell.style.background = TILE_COLORS[Number(ch)] ?? "#fff";
      }
      if (tap && tap[0] === r && tap[1] === c) cell.classList.add("tap");
      board.append(cell);
    }),
  );
  return board;
}

/** Update an existing mini board in place (used by the animated home-screen demo). */
export function paintMini(board: HTMLElement, pic: Picture, popAt?: [number, number]): void {
  const cells = [...board.children] as HTMLElement[];
  const n = pic[0].length;
  pic.forEach((row, r) =>
    [...row].forEach((ch, c) => {
      const cell = cells[r * n + c];
      cell.className = "mcell";
      cell.textContent = "";
      cell.style.background = "";
      if (ch === "#") cell.classList.add("rock");
      else if (ch !== ".") {
        cell.classList.add("on");
        cell.textContent = ch;
        cell.style.background = TILE_COLORS[Number(ch)] ?? "#fff";
      }
      if (popAt && popAt[0] === r && popAt[1] === c) {
        void cell.offsetWidth;
        cell.classList.add("pop");
      }
    }),
  );
}
