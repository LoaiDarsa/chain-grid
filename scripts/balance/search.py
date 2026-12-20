"""Balance search (Dec 20): runs the lab over many rule sets and scores each against the balance targets.
   python3 scripts/balance/search.py <stage> ; stage 1 = coarse grid, results in /tmp/cg-search-*.csv"""
import itertools, subprocess, sys, json
from multiprocessing import Pool

LAB = "/tmp/lab"
TIERS = ["casual", "average", "good", "expert"]
COLS = ["player", "min10", "min25", "min50", "min75", "min90", "score25", "score50", "score75", "top25", "top50", "top75",
        "rushMiss", "bldMiss", "wall", "p15", "cv", "dieRB", "w1die"]

# The targets ("not easy and boring, not a wall where everyone stops at the same place")
LEN = {"casual": (3, 5), "average": (6, 9), "good": (9, 13), "expert": (12, 18)}

def run(args, games=150, speed=1.0, seed=1, extra=()):
    out = subprocess.run([LAB, *extra, f"games={games}", f"speed={speed}", f"seed={seed}", "csv=1", *args], capture_output=True, text=True).stdout
    res = {}
    for line in out.strip().splitlines():
        p = line.split(",")
        res[p[0]] = {k: float(v) for k, v in zip(COLS[1:], p[1:])}
    return res

def penalty(res, widen=1.0):
    pen, why = 0.0, []
    def add(x, label):
        nonlocal pen
        if x > 0:
            pen += x * x
            why.append(f"{label}:{x:.2f}")
    for t in TIERS:
        lo, hi = LEN[t]
        lo, hi = lo / widen, hi * widen
        m = res[t]["min50"]
        add((lo - m) / lo if m < lo else (m - hi) / hi if m > hi else 0, f"len-{t}")
        add((res[t]["wall"] - 0.30) / 0.30, f"wall-{t}")
        add((0.12 - res[t]["p15"]) / 0.12, f"p15-{t}")
        add((0.30 - res[t]["cv"]) / 0.30, f"cv-{t}")
        add((0.70 - res[t]["dieRB"]) / 0.70, f"rush-{t}")
    for a, b, need in [("casual", "average", 2.0), ("average", "good", 1.7), ("good", "expert", 1.4)]:
        ratio = res[b]["score50"] / max(1, res[a]["score50"])
        add((need - ratio) / need, f"ladder-{a}>{b}")
        add((res[a]["top50"] + 1 - res[b]["top50"]) * 0.5, f"top-{a}>{b}")
    add((res["casual"]["w1die"] - 0.08) / 0.08, "early-deaths")
    add((res["expert"]["min90"] - 25 * widen) / 25, "expert-too-long")
    add((0.15 - res["casual"]["rushMiss"]) / 0.15, "rush-too-soft")
    return pen, why

def wave_args(wlen, rushBeat, faster, fastest, levelMax, bag, buildFrom=2200, buildTo=1300):
    build = round(wlen / 3); rush = round(wlen * 35 / 60); breather = wlen - 5
    return [f"wlen={wlen}", f"wbuild={build}", f"wrush={rush}", f"wbreather={breather}", f"rushBeat={rushBeat}",
            f"faster={faster}", f"fastest={fastest}", f"levelMax={levelMax}", f"bag={bag}", f"buildFrom={buildFrom}", f"buildTo={buildTo}"]

def job(cfg):
    args = wave_args(**cfg)
    res = run(args)
    pen, why = penalty(res)
    return cfg, pen, why, res

if __name__ == "__main__" and (len(sys.argv) < 2 or sys.argv[1] == "1"):
    stage = sys.argv[1] if len(sys.argv) > 1 else "1"
    grid = dict(wlen=[45, 60], rushBeat=[900, 1000, 1100], faster=[0.85, 0.88, 0.92], fastest=[450, 550, 650],
                levelMax=[5, 7, 9, 12], bag=["6,4,2", "7,4,1", "5,4,3"])
    cfgs = [dict(zip(grid, v)) for v in itertools.product(*grid.values())]
    rows = []
    with Pool(2) as pool:
        for i, (cfg, pen, why, res) in enumerate(pool.imap_unordered(job, cfgs)):
            rows.append({"cfg": cfg, "pen": pen, "why": why, "res": res})
            if i % 50 == 0: print(i, len(cfgs), flush=True)
    rows.sort(key=lambda r: r["pen"])
    json.dump(rows, open(f"/tmp/cg-search-{stage}.json", "w"))
    for r in rows[:15]:
        res = r["res"]
        print(f'{r["pen"]:.2f}', r["cfg"], " ".join(f'{t[:3]} {res[t]["min50"]:.1f}m/{res[t]["score50"]/1000:.0f}k/t{res[t]["top50"]:.0f}' for t in TIERS), r["why"][:6])

def robust_job(cfg, games=400):
    """The same rule set with slower and faster players: balance must hold for all three."""
    args = wave_args(**cfg)
    pens, all_res = [], {}
    for sp in (0.8, 1.0, 1.25):
        res = run(args, games=games, speed=sp, seed=7)
        pens.append(penalty(res)[0]); all_res[sp] = res
    return cfg, sum(pens) / 3 + 0.5 * max(pens), pens, all_res

def stage2():
    grid = dict(wlen=[40, 45, 50], rushBeat=[1000], faster=[0.83, 0.85, 0.87], fastest=[500, 550, 600],
                levelMax=[8, 9, 10], bag=["5,4,3", "4,4,3", "5,5,3"])
    cfgs = [dict(zip(grid, v)) for v in itertools.product(*grid.values())]
    rows = []
    with Pool(2) as pool:
        for i, (cfg, pen, pens, res) in enumerate(pool.imap_unordered(robust_job, cfgs)):
            rows.append({"cfg": cfg, "pen": pen, "pens": pens, "res": res})
            if i % 25 == 0: print(i, len(cfgs), flush=True)
    rows.sort(key=lambda r: r["pen"])
    json.dump(rows, open("/tmp/cg-search-2.json", "w"))
    for r in rows[:12]:
        res = r["res"][1.0]
        print(f'{r["pen"]:.2f}', [round(p, 2) for p in r["pens"]], r["cfg"], " ".join(f'{t[:3]} {res[t]["min50"]:.1f}m/{res[t]["score50"]/1000:.0f}k/t{res[t]["top50"]:.0f}' for t in TIERS))

if __name__ == "__main__" and len(sys.argv) > 1 and sys.argv[1] == "2":
    stage2()

def shape_args(base, calm, build, rush, breather):
    wlen = calm + build + rush + breather
    return [a for a in wave_args(**{**base, "wlen": wlen}) if not a.startswith(("wlen=", "wbuild=", "wrush=", "wbreather="))] + \
        [f"wlen={wlen}", f"wbuild={calm}", f"wrush={calm + build}", f"wbreather={calm + build + rush}"]

def shape_job(job):
    base, shape = job
    args = shape_args(base, *shape)
    pens, all_res = [], {}
    for sp in (0.8, 1.0, 1.25):
        res = run(args, games=400, speed=sp, seed=11)
        pens.append(penalty(res)[0]); all_res[sp] = res
    return shape, sum(pens) / 3 + 0.5 * max(pens), pens, all_res

def stage3(base):
    """Wave shape: how long the calm, build-up, rush and breather last (Loai wants a rush that lasts)."""
    shapes = [(c, b, r, br) for c in (8, 10, 12, 15) for b in (8, 11, 14) for r in (14, 18, 22, 26) for br in (4, 6)]
    rows = []
    with Pool(2) as pool:
        for i, (shape, pen, pens, res) in enumerate(pool.imap_unordered(shape_job, [(base, s) for s in shapes])):
            rows.append({"shape": shape, "pen": pen, "pens": pens, "res": res})
            if i % 16 == 0: print(i, len(shapes), flush=True)
    rows.sort(key=lambda r: r["pen"])
    json.dump(rows, open("/tmp/cg-search-3.json", "w"))
    for r in rows[:15]:
        res = r["res"][1.0]
        print(f'{r["pen"]:.2f}', [round(p, 2) for p in r["pens"]], r["shape"], " ".join(f'{t[:3]} {res[t]["min50"]:.1f}m/{res[t]["score50"]/1000:.0f}k/t{res[t]["top50"]:.0f}' for t in TIERS))

if __name__ == "__main__" and len(sys.argv) > 1 and sys.argv[1] == "3":
    stage3(json.loads(sys.argv[2]))

SHAPES = {"A": (17, 12, 16, 5), "B": (12, 10, 20, 5), "C": (15, 10, 20, 5), "D": (20, 15, 20, 5)}

def endless_args(faster, fastest, rushBeat, shape, bag, levelMax=99):
    c, b, r, br = SHAPES[shape]
    wlen = c + b + r + br
    return [f"wlen={wlen}", f"wbuild={c}", f"wrush={c + b}", f"wbreather={c + b + r}", f"rushBeat={rushBeat}", f"faster={faster}",
            f"fastest={fastest}", f"levelMax={levelMax}", f"bag={bag}"]

def endless_job(cfg):
    res = run(endless_args(**cfg), games=250, seed=3)
    pen, why = penalty(res)
    return cfg, pen, why, res

def stage4():
    grid = dict(faster=[0.88, 0.9, 0.92, 0.94], fastest=[250, 300, 350, 400], rushBeat=[900, 1000, 1100], shape=list(SHAPES), bag=["5,4,3", "6,4,2"])
    cfgs = [dict(zip(grid, v)) for v in itertools.product(*grid.values())]
    rows = []
    with Pool(2) as pool:
        for i, (cfg, pen, why, res) in enumerate(pool.imap_unordered(endless_job, cfgs)):
            rows.append({"cfg": cfg, "pen": pen, "why": why, "res": res})
            if i % 50 == 0: print(i, len(cfgs), flush=True)
    rows.sort(key=lambda r: r["pen"])
    json.dump(rows, open("/tmp/cg-search-4.json", "w"))
    for r in rows[:15]:
        res = r["res"]
        print(f'{r["pen"]:.2f}', r["cfg"], " ".join(f'{t[:3]} {res[t]["min50"]:.1f}m/t{res[t]["top50"]:.0f}/p90 {res[t]["min90"]:.0f}' for t in TIERS), r["why"][:5])

if __name__ == "__main__" and len(sys.argv) > 1 and sys.argv[1] == "4":
    stage4()

def robust_endless(cfg, games=600, seed=21):
    pens, all_res = [], {}
    for sp in (0.8, 1.0, 1.25):
        res = run(endless_args(**cfg), games=games, speed=sp, seed=seed)
        pens.append(penalty(res)[0]); all_res[sp] = res
    return cfg, sum(pens) / 3 + 0.5 * max(pens), pens, all_res

def stage5():
    top = [r["cfg"] for r in json.load(open("/tmp/cg-search-4.json"))[:12]]
    rows = []
    with Pool(2) as pool:
        for cfg, pen, pens, res in pool.imap_unordered(robust_endless, top):
            rows.append({"cfg": cfg, "pen": pen, "pens": pens, "res": res}); print(".", end="", flush=True)
    rows.sort(key=lambda r: r["pen"])
    json.dump(rows, open("/tmp/cg-search-5.json", "w"))
    print()
    for r in rows:
        print(f'{r["pen"]:.2f}', [round(p, 2) for p in r["pens"]], r["cfg"], [penalty(r["res"][s])[1][:3] for s in (0.8, 1.0, 1.25)])

if __name__ == "__main__" and len(sys.argv) > 1 and sys.argv[1] == "5":
    stage5()

def robust6(cfg, games=400, seed=31):
    cfg = dict(cfg); md = cfg.pop("maxDrops")
    pens, all_res = [], {}
    for sp in (0.8, 1.0, 1.25):
        res = run(endless_args(**cfg), games=games, speed=sp, seed=seed, extra=(f"maxDrops={md}",))
        pens.append(penalty(res, 1.0 if sp == 1.0 else 1.4)[0]); all_res[sp] = res
    cfg["maxDrops"] = md
    return cfg, sum(pens) / 3 + 0.5 * max(pens), pens, all_res

def stage6():
    grid = dict(maxDrops=[1, 99], faster=[0.88, 0.9, 0.92], fastest=[200, 250, 300, 350], rushBeat=[900, 1000], shape=["B", "C"], bag=["5,4,3"])
    cfgs = [dict(zip(grid, v)) for v in itertools.product(*grid.values())]
    rows = []
    with Pool(2) as pool:
        for i, (cfg, pen, pens, res) in enumerate(pool.imap_unordered(robust6, cfgs)):
            rows.append({"cfg": cfg, "pen": pen, "pens": pens, "res": res})
            if i % 10 == 0: print(i, len(cfgs), flush=True)
    rows.sort(key=lambda r: r["pen"])
    json.dump(rows, open("/tmp/cg-search-6.json", "w"))
    for r in rows[:14]:
        print(f'{r["pen"]:.2f}', [round(p, 2) for p in r["pens"]], r["cfg"], [penalty(r["res"][s], 1.0 if s == 1.0 else 1.4)[1][:3] for s in (0.8, 1.0, 1.25)])

if __name__ == "__main__" and len(sys.argv) > 1 and sys.argv[1] == "6":
    stage6()
