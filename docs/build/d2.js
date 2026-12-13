// Deliverable 2: The Distributed Build - 2-page build report
const L = require("./lib");
const { P, H1, H2, B, CAP, TABLE, IMG, cover, doc, save, fmt } = L;

const cmp = L.csv("results/comparison.csv");

const body = [
  H1("Deliverable 2: The Distributed Build"),
  H2("1. What we built"),
  P("The file `cluster/docker-compose.yml` starts the 18 processes of our design: three campus shards (`rsM`, `rsL`, `rsF`, 3 members each), a config replica set and a reference-data replica set (`rsRef`) with one member per campus, and one `mongos` per campus. A one-shot `init` container (`bench/init_cluster.py`, safe to re-run) initiates the five replica sets with campus tags and adds the four shards. It defines zones M, L and F, creates the collections with a validator (`campus` must be M, L or F) and then shards them, so each campus gets its chunk before any data arrives. `riphah_ref` (courses, faculty_public) lives on `shardRef`; `riphah_hr.faculty_payroll` lives on `shardM` only. We loaded the same 272,100 documents as the baseline through `router-m` in 25 s. From a fresh clone the whole build is `docker compose up -d --build` plus one generate command (README)."),

  H2("2. Distribution: deliberately uneven"),
  TABLE(["Shard", "students", "enrollments", "Share of data", "Chunks (stud. + enr.)"], [
    ["shardM (Main)", "15,000", "120,000", "50%", "1 + 1"],
    ["shardL (Lahore)", "9,000", "72,000", "30%", "1 + 1"],
    ["shardF (Faisalabad)", "6,000", "48,000", "20%", "1 + 1"],
    ["shardRef", "0", "0", "0%", "0"],
  ], [2400, 1500, 1600, 1800, 1726], { align: [undefined, "right", "right", "right", "center"] }),
  CAP("Table: getShardDistribution() for both collections (results/logs/d2_evidence.txt)."),
  P("The split is 50 / 30 / 20, not even, and that is the design working: the zones pin every student to their own campus, so each shard holds exactly its campus's share and receives the same share of the load. The balancer cannot even it out because a chunk may only live in its zone. Each zone holds one chunk because MongoDB 7.0 no longer auto-splits small chunks: 11 MB is far below the 128 MB chunk size. **A mistake we found and fixed:** our first zone ranges left gaps between campuses. An empty gap chunk landed on `shardRef`, so every scatter query also visited it, and a boundary at `{campus: \"L\", sid: MaxKey}` made Q1 for Lahore touch two shards. Zones that cover the whole key space with boundaries at `{campus, MinKey}` fixed both."),

  H2("3. Replication inside each shard"),
  P("Counting directly on every member (secondaries read with `secondaryPreferred`) gives identical numbers on all three members of all three shards: 15,000 / 120,000 on m1–m3, 9,000 / 72,000 on l1–l3 and 6,000 / 48,000 on f1–f3. The reference set has 900 courses and 1,200 faculty_public on ref-m, ref-l and ref-f. Salary documents exist on m1, m2 and m3 only (1,200 each) and on no Lahore, Faisalabad or reference node (target T5)."),

  H2("4. Routing: explain() through router-l"),
  TABLE(["Query (share of workload)", "Stage", "Shards", "Rows returned"], [
    ["Q2 `find({campus:\"L\", sid})` (60%)", "SINGLE_SHARD", "shardL", "8"],
    ["Registration insert/update on `{campus, sid, …}` (15%)", "SHARD_WRITE", "shardL", "–"],
    ["Q4 `faculty_public.find({dept})` (20%)", "SINGLE_SHARD", "shardRef (nearest member)", "120"],
    ["Q3 `find({cid:\"L-017\"})` (5%)", "SHARD_MERGE", "all 3 campus shards", "292 = 274 L + 11 M + 7 F"],
    ["Q1 `students.find({campus:\"L\", cgpa<2})` (not in mix)", "SINGLE_SHARD", "shardL", "1,823"],
    ["Q6 `students.find({status:\"Active\"})` (not in mix)", "SHARD_MERGE", "all 3", "23,980"],
  ], [3700, 1500, 2100, 1726]),
  P("Yes, the shard key serves our most frequent query: Q2 and registration (75% of operations) reach only the student's campus shard, and Q4 (20%) reaches one replica set. Only the 5% roster query is scatter-gather, and 94% of its rows (274 of 292) come from the course's own campus, as predicted."),

  H2("5. Benchmark: same script, same mix, same method"),
  TABLE(["Clients", "Baseline ops/s", "Cluster ops/s", "Cluster / baseline", "Avg ms (base → cluster)", "p95 ms (base → cluster)"],
    cmp.map((r) => [r.clients, fmt(r.baseline_ops_s, 1), fmt(r.cluster_ops_s, 1), `${r.cluster_vs_baseline_pct}%`,
      `${r.baseline_avg_ms} → ${r.cluster_avg_ms}`, `${r.baseline_p95_ms} → ${r.cluster_p95_ms}`]),
    [900, 1500, 1400, 1500, 1863, 1863], { align: ["center", "right", "right", "right", "center", "center"] }),
  CAP("Table: median of 3 runs of 60 s each; 0 errors in all 24 runs (results/comparison.csv)."),
  IMG("results/comparison_chart.png", 6.2),

  H2("6. Why the cluster is slower here, and what would change"),
  P("The cluster delivers **24–35% of the baseline throughput** and about 4 times its read p95 at 16 clients. Three causes explain the numbers:"),
  B("**Extra router hop (1 client).** Q2 p95 rises from 0.88 to 2.15 ms: every operation now goes client → mongos → shard → mongos → client, and the router has to look up the chunk owner."),
  B("**Replication work.** A registration waits until 2 of 3 nodes have journaled it: p95 goes from 1.35 to 8.05 ms at 1 client. Each registration is also applied three times, so the secondaries add CPU load the single node never had."),
  B("**Shared CPU (16 clients).** Our machine has 2 cores. During the 16-client run (`docker stats`, results/logs) the three primaries used 54% of one core, the six secondaries 46%, the routers 39%, the reference set 15%, the config servers 5% and the load generator 35%: both cores were full. Only about 1.6 cores did useful database work, against about 1.1 cores for the single node at 2,440 ops/s. That works out to roughly 400 ops per core-second instead of 2,300, because most of the CPU now goes to routing and replication. Throughput flattens from 4 clients up in both systems: the CPU, not the design, is the limit."),
  P("**On separate machines** each campus shard would have its own CPUs, and Q2 and registration never cross shards, so throughput should grow with the number of shards. Replication would run on the secondaries' own cores, and the router hop would cost a LAN round trip, a fraction of a millisecond. Above all, a Lahore user would stop paying today's WAN round trip to Main on every request, which our single-host test cannot show because it adds no network delay. The benchmark therefore measures the cost of distribution honestly, not its benefit.", { after: 0 }),
];

save(doc([...cover("The Distributed Build", "Deliverable 2 – Distributed MongoDB for Riphah University"), ...body],
  "Deliverable 2 · The Distributed Build"), "docs/Deliverable_2_Build_Report.docx");
