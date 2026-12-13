"""Load script - the SAME workload for the baseline and for the cluster.

Mix: 60% Q2 student enrollments, 20% Q4 faculty directory, 5% Q3 course roster,
15% registration (insert, w:"majority", j:true). Each client is one process that
sends its next operation as soon as the last one returns (closed loop).
10 s warm-up is discarded, then 60 s are measured; 3 runs per client count.

  python run_bench.py --target baseline
  python run_bench.py --target cluster
"""
import argparse
import csv
import multiprocessing as mp
import os
import random
import resource
import statistics
import time
from datetime import datetime, timezone

from pymongo import MongoClient
from pymongo.errors import DuplicateKeyError, PyMongoError
from pymongo.read_preferences import Nearest, Primary
from pymongo.write_concern import WriteConcern

import common as C

ROUTER = {"M": "router-m", "L": "router-l", "F": "router-f"}
PUBLIC_FIELDS = {"name": 1, "dept": 1, "email": 1, "campus": 1, "phone": 1}


def uri_for(target, campus):
    if target == "baseline":
        return "mongodb://mongo:27017/?directConnection=true"
    return f"mongodb://{ROUTER[campus]}:27017/"


def client_proc(idx, target, campus, seed, warmup, duration, start_at, q):
    rng = random.Random(seed)
    cli = MongoClient(uri_for(target, campus), maxPoolSize=2, retryWrites=True)
    db = cli.riphah
    enr_read = db.get_collection("enrollments", read_preference=Primary())
    enr_write = db.get_collection("enrollments",
                                  write_concern=WriteConcern(w="majority", j=True, wtimeout=5000))
    if target == "baseline":
        fac = db.faculty
    else:  # nearest copy of the reference data, preferring the client's own campus
        fac = cli.riphah_ref.get_collection(
            "faculty_public", read_preference=Nearest(tag_sets=[{"campus": campus}, {}]))
    sids = C.sids_by_campus()[campus]
    cids = C.cids_by_campus()[campus]
    ops, weights = zip(*C.MIX)
    cli.admin.command("ping")

    lat = {name: [] for name in ops}
    errors = dupes = 0
    while time.time() < start_at:
        time.sleep(0.005)
    t_measure = start_at + warmup
    t_end = t_measure + duration
    ru0 = None
    while True:
        now = time.time()
        if now >= t_end:
            break
        if ru0 is None and now >= t_measure:
            ru0 = resource.getrusage(resource.RUSAGE_SELF)
        op = rng.choices(ops, weights)[0]
        t0 = time.perf_counter()
        try:
            if op == "q2_student_enrollments":
                list(enr_read.find({"campus": campus, "sid": rng.choice(sids)}))
            elif op == "q4_faculty_directory":
                list(fac.find({"dept": rng.choice(C.DEPTS)}, PUBLIC_FIELDS))
            elif op == "q3_course_roster":
                list(enr_read.find({"cid": rng.choice(cids)}, {"sid": 1, "grade": 1}))
            else:
                enr_write.insert_one({"campus": campus, "sid": rng.choice(sids),
                                      "cid": rng.choice(cids), "semester": C.BENCH_SEMESTER,
                                      "grade": None})
        except DuplicateKeyError:
            dupes += 1          # unique index refused a double registration: still an op
        except PyMongoError:
            errors += 1
            continue
        dt = (time.perf_counter() - t0) * 1000.0
        if now >= t_measure:
            lat[op].append(dt)
    ru1 = resource.getrusage(resource.RUSAGE_SELF)
    cpu = (ru1.ru_utime + ru1.ru_stime) - ((ru0.ru_utime + ru0.ru_stime) if ru0 else 0)
    q.put({"idx": idx, "campus": campus, "lat": lat, "errors": errors,
           "dupes": dupes, "cpu_s": cpu})
    cli.close()


def p95(xs):
    """nearest-rank 95th percentile"""
    if not xs:
        return float("nan")
    s = sorted(xs)
    k = max(1, int(-(-0.95 * len(s) // 1)))   # ceil(0.95 n)
    return s[k - 1]


def cleanup(target):
    cli = MongoClient(uri_for(target, "M"))
    cli.riphah.get_collection("enrollments", write_concern=WriteConcern(w="majority")) \
        .delete_many({"semester": C.BENCH_SEMESTER})
    cli.close()


def one_run(target, n, run, warmup, duration):
    cleanup(target)
    q = mp.Queue()
    start_at = time.time() + 3.0          # give every process time to connect
    procs = [mp.Process(target=client_proc,
                        args=(i, target, C.campus_for_client(i), 1000 * n + 100 * run + i,
                              warmup, duration, start_at, q)) for i in range(n)]
    for p in procs:
        p.start()
    res = [q.get() for _ in procs]
    for p in procs:
        p.join()
    all_lat = [x for r in res for v in r["lat"].values() for x in v]
    reads = [x for r in res for k, v in r["lat"].items() if k != "registration" for x in v]
    regs = [x for r in res for x in r["lat"]["registration"]]
    row = {
        "target": target, "clients": n, "run": run,
        "ops": len(all_lat), "throughput_ops_s": round(len(all_lat) / duration, 1),
        "avg_ms": round(statistics.fmean(all_lat), 2),
        "p95_ms": round(p95(all_lat), 2),
        "read_avg_ms": round(statistics.fmean(reads), 2),
        "read_p95_ms": round(p95(reads), 2),
        "reg_avg_ms": round(statistics.fmean(regs), 2) if regs else "",
        "reg_p95_ms": round(p95(regs), 2) if regs else "",
        "registrations": len(regs),
        "dup_rejected": sum(r["dupes"] for r in res),
        "errors": sum(r["errors"] for r in res),
        "loadgen_cpu_cores": round(sum(r["cpu_s"] for r in res) / duration, 2),
        "utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    }
    for op, _ in C.MIX:
        row[f"{op}_p95_ms"] = round(p95([x for r in res for x in r["lat"][op]]), 2)
    return row


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--target", choices=["baseline", "cluster"], required=True)
    ap.add_argument("--clients", default="1,4,8,16")
    ap.add_argument("--runs", type=int, default=3)
    ap.add_argument("--warmup", type=int, default=10)
    ap.add_argument("--duration", type=int, default=60)
    ap.add_argument("--out", default="/results")
    a = ap.parse_args()

    os.makedirs(a.out, exist_ok=True)
    runs_csv = os.path.join(a.out, f"{a.target}_runs.csv")
    rows = []
    for n in [int(x) for x in a.clients.split(",")]:
        for run in range(1, a.runs + 1):
            row = one_run(a.target, n, run, a.warmup, a.duration)
            rows.append(row)
            print(f"{a.target:8} clients={n:>2} run={run} {row['throughput_ops_s']:>8} ops/s "
                  f"avg={row['avg_ms']:>7} ms p95={row['p95_ms']:>7} ms "
                  f"errors={row['errors']} loadgen_cpu={row['loadgen_cpu_cores']}", flush=True)
            with open(runs_csv, "w", newline="") as f:
                w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
                w.writeheader(); w.writerows(rows)
    cleanup(a.target)

    # median of the runs for each client count -> summary table
    summ = []
    for n in sorted({r["clients"] for r in rows}):
        rs = sorted([r for r in rows if r["clients"] == n], key=lambda r: r["throughput_ops_s"])
        med = rs[len(rs) // 2]                       # the median run (by throughput)
        summ.append({"target": a.target, "clients": n,
                     "throughput_ops_s": med["throughput_ops_s"], "avg_ms": med["avg_ms"],
                     "p95_ms": med["p95_ms"], "read_p95_ms": med["read_p95_ms"],
                     "reg_p95_ms": med["reg_p95_ms"], "errors": med["errors"],
                     "loadgen_cpu_cores": med["loadgen_cpu_cores"],
                     "throughput_min": rs[0]["throughput_ops_s"],
                     "throughput_max": rs[-1]["throughput_ops_s"]})
    with open(os.path.join(a.out, f"{a.target}_summary.csv"), "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(summ[0].keys()))
        w.writeheader(); w.writerows(summ)
    print("\nclients  ops/s   avg ms   p95 ms")
    for s in summ:
        print(f"{s['clients']:>7} {s['throughput_ops_s']:>7} {s['avg_ms']:>8} {s['p95_ms']:>8}")


if __name__ == "__main__":
    main()
