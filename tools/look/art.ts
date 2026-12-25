/** Writes the app icon and the picture shown when someone shares the link, with the game's own tiles.
 *    npx vite-node tools/look/art.ts && python3 tools/look/art.py */
import { mkdirSync, writeFileSync } from "node:fs";
import { tileLook } from "../../src/ui/tiles";
const t = (v: number) => tileLook("house", v);
const block = (v: number, x: number, y: number, s: number) =>
  `<rect x="${x}" y="${y}" width="${s}" height="${s}" rx="${s * 0.2}" fill="${t(v).lip}"/><rect x="${x}" y="${y}" width="${s}" height="${s * 0.94}" rx="${s * 0.2}" fill="${t(v).color}"/>`;
// the icon: a red 3 in front of the tile it came from (the 3 is Rubik's, as a shape, so it needs no font)
const THREE = "M331 -10Q250 -10 193 9Q136 28 101 58Q65 89 48 123Q31 157 30 188Q30 197 36 203Q42 209 51 209H200Q212 209 219 204Q226 200 232 191Q239 175 253 165Q267 155 286 150Q306 146 331 146Q378 146 403 168Q428 189 428 226Q428 263 404 280Q379 296 334 296H220Q209 296 201 304Q194 311 194 322V384Q194 398 199 407Q205 416 211 420L369 543H95Q84 543 77 550Q69 558 69 569V674Q69 685 77 693Q84 700 95 700H568Q579 700 586 693Q593 685 593 674V579Q593 567 588 558Q583 549 577 545L433 419L439 417Q494 408 538 385Q582 362 608 319Q633 277 633 213Q633 145 594 95Q554 45 486 17Q418 -10 331 -10Z";
const k = 214 / 710;
writeFileSync("public/icon.svg", `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><title>Chain Grid</title><rect width="512" height="512" fill="#ffcf4a"/><g transform="rotate(12 300 250)">${block(4, 196, 96, 264)}</g><g transform="rotate(-6 220 280)">${block(3, 70, 122, 296)}<path fill="#fff" transform="translate(${218 - 331.3 * k} ${262 + 345.0 * k}) scale(${k} ${-k})" d="${THREE}"/></g></svg>\n`);
mkdirSync("/tmp/art", { recursive: true });
const S = 118, G = 13, vs = [1, 0, 2, 1, 2, 3, 1, 0, 4, 3, 2, 1, 6, 5, 4, 2];
const tile = (v: number, i: number) => {
  const x = 24 + (i % 4) * (S + G), y = 24 + Math.floor(i / 4) * (S + G);
  const look = v ? `background:${t(v).color};color:${t(v).ink};box-shadow:inset 0 -8px 0 ${t(v).lip}` : "background:#e8ecf3";
  return `<div style="position:absolute;left:${x}px;top:${y}px;width:${S}px;height:${S}px;border-radius:21px;display:grid;place-items:center;font:700 58px/1 R;${look}">${v || ""}</div>`;
};
writeFileSync("/tmp/art/share.html", `<style>@font-face{font-family:R;font-weight:300 900;src:url(${process.cwd()}/node_modules/@fontsource-variable/rubik/files/rubik-latin-wght-normal.woff2)}body{margin:0;width:1200px;height:630px;background:#f3f5f9;position:relative;overflow:hidden;color:#1b2230;font-family:R}</style>
<div style="position:absolute;left:44px;top:30px;width:${4 * S + 3 * G + 48}px;height:${4 * S + 3 * G + 48}px;border-radius:40px;background:#fff;box-shadow:0 6px 0 #dde3ec">${vs.map(tile).join("")}</div>
<div style="position:absolute;left:664px;top:196px;font:700 92px/1 R;letter-spacing:-.03em">Chain Grid</div><div style="position:absolute;left:668px;top:314px;width:470px;font:500 32px/1.4 R;color:#5d6778">Swipe equal tiles together and set off chains. A new Daily every day.</div>`);
writeFileSync("/tmp/art/icon.html", `<style>body{margin:0}svg{display:block;width:100vw;height:100vh}</style>${(await import("node:fs")).readFileSync("public/icon.svg", "utf8")}`);
