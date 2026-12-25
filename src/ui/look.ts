/** The game's looks (Dec 26: three to compare; one stays once Loai has picked). Same layout, other colours and depth.
 *  Chosen by a link (?look=night) or in Settings, and remembered. */
import { read, write } from "../store";

export const LOOKS = [["clean", "Clean"], ["night", "Night"], ["bright", "Bright"]] as const;
export type Look = (typeof LOOKS)[number][0];
const isLook = (x: unknown): x is Look => LOOKS.some(([id]) => id === x);
export function startLook(): Look {
  const asked = new URLSearchParams(location.search).get("look");
  if (isLook(asked)) return asked;
  const kept = read<string>("cg-look");
  return isLook(kept) ? kept : "clean";
}
export function setLook(look: Look) {
  document.body.dataset.look = look;
  write("cg-look", look);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", getComputedStyle(document.body).getPropertyValue("--bar").trim());
}
export const currentLook = () => document.body.dataset.look as Look;
