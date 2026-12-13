"""Builds the result charts and the comparison CSV from results/*_runs.csv.
Run on the host:  python tools/make_charts.py      (needs matplotlib)
"""
import csv
import os
import statistics

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

R = os.path.join(os.path.dirname(__file__), "..", "results")
NAVY, BLUE, TEAL, CORAL, GOLD, GREY = "#14325C", "#1F5FA8", "#2A9D8F", "#C8553D", "#E0A526", "#5B6472"
plt.rcParams.update({"font.family": "DejaVu Sans", "font.size": 10,
                     "axes.spines.top": False, "axes.spines.right": False,
                     "axes.edgecolor": "#9AA3AF", "axes.titleweight": "bold",
                     "axes.titlecolor": NAVY})


def load(target):
    p = os.path.join(R, f"{target}_runs.csv")
    if not os.path.exists(p):
        return None
    rows = list(csv.DictReader(open(p)))
    out = {}
    for r in rows:
        out.setdefault(int(r["clients"]), []).append(r)
    return out


def med(rs, k):
    """value of metric k in the median run (runs ordered by throughput), as in *_summary.csv"""
    srt = sorted(rs, key=lambda r: float(r["throughput_ops_s"]))
    return float(srt[len(srt) // 2][k])


def series(d, k):
    xs = sorted(d)
    return xs, [med(d[n], k) for n in xs], [min(float(r[k]) for r in d[n]) for n in xs], \
        [max(float(r[k]) for r in d[n]) for n in xs]


def baseline_chart(b):
    fig, (a1, a2) = plt.subplots(1, 2, figsize=(9, 3.4))
    xs, m, lo, hi = series(b, "throughput_ops_s")
    a1.plot(xs, m, "-o", color=BLUE, lw=2)
    a1.fill_between(xs, lo, hi, color=BLUE, alpha=.15)
    for x, y in zip(xs, m):
        a1.annotate(f"{y:,.0f}", (x, y), textcoords="offset points", xytext=(0, 7), ha="center", fontsize=9)
    a1.set(title="Throughput", xlabel="Concurrent clients", ylabel="Operations per second", xticks=xs)
    a1.set_ylim(0, max(hi) * 1.2)
    for k, c, lab in (("avg_ms", BLUE, "average"), ("p95_ms", CORAL, "p95")):
        xs, m, lo, hi = series(b, k)
        a2.plot(xs, m, "-o", color=c, lw=2, label=lab)
        a2.fill_between(xs, lo, hi, color=c, alpha=.12)
    a2.set(title="Latency", xlabel="Concurrent clients", ylabel="Milliseconds", xticks=xs)
    a2.set_ylim(0, None); a2.legend(frameon=False)
    fig.suptitle("Single-node baseline (median of 3 runs, band = min to max)", fontsize=10, color=GREY)
    fig.tight_layout()
    fig.savefig(os.path.join(R, "baseline_chart.png"), dpi=200)


def compare_chart(b, c):
    xs = sorted(b)
    fig, axs = plt.subplots(1, 3, figsize=(11, 3.4))
    w = 0.38
    idx = range(len(xs))
    for ax, k, title, unit in ((axs[0], "throughput_ops_s", "Throughput", "ops/s"),
                               (axs[1], "avg_ms", "Average latency", "ms"),
                               (axs[2], "p95_ms", "p95 latency", "ms")):
        bv = [med(b[n], k) for n in xs]; cv = [med(c[n], k) for n in xs]
        ax.bar([i - w / 2 for i in idx], bv, w, color=BLUE, label="single node")
        ax.bar([i + w / 2 for i in idx], cv, w, color=CORAL, label="cluster (18 processes)")
        for i, (u, v) in enumerate(zip(bv, cv)):
            ax.text(i - w / 2, u, f"{u:,.0f}" if k.startswith("thr") else f"{u:.1f}", ha="center", va="bottom", fontsize=7.5)
            ax.text(i + w / 2, v, f"{v:,.0f}" if k.startswith("thr") else f"{v:.1f}", ha="center", va="bottom", fontsize=7.5)
        ax.set_xticks(list(idx)); ax.set_xticklabels(xs)
        ax.set(title=title, xlabel="Concurrent clients", ylabel=unit)
    h, l = axs[0].get_legend_handles_labels()
    fig.legend(h, l, loc="lower center", ncol=2, frameon=False, bbox_to_anchor=(0.5, 0.0))
    fig.suptitle("Same workload, same script: single node vs sharded + replicated cluster (median of 3 runs)",
                 fontsize=10, color=GREY)
    fig.tight_layout(rect=(0, 0.07, 1, 1))
    fig.savefig(os.path.join(R, "comparison_chart.png"), dpi=200)

    with open(os.path.join(R, "comparison.csv"), "w", newline="") as f:
        wr = csv.writer(f)
        wr.writerow(["clients", "baseline_ops_s", "cluster_ops_s", "cluster_vs_baseline_pct",
                     "baseline_avg_ms", "cluster_avg_ms", "baseline_p95_ms", "cluster_p95_ms",
                     "baseline_read_p95_ms", "cluster_read_p95_ms", "read_p95_ratio",
                     "baseline_reg_p95_ms", "cluster_reg_p95_ms"])
        for n in xs:
            bt, ct = med(b[n], "throughput_ops_s"), med(c[n], "throughput_ops_s")
            br, cr = med(b[n], "read_p95_ms"), med(c[n], "read_p95_ms")
            wr.writerow([n, bt, ct, round(100 * ct / bt, 1), med(b[n], "avg_ms"), med(c[n], "avg_ms"),
                         med(b[n], "p95_ms"), med(c[n], "p95_ms"), br, cr, round(cr / br, 2),
                         med(b[n], "reg_p95_ms"), med(c[n], "reg_p95_ms")])


def per_op_chart(b, c):
    ops = [("q2_student_enrollments_p95_ms", "Q2 student"), ("q4_faculty_directory_p95_ms", "Q4 faculty"),
           ("q3_course_roster_p95_ms", "Q3 roster"), ("registration_p95_ms", "Registration")]
    n = 16
    fig, ax = plt.subplots(figsize=(6.5, 3.2))
    w = .38
    bv = [med(b[n], k) for k, _ in ops]; cv = [med(c[n], k) for k, _ in ops]
    ax.bar([i - w / 2 for i in range(4)], bv, w, color=BLUE, label="single node")
    ax.bar([i + w / 2 for i in range(4)], cv, w, color=CORAL, label="cluster")
    for i, (u, v) in enumerate(zip(bv, cv)):
        ax.text(i - w / 2, u, f"{u:.1f}", ha="center", va="bottom", fontsize=8)
        ax.text(i + w / 2, v, f"{v:.1f}", ha="center", va="bottom", fontsize=8)
    ax.set_xticks(range(4)); ax.set_xticklabels([l for _, l in ops])
    ax.set(title="p95 latency by operation at 16 clients", ylabel="ms")
    ax.legend(frameon=False)
    fig.tight_layout()
    fig.savefig(os.path.join(R, "per_operation_p95.png"), dpi=200)


if __name__ == "__main__":
    b, c = load("baseline"), load("cluster")
    if b:
        baseline_chart(b); print("baseline_chart.png")
    if b and c:
        compare_chart(b, c); per_op_chart(b, c); print("comparison_chart.png, per_operation_p95.png, comparison.csv")
