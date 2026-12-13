# Distributed MongoDB for Riphah University

Advanced Database Systems project: **Design, Build, and Break a Distributed Database**
Zain Ali (57113), Ehtisham Hussain (56305). Instructor: Mr Abdul Mateen.

Three campuses (Main, Lahore, Faisalabad) move from one database at Main to a sharded,
replicated MongoDB 7.0 cluster. Each campus owns its students and their enrollments
(zone-sharded on `{campus, sid}`). Small reference tables are copied to every campus.
Payroll stays only at Main.

```
repo
├── baseline/docker-compose.yml   Deliverable 1: one mongod (2 CPU, 2 GB) + load generator
├── cluster/docker-compose.yml    Deliverables 2-3: 18 processes + one-shot "init"
├── bench/                        Python code that runs inside the "bench" container
│   ├── common.py                 the seeded dataset and workload mix, shared by everything
│   ├── generate.py               272,100 documents, identical on every clone
│   ├── run_bench.py              the load script (same for baseline and cluster)
│   ├── init_cluster.py           replica sets, shards, zones, shard keys (idempotent)
│   ├── writer.py / verify.py     continuous writer + "acknowledged vs stored" checker (T1, T2)
│   ├── t3_concurrency.py         T3 correctness test, with and without the safeguard
│   └── t4_probe.py               T4 router probe
├── tests/                        bash scripts that drive the tests (Git Bash on Windows is fine)
│   ├── find_primary.sh           which container is primary in each replica set
│   ├── d2_evidence.sh            distribution, replication counts, explain(), payroll check
│   ├── t1_primary_failure.sh     T1
│   ├── t2_partition.sh           T2  (run with 1 and with majority)
│   └── t4_router_spof.sh         T4 bonus
├── tools/make_charts.py          charts + comparison.csv from the results
└── results/                      CSVs, charts and raw logs (results/logs) committed as evidence
```

## Requirements
Docker Desktop (or Docker Engine) with Compose v2. About 4 GB of free RAM for the cluster.
Python with matplotlib is only needed on the host to redraw the charts.

## Deliverable 1: baseline
```bash
cd baseline
docker compose up -d --build
docker compose run --rm bench python3 generate.py --target baseline --uri "mongodb://mongo:27017/?directConnection=true"
docker compose run --rm bench python3 run_bench.py --target baseline      # ~15 min: 1,4,8,16 clients x 3 runs x (10 s warm-up + 60 s)
docker compose down
```
Writes `results/baseline_runs.csv` (every run) and `results/baseline_summary.csv` (median per client count).

## Deliverable 2: the cluster
```bash
cd cluster
docker compose up -d --build
docker compose logs -f init            # wait for "CLUSTER READY", then Ctrl+C
docker compose run --rm bench python3 generate.py --target cluster --uri mongodb://router-m:27017
bash ../tests/d2_evidence.sh           # distribution, replication, explain(), payroll placement
docker compose run --rm bench python3 run_bench.py --target cluster
cd .. && python tools/make_charts.py
```
Quick looks during the demo:
```bash
docker exec -it router-m mongosh --eval 'db.getSiblingDB("riphah").enrollments.getShardDistribution()'
docker exec -it router-l mongosh --eval 'db.getSiblingDB("riphah").enrollments.find({campus:"L", sid:2}).explain().queryPlanner.winningPlan.stage'
docker exec -it router-l mongosh --eval 'db.getSiblingDB("riphah").enrollments.find({cid:"L-017"}).explain().queryPlanner.winningPlan.stage'
```
Routers are also published on the host for Compass: Main `localhost:27017`, Lahore `localhost:27018`, Faisalabad `localhost:27019`.

## Deliverable 3: break it
Run from the repo root with the cluster up and loaded:
```bash
bash tests/find_primary.sh                 # the instructor picks a shard; find its primary
bash tests/t1_primary_failure.sh L         # T1: kill shard L's primary under load
bash tests/t2_partition.sh 1 L             # T2 with w:1
bash tests/t2_partition.sh majority L      # T2 with w:"majority"
docker compose -f cluster/docker-compose.yml run --rm bench python3 t3_concurrency.py   # T3
bash tests/t4_router_spof.sh               # T4 bonus: kill the Lahore router
```
Every script writes its console output and raw CSV logs to `results/logs/`.

## Results at a glance
| | Single node | Cluster (18 processes, same laptop) |
|---|---|---|
| Throughput at 16 clients | 2,440 ops/s | 664 ops/s (27%) |
| p95 latency at 16 clients | 12.6 ms | 54.7 ms |
| T1 primary killed (3 shards) | | 57,378 acknowledged, 57,378 stored, 0 lost, pause 10.2–11.4 s |
| T2 partition, w:1 | | 12,125 acknowledged on the isolated side, 0 survived |
| T2 partition, w:"majority" | | 0 acknowledged on the isolated side, 0 lost anywhere |
| T3 concurrency (16 clients, 30 rounds) | | unsafe: broken 30/30; safe: 0/30 |
| T4 router killed 20 s | | 22.1 s outage with one router listed, 0 failures with two |

Reports and slides are in `docs/`. Charts: `results/*.png`. Raw evidence: `results/logs/`.

## Containers
| Campus | Shard replica set | Config server | Reference set (courses, faculty_public) | Router |
|---|---|---|---|---|
| Main (M) | m1 m2 m3 (`rsM`, payroll here) | cfg-m | ref-m (preferred primary) | router-m |
| Lahore (L) | l1 l2 l3 (`rsL`) | cfg-l | ref-l | router-l |
| Faisalabad (F) | f1 f2 f3 (`rsF`) | cfg-f | ref-f | router-f |

## Running without Docker Hub (how our results were produced)
Our measurement machine could not reach Docker Hub. We built a local image that contains
the same MongoDB 7.0 server (7.0.34 from conda-forge) plus mongosh and Python, and pointed
Compose at it with two variables. On a normal machine, leave the variables unset and Compose uses
`mongo:7.0` and `python:3.12-slim`.
```bash
export MONGO_IMAGE=riphah/mongo-local:7.0 BENCH_BASE=riphah/mongo-local:7.0
```

## Notes
- After changing anything in `bench/`, rebuild the client image: `docker compose build init` (in `cluster/`).
- Git Bash on Windows: the scripts use only bash, docker and `date`. T2 measures the partition window with
  the host clock, so on Docker Desktop allow for a small clock offset between Windows and the Docker VM.
- The reports, slides and terminal images are generated by `docs/build/*.js` (Node, `npm i docx pptxgenjs`)
  and `tools/terminal_png.py` from the files in `results/`.

## Reset
```bash
cd cluster && docker compose down -v      # removes containers and their data
```
