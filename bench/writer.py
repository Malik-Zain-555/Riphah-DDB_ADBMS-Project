"""Continuous registration writer used by T1 and T2.

Every write is a registration (enrollment insert) with a unique cid, so each
acknowledged write can later be looked up individually. One CSV line is logged
per attempt:  thread,seq,cid,t_send,t_done,status,detail

  python writer.py --uri mongodb://router-l:27017 --campus L --tag T1-run1 \
                   --w majority --duration 60 --threads 4 --log /results/logs/t1.csv
"""
import argparse
import csv
import random
import threading
import time

from pymongo import MongoClient
from pymongo.errors import PyMongoError
from pymongo.write_concern import WriteConcern

import common as C


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--uri", required=True)
    ap.add_argument("--campus", default="L")
    ap.add_argument("--tag", required=True, help="stored in 'semester' to find these writes later")
    ap.add_argument("--w", default="majority")
    ap.add_argument("--duration", type=float, default=60)
    ap.add_argument("--threads", type=int, default=4)
    ap.add_argument("--wtimeout", type=int, default=5000)
    ap.add_argument("--log", required=True)
    a = ap.parse_args()

    w = int(a.w) if a.w.isdigit() else a.w
    wc = WriteConcern(w=w, j=(w == "majority"), wtimeout=a.wtimeout)
    cli = MongoClient(a.uri, retryWrites=True, serverSelectionTimeoutMS=2000,
                      socketTimeoutMS=8000, connectTimeoutMS=2000)
    coll = cli.riphah.get_collection("enrollments", write_concern=wc)
    sids = C.sids_by_campus()[a.campus]
    rows, lock = [], threading.Lock()
    t_stop = time.time() + a.duration

    def work(tid):
        rng = random.Random(tid)
        seq = 0
        while time.time() < t_stop:
            seq += 1
            cid = f"{a.tag}-{tid}-{seq:06d}"
            t0 = time.time()
            try:
                coll.insert_one({"campus": a.campus, "sid": rng.choice(sids), "cid": cid,
                                 "semester": a.tag, "grade": None, "t_send": t0})
                st, det = "ok", ""
            except PyMongoError as e:
                st, det = "error", type(e).__name__ + ": " + str(e).split(",")[0][:120]
            t1 = time.time()
            with lock:
                rows.append((tid, seq, cid, f"{t0:.6f}", f"{t1:.6f}", st, det))
            if st == "error":
                time.sleep(0.05)          # do not spin while there is no primary

    ths = [threading.Thread(target=work, args=(i,)) for i in range(a.threads)]
    for t in ths:
        t.start()
    for t in ths:
        t.join()
    rows.sort(key=lambda r: float(r[4]))
    with open(a.log, "w", newline="") as f:
        wr = csv.writer(f)
        wr.writerow(["thread", "seq", "cid", "t_send", "t_done", "status", "detail"])
        wr.writerows(rows)
    ok = sum(r[5] == "ok" for r in rows)
    print(f"writer {a.tag}: attempts={len(rows)} acknowledged={ok} errors={len(rows) - ok}")


if __name__ == "__main__":
    main()
