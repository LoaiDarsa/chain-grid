/** The home screen. Its picture is your own floor: every number you have ever made is a laid tile, the rest is bare. */
import { openSets, playedDays, TILE_SETS } from "./engine/progress";
import { dailyNumber, dayStreak } from "./engine/swipe-daily";
import { account, onlineReady } from "./online";
import { dayRecord, progress } from "./store";
import { stars } from "./ui/icons";
import { fmt, leave, paint, savedFree, setWall } from "./game";
import { setMood } from "./ui/music";

const $ = (id: string) => document.getElementById(id)!;
const COLS = 6;

export function untilTomorrow(): string {
  const now = new Date();
  const mins = Math.max(1, Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime()) / 60000));
  const h = Math.floor(mins / 60);
  return h ? `${h} h ${mins % 60} min` : `${mins} min`;
}
export const streakNow = () => dayStreak(playedDays(progress), dailyNumber(new Date()));

function drawFloor() {
  const top = Math.max(3, progress.best.top); // everyone has seen 1, 2 and 3
  const first = Math.max(0, Math.ceil(top / COLS) - 2) * COLS; // your newest tiles are always in view
  const floor = $("floor");
  floor.replaceChildren(
    ...Array.from({ length: COLS * 8 }, (_, i) => {
      const v = first + i + 1;
      const el = document.createElement("span");
      if (v <= top) {
        el.className = "tile still";
        paint(el, v);
      } else {
        el.className = "bare";
        el.textContent = String(v);
      }
      return el;
    }),
  );
  floor.setAttribute("aria-label", `Your floor: tiles 1 to ${top} are laid.`);
}

export function showHome() {
  leave();
  setWall("calm");
  setMood("off");
  $("game").hidden = true;
  $("home").hidden = false;
  drawFloor();
  const { best } = progress;
  $("lead").textContent = best.score
    ? `Best score ${fmt(best.score)}. Biggest tile ${best.top}.`
    : "Swipe equal tiles together. Every new number adds a tile to your floor.";
  $("playBtn").textContent = savedFree() ? "Continue" : "Play";

  const n = dailyNumber(new Date());
  const rec = dayRecord(n);
  const streak = streakNow();
  const row = streak > 1 ? ` ${streak} days in a row.` : "";
  $("dailyTitle").textContent = `Daily ${n}`;
  $("dailySub").textContent = rec?.done ? `${fmt(rec.score)} points.${row} Next one in ${untilTomorrow()}.` : rec ? "Pick up where you left off." : `One try, same tiles for everyone.${row}`;
  $("dailyEnd").innerHTML = rec?.done ? stars(rec.stars, 20) : rec ? "Continue" : "Play";
  $("dailyBtn").classList.toggle("done", !!rec?.done);

  $("setsNote").textContent = `${openSets(progress).length} of ${TILE_SETS.length}`;
  const a = account();
  $("accountNote").textContent = a ? a.name : "Save your progress";
  for (const id of ["boardsBtn", "accountBtn"]) $(id).parentElement!.hidden = !onlineReady;
}
