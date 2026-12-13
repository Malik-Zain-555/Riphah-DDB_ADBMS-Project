"""Compare a writer log with what is really stored in the cluster.

  python verify.py --log /results/logs/t1.csv --tag T1-run1 [--json out.json]

Reports: attempts, acknowledged, stored, acknowledged-but-lost, stored-but-not-
acknowledged, and the longest pause between two acknowledged writes.
"""
import argparse
import csv
import json

from pymongo import MongoClient
from pymongo.read_concern import ReadConcern


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--log", required=True)
    ap.add_argument("--tag", required=True)
    ap.add_argument("--uri", default="mongodb://router-m:27017,router-l:27017,router-f:27017")
    ap.add_argument("--json")
    ap.add_argument("--label", default="")
    ap.add_argument("--window", help="epoch_from,epoch_to of the fault (e.g. the partition)")
    a = ap.parse_args()

    rows = list(csv.DictReader(open(a.log)))
    acked = {r["cid"] for r in rows if r["status"] == "ok"}
    cli = MongoClient(a.uri, serverSelectionTimeoutMS=30000)
    coll = cli.riphah.get_collection("enrollments", read_concern=ReadConcern("majority"))
    stored = {d["cid"] for d in coll.find({"semester": a.tag}, {"cid": 1, "_id": 0})}
    lost = sorted(acked - stored)
    extra = sorted(stored - acked)

    oks = sorted(float(r["t_done"]) for r in rows if r["status"] == "ok")
    gaps = [(oks[i + 1] - oks[i], oks[i], oks[i + 1]) for i in range(len(oks) - 1)]
    t_last = max(float(r["t_done"]) for r in rows)
    if oks and t_last > oks[-1]:            # outage that lasted until the writer stopped
        gaps.append((t_last - oks[-1], oks[-1], t_last))
    pause, p_from, p_to = max(gaps) if gaps else (0, 0, 0)
    errs = [r for r in rows if r["status"] == "error"]
    t0 = min(float(r["t_send"]) for r in rows)
    kinds = {}
    for r in errs:
        k = r["detail"].split(":")[0]
        kinds[k] = kinds.get(k, 0) + 1

    out = {"label": a.label, "tag": a.tag, "attempts": len(rows), "acknowledged": len(acked),
           "errors": len(errs), "stored": len(stored),
           "acknowledged_lost": len(lost), "stored_not_acknowledged": len(extra),
           "longest_pause_s": round(pause, 3),
           "pause_from_s": round(p_from - t0, 3), "pause_to_s": round(p_to - t0, 3),
           "last_ack_s": round(oks[-1] - t0, 3) if oks else None,
           "error_kinds": kinds, "lost_examples": lost[:3]}
    if a.window:
        w0, w1 = (float(x) for x in a.window.split(","))
        okrows = [r for r in rows if r["status"] == "ok"]
        def part(lo, hi):
            ids = {r["cid"] for r in okrows if lo <= float(r["t_done"]) < hi}
            return {"acknowledged": len(ids), "survived": len(ids & stored)}
        out["before_fault"] = part(0, w0)
        out["during_fault"] = part(w0, w1)
        out["after_fault"] = part(w1, 1e12)
        out["fault_from_s"], out["fault_to_s"] = round(w0 - t0, 3), round(w1 - t0, 3)
    for k, v in out.items():
        print(f"  {k:26} {v}")
    if a.json:
        json.dump(out, open(a.json, "w"), indent=2)


if __name__ == "__main__":
    main()
