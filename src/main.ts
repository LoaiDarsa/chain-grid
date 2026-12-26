/** Chain Grid starts here: fonts, buttons, saved progress, and what to do after coming back from Google. */
import "./moved"; // first: it brings saves along from the old address, and everything after it reads them
import "@fontsource-variable/rubik/index.css";
import "./styles.css";
import { finishGoogle, onlineReady, syncNow } from "./online";
import { closeOldDays, settings } from "./store";
import { playFree, playTrial, setupInput, whenFirstRock, whenOver } from "./game";
import { showHome } from "./home";
import { askName, ended, goHome, howTo, newSets, openAccount, openBoards, openDaily, openSettings, openTileSets, pause, rocksIntro } from "./panels";
import { icon, type IconName } from "./ui/icons";
import { closeSheet, setupSheet, sheetOpen } from "./ui/sheet";
import { setLook, startLook } from "./ui/look";

const on = (id: string, f: () => void) => document.getElementById(id)!.addEventListener("click", f);
const inGame = () => !document.getElementById("game")!.hidden;
/** Opening a game adds a step to the browser's history, so the phone's back button leads home instead of leaving. */
const enter = () => {
  if (inGame() && !history.state?.game) history.pushState({ game: true }, "");
};

setLook(startLook());
document.querySelectorAll<HTMLElement>("[data-icon]").forEach((e) => (e.innerHTML = icon(e.dataset.icon as IconName)));
document.body.classList.toggle("less", settings.still);
setupSheet();
setupInput();
whenOver(ended);
whenFirstRock(rocksIntro);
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
if (new URLSearchParams(location.search).get("try") === "gifts") {
  history.replaceState(null, "", location.pathname);
  playTrial();
}
void (async () => {
  if (!onlineReady) return;
  const back = await finishGoogle().catch(() => "failed" as const);
  if (back === "need-name") return askName(openAccount);
  if (back !== "none") return openAccount();
  if ((await syncNow()) && !inGame() && !sheetOpen()) showHome();
})();
if ("serviceWorker" in navigator && import.meta.env.PROD) void navigator.serviceWorker.register("./sw.js").catch(() => undefined);
