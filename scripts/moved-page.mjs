/**
 * Builds the page that stays at the game's old address after it has moved: it takes the player's saves along to the new
 * address (see src/moved.ts).   node scripts/moved-page.mjs   → dist-moved/
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
const { address } = JSON.parse(readFileSync(new URL("../site.config.json", import.meta.url), "utf8"));
const out = new URL("../dist-moved/", import.meta.url);
mkdirSync(out, { recursive: true });
const page = `<!doctype html>
<html lang="en">
<head>
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <title>Chain Grid has moved</title>
  <link rel="canonical" href="${address}">
  <style>body { margin: 0; min-height: 100vh; display: grid; place-content: center; text-align: center; padding: 24px; font: 18px/1.5 system-ui, sans-serif; background: #f3f5f9; color: #1b2230; } a { color: #1f63d6; }</style>
</head>
<body>
  <h1>Chain Grid has moved</h1>
  <p>Your scores and progress come along.</p>
  <p><a id="go" href="${address}">Open the game</a></p>
  <script src="moved.js"></script>
</body>
</html>
`;
const script = `// Everything the game saved here goes along behind the "#": browsers never send that part to a server.
const saves = {};
try {
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k.startsWith("cg-")) saves[k] = localStorage.getItem(k);
  }
} catch {}
const to = ${JSON.stringify(address)} + (Object.keys(saves).length ? "#moved=" + encodeURIComponent(JSON.stringify(saves)) : "");
document.getElementById("go").href = to;
location.replace(to);
`;
const worker = `// The old game's offline copy is no longer needed.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith("cg-")) await caches.delete(k);
  await self.registration.unregister();
})()));
`;
for (const [name, text] of [["index.html", page], ["swipe.html", page], ["404.html", page], ["moved.js", script], ["sw.js", worker]]) writeFileSync(new URL(name, out), text);
console.log("the page for the old address leads to", address);
