"""Seeded data generator: 30,000 students, 240,000 enrollments, 900 courses,
1,200 faculty = 272,100 documents, identical on every clone.

  baseline:  python generate.py --target baseline --uri mongodb://mongo:27017
  cluster:   python generate.py --target cluster  --uri mongodb://router-m:27017
"""
import argparse
import random
import time

from pymongo import MongoClient, ASCENDING
from pymongo.write_concern import WriteConcern

import common as C


def students():
    rng = random.Random(C.SEED + 2)
    cmap = C.student_campus_map()
    for sid in range(1, C.N_STUDENTS + 1):
        r = rng.random()
        status = "Active" if r < 0.80 else ("Graduated" if r < 0.95 else "Suspended")
        yield {"_id": sid, "campus": cmap[sid],
               "name": f"{rng.choice(C.FIRST)} {rng.choice(C.LAST)}",
               "program": rng.choice(C.PROGRAMS),
               "cgpa": round(rng.uniform(1.5, 4.0), 2), "status": status}


def enrollments():
    rng = random.Random(C.SEED + 3)
    cmap = C.student_campus_map()
    cids = C.cids_by_campus()
    for sid in range(1, C.N_STUDENTS + 1):
        home = cmap[sid]
        chosen = set()
        while len(chosen) < C.ENROLL_PER_STUDENT:
            if rng.random() < C.CROSS_CAMPUS_RATE:
                other = rng.choice([c for c in C.CAMPUSES if c != home])
                cid = rng.choice(cids[other])
            else:
                cid = rng.choice(cids[home])
            chosen.add((cid, rng.choice(C.SEMESTERS)))
        for cid, sem in sorted(chosen):
            # the enrollment carries the STUDENT's campus (derived fragmentation)
            yield {"campus": home, "sid": sid, "cid": cid, "semester": sem,
                   "grade": rng.choice(["A", "A-", "B+", "B", "B-", "C+", "C", "D", "F"])}


def faculty():
    rng = random.Random(C.SEED + 4)
    for fid in range(1, C.N_FACULTY + 1):
        first, last = rng.choice(C.FIRST), rng.choice(C.LAST)
        yield {"_id": fid, "name": f"{first} {last}",
               "dept": C.DEPTS[(fid - 1) % len(C.DEPTS)],
               "campus": rng.choices(C.CAMPUSES, [5, 3, 2])[0],
               "phone": f"+92-51-{rng.randint(1000000, 9999999)}",
               "email": f"{first.lower()}.{last.lower()}{fid}@riphah.edu.pk",
               "salary": rng.randrange(120_000, 650_000, 5_000),
               "bank_account": f"PK{rng.randint(10, 99)}RIPH{rng.randint(10**15, 10**16 - 1)}"}


PUBLIC = ("_id", "name", "dept", "campus", "phone", "email")
PAYROLL = ("_id", "salary", "bank_account")


def insert_batched(coll, docs, batch=2000):
    buf, n = [], 0
    for d in docs:
        buf.append(d)
        if len(buf) == batch:
            coll.insert_many(buf, ordered=False); n += len(buf); buf = []
    if buf:
        coll.insert_many(buf, ordered=False); n += len(buf)
    return n


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--target", choices=["baseline", "cluster"], required=True)
    ap.add_argument("--uri", required=True)
    ap.add_argument("--drop", action="store_true", help="drop existing data first (baseline)")
    a = ap.parse_args()

    cli = MongoClient(a.uri, serverSelectionTimeoutMS=60000)
    wc = WriteConcern(w="majority")
    db = cli.get_database("riphah", write_concern=wc)
    t0 = time.time()

    if a.target == "baseline":
        if a.drop:
            cli.drop_database("riphah")
        db.enrollments.create_index([("campus", 1), ("sid", 1), ("cid", 1), ("semester", 1)],
                                    unique=True, name="uniq_registration")
        db.enrollments.create_index([("cid", ASCENDING)], name="cid_1")
        db.faculty.create_index([("dept", ASCENDING)], name="dept_1")
        ref = db
        payroll = None
        fac_coll = db.faculty
    else:
        ref = cli.get_database("riphah_ref", write_concern=wc)
        payroll = cli.get_database("riphah_hr", write_concern=wc).faculty_payroll
        fac_coll = ref.faculty_public

    if db.students.estimated_document_count() > 0:
        print("data already loaded:", db.students.estimated_document_count(), "students - skipping")
        return

    n = insert_batched(db.students, students());      print(f"students     {n:>7}")
    n = insert_batched(db.enrollments, enrollments()); print(f"enrollments  {n:>7}")
    n = insert_batched(ref.courses, C.courses());     print(f"courses      {n:>7}")
    fac = list(faculty())
    if payroll is None:                                # baseline: one full faculty collection
        n = insert_batched(fac_coll, fac)
    else:                                              # cluster: vertical fragmentation
        n = insert_batched(fac_coll, ({k: f[k] for k in PUBLIC} for f in fac))
        insert_batched(payroll, ({k: f[k] for k in PAYROLL} for f in fac))
    print(f"faculty      {n:>7}")
    total = (db.students.count_documents({}) + db.enrollments.count_documents({})
             + ref.courses.count_documents({}) + fac_coll.count_documents({}))
    print(f"TOTAL        {total:>7} documents in {time.time() - t0:.1f}s")


if __name__ == "__main__":
    main()
