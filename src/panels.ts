/** Everything that opens in the sheet: results, the Daily, leaderboards, tile sets, account, settings, how to play. */
import { dailyNumber, dateOfDaily, shareDaily, STAR_LINES, weekStart } from "./engine/swipe-daily";
import { openSets, setProgress, TILE_SETS, type TileSet } from "./engine/progress";
import { MIN_PASSWORD } from "./engine/accounts";
import {
  account, changePassword, continueWithGoogle, createAccount, deleteAccount, googleReady, lastSync, leaderboard, onlineReady, setName, signedIn, signIn, signOut,
  syncNow, type Board, type Row,
} from "./online";
import { dayRecord, progress, read, saveProgress, saveSettings, settings, write } from "./store";
import { chip, currentMode, fmt, hold, isOver, playDaily, playFree, playing, repaint, resume, type Ending } from "./game";
import { showHome, streakNow, untilTomorrow } from "./home";
import { chime } from "./ui/effects";
import { setMood } from "./ui/music";
import { icon, stars } from "./ui/icons";
import { currentLook, LOOKS, setLook } from "./ui/look";
import { closeSheet, isCurrent, sheet, wireForm, type Btn } from "./ui/sheet";
import { tileStyle } from "./ui/tiles";

const $ = (id: string) => document.getElementById(id)!;
const inGame = () => !$("game").hidden;
/** Where a sheet goes when it is closed: back to whatever was behind it. */
const back = () => {
  closeSheet();
  if (!inGame()) return showHome();
  if (!isOver()) return resume();
  // behind the sheet is a finished board: go back to its result, or home
  if (currentMode() === "daily") dailyResult(false);
  else goHome();
};
const el = (tag: string, cls = "", text = "") => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};
const place = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;

const rock = (hits: number) => `<span class="chip stone" data-hits="${hits}">${hits}</span>`;

// ---- the first rock a player ever gets ----
export function rocksIntro() {
  sheet({
    title: "Watch out, rocks!",
    body: `<p>Small tiles that are left behind when you level up turn to rock. The number is how many hits a rock needs, and it is never more than 3.</p>
      <div class="how">
        <div><span class="pic">${chip(4)}${chip(4)}${rock(2)}</span><p>A merge right beside a rock is <b>one hit</b>: this 2 becomes a 1.</p></div>
        <div><span class="pic">${chip(4)}${chip(4)}${chip(5)}${rock(2)}</span><p>In a chain, <b>every merge is a hit</b>: a ×2 chain breaks this 2 at once.</p></div>
      </div>
      <p class="fine">Rocks slide along with the other tiles, but they never merge.</p>`,
    buttons: [{ label: "Got it", kind: "main", onClick: back }],
    onDismiss: back,
  });
}

// ---- how to play ----
export function howTo() {
  if (inGame() && !isOver()) hold();
  sheet({
    title: "How to play",
    body: `<div class="how">
      <div><span class="pic">${chip(2)}${chip(2)}<i></i>${chip(3)}</span><p>Swipe to slide every tile. Two equal numbers that meet become the next number.</p></div>
      <div><span class="pic">${chip(3)}${chip(3)}<i></i>${chip(4)}</span><p>If the new number touches its equal, they merge too. That is a <b>chain</b>, and every link pays more.</p></div>
      <div><span class="pic">${chip(1)}</span><p>The small tiles around the board show where the <b>next tile</b> will come in for each swipe.</p></div>
      <h3>Free game</h3>
      <div><span class="pic phases"><i class="calm">Calm</i><i class="build">Build-up</i><i class="rush">Rush ×2</i></span><p>The game comes in waves. When a bar runs, swipe before it empties or a tile drops in. A rush pays double, but brings extra tiles. Then you get a breather.</p></div>
      <div><span class="pic">${rock(3)}${rock(2)}${rock(1)}</span><p>After each rush the new tiles get bigger, and smaller ones left behind turn to <b>rock</b>. The number is how many hits a rock needs. Every merge right beside it is one hit.</p></div>
      <h3>Gifts, in the free game</h3>
      <div><span class="pic"><span class="gift hammer has"><span>${icon("hammer")}</span></span></span><p>A <b>×4 chain</b> in a rush wins a hammer. It breaks every rock. You can win one in each rush.</p></div>
      <div><span class="pic"><span class="gift bomb has"><span>${icon("bomb")}</span></span></span><p>Your first <b>×5 chain</b> wins the bomb. It clears all but your biggest tile. Very rare, and only once per game.</p></div>
      <p>Tap a gift whenever you like. If you get stuck with one in hand, the game waits for you to use it.</p>
      <h3>Daily</h3>
      <div><span class="pic">${stars(3, 20)}</span><p>One try a day, the same tiles for everyone, no clock. From swipe 31, extra tiles drop in more and more often. Last as long as you can.</p></div>
      <h3>One tip</h3>
      <div><span class="pic">${chip(8)}${chip(7)}${chip(6)}</span><p>Keep your biggest tile in a corner and the next biggest beside it.</p></div>
      <p class="fine">The dealer is fair. Tiles come from a shuffled bag that always holds the same mix, and it never looks at your board, your score or anything else about you.</p>
    </div>`,
    buttons: [{ label: "Got it", kind: "main", onClick: back }],
    onDismiss: back,
  });
}

// ---- pause ----
export function pause() {
  if (!playing()) return;
  hold();
  setMood("off");
  const free = currentMode() === "free";
  sheet({
    title: "Paused",
    body: switches(["sound", "music"]),
    buttons: [
      { label: "Resume", kind: "main", onClick: () => (closeSheet(), repaint(), resume()) },
      { label: "How to play", onClick: howTo },
      ...(free ? [{ label: "Start a new game", onClick: () => (closeSheet(), playFree(true)) }] : []),
      { label: "Home", onClick: goHome },
    ],
    onDismiss: () => (repaint(), resume()),
  });
}
export function goHome() {
  closeSheet();
  if (history.state?.game) history.back(); // the back button and this button do the same thing
  showHome();
  void syncNow();
}

// ---- settings ----
const LABELS = { sound: "Sound", music: "Music", buzz: "Vibration", still: "Less motion" } as const;
type Key = keyof typeof LABELS;
function switches(keys: Key[]): HTMLElement {
  const box = el("div", "switches");
  for (const k of keys) {
    const label = el("label", "", LABELS[k]);
    const input = document.createElement("input");
    input.type = "checkbox";
    input.setAttribute("role", "switch");
    input.checked = settings[k];
    input.addEventListener("change", () => {
      settings[k] = input.checked;
      saveSettings();
      document.body.classList.toggle("less", settings.still);
      if (k === "sound" && input.checked) chime();
    });
    label.append(input);
    box.append(label);
  }
  return box;
}
export function openSettings() {
  const body = el("div");
  body.append(switches("vibrate" in navigator ? ["sound", "music", "buzz", "still"] : ["sound", "music", "still"]));
  const looks = el("div", "looks");
  looks.setAttribute("role", "group");
  looks.setAttribute("aria-label", "Look");
  for (const [id, name] of LOOKS) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = name;
    b.setAttribute("aria-pressed", String(id === currentLook()));
    b.addEventListener("click", () => {
      setLook(id);
      looks.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    });
    looks.append(b);
  }
  body.append(looks);
  const p = el("p", "fine");
  p.innerHTML = `<a href="./privacy.html">Privacy</a>`;
  body.append(p);
  sheet({ title: "Settings", body, buttons: [{ label: "Done", kind: "main", onClick: back }], onDismiss: back });
}

// ---- tile sets (the rewards) ----
const goalText = (t: TileSet) => {
  const { have, need } = setProgress(t, progress);
  return t.goal.kind === "tile" ? `Make a ${need}. Your biggest is ${have}.` : `Play the Daily ${need} days in a row. Your best is ${have}.`;
};
const sample = (set: string, from: number) =>
  [0, 1, 2, 3].map((i) => `<span class="chip" style="${tileStyle(set, from + i)}">${from + i}</span>`).join("");
export function openTileSets() {
  const list = el("div", "sets");
  for (const t of TILE_SETS) {
    const { have, need, open } = setProgress(t, progress);
    const b = document.createElement("button");
    b.type = "button";
    b.className = "set";
    b.disabled = !open;
    b.setAttribute("aria-pressed", String(progress.set === t.id));
    b.innerHTML = `<span class="sample">${sample(t.id, 3)}</span><b>${t.name}</b><small>${
      open ? (progress.set === t.id ? "In use" : "Tap to use") : goalText(t)
    }</small>${open ? "" : `<span class="meter"><i style="width:${Math.round((100 * have) / need)}%"></i></span>`}`;
    b.addEventListener("click", () => {
      progress.set = t.id;
      saveProgress();
      openTileSets();
      showHomeBehind();
    });
    list.append(b);
  }
  sheet({ title: "Tile sets", body: list, buttons: [{ label: "Done", kind: "main", onClick: back }], onDismiss: back });
}
const showHomeBehind = () => {
  if (inGame()) repaint();
  else showHome();
};
/** Sets opened since the last look, each announced once. */
export function newSets(): TileSet[] {
  const now = openSets(progress);
  const known = read<string[]>("cg-sets");
  write("cg-sets", now);
  return known ? TILE_SETS.filter((t) => now.includes(t.id) && !known.includes(t.id)) : [];
}
function prize(sets: TileSet[]): string {
  return sets.map((t) => `<div class="prize"><span class="sample">${sample(t.id, 3)}</span><p>New tile set: <b>${t.name}</b></p></div>`).join("");
}
const useSet = (sets: TileSet[]): Btn[] =>
  sets.length
    ? [{ label: `Use ${sets[sets.length - 1].name}`, onClick: (b) => {
        progress.set = sets[sets.length - 1].id;
        saveProgress();
        repaint();
        b.textContent = "In use";
        b.disabled = true;
      } }]
    : [];

// ---- the end of a game ----
const clock = (s: number) => (s >= 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s} s`);
export function ended(e: Ending) {
  if (e.mode === "daily") return dailyResult(true);
  const s = e.state;
  const gap = progress.best.score - s.score;
  const won = newSets();
  sheet({
    title: e.newBest ? "Your best score yet" : e.noRoom ? "No room for the tile" : "No swipes left",
    body: `<p class="result">${fmt(s.score)}</p>
      <p>${e.newBest ? "" : gap > 0 ? `${fmt(gap)} short of your best. ` : ""}Level ${e.level}, biggest tile ${chip(s.top)}, ${s.moves} swipes in ${clock(e.seconds)}.</p>
      ${e.noRoom ? `<p class="fine">The bar ran out while the board was full. In a rush, swipe first and tidy later.</p>` : ""}${prize(won)}`,
    buttons: [{ label: "Play again", kind: "main", onClick: () => (closeSheet(), playFree(true)) }, ...useSet(won), { label: "Home", onClick: goHome }],
  });
}

// ---- the Daily ----
export function openDaily() {
  const n = dailyNumber(new Date());
  const rec = dayRecord(n);
  if (rec?.done) {
    playDaily(); // the finished board, with the result over it
    return dailyResult(false);
  }
  if (rec) return playDaily();
  const today = dateOfDaily(n).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  sheet({
    title: `Daily ${n}`,
    body: `<p>${today}. Everyone gets the same tiles, and you get one try.</p>
      <p>There is no clock. After 30 swipes extra tiles start dropping in, then come faster and faster. Play until you're stuck.</p>
      <ul class="lines">${STAR_LINES.map((l, i) => `<li>${stars(i + 1, 20)}<b>${fmt(l)}</b></li>`).join("")}</ul>`,
    buttons: [{ label: "Start", kind: "main", onClick: () => (closeSheet(), playDaily()) }],
    onDismiss: back,
  });
}
function dailyResult(fresh: boolean) {
  const n = dailyNumber(new Date());
  const rec = dayRecord(n) ?? dayRecord(n - 1);
  if (!rec) return showHome();
  const day = dayRecord(n) ? n : n - 1;
  const streak = streakNow();
  const won = newSets();
  const text = shareDaily({ number: day, score: rec.score, stars: rec.stars, top: rec.top, bestChain: rec.chain }, { dayStreak: streak, url: location.origin + location.pathname });
  const id = sheet({
    title: `Daily ${day} done`,
    body: `<p class="result">${fmt(rec.score)}${stars(rec.stars, 30)}</p>
      <p>Biggest tile ${chip(rec.top)}${rec.chain > 1 ? `, longest chain ${rec.chain}` : ""}${streak > 1 ? `, ${streak} days in a row` : ""}.</p>
      <p id="standing"></p>${prize(won)}
      <textarea class="share" id="shareText" readonly hidden aria-label="Your result, ready to copy"></textarea>
      <p class="fine">Next Daily in ${untilTomorrow()}.</p>`,
    buttons: [
      { label: "Share", kind: "main", onClick: (b) => void share(text, b) },
      ...useSet(won),
      ...(onlineReady ? [{ label: account() ? "Leaderboard" : "Join the leaderboard", onClick: () => (account() ? openBoards("daily") : askName(() => openBoards("daily"))) }] : []),
      { label: "Play a free game", onClick: () => (closeSheet(), playFree()) },
      { label: "Home", onClick: goHome },
    ],
  });
  if (!onlineReady || !account()) return;
  void (async () => {
    try {
      if (fresh) await syncNow();
      const me = (await leaderboard("daily", day, 1)).find((r) => r.is_me);
      if (me && isCurrent(id)) $("standing").textContent = `You're ${place(me.rank)} of ${me.players} so far today.`;
    } catch {
      /* no connection: the result is sent later */
    }
  })();
}
async function share(text: string, b: HTMLButtonElement) {
  if (navigator.share && matchMedia("(pointer: coarse)").matches) {
    try {
      return await navigator.share({ text });
    } catch (e) {
      if ((e as Error).name === "AbortError") return; // changed their mind
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    b.textContent = "Copied. Paste it in a chat";
  } catch {
    const t = $("shareText") as HTMLTextAreaElement;
    t.value = text;
    t.hidden = false;
    t.select();
    b.textContent = "Copy the text above";
  }
}

// ---- leaderboards (all about the Daily) ----
const TABS: [Board, string][] = [["daily", "Today"], ["week", "This week"], ["all", "All time"]];
const date = (n: number) => dateOfDaily(n).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
export function openBoards(tab: Board = "daily") {
  const today = dailyNumber(new Date());
  const monday = weekStart(today);
  const rec = dayRecord(today);
  const me = account();
  const note = {
    daily: `Daily ${today}, ${date(today)}. One try each, same tiles.`,
    week: `Daily scores added up from Monday ${date(monday)} to Sunday ${date(monday + 6)}.`,
    all: "Every Daily you have ever played, added up.",
  }[tab];
  const body = el("div", "boards");
  const tabs = el("div", "tabs");
  tabs.setAttribute("role", "tablist");
  for (const [id, label] of TABS) {
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("role", "tab");
    b.setAttribute("aria-selected", String(id === tab));
    b.textContent = label;
    b.addEventListener("click", () => openBoards(id));
    tabs.append(b);
  }
  const mine = el("p", "mine");
  const list = el("ol", "ranks");
  list.append(el("li", "msg", "Loading"));
  body.append(tabs, el("p", "fine", note), mine, list);
  if (progress.best.score) body.append(el("p", "fine", `Your best free game, ${fmt(progress.best.score)}, is your own record. Only Dailies count here, because everyone gets the same tiles.`));
  const main: Btn[] = !me
    ? [{ label: "Pick a name to join", kind: "main", onClick: () => askName(() => openBoards(tab)) }]
    : !rec?.done
      ? [{ label: rec ? "Continue today's Daily" : "Play today's Daily", kind: "main", onClick: () => (closeSheet(), openDaily()) }]
      : [];
  const id = sheet({ title: "Leaderboard", body, buttons: main, onDismiss: back });
  void (async () => {
    try {
      if (me) await syncNow(); // so your own latest Daily is in the list you are about to read
      const rows = await leaderboard(tab, today);
      if (!isCurrent(id)) return;
      const my = rows.find((r) => r.is_me);
      if (my) mine.textContent = `You're ${place(my.rank)} of ${my.players}.`;
      else if (me && tab === "daily" && rec?.done) mine.textContent = "Your score is on its way. Open this again in a moment.";
      list.replaceChildren(...rankRows(rows, tab));
      if (rows.some((r) => r.crown)) list.after(el("p", "fine", "Crowns mark last week's top three."));
    } catch (e) {
      if (isCurrent(id)) list.replaceChildren(el("li", "msg", (e as Error).message));
    }
  })();
}
function rankRows(rows: Row[], tab: Board): HTMLElement[] {
  if (!rows.length) return [el("li", "msg", { daily: "Nobody has finished today's Daily yet. You could be first.", week: "Nobody has played a Daily this week yet.", all: "Nobody has played a Daily yet." }[tab])];
  return rows.map((r, i) => {
    const li = el("li", [r.is_me ? "me" : "", i > 0 && r.rank > rows[i - 1].rank + 1 ? "gap" : ""].join(" ").trim());
    const name = el("span", "who", r.nickname); // a player's own text: never as HTML
    if (r.crown) {
      const c = el("span", `crown c${r.crown}`);
      c.innerHTML = icon("crown", 16);
      c.title = `${place(r.crown)} last week`;
      c.setAttribute("aria-label", c.title);
      name.append(c);
    }
    const extra = el("span", "extra");
    if (tab === "daily") extra.innerHTML = stars(Number(r.stars), 14);
    else extra.textContent = `${r.played} ${Number(r.played) === 1 ? "day" : "days"}`;
    li.append(el("span", "rank", String(r.rank)), name, extra, el("span", "pts", fmt(Number(r.score))));
    return li;
  });
}

// ---- names and accounts ----
const NAME_FIELD = (value = "") =>
  `<label>Name<input name="name" maxlength="16" autocomplete="username" autocapitalize="off" spellcheck="false" required value="${value.replace(/[&"<>]/g, "")}"></label>`;
const PASS_FIELD = (kind: "new-password" | "current-password", label = "Password", name = "password") =>
  `<label>${label}<span class="pass"><input name="${name}" type="password" autocomplete="${kind}" ${kind === "new-password" ? `minlength="${MIN_PASSWORD}"` : ""} required><button type="button" class="show">Show</button></span></label>`;
function form(inner: string, submitLabel: string): HTMLFormElement {
  const f = document.createElement("form");
  f.className = "form";
  f.innerHTML = `${inner}<p class="err" role="alert"></p><button type="submit" class="btn main">${submitLabel}</button>`;
  f.querySelectorAll<HTMLButtonElement>(".show").forEach((b) =>
    b.addEventListener("click", () => {
      const input = b.previousElementSibling as HTMLInputElement;
      input.type = input.type === "password" ? "text" : "password";
      b.textContent = input.type === "password" ? "Show" : "Hide";
    }),
  );
  return f;
}
const val = (f: HTMLFormElement, k: string) => (f.elements.namedItem(k) as HTMLInputElement).value;
const focusFirst = (f: HTMLFormElement) => f.querySelector<HTMLInputElement>("input")!.focus({ preventScroll: true });

/** A name is all it takes to join the leaderboard. */
export function askName(then: () => void) {
  const now = account();
  const f = form(NAME_FIELD(now?.name), now ? "Save name" : "Join");
  const wrap = el("div");
  wrap.append(el("p", "", now ? "Your scores move to the new name." : "Pick the name others will see next to your Daily scores."), f);
  if (!now) {
    const p = el("p", "fine", "Already have an account? ");
    const b = el("button", "link", "Sign in");
    b.addEventListener("click", () => openSignIn(then));
    p.append(b);
    wrap.append(p);
  }
  sheet({ title: now ? "Change your name" : "Join the leaderboard", body: wrap, onDismiss: then });
  focusFirst(f);
  wireForm(f, "Saving", async () => {
    await setName(val(f, "name"));
    then();
  });
}
function openCreate() {
  const a = account();
  const f = form(NAME_FIELD(a?.name) + PASS_FIELD("new-password"), "Save my progress");
  const wrap = el("div");
  wrap.append(
    el("p", "", "Your records, streak and tile sets will follow you to any phone or computer."),
    f,
    el("p", "fine", "We don't ask for an email, so a forgotten password can't be reset. Let your phone or browser save it for you."),
  );
  sheet({ title: a ? "Add a password" : "Create an account", body: wrap, onDismiss: openAccount });
  f.querySelector<HTMLInputElement>(a ? "[name=password]" : "[name=name]")!.focus({ preventScroll: true });
  wireForm(f, "Saving", async () => {
    await createAccount(val(f, "name"), val(f, "password"));
    openAccount();
  });
}
function openSignIn(then: () => void = openAccount) {
  const a = account();
  const f = form(NAME_FIELD(a?.kind === "saved" ? a.name : "") + PASS_FIELD("current-password"), "Sign in");
  const wrap = el("div");
  if (a?.kind === "guest") wrap.append(el("p", "warn", `You're playing as ${a.name}, which has no password. Signing in to another account takes your records there, but ${a.name} can't be opened again.`));
  wrap.append(f);
  sheet({ title: "Sign in", body: wrap, onDismiss: then });
  focusFirst(f);
  wireForm(f, "Signing in", async () => {
    await signIn(val(f, "name"), val(f, "password"));
    newSets();
    then();
  });
}
const ago = (t: number | null) => {
  if (!t) return "";
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `on ${new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`;
};
export function openAccount() {
  const a = account();
  const body = el("div");
  const buttons: Btn[] = [];
  if (!a) {
    body.append(el("p", "", "Save your records, streak and tile sets, and pick them up on any phone or computer."));
    buttons.push({ label: "Create an account", kind: "main", onClick: openCreate }, { label: "Sign in", onClick: () => openSignIn() });
  } else if (a.kind === "guest") {
    const p = el("p", "", "You're playing as ");
    p.append(el("b", "", a.name), ". Your progress is only on this device until you add a password.");
    body.append(p);
    buttons.push(
      { label: "Add a password", kind: "main", onClick: openCreate },
      { label: "Change name", onClick: () => askName(openAccount) },
      { label: "Sign in to another account", onClick: () => openSignIn() },
      { label: "Delete my name and scores", kind: "danger", onClick: confirmDelete },
    );
  } else {
    const p = el("p", "", "Signed in as ");
    p.append(el("b", "", a.name), ".");
    const s = el("p", "fine", lastSync() ? `Progress saved ${ago(lastSync())}.` : "");
    body.append(p, s, el("p", "err"));
    buttons.push(
      { label: "Change name", onClick: () => askName(openAccount) },
      { label: "Change password", onClick: openNewPassword },
      { label: "Sign out", onClick: (b) => void doSignOut(b, body.querySelector(".err")!) },
      { label: "Delete account", kind: "danger", onClick: confirmDelete },
    );
  }
  const id = sheet({ title: "Account", body, buttons, onDismiss: back });
  if (a?.kind === "saved")
    void signedIn().then((yes) => {
      if (yes || !isCurrent(id)) return;
      sheet({
        title: "Account",
        body: "<p>This device was signed out. Sign in again to keep your progress saved.</p>",
        buttons: [{ label: "Sign in", kind: "main", onClick: () => openSignIn() }],
        onDismiss: back,
      });
    });
  else
    void googleReady().then((yes) => {
      if (!yes || !isCurrent(id)) return;
      const b = el("button", "btn plain", "Continue with Google") as HTMLButtonElement;
      b.type = "button";
      b.addEventListener("click", () => {
        b.disabled = true;
        continueWithGoogle().catch((e) => {
          b.disabled = false;
          b.textContent = (e as Error).message;
        });
      });
      document.querySelector("#sheet .sbtns .main")?.after(b);
    });
}
async function doSignOut(b: HTMLButtonElement, err: HTMLElement) {
  b.disabled = true;
  try {
    await signOut();
    newSets();
    closeSheet();
    showHome();
  } catch (e) {
    b.disabled = false;
    err.textContent = (e as Error).message;
  }
}
function openNewPassword() {
  const f = form(PASS_FIELD("current-password", "Current password", "current") + PASS_FIELD("new-password", "New password"), "Change password");
  sheet({ title: "Change password", body: f, onDismiss: openAccount });
  focusFirst(f);
  wireForm(f, "Saving", async () => {
    await changePassword(val(f, "current"), val(f, "password"));
    openAccount();
  });
}
function confirmDelete() {
  const body = el("div");
  body.append(el("p", "", "This removes your name, your leaderboard scores and your saved progress, here and online. It can't be undone."), el("p", "err"));
  sheet({
    title: account()?.kind === "saved" ? "Delete your account?" : "Delete your name and scores?",
    body,
    buttons: [
      { label: "Keep it", kind: "main", onClick: openAccount },
      { label: "Delete everything", kind: "danger", onClick: async (b) => {
          b.disabled = true;
          try {
            await deleteAccount();
            newSets();
            closeSheet();
            showHome();
          } catch (e) {
            b.disabled = false;
            body.querySelector(".err")!.textContent = (e as Error).message;
          }
        } },
    ],
    onDismiss: openAccount,
  });
}
