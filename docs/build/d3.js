// Deliverable 3: Break It & Prove It - final report (max 5 pages)
const L = require("./lib");
const { P, H1, H2, B, N, CAP, TABLE, IMG, cover, doc, save, fmt, json, glob1 } = L;

const t1 = ["L", "M", "F"].map((s) => ({ s, ...json(glob1("results/logs", new RegExp(`^T1-${s}-.*-summary\\.json$`))) }));
const newp = { L: "l1 → l2", M: "m1 → m3", F: "f1 → f3" };
const t2 = {};
for (const w of ["w1", "wmajority"]) for (const side of ["local", "router"])
  t2[`${w}-${side}`] = json(glob1("results/logs", new RegExp(`^T2-${w}-L-.*-${side}-summary\\.json$`)));
const iso = (w) => (t2[`${w}-local`].fault_to_s - t2[`${w}-local`].fault_from_s).toFixed(1);
const t3 = json(glob1("results/logs", /^T3-.*\.json$/));
const avg = (r, k) => (r.detail.reduce((a, d) => a + d[k], 0) / r.detail.length).toFixed(1);
const GREEN = "DFF1E4", AMBER = "FFF1CC", RED = "F9DCD6";

const t2rows = [];
for (const [w, lab] of [["w1", "w: 1"], ["wmajority", "w: \"majority\""]]) for (const [side, sl] of [["local", "isolated side (app next to old primary)"], ["router", "majority side (through router-l)"]]) {
  const d = t2[`${w}-${side}`];
  t2rows.push([lab, sl, fmt(d.before_fault.acknowledged) + " / " + fmt(d.before_fault.survived),
    fmt(d.during_fault.acknowledged) + " / " + fmt(d.during_fault.survived),
    fmt(d.after_fault.acknowledged) + " / " + fmt(d.after_fault.survived), fmt(d.acknowledged_lost)]);
}

const body = [
  H1("Deliverable 3: Break It & Prove It"),
  P("All tests ran on the cluster from Deliverable 2, loaded with the same 272,100 documents. Every test is a script in `tests/`, and every script writes its console output and a raw CSV line per write to `results/logs/`. The critical operation is registration: an enrollment insert with `w: \"majority\", j: true`. Each test write has a unique course id, so `bench/verify.py` can check every acknowledged write against what is actually stored, read back with `readConcern: \"majority\"`."),

  H2("1. T1: primary failure under load"),
  P("Four writer threads insert registrations through the campus router for 60 s. After 15 s, `tests/t1_primary_failure.sh <shard>` finds the shard's current primary (by asking every member, so the instructor can pick any shard) and runs `docker compose kill` on it. We ran it on all three shards."),
  TABLE(["Shard", "Primary killed → elected", "Acknowledged", "Stored", "Ack. but lost", "Longest pause", "Client errors"],
    t1.map((d) => [d.s, newp[d.s], fmt(d.acknowledged), fmt(d.stored), String(d.acknowledged_lost), d.longest_pause_s.toFixed(1) + " s", String(d.errors)]),
    [800, 2100, 1350, 1200, 1250, 1250, 1076], { align: ["center", "center", "right", "right", "center", "center", "center"] }),
  IMG("results/t1_timeline.png", 5.6),
  CAP("Figure: T1 on shard L; acknowledged registrations per second, with the kill marked (results/t1_timeline.png)."),
  P("**Result.** No acknowledged write was lost on any shard (57,378 acknowledged, 57,378 stored). The longest pause was 10.2–11.4 s. That is the 10 s election timeout plus about 1 s for the vote and for the router to find the new primary. The client saw **no errors at all**: the router held the writes and retryable writes resent the ones in flight, so a crash looked like a pause, not a failure. After `docker compose start`, the old primary caught up to the same document count as the others. On shard L it then took the primary role back, because we gave the first member priority 2; that causes a second, short election (see recommendations)."),

  H2("2. T2: network partition, w: 1 versus w: \"majority\""),
  P("`tests/t2_partition.sh` isolates shard L's **primary** with `docker network disconnect` (for 45.0 s with w: 1 and 40.9 s with w: \"majority\") while two writers register students. The isolated writer shares the primary's network namespace, so it is an application server stranded on the minority side with the old primary. The other writes through `router-l` on the majority side. Below, each cell gives acknowledged / survived after reconnection."),
  TABLE(["Setting", "Writer", "Before cut", "During partition", "After reconnect", "Ack. but lost"], t2rows,
    [1250, 2850, 1350, 1450, 1350, 776], { align: [undefined, undefined, "center", "center", "center", "center"],
      fills: [[null, null, null, RED, null, RED], [null, null, null, null, null, AMBER], [null, null, null, GREEN, null, GREEN], [null, null, null, null, null, GREEN]] }),
  IMG("results/t2_timeline.png", 6.1),
  P("**With w: 1**, the isolated primary kept acknowledging registrations for about 10 s, until it noticed it had lost the majority and stepped down. Freed from waiting for replication, it even sped up to about 2,800 writes/s. Meanwhile l2 was elected on the majority side. When l1 reconnected, it rolled back everything the others never received (MongoDB saved the documents to `/data/db/rollback`). **All 12,125 writes acknowledged during the partition were lost.** So were 74 writes acknowledged just before the cut that had not reached a secondary yet, and 1 such write sent through the router: w: 1 is unsafe even on the 'good' side. **With w: \"majority\"**, the isolated side acknowledged nothing during the partition: its first writes timed out (`WTimeoutError`/`WriteConcernError`) and the rest were refused (`NotPrimaryError`). Nothing acknowledged was lost on either side. The majority side paused for 10.9 s and then carried on. **Our design uses w: \"majority\", j: true for registration**: a registration that is refused can be retried, but one that is confirmed and later rolled back is a student who believes they are enrolled and is not (consistency over availability, as stated in Deliverable 1)."),

  H2("3. T3: correctness under concurrency"),
  P("`bench/t3_concurrency.py` releases 16 clients at the same instant (a thread barrier, clients spread over the three routers), 30 rounds per case. Rule A: a student is never registered twice for the same course and semester. Rule B (extra): a 3-seat section is never oversold. The unsafe versions read first and then write; no artificial delay was added."),
  TABLE(["Rule", "Version", "Operation", "Rounds broken", "Result per round"], [
    ["A no double registration", "unsafe", "`find_one` then `insert_one` (no unique index)", `${t3[0].rounds_violated} / ${t3[0].rounds}`, `avg ${avg(t3[0], "stored")} copies (max ${t3[0].max_copies_of_one_registration})`],
    ["A no double registration", "safe", "`insert_one`, unique `{campus,sid,cid,semester}`, w: majority", `${t3[1].rounds_violated} / ${t3[1].rounds}`, "exactly 1 copy; 15 clients get DuplicateKey"],
    ["B never oversold (3 seats)", "unsafe", "read `seats`, then `$set: seats − 1`", `${t3[2].rounds_oversold} / ${t3[2].rounds}`, `avg ${avg(t3[2], "students_enrolled")} students in 3 seats; counter ended at 0–2`],
    ["B never oversold (3 seats)", "safe", "`findOneAndUpdate({_id, seats: {$gt: 0}}, {$inc: {seats: -1}})`, w: majority", `${t3[3].rounds_oversold} / ${t3[3].rounds}`, "exactly 3 students, counter 0"],
  ], [2000, 900, 3300, 1100, 1726], { fills: [[null, RED, null, RED], [null, GREEN, null, GREEN], [null, RED, null, RED], [null, GREEN, null, GREEN]] }),
  P("Without the safeguard both rules broke in **every** round: all 16 clients passed the check before any of them wrote. With the safeguard both held in every round, because the check and the write happen as **one atomic step on one document** (the unique index, or the conditional update). Note that `w: \"majority\"` alone does not prevent this race: it decides how durable a write is, not whether two clients can act on the same stale read. One limit remains: in rule B the seat counter (reference shard) and the enrollment (campus shard) are two separate writes, so a crash between them leaves a seat taken with no enrollment. A multi-document transaction or a compensating `$inc` would close that gap."),

  H2("4. T4: single points of failure"),
  TABLE(["Still a single point of failure", "Why", "How production would remove it"], [
    ["The campus router (mongos)", "Each campus's application knows only its own router. **Tested:** with `router-l` killed for 20 s, a Lahore probe that knew only router-l failed for **22.1 s** (14 of 245 requests). A probe that listed `router-l,router-m` had **0 failures in 449**.", "Two or more routers per campus behind a load balancer, or a `mongos` on every application server, and several routers in every connection string."],
    ["The single host", "All 18 processes share one laptop, one Docker engine, one disk and one virtual network: three replicas are only logical copies.", "Separate machines (or VMs on separate hosts) per member, with each shard's members on different power and network paths."],
    ["Each campus as a site", "All three members of a shard sit in its campus: a campus power or WAN outage takes that campus's data offline for everyone, and payroll exists only at Main.", "Keep 2 members in the campus (local majority for writes) and a third in another campus, plus encrypted off-site backups for payroll."],
  ], [2000, 3700, 3326]),
  P("Not single points of failure: the config servers (3 members across campuses, and routers keep working from their cached routing table) and the reference set (3 members, read from the nearest one)."),

  H2("5. Scorecard against the Deliverable 1 targets"),
  TABLE(["Target (Deliverable 1)", "Evidence", "Status"], [
    ["1. No acknowledged registration lost when one node fails (RPO = 0)", "T1 on 3 shards: 57,378 acknowledged, 57,378 stored. T2 with w: majority: 0 lost on both sides. (With w: 1, 12,199 lost.)", "Met"],
    ["2. Registration pause ≤ 15 s after a primary fails (RTO)", "Longest pause 10.2 / 10.4 / 11.4 s in T1; 10.9 s on the majority side in T2; no client errors.", "Met"],
    ["3. Q2 and registration each touch exactly one shard", "explain(): Q2 SINGLE_SHARD shardL, registration SHARD_WRITE shardL (Deliverable 2).", "Met"],
    ["4. At 16 clients ≥ 80% of baseline throughput, read p95 ≤ 1.5× baseline", "664 vs 2,440 ops/s = 27%; read p95 53.5 vs 12.9 ms = 4.2×. Cause: 18 processes on 2 cores, replication and router hop (Deliverable 2).", "Not met"],
    ["5. Salary and bank account only on Main's nodes", "1,200 salary documents on m1, m2, m3; 0 on the 6 other shard nodes and 3 reference nodes.", "Met"],
  ], [3000, 4826, 1200], { fills: [[null, null, GREEN], [null, null, GREEN], [null, null, GREEN], [null, null, RED], [null, null, GREEN]] }),
  P("Four of five targets are met. Target 4 was wrong for our test bed, not for the design: a cluster that shares 2 cores with its own replicas and routers cannot match one process that has those cores to itself. We should have set it per core, or planned to measure on separate machines."),

  H2("6. Recommendations and main lessons"),
  N("Keep `w: \"majority\", j: true` for registrations and read a student's own data from the primary or with `readConcern: \"majority\"`; never use w: 1 for anything a student is told is confirmed."),
  N("List at least two routers in every campus connection string (one line of configuration that removed a 22 s outage in T4)."),
  N("Give the members of a shard equal priority, so a recovered node does not force a second election to take the primary role back."),
  N("Before production, re-run the benchmark on separate machines with simulated WAN delay (`tc netem`) to measure locality, the benefit our single laptop could not show. Add an index on `cgpa` for Q1, which currently scans 9,000 documents."),
  P("**Lessons.** (1) Check routing with `explain()`, not by assumption: our first zone ranges looked right but sent Q1 to two shards and every scatter query to an empty chunk. (2) The fastest number in the project, about 2,800 writes/s with w: 1, came from the writes that were all thrown away. (3) Durability and isolation are different problems: majority write concern kept data safe through crashes, but only a single atomic conditional update kept the seat count right. (4) Retryable writes through the router turned a primary crash into a short pause instead of errors the application has to handle.", { after: 0 }),
];

save(doc([...cover("Break It & Prove It", "Deliverable 3 – Final Report – Distributed MongoDB for Riphah University"), ...body],
  "Deliverable 3 · Break It & Prove It"), "docs/Deliverable_3_Final_Report.docx");
