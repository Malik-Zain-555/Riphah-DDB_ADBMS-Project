"""Timeline charts for T1 and T2 from the raw writer logs.
  python tools/test_charts.py
"""
import csv
import glob
import json
import os
from collections import Counter

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

L = os.path.join(os.path.dirname(__file__), "..", "results", "logs")
OUT = os.path.join(os.path.dirname(__file__), "..", "results")
NAVY, BLUE, TEAL, CORAL, GOLD, GREY = "#14325C", "#1F5FA8", "#2A9D8F", "#C8553D", "#E0A526", "#5B6472"
plt.rcParams.update({"font.family": "DejaVu Sans", "font.size": 10, "axes.spines.top": False,
                     "axes.spines.right": False, "axes.titleweight": "bold", "axes.titlecolor": NAVY})


def per_second(path, t0=None):
    rows = list(csv.DictReader(open(path)))
    t0 = t0 or min(float(r["t_send"]) for r in rows)
    ok, err = Counter(), Counter()
    for r in rows:
        s = int(float(r["t_done"]) - t0)
        (ok if r["status"] == "ok" else err)[s] += 1
    n = max(list(ok) + list(err)) + 1
    return t0, list(range(n)), [ok[i] for i in range(n)], [err[i] for i in range(n)]


def t1_chart():
    logs = sorted(glob.glob(os.path.join(L, "T1-L-*-writes.csv")))
    if not logs:
        return
    path = logs[-1]
    summ = json.load(open(path.replace("-writes.csv", "-summary.json")))
    _, xs, ok, err = per_second(path)
    fig, ax = plt.subplots(figsize=(8, 3))
    ax.bar(xs, ok, width=1.0, color=BLUE, label="acknowledged registrations / s")
    ax.axvspan(summ["pause_from_s"], summ["pause_to_s"], color=CORAL, alpha=.15)
    k = summ["pause_from_s"]
    ax.axvline(k, color=CORAL, lw=1.5, ls="--")
    ax.set_ylim(0, max(ok) * 1.3)
    ax.text(k - 0.5, max(ok) * 1.18, "docker compose kill l1", color=CORAL, fontsize=9, ha="right")
    ax.text((summ["pause_from_s"] + summ["pause_to_s"]) / 2, max(ok) * .45,
            f"pause\n{summ['longest_pause_s']:.1f} s\n(election)", ha="center",
            color=CORAL, fontsize=9)
    ax.set(xlabel="seconds since writer start", ylabel="writes / s",
           title=f"T1: shard L primary killed under load: {summ['acknowledged']:,} acknowledged, "
                 f"{summ['stored']:,} stored, {summ['acknowledged_lost']} lost")
    ax.title.set_fontsize(10)
    fig.tight_layout(); fig.savefig(os.path.join(OUT, "t1_timeline.png"), dpi=200)


def t2_chart():
    fig, axs = plt.subplots(1, 2, figsize=(11, 3.8), sharey=False)
    for ax, w in zip(axs, ("w1", "wmajority")):
        logs = sorted(glob.glob(os.path.join(L, f"T2-{w}-L-*-local.csv")))
        if not logs:
            continue
        loc = logs[-1]
        s_loc = json.load(open(loc.replace("-local.csv", "-local-summary.json")))
        s_rt = json.load(open(loc.replace("-local.csv", "-router-summary.json")))
        t0, xs, ok, err = per_second(loc)
        _, xr, okr, _ = per_second(loc.replace("-local.csv", "-router.csv"))
        ax.plot(xr, okr, color=TEAL, lw=1.6, label="router writer (majority side)")
        ax.plot(xs, ok, color=CORAL, lw=1.6, label="local writer (with isolated primary)")
        ax.axvspan(s_loc["fault_from_s"], s_loc["fault_to_s"], color=GREY, alpha=.12)
        ax.text((s_loc["fault_from_s"] + s_loc["fault_to_s"]) / 2, ax.get_ylim()[1] * .93,
                "l1 disconnected", ha="center", color=GREY, fontsize=9)
        d = s_loc["during_fault"]
        lab = "w:1" if w == "w1" else 'w:"majority"'
        ax.set(title=f"{lab}\nisolated side acknowledged {d['acknowledged']:,} during the partition, "
                     f"{d['survived']} survived", xlabel="seconds since writers started", ylabel="acknowledged / s")
        ax.title.set_fontsize(9.5)
    h, l = axs[0].get_legend_handles_labels()
    fig.legend(h, l, frameon=False, fontsize=9, loc="lower center", ncol=2)
    fig.tight_layout(rect=(0, 0.07, 1, 1)); fig.savefig(os.path.join(OUT, "t2_timeline.png"), dpi=200)


if __name__ == "__main__":
    t1_chart(); t2_chart(); print("t1_timeline.png t2_timeline.png")
