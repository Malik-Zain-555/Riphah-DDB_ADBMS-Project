// Deliverable 1: Design & Baseline (our original text, with the measured baseline filled in)
const L = require("./lib");
const { P, H1, H2, B, CAP, TABLE, IMG, cover, doc, save, csv, fmt } = L;

const base = L.csv("results/baseline_summary.csv");

const body = [
  H1("Deliverable 1: Design & Baseline – Distributed MongoDB for Riphah University"),
  H2("1. Scenario and data model"),
  P("Riphah University serves three campuses (Main, Lahore, Faisalabad) from one database at Main: every Lahore and Faisalabad request crosses the WAN, and one failure at Main stops all three campuses. We move it to a sharded, replicated MongoDB cluster and first measure a single-node baseline. Scenario, sizes and query frequencies come from our earlier fragmentation design."),
  TABLE(["Collection", "Documents", "Notes"], [
    ["students", "30,000", "50% Main, 30% Lahore, 20% Faisalabad; name, campus, program, cgpa, status"],
    ["enrollments", "240,000", "8 per student; 5% are cross-campus electives; each carries the student's campus"],
    ["courses", "900", "450 Main, 270 Lahore, 180 Faisalabad"],
    ["faculty", "1,200", "includes salary and bank_account (sensitive)"],
  ], [1700, 1300, 6026]),
  P("The seeded generator (`bench/generate.py`, seed 57113) creates **272,100 documents**, above the 200,000 minimum, identical on every clone. Indexes: unique `{campus, sid, cid, semester}` on enrollments (blocks a double registration, serves Q2), `{cid}` on enrollments, `{dept}` on faculty.", { after: 60 }),

  H2("2. Workload definition"),
  P("The workload is 85% reads and 15% critical writes; keys are chosen uniformly at random."),
  TABLE(["Operation", "Share", "MongoDB call", "Our query"], [
    ["Student's enrollments", "60%", "`enrollments.find({campus, sid})` (~8 docs)", "Q2, 5,000 a day"],
    ["Faculty directory", "20%", "`faculty.find({dept})` (~120 docs)", "Q4, 2,000 a day"],
    ["Course roster", "5%", "`enrollments.find({cid})` (~267 docs)", "Q3, 300 a day"],
    ["Registration (critical)", "15%", "`enrollments.insert_one(...)` with `w: \"majority\", j: true`", "new"],
  ], [2100, 800, 4126, 2000]),
  P("The read shares keep the order and rough proportions of the daily frequencies (about 68 : 27 : 4). We add registration because replication and sharding make writes more expensive (majority acknowledgement, journal flush) and the first week of a term is write-heavy; 15% stresses writes without hiding the read-heavy pattern. Q1, Q5 and Q6 run 47 times a day together and are left out. The same script (`bench/run_bench.py`) and mix are reused in Deliverables 2 and 3."),

  H2("3. Targets (fixed before building)"),
  TABLE(["#", "Target", "How Deliverable 3 checks it"], [
    ["T1", "No acknowledged registration is lost when any one node fails (RPO = 0)", "Kill a primary under load; compare acknowledged inserts with stored documents"],
    ["T2", "Registration pause after a primary fails is at most 15 s (RTO): 10 s default election timeout plus 5 s for the driver", "Time from the kill to the first successful insert"],
    ["T3", "Q2 and registration each touch exactly one shard", "`explain()` shows single-shard targeting"],
    ["T4", "At 16 clients the cluster keeps at least 80% of baseline throughput, with read p95 at most 1.5 times baseline", "Same script and mix"],
    ["T5", "Salary and bank account exist only on Main's nodes", "Query the other campuses' nodes and find none"],
  ], [600, 4600, 3826]),
  P("Everything runs on one host, so T4 budgets the overhead of the extra router hop and replication instead of promising a speed-up.", { after: 60 }),

  H2("4. Baseline benchmark"),
  P("One MongoDB 7.0 container (limited to 2 CPUs and 2 GB) holds all 272,100 documents. The load script runs 1, 4, 8 and 16 concurrent clients (one process each, sending its next operation as soon as the last returns): 10 s of warm-up is discarded, then 60 s is measured, 3 runs per client count, and the table reports the median run. Keys come from a seeded generator and registrations are deleted after each run, so every run starts from the same data. We record throughput, average latency and p95 latency (nearest-rank), plus the CPU the load generator uses. To run it: `cd baseline`, `docker compose up -d --build`, then the generate and `run_bench.py` commands in the README."),
  TABLE(["Clients", "Throughput (ops/s)", "Avg latency (ms)", "p95 latency (ms)", "Range of 3 runs (ops/s)", "Load generator CPU (cores)"],
    base.map((r) => [r.clients, fmt(r.throughput_ops_s, 1), r.avg_ms, r.p95_ms, `${fmt(r.throughput_min)}–${fmt(r.throughput_max)}`, r.loadgen_cpu_cores]),
    [900, 1600, 1500, 1500, 1900, 1626], { align: ["center", "right", "right", "right", "center", "right"] }),
  CAP("Table: single-node baseline, median of 3 runs (raw runs in results/baseline_runs.csv, summary in results/baseline_summary.csv)."),
  IMG("results/baseline_chart.png", 5.6),
  CAP("Figure: baseline throughput and latency; the band shows the minimum to maximum of the 3 runs."),
  P("**What we measured.** Throughput doubles from 1 to 4 clients and then flattens at about **2,500 ops/s**, while latency keeps rising: at 16 clients the average is 6.6 ms and p95 is 12.6 ms. The runs are repeatable (16-client runs within 2,430–2,545 ops/s). Our measurement machine has only 2 CPU cores, which the mongod container shares with the load generator (about 0.9 core from 4 clients up). So the flat line is the CPU limit we expected: the data (well under 100 MB) fits in cache and reads never touch the disk. Registration (with `j: true`) is not the slowest operation here (p95 10.0 ms at 16 clients), because the journal flush on a local SSD is cheap. The roster and faculty queries, which return 120–270 documents, set p95."),
  P("**Expected bottleneck in the cluster.** The same 2 cores will have to run 18 processes. Every registration is written on 3 nodes instead of 1, and every operation passes through a router. We expect the cluster to be slower than the baseline on this laptop and budget for that in T4."),

  H2("5. Distributed design"),
  P("Each campus runs its own shard and router, so the hot operations (Q2 and registration) are served inside the campus, while small shared tables are copied to every campus."),
  IMG("docs/assets/cluster_design.png", 4.7),
  CAP("Figure: cluster design, 3 campuses, 18 processes."),
  P("**Shard key.** `{campus, sid}` on enrollments and `{campus, _id}` on students (`_id` is the student ID), with one zone per campus pinning M, L and F to shard-M, shard-L and shard-F."),
  B("`campus` is in every hot query (the app knows it from the login), so Q2 and registration reach exactly one shard (T3), at the student's own campus."),
  B("`sid` after `campus` lets MongoDB split a campus into many ranges (`campus` alone has only 3 values) and spreads new registrations, so no chunk becomes a hot spot."),
  B("Main's shard holds 50% of the data and takes about 50% of the load, matching demand. Q3 rosters do not contain the key, so they ask all three shards; that is 300 a day, and about 95% of a roster's rows are on the course's own campus."),
  P("**Rejected alternative: hashed `sid`.** It balances data and load perfectly and still targets Q2, but zones cannot follow campuses, so each campus's students sit on all three shards and about two of every three reads and registrations cross the WAN. We give up even balance for locality."),
  P("**Replication.**", { after: 40 }),
  B("Shards: 3-member replica sets (1 primary, 2 secondaries) inside the shard's campus: a local majority, and any one node can fail (T1, T2)."),
  B("Config servers: 3 members, one per campus. Routers: one `mongos` per campus."),
  B("Reference data (`courses`, `faculty_public`): its own 3-member replica set, one member per campus, Main preferred primary. Campuses read the nearest copy (fast, slightly stale), as in our fragmentation design."),
  B("Payroll (`faculty_payroll`): one collection on shard-M only, never copied (T5)."),
  B("Footprint: 18 processes in Compose (9 shard nodes, 3 config, 3 reference, 3 routers), each mongod with a 0.25 GB cache."),

  H2("6. Critical operation: registration"),
  P("Registration inserts one enrollment with write concern `{w: \"majority\", j: true}` and a 5 s operation timeout, so it is acknowledged only after 2 of the shard's 3 nodes have it in their journal. The unique index makes a retry safe: a repeat is rejected, never duplicated."),
  P("**Stance: consistency over availability (CP).** We would rather refuse a registration for a few seconds than acknowledge one that could later disappear. A student's enrollments are read from the primary, so a registration shows at once; the faculty directory and course catalog read the nearest copy and favour availability over freshness."),
  TABLE(["Failure", "What registration does"], [
    ["A shard's primary crashes", "Waits or fails for up to 15 s while the other 2 nodes elect a primary, then succeeds on retry. Nothing acknowledged is lost: it is already on a surviving node."],
    ["A primary is cut off from both secondaries", "It steps down, and registrations on that shard time out until the other two elect a primary. A minority cannot reach `w: \"majority\"`, so it never acknowledges a write that would be rolled back."],
    ["The WAN between campuses is cut", "Registration at every campus keeps working: the shard's 3 nodes and the local router are on the same side. Cross-campus work (rosters with elective students from other campuses, university-wide counts) is incomplete, and reference copies serve local, possibly stale, data."],
  ], [2800, 6226]),
  P("The price: registration on one shard can be refused for up to 15 s in the second case. We accept that over losing an acknowledged registration.", { after: 0 }),
];

save(doc([...cover("Design & Baseline", "Deliverable 1 – Distributed MongoDB for Riphah University"), ...body],
  "Deliverable 1 · Design & Baseline"), "docs/Deliverable_1_Design_and_Baseline.docx");
