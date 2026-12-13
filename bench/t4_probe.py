"""T4 probe: a Lahore office doing Q2 + registration every 100 ms; logs every attempt.
  python t4_probe.py --uri mongodb://router-l:27017 --label single-router --duration 45
"""
import argparse, csv, random, time
from pymongo import MongoClient
from pymongo.errors import PyMongoError
from pymongo.write_concern import WriteConcern
import common as C

ap = argparse.ArgumentParser()
ap.add_argument("--uri", required=True); ap.add_argument("--label", required=True)
ap.add_argument("--duration", type=float, default=45); ap.add_argument("--log", required=True)
a = ap.parse_args()
cli = MongoClient(a.uri, serverSelectionTimeoutMS=1500, socketTimeoutMS=3000, connectTimeoutMS=1000)
coll = cli.riphah.get_collection("enrollments", write_concern=WriteConcern(w="majority"))
sids = C.sids_by_campus()["L"]; rng = random.Random(1)
rows, t_end, seq = [], time.time() + a.duration, 0
while time.time() < t_end:
    seq += 1; t0 = time.time()
    try:
        list(coll.find({"campus": "L", "sid": rng.choice(sids)}))
        coll.insert_one({"campus": "L", "sid": rng.choice(sids), "cid": f"{a.label}-{seq}",
                         "semester": "T4-" + a.label})
        st = "ok"
    except PyMongoError as e:
        st = "error:" + type(e).__name__
    rows.append((f"{t0:.3f}", f"{time.time():.3f}", st))
    time.sleep(max(0, 0.1 - (time.time() - t0)))
with open(a.log, "w", newline="") as f:
    w = csv.writer(f); w.writerow(["t_send", "t_done", "status"]); w.writerows(rows)
oks = [float(r[1]) for r in rows if r[2] == "ok"]
gap = max((oks[i + 1] - oks[i] for i in range(len(oks) - 1)), default=0)
print(f"probe {a.label:16} attempts={len(rows)} ok={len(oks)} failed={len(rows) - len(oks)} "
      f"longest_outage_s={gap:.1f}")
