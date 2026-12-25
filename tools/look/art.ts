/** Writes the app icon and the picture shown when someone shares the link, from the game's own tiles.
 *    npx vite-node tools/look/art.ts && python3 tools/look/art.py */
import { mkdirSync, writeFileSync } from "node:fs";
import { tileInk, tileSvg } from "../../src/ui/tiles";
const inner = (v: number) => tileSvg("house", v).replace(/^<svg[^>]*>|<\/svg>$/g, "");
const at = (v: number, x: number, y: number, s: number) => `<svg x="${x}" y="${y}" width="${s}" height="${s}" viewBox="0 0 100 100">${inner(v)}</svg>`;
// the icon: four tiles meeting, as on a floor
writeFileSync("public/icon.svg", `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><title>Chain Grid</title><rect width="512" height="512" fill="#d3d0c5"/>${at(6, 0, 0, 252)}${at(3, 260, 0, 252)}${at(5, 0, 260, 252)}${at(8, 260, 260, 252)}</svg>\n`);
mkdirSync("/tmp/art", { recursive: true });
const num = (v: number, x: number, y: number, s: number) => `<div style="position:absolute;left:${x}px;top:${y}px;width:${s}px;height:${s}px;display:grid;place-items:center;font:${s * 0.56}px/1 L;padding-top:${s * 0.04}px;color:${tileInk("house", v)}"><svg viewBox="0 0 100 100" style="position:absolute;inset:0">${inner(v)}</svg><span style="position:relative">${v}</span></div>`;
const S = 156, G = 4, vs = [8, 7, 6, 5, 4, 5, 6, 3, 3, 9, 2, 4, 2, 3, 1, 2];
writeFileSync("/tmp/art/share.html", `<style>@font-face{font-family:L;src:url(${process.cwd()}/node_modules/@fontsource/lalezar/files/lalezar-latin-400-normal.woff2)}@font-face{font-family:R;src:url(${process.cwd()}/node_modules/@fontsource-variable/readex-pro/files/readex-pro-latin-wght-normal.woff2)}body{margin:0;width:1200px;height:630px;background:#a9c7bf;position:relative;overflow:hidden;color:#1b2a32}</style>
<div style="position:absolute;left:0;top:0;width:${4 * S + 4 * G}px;height:630px;background:#d3d0c5"></div>${vs.map((v, i) => num(v, (i % 4) * (S + G), Math.floor(i / 4) * (S + G) - 3, S)).join("")}
<div style="position:absolute;left:700px;top:176px;font:118px/.95 L">Chain<br>Grid</div><div style="position:absolute;left:704px;top:424px;width:440px;font:500 29px/1.4 R">Swipe equal tiles together and set off chains. A new Daily every day.</div>`);
writeFileSync("/tmp/art/icon.html", `<style>body{margin:0}svg{display:block;width:100vw;height:100vh}</style>${(await import("node:fs")).readFileSync("public/icon.svg", "utf8")}`);
