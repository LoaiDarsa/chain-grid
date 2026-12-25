/** The home screen: your biggest tile, Play, the Daily, and the way to everything else. */
import { playedDays } from "./engine/progress";
import { dailyNumber, dayStreak } from "./engine/swipe-daily";
import { account, onlineReady } from "./online";
import { dayRecord, progress } from "./store";
import { icon, stars } from "./ui/icons";
import { fmt, leave, paint, savedFree, setPhase } from "./game";
import { setMood } from "./ui/music";

const $ = (id: string) => document.getElementById(id)!;

export function untilTomorrow(): string {
  const now = new Date();
  const mins = Math.max(1, Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime()) / 60000));
  const h = Math.floor(mins / 60);
  return h ? `${h} h ${mins % 60} min` : `${mins} min`;
}
export const streakNow = () => dayStreak(playedDays(progress), dailyNumber(new Date()));

/** Your biggest tile, with the two before it behind. */
function drawTrio() {
  const top = Math.max(3, progress.best.top);
  $("trio").replaceChildren(
    ...[top - 2, top - 1, top].map((v) => {
      const el = document.createElement("span");
      el.className = "tile still";
      paint(el, v);
      return el;
    }),
  );
}

export function showHome() {
  leave();
  setPhase("calm");
  setMood("off");
  $("game").hidden = true;
  $("home").hidden = false;
  drawTrio();
  const { best } = progress;
  $("lead").textContent = best.score
    ? `Best ${fmt(best.score)}`
    : "Swipe. Merge. Set off chains.";
  $("playBtn").textContent = savedFree() ? "Continue" : "Play";

  const n = dailyNumber(new Date());
  const rec = dayRecord(n);
  const streak = streakNow();
  $("dailyTitle").textContent = `Daily ${n}`;
  $("dailySub").textContent = rec?.done ? `${fmt(rec.score)} points. Next in ${untilTomorrow()}` : rec ? "Pick up where you left off" : streak > 1 ? `${streak} days in a row. Keep it going` : "One try, same tiles for everyone";
  $("dailyEnd").innerHTML = rec?.done ? stars(rec.stars, 20) : rec ? "Continue" : icon("next", 24);
  $("dailyBtn").classList.toggle("done", !!rec?.done);

  const a = account();
  $("accountNote").textContent = a ? a.name : "Sign in";
  for (const id of ["boardsBtn", "accountBtn"]) $(id).hidden = !onlineReady;
}
