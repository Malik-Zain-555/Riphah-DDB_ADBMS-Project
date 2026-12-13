"""Configures the 18-process cluster. Safe to run more than once.

1. initiate 5 replica sets (cfgRS, rsM, rsL, rsF, rsRef), members tagged by campus
2. add the 4 shards through router-m
3. zones: campus M/L/F -> shardM/shardL/shardF
4. shard riphah.students {campus, _id} and riphah.enrollments {campus, sid}
5. riphah_ref (courses, faculty_public) lives on shardRef (one member per campus)
   riphah_hr (faculty_payroll) lives on shardM only
"""
import time

from bson import MinKey, MaxKey
from pymongo import MongoClient
from pymongo.errors import OperationFailure, PyMongoError

RS = {
    "cfgRS": [("cfg-m", "M"), ("cfg-l", "L"), ("cfg-f", "F")],
    "rsM": [("m1", "M"), ("m2", "M"), ("m3", "M")],
    "rsL": [("l1", "L"), ("l2", "L"), ("l3", "L")],
    "rsF": [("f1", "F"), ("f2", "F"), ("f3", "F")],
    "rsRef": [("ref-m", "M"), ("ref-l", "L"), ("ref-f", "F")],
}
SHARDS = {"shardM": "rsM", "shardL": "rsL", "shardF": "rsF", "shardRef": "rsRef"}
ZONE = {"M": "shardM", "L": "shardL", "F": "shardF"}


def direct(host):
    return MongoClient(f"mongodb://{host}:27017/?directConnection=true",
                       serverSelectionTimeoutMS=3000)


def wait_up(host, timeout=180):
    t = time.time()
    while time.time() - t < timeout:
        try:
            direct(host).admin.command("ping"); return
        except PyMongoError:
            time.sleep(1)
    raise SystemExit(f"{host} did not start")


def initiate(name, members):
    c = direct(members[0][0])
    try:
        c.admin.command("replSetGetStatus")
        print(f"  {name}: already initiated"); return
    except OperationFailure:
        pass
    cfg = {"_id": name, "members": []}
    if name == "cfgRS":
        cfg["configsvr"] = True
    for i, (host, campus) in enumerate(members):
        m = {"_id": i, "host": f"{host}:27017", "tags": {"campus": campus}}
        if name == "rsRef":                      # Main preferred as primary copy
            m["priority"] = 2 if campus == "M" else 1
        if name.startswith("rs") and name != "rsRef":
            m["priority"] = 2 if i == 0 else 1   # first member preferred (m1, l1, f1)
        cfg["members"].append(m)
    c.admin.command("replSetInitiate", cfg)
    print(f"  {name}: initiated {[h for h, _ in members]}")


def wait_primary(name, members, timeout=120):
    t = time.time()
    while time.time() - t < timeout:
        for host, _ in members:
            try:
                if direct(host).admin.command("hello").get("isWritablePrimary"):
                    print(f"  {name}: primary is {host}"); return host
            except PyMongoError:
                pass
        time.sleep(1)
    raise SystemExit(f"{name}: no primary")


def main():
    print("waiting for mongod processes ...")
    for members in RS.values():
        for host, _ in members:
            wait_up(host)
    print("initiating replica sets ...")
    for name, members in RS.items():
        initiate(name, members)
    for name, members in RS.items():
        wait_primary(name, members)

    print("waiting for router-m ...")
    wait_up("router-m")
    r = MongoClient("mongodb://router-m:27017", serverSelectionTimeoutMS=60000)
    adm = r.admin
    existing = {s["_id"] for s in adm.command("listShards")["shards"]}
    for shard, rs in SHARDS.items():
        if shard not in existing:
            hosts = ",".join(f"{h}:27017" for h, _ in RS[rs])
            adm.command("addShard", f"{rs}/{hosts}", name=shard)
            print(f"  added {shard} ({rs})")

    # databases and their primary shards
    for db, primary in (("riphah", "shardM"), ("riphah_ref", "shardRef"), ("riphah_hr", "shardM")):
        try:
            adm.command("enableSharding", db, primaryShard=primary)
        except OperationFailure as e:
            print("  enableSharding", db, e.details.get("errmsg"))
        cur = r.config.databases.find_one({"_id": db})["primary"]
        if cur != primary:
            adm.command("movePrimary", db, to=primary)
        print(f"  database {db:11} primary shard = {primary}")

    # zones: one per campus
    for campus, shard in ZONE.items():
        adm.command("addShardToZone", shard, zone=campus)
    # Zone ranges cover the WHOLE key space (sorted F < L < M), so every chunk of the
    # campus collections sits on a campus shard and none lands on shardRef. Boundaries are
    # at {campus, MinKey}, so all keys of one campus fall inside one zone range:
    #   F: {MinKey} .. {L, MinKey}   L: {L, MinKey} .. {M, MinKey}   M: {M, MinKey} .. {MaxKey}
    # The only allowed values are M, L and F (collection validator below).
    for coll, second in (("riphah.students", "_id"), ("riphah.enrollments", "sid")):
        bounds = [({"campus": MinKey(), second: MinKey()}, {"campus": "L", second: MinKey()}, "F"),
                  ({"campus": "L", second: MinKey()}, {"campus": "M", second: MinKey()}, "L"),
                  ({"campus": "M", second: MinKey()}, {"campus": MaxKey(), second: MaxKey()}, "M")]
        for lo, hi, zone in bounds:
            adm.command("updateZoneKeyRange", coll, min=lo, max=hi, zone=zone)

    db = r.riphah
    for c in ("students", "enrollments"):
        if c not in db.list_collection_names():
            db.create_collection(c, validator={"campus": {"$in": ["M", "L", "F"]}})
    db.students.create_index([("campus", 1), ("_id", 1)])
    db.enrollments.create_index([("campus", 1), ("sid", 1)])
    db.enrollments.create_index([("campus", 1), ("sid", 1), ("cid", 1), ("semester", 1)],
                                unique=True, name="uniq_registration")
    db.enrollments.create_index([("cid", 1)], name="cid_1")
    sharded = {c["_id"] for c in r.config.collections.find()}
    for coll, key in (("riphah.students", {"campus": 1, "_id": 1}),
                      ("riphah.enrollments", {"campus": 1, "sid": 1})):
        if coll not in sharded:
            adm.command("shardCollection", coll, key=key)
            print(f"  sharded {coll} on {key}")
    r.riphah_ref.faculty_public.create_index([("dept", 1)], name="dept_1")
    r.riphah_ref.create_collection("courses") if "courses" not in r.riphah_ref.list_collection_names() else None
    r.riphah_hr.create_collection("faculty_payroll") if "faculty_payroll" not in r.riphah_hr.list_collection_names() else None

    for coll in ("riphah.students", "riphah.enrollments"):
        chunks = list(r.config.chunks.aggregate([
            {"$lookup": {"from": "collections", "localField": "uuid", "foreignField": "uuid", "as": "c"}},
            {"$match": {"c._id": coll}}, {"$group": {"_id": "$shard", "n": {"$sum": 1}}}]))
        print(f"  chunks of {coll}: { {c['_id']: c['n'] for c in chunks} }")
    print("CLUSTER READY")


if __name__ == "__main__":
    main()
