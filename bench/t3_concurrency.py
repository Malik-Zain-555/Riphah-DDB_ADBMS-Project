"""T3 - correctness under concurrency.

Rule A (from our design): a student is never registered twice for the same
course in the same semester.
Rule B (seat limit, extra): a course section is never oversold.

For each rule, N clients (threads, spread over the three routers) fire the
critical operation at the same instant (a barrier releases them together).
Each rule is run WITHOUT the safeguard and WITH it.

  unsafe A: read "already registered?" then insert           (check-then-act)
  safe   A: plain insert, unique index {campus,sid,cid,semester}, w:"majority"
  unsafe B: read seats, then write seats-1                    (lost update)
  safe   B: ONE conditional atomic update
            findOneAndUpdate({_id, seats:{$gt:0}}, {$inc:{seats:-1}}), w:"majority"
"""
import argparse
import json
import random
import threading
import time

from pymongo import MongoClient, ReturnDocument
from pymongo.errors import DuplicateKeyError, PyMongoError
from pymongo.write_concern import WriteConcern

import common as C

ROUTERS = ["router-m", "router-l", "router-f"]
MAJ = WriteConcern(w="majority", j=True, wtimeout=5000)


def clients(n):
    pool = [MongoClient(f"mongodb://{r}:27017") for r in ROUTERS]
    return [pool[i % 3] for i in range(n)]


def run_round(n, fn):
    barrier = threading.Barrier(n)
    results = [None] * n

    def go(i):
        barrier.wait()
        try:
            results[i] = fn(i)
        except PyMongoError as e:
            results[i] = "error:" + type(e).__name__

    ths = [threading.Thread(target=go, args=(i,)) for i in range(n)]
    [t.start() for t in ths]
    [t.join() for t in ths]
    return results


def rule_a(mode, rounds, n, tag, think):
    cs = clients(n)
    rng = random.Random(7)
    sids = C.sids_by_campus()["L"]
    if mode == "unsafe":
        colls = [c.riphah.get_collection("t3_unsafe_enroll", write_concern=MAJ) for c in cs]
    else:
        colls = [c.riphah.get_collection("enrollments", write_concern=MAJ) for c in cs]
    violations, detail = 0, []
    for r in range(rounds):
        sid, cid = rng.choice(sids), f"{tag}-A-{r:03d}"
        doc = {"campus": "L", "sid": sid, "cid": cid, "semester": tag}

        def op(i):
            coll = colls[i]
            if mode == "unsafe":
                if coll.find_one({"campus": "L", "sid": sid, "cid": cid, "semester": tag}):
                    return "already"
                time.sleep(think)
                coll.insert_one(dict(doc)); return "registered"
            try:
                coll.insert_one(dict(doc)); return "registered"
            except DuplicateKeyError:
                return "already"
        res = run_round(n, op)
        stored = colls[0].count_documents({"campus": "L", "sid": sid, "cid": cid, "semester": tag})
        if stored > 1:
            violations += 1
        detail.append({"round": r, "registered_ok": res.count("registered"), "stored": stored})
    return {"rule": "A never double-registered", "mode": mode, "clients": n, "rounds": rounds,
            "rounds_violated": violations,
            "max_copies_of_one_registration": max(d["stored"] for d in detail),
            "detail": detail}


def rule_b(mode, rounds, n, tag, seats, think):
    cs = clients(n)
    courses = [c.riphah_ref.get_collection("courses", write_concern=MAJ) for c in cs]
    enr = [c.riphah.get_collection("enrollments", write_concern=MAJ) for c in cs]
    sids = C.sids_by_campus()["L"]
    oversold_rounds, detail = 0, []
    for r in range(rounds):
        cid = f"{tag}-B-{mode}-{r:03d}"
        courses[0].insert_one({"_id": cid, "campus": "L", "title": "T3 test section", "seats": seats})
        picked = random.Random(r).sample(sids, n)

        def op(i):
            if mode == "unsafe":
                d = courses[i].find_one({"_id": cid})
                if d["seats"] <= 0:
                    return "full"
                time.sleep(think)
                courses[i].update_one({"_id": cid}, {"$set": {"seats": d["seats"] - 1}})
            else:
                d = courses[i].find_one_and_update({"_id": cid, "seats": {"$gt": 0}},
                                                   {"$inc": {"seats": -1}},
                                                   return_document=ReturnDocument.AFTER)
                if d is None:
                    return "full"
            enr[i].insert_one({"campus": "L", "sid": picked[i], "cid": cid, "semester": tag})
            return "got_seat"
        res = run_round(n, op)
        got = res.count("got_seat")
        final = courses[0].find_one({"_id": cid})["seats"]
        enrolled = enr[0].count_documents({"cid": cid})
        if enrolled > seats:
            oversold_rounds += 1
        detail.append({"round": r, "seats": seats, "students_enrolled": enrolled,
                       "final_seats_value": final, "got_seat": got})
    return {"rule": "B section never oversold", "mode": mode, "clients": n, "rounds": rounds,
            "seats_per_section": seats, "rounds_oversold": oversold_rounds,
            "max_enrolled": max(d["students_enrolled"] for d in detail), "detail": detail}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--clients", type=int, default=16)
    ap.add_argument("--rounds", type=int, default=30)
    ap.add_argument("--seats", type=int, default=3)
    ap.add_argument("--think-ms", type=float, default=0.0,
                    help="pause between read and write in the UNSAFE versions (default 0)")
    ap.add_argument("--out", default="/results/logs")
    a = ap.parse_args()
    tag = time.strftime("T3-%Y%m%d-%H%M%S")
    think = a.think_ms / 1000
    out = []
    for fn, mode in ((rule_a, "unsafe"), (rule_a, "safe"), (rule_b, "unsafe"), (rule_b, "safe")):
        args = (mode, a.rounds, a.clients, tag) + ((a.seats,) if fn is rule_b else ()) + (think,)
        res = fn(*args)
        res["think_ms"] = a.think_ms
        out.append(res)
        summary = {k: v for k, v in res.items() if k != "detail"}
        print(json.dumps(summary))
    json.dump(out, open(f"{a.out}/{tag}.json", "w"), indent=1)
    print("log:", f"{a.out}/{tag}.json")


if __name__ == "__main__":
    main()
