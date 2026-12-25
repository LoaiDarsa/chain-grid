/** The one panel everything outside the board opens in: slides up from the bottom on phones, sits in the middle on big
 *  screens. A real <dialog>, so focus stays inside it, Escape and Android's back gesture close it. */
import { icon } from "./icons";

export interface Btn {
  label: string;
  kind?: "main" | "plain" | "danger";
  onClick: (b: HTMLButtonElement) => void;
}
export interface SheetOptions {
  title: string;
  /** Our own HTML only. Anything typed by a player goes in with textContent. */
  body: string | HTMLElement;
  buttons?: Btn[];
  /** Closing without choosing (the ×, Escape, a tap outside). Left out: the sheet can't be dismissed. */
  onDismiss?: () => void;
}

const dialog = () => document.getElementById("sheet") as HTMLDialogElement;
let dismiss: (() => void) | undefined;
let current = 0;
let shouldBeOpen = false;

/** Opens the sheet, or changes what it shows. Returns its number: `isCurrent(n)` tells late answers whether it is still
 *  the one on screen. */
export function sheet(o: SheetOptions): number {
  const d = dialog();
  dismiss = o.onDismiss;
  d.querySelector("h2")!.textContent = o.title;
  const body = d.querySelector<HTMLElement>(".sbody")!;
  if (typeof o.body === "string") body.innerHTML = o.body;
  else body.replaceChildren(o.body);
  const row = d.querySelector<HTMLElement>(".sbtns")!;
  row.replaceChildren(
    ...(o.buttons ?? []).map((b) => {
      const el = document.createElement("button");
      el.type = "button";
      el.className = `btn ${b.kind ?? "plain"}`;
      el.textContent = b.label;
      el.addEventListener("click", () => b.onClick(el));
      return el;
    }),
  );
  row.hidden = !o.buttons?.length;
  const x = d.querySelector<HTMLButtonElement>(".sclose")!;
  x.hidden = !o.onDismiss;
  x.innerHTML = icon("close", 18);
  shouldBeOpen = true;
  if (!d.open) d.showModal();
  d.querySelector(".sscroll")!.scrollTop = 0;
  (row.querySelector<HTMLElement>(".main") ?? (x.hidden ? row.querySelector<HTMLElement>("button") : x))?.focus({ preventScroll: true });
  return ++current;
}
export const isCurrent = (n: number) => n === current && dialog().open;
export const sheetOpen = () => dialog().open;
export function closeSheet() {
  current++;
  dismiss = undefined;
  shouldBeOpen = false;
  if (dialog().open) dialog().close();
}
function dismissed() {
  const f = dismiss;
  if (!f) return;
  closeSheet();
  f();
}
export function setupSheet() {
  const d = dialog();
  d.addEventListener("cancel", (e) => {
    e.preventDefault();
    dismissed();
  });
  // some browsers close a dialog on a second Escape no matter what: open it again if it must stay
  d.addEventListener("close", () => {
    if (shouldBeOpen) d.showModal();
  });
  d.querySelector(".sclose")!.addEventListener("click", dismissed);
  d.addEventListener("pointerdown", (e) => {
    if (e.target === d) dismissed(); // outside the panel
  });
}

/** A small form inside a sheet: shows what went wrong, and "Saving…" while it works. */
export function wireForm(form: HTMLFormElement, busyText: string, submit: () => Promise<void>) {
  const button = form.querySelector<HTMLButtonElement>("button[type=submit]")!;
  const err = form.querySelector<HTMLElement>(".err")!;
  const label = button.textContent!;
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    err.textContent = "";
    button.disabled = true;
    button.textContent = busyText;
    try {
      await submit();
    } catch (x) {
      err.textContent = (x as Error).message;
    } finally {
      button.disabled = false;
      button.textContent = label;
    }
  });
}
