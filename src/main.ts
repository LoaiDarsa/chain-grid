/** Chain Grid starts here: fonts, buttons, saved progress, and what to do after coming back from Google. */
import "@fontsource/lalezar/latin-400.css";
import "@fontsource/lalezar/arabic-400.css";
import "@fontsource-variable/readex-pro/index.css";
import "./styles.css";
import { finishGoogle, onlineReady, syncNow } from "./online";
import { closeOldDays, settings } from "./store";
import { playFree, setupInput, whenOver } from "./game";
import { showHome } from "./home";
import { askName, ended, goHome, howTo, newSets, openAccount, openBoards, openDaily, openSettings, openTileSets, pause } from "./panels";
import { closeSheet, setupSheet, sheetOpen } from "./ui/sheet";

const on = (id: string, f: () => void) => document.getElementById(id)!.addEventListener("click", f);
const inGame = () => !document.getElementById("game")!.hidden;
/** Opening a game adds a step to the browser's history, so the phone's back button leads home instead of leaving. */
const enter = () => {
  if (inGame() && !history.state?.game) history.pushState({ game: true }, "");
};

document.body.classList.toggle("less", settings.still);
setupSheet();
setupInput();
whenOver(ended);
on("playBtn", () => playFree());
on("dailyBtn", openDaily);
on("boardsBtn", () => openBoards());
on("setsBtn", openTileSets);
on("accountBtn", openAccount);
on("howBtn", howTo);
on("settingsBtn", openSettings);
on("pauseBtn", pause);
new MutationObserver(enter).observe(document.getElementById("game")!, { attributes: true, attributeFilter: ["hidden"] });
addEventListener("popstate", () => {
  if (!inGame()) return;
  closeSheet();
  goHome();
});
addEventListener("keydown", (e) => {
  if (e.key === "Escape" && inGame() && !sheetOpen()) pause();
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) return;
  closeOldDays();
  if (!inGame() && !sheetOpen()) showHome(); // the date may have changed
  void syncNow();
});

if (history.state?.game) history.replaceState(null, "");
closeOldDays();
newSets(); // what is open already is not news
showHome();
void (async () => {
  if (!onlineReady) return;
  const back = await finishGoogle().catch(() => "failed" as const);
  if (back === "need-name") return askName(openAccount);
  if (back !== "none") return openAccount();
  if ((await syncNow()) && !inGame() && !sheetOpen()) showHome();
})();
if ("serviceWorker" in navigator && import.meta.env.PROD) void navigator.serviceWorker.register("./sw.js").catch(() => undefined);
