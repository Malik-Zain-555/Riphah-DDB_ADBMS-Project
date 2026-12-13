#!/usr/bin/env bash
# Deliverable 2 evidence: distribution, replication, routing (explain) and payroll placement.
# Usage: tests/d2_evidence.sh            -> results/logs/d2_evidence.txt
. "$(dirname "$0")/lib.sh"
OUT="$LOGDIR/d2_evidence.txt"
exec > >(tee "$OUT") 2>&1
sh_r() { docker exec router-m mongosh --quiet --eval "$1"; }

echo "================ 1. shards, zones and chunk placement ================"
sh_r 'db.getSiblingDB("config").shards.find().forEach(s => print(s._id.padEnd(9), s.host, " zones:", JSON.stringify(s.tags||[])))'
sh_r 'db.getSiblingDB("config").tags.find({}, {_id:0}).sort({ns:1, min:1}).forEach(t => print(t.ns.padEnd(19), "zone", t.tag, EJSON.stringify(t.min), "->", EJSON.stringify(t.max)))'
sh_r 'db.getSiblingDB("config").databases.find().forEach(d => print("database", d._id.padEnd(11), "primary shard:", d.primary))'

echo; echo "================ 2. getShardDistribution() ================"
for c in students enrollments; do
  echo "---- riphah.$c"; sh_r "db.getSiblingDB('riphah').$c.getShardDistribution()"
done

echo; echo "================ 3. replication inside each shard: counts on every member ================"
for s in M L F; do
  for c in $(members_of $s); do
    docker exec "$c" mongosh --quiet --eval '
      db.getMongo().setReadPref("secondaryPreferred");
      const r = db.getSiblingDB("riphah"); const h = db.hello();
      print(h.me.padEnd(10), (h.isWritablePrimary ? "PRIMARY  " : "SECONDARY"),
            "students =", r.students.countDocuments({}), " enrollments =", r.enrollments.countDocuments({}))'
  done; echo
done
for c in $(members_of REF); do
  docker exec "$c" mongosh --quiet --eval '
    db.getMongo().setReadPref("secondaryPreferred"); const h = db.hello(); const r = db.getSiblingDB("riphah_ref");
    print(h.me.padEnd(10), (h.isWritablePrimary ? "PRIMARY  " : "SECONDARY"), "courses =", r.courses.countDocuments({}),
          " faculty_public =", r.faculty_public.countDocuments({}))'
done

echo; echo "================ 4. routing: explain() through router-l ================"
docker exec router-l mongosh --quiet --eval '
const r = db.getSiblingDB("riphah");
const sidL = r.students.find({campus: "L"}).sort({_id: 1}).limit(1).next()._id;   // first Lahore student
print("using Lahore student sid =", sidL);
function show(label, ex) {
  const w = ex.queryPlanner.winningPlan;
  const shards = (w.shards || []).map(s => s.shardName);
  const ess = ex.executionStats;
  print(label.padEnd(44), "stage:", w.stage.padEnd(13), "shards:", JSON.stringify(shards),
        " docsReturned:", ess.nReturned, " totalDocsExamined:", ess.totalDocsExamined);
  if (shards.length > 1)
    print("".padEnd(44), "rows per shard:", JSON.stringify(Object.fromEntries(
      (ess.executionStages.shards || []).map(s => [s.shardName, s.executionStages ? s.executionStages.nReturned : s.nReturned]))));
}
show("Q2  enrollments.find({campus:\"L\", sid})", r.enrollments.find({campus: "L", sid: sidL}).explain("executionStats"));
show("Q3  enrollments.find({cid:\"L-017\"})",   r.enrollments.find({cid: "L-017"}).explain("executionStats"));
show("Q1  students.find({campus:\"L\", cgpa<2})", r.students.find({campus: "L", cgpa: {$lt: 2.0}}).explain("executionStats"));
show("Q6  students.find({status:\"Active\"})",   r.students.find({status: "Active"}).explain("executionStats"));
const ref = db.getSiblingDB("riphah_ref");
show("Q4  faculty_public.find({dept:\"CS\"})",   ref.faculty_public.find({dept: "CS"}).explain("executionStats"));
const u = r.runCommand({explain: {update: "enrollments", updates: [{q: {campus: "L", sid: sidL, cid: "L-001", semester: "X"}, u: {$set: {grade: "A"}}}]}, verbosity: "queryPlanner"});
print("REG insert/update {campus:\"L\", sid, ...}".padEnd(44), "stage:", u.queryPlanner.winningPlan.stage.padEnd(13), "shards:", JSON.stringify(u.queryPlanner.winningPlan.shards.map(s => s.shardName)));
'

echo; echo "================ 5. where do salary / bank_account exist? (direct to every data node) ================"
for c in m1 m2 m3 l1 l2 l3 f1 f2 f3 ref-m ref-l ref-f; do
  docker exec "$c" mongosh --quiet --eval '
    db.getMongo().setReadPref("secondaryPreferred"); let n = 0, where = [];
    db.adminCommand({listDatabases: 1}).databases.forEach(d => {
      if (["admin","local","config"].includes(d.name)) return;
      const x = db.getSiblingDB(d.name);
      x.getCollectionNames().forEach(c => { const k = x[c].countDocuments({salary: {$exists: true}}); if (k) { n += k; where.push(d.name + "." + c); } });
    });
    print(db.hello().me.padEnd(12), "docs with salary:", String(n).padStart(5), where.join(","))'
done
echo "== written to $OUT"
