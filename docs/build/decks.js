// Slide decks for Weeks 14, 15, 16 (pptxgenjs). Style follows our earlier Riphah DDB deck:
// navy title slide, Cambria headings, Calibri body, light blue-grey cards, teal / coral / gold accents.
const fs = require("fs");
const path = require("path");
const pptxgen = require("pptxgenjs");
const { applyTheme } = require(process.env.PPTX_SKILL + "/scripts/apply_theme.js");
const ROOT = path.join(__dirname, "..", "..");
const rd = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const csv = (f) => { const [h, ...r] = rd(f).trim().split(/\r?\n/); const k = h.split(","); return r.map((x) => Object.fromEntries(x.split(",").map((v, i) => [k[i], v]))); };
const J = (re) => { const d = path.join(ROOT, "results/logs"); const f = fs.readdirSync(d).filter((x) => re.test(x)).sort(); return JSON.parse(fs.readFileSync(path.join(d, f[f.length - 1]), "utf8")); };
const fmt = (n, d = 0) => Number(n).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });

const THEME = {
  name: "Riphah DDB", headFontFace: "Cambria", bodyFontFace: "Calibri",
  colors: { dk1: "1F2937", lt1: "FFFFFF", dk2: "14325C", lt2: "EEF3FA", accent1: "1F5FA8", accent2: "2A9D8F",
    accent3: "C8553D", accent4: "E0A526", accent5: "5B6472", accent6: "DCE6F3", hlink: "1F5FA8", folHlink: "5B6472" },
};
const HEX = { navy: "14325C", blue: "1F5FA8", teal: "2A9D8F", coral: "C8553D", gold: "E0A526", grey: "5B6472", card: "EEF3FA", line: "DCE6F3", text: "1F2937" };

function newDeck(title) {
  const pres = new pptxgen();
  pres.layout = "LAYOUT_16x9";
  pres.author = "Zain Ali, Ehtisham Hussain";
  pres.title = title;
  pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
  const C = pres.SchemeColor;
  pres.defineSlideMaster({ title: "TITLE", background: { color: HEX.navy }, objects: [
    { placeholder: { options: { name: "title", type: "title", x: 0.6, y: 1.25, w: 8.6, h: 1.5, fontSize: 34, bold: true, color: "FFFFFF", fontFace: "Cambria", valign: "bottom", align: "left", margin: 0 }, text: "" } },
    { placeholder: { options: { name: "body", type: "body", x: 0.6, y: 2.95, w: 8.6, h: 1.9, fontSize: 14, color: "FFFFFF", valign: "top", margin: 0 }, text: "" } },
  ] });
  pres.defineSlideMaster({ title: "CONTENT", background: { color: "FFFFFF" }, objects: [
    { placeholder: { options: { name: "title", type: "title", x: 0.5, y: 0.28, w: 9.0, h: 0.62, fontSize: 26, bold: true, color: HEX.navy, fontFace: "Cambria", valign: "middle", align: "left", margin: 0 }, text: "" } },
    { text: { text: "Distributed MongoDB for Riphah University", options: { x: 0.5, y: 5.25, w: 6, h: 0.25, fontSize: 9, color: HEX.grey, margin: 0 } } },
  ], slideNumber: { x: 9.1, y: 5.25, w: 0.4, h: 0.25, fontSize: 9, color: HEX.grey, align: "right" } });
  return { pres, C };
}

// ---------- building blocks ----------
function card(s, x, y, w, h, { fill = HEX.card, title, body, titleColor = HEX.navy, bodyColor = HEX.text, titleSize = 15, bodySize = 13, name } = {}) {
  s.addShape("roundRect", { x, y, w, h, fill: { color: fill }, line: { color: fill }, rectRadius: 0.06, objectName: name || "card" });
  const parts = [];
  if (title) parts.push({ text: title, options: { bold: true, fontSize: titleSize, color: titleColor, breakLine: !!body, paraSpaceAfter: 4 } });
  if (body) (Array.isArray(body) ? body : [body]).forEach((b, i, a) =>
    parts.push({ text: b, options: { fontSize: bodySize, color: bodyColor, breakLine: i < a.length - 1, paraSpaceAfter: 3 } }));
  s.addText(parts, { x: x + 0.15, y: y + 0.1, w: w - 0.3, h: h - 0.2, valign: "top", margin: 0, isTextBox: true });
}
function stat(s, x, y, w, h, big, label, fill) {
  s.addShape("roundRect", { x, y, w, h, fill: { color: fill }, line: { color: fill }, rectRadius: 0.06, objectName: "stat" });
  s.addText([{ text: big, options: { fontSize: 30, bold: true, color: "FFFFFF", fontFace: "Cambria", breakLine: true } },
    { text: label, options: { fontSize: 12, color: "FFFFFF" } }], { x: x + 0.18, y: y + 0.08, w: w - 0.36, h: h - 0.16, valign: "middle", margin: 0, isTextBox: true });
}
function banner(s, text, fill = HEX.navy, y = 4.72) {
  s.addShape("roundRect", { x: 0.5, y, w: 9.0, h: 0.42, fill: { color: fill }, line: { color: fill }, rectRadius: 0.06, objectName: "banner" });
  s.addText(text, { x: 0.6, y, w: 8.8, h: 0.42, fontSize: 13, bold: true, color: "FFFFFF", align: "center", valign: "middle", margin: 0, isTextBox: true });
}
function table(s, rows, x, y, w, colW, { fontSize = 11, fills = {}, rowH = 0.3 } = {}) {
  const data = rows.map((r, ri) => r.map((c, ci) => {
    const head = ri === 0;
    const f = head ? HEX.navy : (fills[`${ri},${ci}`] || (ri % 2 ? "FFFFFF" : HEX.card));
    return { text: String(c), options: { bold: head || ci === 0, color: head ? "FFFFFF" : HEX.text, fill: { color: f }, fontSize, valign: "middle",
      margin: [3, 5, 3, 5], border: { type: "solid", pt: 0.5, color: HEX.line } } };
  }));
  s.addTable(data, { x, y, w, colW, rowH });
}
function img(s, file, x, y, w) {
  const buf = fs.readFileSync(path.join(ROOT, file));
  const h = w * buf.readUInt32BE(20) / buf.readUInt32BE(16);
  s.addImage({ path: path.join(ROOT, file), x, y, w, h, altText: path.basename(file) });
  return h;
}
function titleSlide(pres, title, sub, week) {
  const s = pres.addSlide({ masterName: "TITLE" });
  s.addText(title, { placeholder: "title" });
  s.addText([
    { text: sub, options: { bold: true, breakLine: true, paraSpaceAfter: 8 } },
    { text: "Zain Ali (57113) · Ehtisham Hussain (56305)", options: { breakLine: true } },
    { text: "Advanced Database Systems · Instructor: Mr Abdul Mateen", options: { breakLine: true } },
    { text: `Faculty of Computing, Riphah International University · ${week}` },
  ], { placeholder: "body" });
  return s;
}
const content = (pres, t) => { const s = pres.addSlide({ masterName: "CONTENT" }); s.addText(t, { placeholder: "title" }); return s; };
const chartText = { catAxisLabelColor: HEX.grey, valAxisLabelColor: HEX.grey, catAxisLabelFontFace: "+mn-lt", valAxisLabelFontFace: "+mn-lt",
  dataLabelFontFace: "+mn-lt", legendFontFace: "+mn-lt", titleFontFace: "+mn-lt", catAxisLabelFontSize: 10, valAxisLabelFontSize: 9,
  dataLabelFontSize: 9, valGridLine: { color: "E5E7EB", size: 0.5 }, catGridLine: { style: "none" }, titleColor: HEX.navy, titleFontSize: 12 };

async function write(pres, file) {
  const out = path.join(ROOT, file);
  await pres.writeFile({ fileName: out });
  await applyTheme(out, THEME);
  console.log("wrote", file);
}

// ---------- data ----------
const base = csv("results/baseline_summary.csv");
const cmp = csv("results/comparison.csv");
const t1 = ["L", "M", "F"].map((s) => ({ s, ...J(new RegExp(`^T1-${s}-.*-summary\\.json$`)) }));
const t2 = {}; for (const w of ["w1", "wmajority"]) for (const side of ["local", "router"]) t2[`${w}-${side}`] = J(new RegExp(`^T2-${w}-L-.*-${side}-summary\\.json$`));
const t3 = J(/^T3-.*\.json$/);

// =================== DECK 1: Design & Baseline (Week 14, max 6) ===================
async function deck1() {
  const { pres } = newDeck("Design & Baseline");
  let s = titleSlide(pres, "Distributed MongoDB for Riphah University", "Deliverable 1 · Design & Baseline", "Week 14");
  s.addNotes("Riphah has three campuses on one central database. Today we show the workload, the targets we fixed before building, our design and the single-node baseline we will compare against.");

  s = content(pres, "The workload: reads by student, plus registration");
  card(s, 0.5, 1.15, 4.1, 1.05, { title: "Problem today", body: "One server at Main: Lahore and Faisalabad cross the WAN on every request, and one failure stops all three campuses." });
  card(s, 0.5, 2.35, 4.1, 2.2, { title: "272,100 documents, seeded", body: ["students 30,000 (50 / 30 / 20 %)", "enrollments 240,000 (8 per student, 5 % cross-campus)", "courses 900 · faculty 1,200 (with salary)", "Identical on every clone: bench/generate.py"] });
  s.addChart(pres.charts.BAR, [{ name: "Share", labels: ["Q2 student's enrollments", "Q4 faculty directory", "Registration (critical)", "Q3 course roster"], values: [60, 20, 15, 5] }],
    { x: 4.9, y: 1.1, w: 4.6, h: 3.5, barDir: "bar", chartColors: [HEX.blue, HEX.blue, HEX.coral, HEX.blue], ...chartText, showValue: true, dataLabelPosition: "outEnd",
      dataLabelFormatCode: '0"%"', valAxisHidden: true, showTitle: true, title: "Operation mix (% of operations)", catAxisOrientation: "maxMin", showLegend: false, objectName: "mix chart" });
  s.addNotes("85% reads, 15% registrations. The read shares follow the daily frequencies of Q2, Q4 and Q3 from our fragmentation design. We added registration because replication makes writes expensive and the first week of term is write-heavy.");

  s = content(pres, "Targets, fixed before we built anything");
  const T = [["1", "No acknowledged registration lost when one node fails (RPO = 0)", HEX.teal], ["2", "Registration pause after a primary fails ≤ 15 s (RTO)", HEX.teal],
    ["3", "Q2 and registration each touch exactly one shard", HEX.blue], ["4", "At 16 clients: ≥ 80 % of baseline throughput, read p95 ≤ 1.5×", HEX.gold], ["5", "Salary and bank account only on Main's nodes", HEX.coral]];
  T.forEach(([n, t, c], i) => {
    const y = 1.1 + i * 0.7;
    s.addShape("ellipse", { x: 0.6, y: y + 0.05, w: 0.48, h: 0.48, fill: { color: c }, line: { color: c }, objectName: "num" });
    s.addText(n, { x: 0.6, y: y + 0.05, w: 0.48, h: 0.48, fontSize: 16, bold: true, color: "FFFFFF", align: "center", valign: "middle", margin: 0, isTextBox: true });
    s.addText(t, { x: 1.3, y, w: 8.2, h: 0.58, fontSize: 16, color: HEX.text, valign: "middle", margin: 0, isTextBox: true });
  });
  s.addNotes("Each target names the test in Deliverable 3 that checks it. Target 4 is a budget, not a promise: everything runs on one laptop.");

  s = content(pres, "Design: each campus owns its shard and router");
  img(s, "docs/assets/cluster_design.png", 0.45, 1.0, 5.0);
  card(s, 5.7, 1.0, 3.8, 1.75, { title: "Shard key {campus, sid}", body: "Zones pin M, L, F to their own shard. Q2 and registration hit one shard at the student's campus; sid lets a campus split into many chunks.", bodySize: 12 });
  card(s, 5.7, 2.9, 3.8, 1.65, { title: "Rejected: hashed sid", body: "Perfect balance, but each campus's students land on all three shards: about 2 of 3 requests would cross the WAN.", bodySize: 12, fill: "FBE9E5" });
  s.addNotes("Three-member replica set per shard inside its campus, config servers and the reference set spread one per campus, payroll only on shard-M. 18 processes in Compose.");

  s = content(pres, "Registration chooses consistency over availability");
  card(s, 0.5, 1.1, 3.0, 3.4, { title: "w: \"majority\", j: true", body: ["Acknowledged only when 2 of 3 nodes have it in their journal.", "Unique index: a retry is rejected, never duplicated.", "We would rather refuse for a few seconds than confirm a registration that later disappears."], fill: HEX.navy, titleColor: "FFFFFF", bodyColor: "FFFFFF", bodySize: 12 });
  table(s, [["Failure", "What registration does"], ["Primary crashes", "Pauses up to ~15 s while 2 nodes elect a primary; nothing acknowledged is lost"],
    ["Primary cut off from both secondaries", "It steps down; a minority cannot reach majority, so no write is acknowledged and later rolled back"],
    ["WAN between campuses cut", "Still works at every campus: the shard and its router are local. Cross-campus rosters are incomplete"]], 3.75, 1.1, 5.75, [1.9, 3.85], { fontSize: 11, rowH: 0.62 });
  s.addNotes("CAP stance: CP for registration. The faculty directory and course catalogue read the nearest copy and favour availability over freshness.");

  s = content(pres, "Baseline: one node flattens at ~2,500 ops/s");
  s.addChart(pres.charts.LINE, [{ name: "Throughput (ops/s)", labels: base.map((r) => r.clients), values: base.map((r) => +r.throughput_ops_s) }],
    { x: 0.5, y: 1.0, w: 4.6, h: 3.55, chartColors: [HEX.blue], lineSize: 2.5, lineDataSymbolSize: 8, showValue: true, dataLabelPosition: "t", dataLabelFormatCode: "#,##0",
      ...chartText, showTitle: true, title: "Throughput by concurrent clients (median of 3 runs)", showLegend: false, valAxisMinVal: 0, objectName: "baseline chart" });
  table(s, [["Clients", "ops/s", "avg ms", "p95 ms"], ...base.map((r) => [r.clients, fmt(r.throughput_ops_s), r.avg_ms, r.p95_ms])], 5.35, 1.05, 4.15, [1.0, 1.15, 1.0, 1.0], { fontSize: 12, rowH: 0.34 });
  card(s, 5.35, 2.95, 4.15, 1.6, { title: "Where is the bottleneck?", body: "CPU: 2 cores shared by mongod and the load generator. Data fits in cache. The cluster will have to run 18 processes on the same 2 cores.", bodySize: 12 });
  s.addNotes("10 s warm-up, 60 s measured, 3 runs per client count, median run reported. Repeatable: 16-client runs within 2,430 to 2,545 ops/s.");
  await write(pres, "docs/Deliverable_1_Slides.pptx");
}

// =================== DECK 2: The Distributed Build (Week 15, max 8) ===================
async function deck2() {
  const { pres } = newDeck("The Distributed Build");
  let s = titleSlide(pres, "Distributed MongoDB for Riphah University", "Deliverable 2 · The Distributed Build", "Week 15");
  s.addNotes("Today: the cluster we built from our design, proof of distribution, replication and routing, and an honest comparison with the baseline.");

  s = content(pres, "What we built: 18 processes, one command");
  img(s, "docs/assets/cluster_design.png", 0.45, 1.0, 5.0);
  stat(s, 5.7, 1.0, 3.8, 1.05, "18", "processes from one docker-compose.yml", HEX.navy);
  stat(s, 5.7, 2.2, 3.8, 1.05, "272,100", "same documents as the baseline, loaded in 25 s", HEX.teal);
  card(s, 5.7, 3.4, 3.8, 1.15, { title: "init_cluster.py (idempotent)", body: "Replica sets with campus tags → shards → zones → validator → shardCollection", bodySize: 12 });
  s.addNotes("Demo step 1: docker compose ps shows all 18 containers. The init container prints CLUSTER READY.");

  s = content(pres, "Distribution: 50 / 30 / 20, uneven on purpose");
  s.addChart(pres.charts.BAR, [{ name: "enrollments", labels: ["shardM", "shardL", "shardF", "shardRef"], values: [120000, 72000, 48000, 0] }],
    { x: 0.5, y: 1.0, w: 4.4, h: 3.55, barDir: "col", chartColors: [HEX.blue], showValue: true, dataLabelPosition: "outEnd", dataLabelFormatCode: "#,##0", ...chartText,
      showTitle: true, title: "getShardDistribution(): enrollments", showLegend: false, valAxisHidden: true, objectName: "distribution chart" });
  card(s, 5.15, 1.0, 4.35, 1.6, { title: "Why it is not even", body: "Zones pin each student to their campus, so each shard holds its campus's share and gets the same share of the load. The balancer may not move chunks out of their zone.", bodySize: 12 });
  card(s, 5.15, 2.75, 4.35, 1.8, { title: "A mistake we found and fixed", body: "First zone ranges left gaps: an empty chunk landed on shardRef and Q1 for Lahore touched two shards. Covering the whole key space with boundaries at {campus, MinKey} fixed both.", bodySize: 12, fill: "FBE9E5" });
  s.addNotes("Students show the same 15,000 / 9,000 / 6,000 split. One chunk per zone because 7.0 no longer auto-splits small chunks (11 MB vs 128 MB).");

  s = content(pres, "Replication: every member holds the same data");
  img(s, "docs/screens/replication.png", 0.5, 1.0, 5.6);
  card(s, 6.35, 1.0, 3.15, 1.6, { title: "3 shards × 3 members", body: "Counts read directly on each member match: 120,000 / 72,000 / 48,000 enrollments.", bodySize: 12 });
  card(s, 6.35, 2.75, 3.15, 1.8, { title: "Payroll stays at Main", body: "1,200 salary documents on m1, m2, m3; 0 on the six other shard nodes and three reference nodes (target 5).", bodySize: 12, fill: "E3F2EF" });
  s.addNotes("Generated by tests/d2_evidence.sh. Secondaries are read with secondaryPreferred.");

  s = content(pres, "Routing: our shard key serves 95% of operations");
  table(s, [["Query (share)", "explain() stage", "Shards"], ["Q2 find({campus, sid}) (60%)", "SINGLE_SHARD", "shardL"], ["Registration {campus, sid, …} (15%)", "SHARD_WRITE", "shardL"],
    ["Q4 faculty_public.find({dept}) (20%)", "SINGLE_SHARD", "shardRef"], ["Q3 find({cid}) (5%)", "SHARD_MERGE", "all 3: 274 L + 11 M + 7 F rows"]], 0.5, 1.05, 6.0, [2.6, 1.5, 1.9],
    { fontSize: 11, rowH: 0.5, fills: { "1,1": "E3F2EF", "2,1": "E3F2EF", "3,1": "E3F2EF", "4,1": "FBE9E5" } });
  stat(s, 6.75, 1.05, 2.75, 1.5, "95%", "of operations reach a single shard or replica set", HEX.teal);
  stat(s, 6.75, 2.7, 2.75, 1.5, "94%", "of a roster's rows come from the course's own campus", HEX.blue);
  s.addNotes("Demo step 2: docker exec router-l mongosh with explain() on a Q2 query (SINGLE_SHARD) and a Q3 roster query (SHARD_MERGE).");

  s = content(pres, "Benchmark: the cluster is slower on one laptop");
  s.addChart(pres.charts.BAR, [{ name: "Single node", labels: cmp.map((r) => r.clients + " clients"), values: cmp.map((r) => +r.baseline_ops_s) },
    { name: "Cluster", labels: cmp.map((r) => r.clients + " clients"), values: cmp.map((r) => +r.cluster_ops_s) }],
    { x: 0.5, y: 1.0, w: 5.4, h: 3.6, barDir: "col", barGrouping: "clustered", chartColors: [HEX.blue, HEX.coral], showValue: true, dataLabelPosition: "outEnd", dataLabelFormatCode: "#,##0",
      ...chartText, showTitle: true, title: "Throughput (ops/s), same script and mix, median of 3 runs", showLegend: true, legendPos: "b", valAxisHidden: true, objectName: "comparison chart" });
  table(s, [["Clients", "% of baseline", "p95 ms"], ...cmp.map((r) => [r.clients, r.cluster_vs_baseline_pct + "%", `${r.baseline_p95_ms} → ${r.cluster_p95_ms}`])], 6.15, 1.05, 3.35, [0.8, 1.15, 1.4], { fontSize: 11, rowH: 0.36 });
  card(s, 6.15, 3.0, 3.35, 1.55, { title: "0 errors in 24 runs", body: "Both systems flatten from 4 clients: the 2 CPU cores are the limit.", bodySize: 12 });
  s.addNotes("The brief warned this could happen. The next slide explains where the time and CPU go.");

  s = content(pres, "Why: router hop, replication, shared CPU");
  s.addChart(pres.charts.BAR, [{ name: "% of one core", labels: ["3 primaries", "6 secondaries", "3 routers", "load generator", "reference set", "config servers"], values: [53.8, 45.7, 39.4, 34.6, 15.4, 5.3] }],
    { x: 0.5, y: 1.0, w: 4.5, h: 3.55, barDir: "bar", chartColors: [HEX.blue, HEX.coral, HEX.coral, HEX.grey, HEX.coral, HEX.coral], showValue: true, dataLabelPosition: "outEnd", dataLabelFormatCode: '0"%"',
      ...chartText, showTitle: true, title: "CPU at 16 clients (docker stats, 2 cores = 200%)", showLegend: false, valAxisHidden: true, catAxisOrientation: "maxMin", objectName: "cpu chart" });
  card(s, 5.25, 1.0, 4.25, 0.98, { title: "Router hop", body: "Q2 p95 0.88 → 2.15 ms at 1 client", bodySize: 12 });
  card(s, 5.25, 2.08, 4.25, 0.98, { title: "Replication", body: "Registration waits for 2 journals: p95 1.35 → 8.05 ms", bodySize: 12 });
  card(s, 5.25, 3.16, 4.25, 1.4, { title: "On separate machines", body: "Each shard gets its own CPUs and Q2 never crosses shards, so throughput grows with shards. And Lahore stops paying the WAN trip to Main, which one laptop cannot show.", bodySize: 12, fill: "E3F2EF" });
  s.addNotes("Coral bars are work the single node never had to do: about 1.6 cores for 664 ops/s versus 1.1 cores for 2,440 ops/s.");

  s = content(pres, "Live demo (3 minutes) and what we take away");
  const steps = [["1", "docker compose ps", "18 containers up"], ["2", "getShardDistribution()", "50 / 30 / 20 across shardM, L, F"], ["3", "explain() Q2 and Q3", "SINGLE_SHARD vs SHARD_MERGE"]];
  steps.forEach(([n, c, r], i) => {
    const x = 0.5 + i * 3.05;
    s.addShape("roundRect", { x, y: 1.05, w: 2.85, h: 1.7, fill: { color: HEX.card }, line: { color: HEX.card }, rectRadius: 0.06, objectName: "step" });
    s.addShape("ellipse", { x: x + 0.15, y: 1.2, w: 0.45, h: 0.45, fill: { color: HEX.navy }, line: { color: HEX.navy }, objectName: "num" });
    s.addText(n, { x: x + 0.15, y: 1.2, w: 0.45, h: 0.45, fontSize: 14, bold: true, color: "FFFFFF", align: "center", valign: "middle", margin: 0, isTextBox: true });
    s.addText([{ text: c, options: { fontFace: "Courier New", fontSize: 12, bold: true, color: HEX.navy, breakLine: true } }, { text: r, options: { fontSize: 12, color: HEX.text } }],
      { x: x + 0.15, y: 1.75, w: 2.55, h: 0.9, valign: "top", margin: 0, isTextBox: true });
  });
  card(s, 0.5, 3.0, 9.0, 1.55, { title: "Takeaways", body: ["Locality works: 95% of operations stay on one shard, and payroll never leaves Main.", "Distribution has a real cost on one host (24–35% of baseline throughput); the design pays off on separate machines and over a WAN."], bodySize: 13 });
  s.addNotes("Commands are in the README. Keep the demo under 3 minutes.");
  await write(pres, "docs/Deliverable_2_Slides.pptx");
}

// =================== DECK 3: Break It & Prove It (Week 16, max 8) ===================
async function deck3() {
  const { pres } = newDeck("Break It & Prove It");
  let s = titleSlide(pres, "Distributed MongoDB for Riphah University", "Deliverable 3 · Break It & Prove It", "Week 16");
  s.addNotes("We broke the cluster four ways and checked every acknowledged write. Then we score the project against the targets from Week 14.");

  s = content(pres, "T1 live: kill the primary the instructor chooses");
  const st = [["1", "bash tests/find_primary.sh", "asks every member who is primary"], ["2", "bash tests/t1_primary_failure.sh L", "writes for 60 s, kills the primary at 15 s"], ["3", "verify.py", "every acknowledged write checked in the database"]];
  st.forEach(([n, c, r], i) => {
    const y = 1.05 + i * 0.95;
    s.addShape("ellipse", { x: 0.55, y: y + 0.12, w: 0.45, h: 0.45, fill: { color: HEX.navy }, line: { color: HEX.navy }, objectName: "num" });
    s.addText(n, { x: 0.55, y: y + 0.12, w: 0.45, h: 0.45, fontSize: 14, bold: true, color: "FFFFFF", align: "center", valign: "middle", margin: 0, isTextBox: true });
    s.addText([{ text: c, options: { fontFace: "Courier New", fontSize: 12, bold: true, color: HEX.navy, breakLine: true } }, { text: r, options: { fontSize: 12, color: HEX.text } }],
      { x: 1.15, y, w: 3.5, h: 0.75, valign: "middle", margin: 0, isTextBox: true });
  });
  table(s, [["Shard", "Killed → new", "Acknowledged", "Lost", "Pause"], ...t1.map((d) => [d.s, { L: "l1 → l2", M: "m1 → m3", F: "f1 → f3" }[d.s], fmt(d.acknowledged), String(d.acknowledged_lost), d.longest_pause_s.toFixed(1) + " s"])],
    4.9, 1.05, 4.6, [0.6, 1.1, 1.45, 0.6, 0.85], { fontSize: 13, rowH: 0.5, fills: { "1,3": "E3F2EF", "2,3": "E3F2EF", "3,3": "E3F2EF" } });
  banner(s, "57,378 acknowledged · 57,378 stored · 0 lost · 0 client errors", HEX.teal, 4.1);
  s.addNotes("Run live on the shard the instructor names. The router plus retryable writes turn the crash into a pause, not errors.");

  s = content(pres, "T1: an 11-second pause, no data lost");
  img(s, "results/t1_timeline.png", 0.5, 1.0, 6.2);
  stat(s, 6.95, 1.0, 2.55, 1.1, "0", "acknowledged writes lost", HEX.teal);
  stat(s, 6.95, 2.2, 2.55, 1.1, "10.2–11.4 s", "longest pause (target ≤ 15 s)", HEX.blue);
  card(s, 6.95, 3.4, 2.55, 1.15, { title: "Why ~11 s", body: "10 s election timeout + vote + router finds the new primary", bodySize: 12 });
  s.addNotes("After restart, the old primary caught up to the same count on all three members.");

  s = content(pres, "T2: w: 1 confirms writes that later vanish");
  const a = t2["w1-local"].during_fault, b = t2["wmajority-local"].during_fault;
  stat(s, 0.5, 1.0, 4.35, 1.25, `${fmt(a.acknowledged)} → ${a.survived}`, "w: 1 · acknowledged during the partition → survived", HEX.coral);
  stat(s, 5.15, 1.0, 4.35, 1.25, `${b.acknowledged} → ${b.survived} lost`, 'w: "majority" · nothing acknowledged on the cut-off side', HEX.teal);
  img(s, "results/t2_timeline.png", 0.5, 2.4, 6.3);
  card(s, 7.0, 2.4, 2.5, 2.2, { title: "We use majority", body: "A refused registration can be retried. A confirmed one that is rolled back is a student who is not really enrolled.", bodySize: 12 });
  s.addNotes("Primary l1 disconnected for about 40 to 45 s. With w: 1 it kept saying yes for 10 s at 2,800 writes/s, then everything was rolled back. Even 1 write through the router was lost under w: 1.");

  s = content(pres, "T3: two clients, one last seat");
  const rA = [t3[0], t3[1]], rB = [t3[2], t3[3]];
  const avgk = (r, k) => (r.detail.reduce((x, d) => x + d[k], 0) / r.detail.length).toFixed(1);
  card(s, 0.5, 1.0, 4.35, 1.6, { title: `Unsafe: check, then insert · ${rA[0].rounds_violated}/30 rounds broken`, body: `Same registration stored ${avgk(rA[0], "stored")} times on average (up to ${rA[0].max_copies_of_one_registration})`, fill: "FBE9E5", bodySize: 12 });
  card(s, 5.15, 1.0, 4.35, 1.6, { title: `Safe: unique index · ${rA[1].rounds_violated}/30 broken`, body: "Exactly one copy; the other 15 clients get DuplicateKey", fill: "E3F2EF", bodySize: 12 });
  card(s, 0.5, 2.75, 4.35, 1.6, { title: `Unsafe: read seats, write seats−1 · ${rB[0].rounds_oversold}/30`, body: `${avgk(rB[0], "students_enrolled")} students in a 3-seat section on average; counter still showed 0–2`, fill: "FBE9E5", bodySize: 12 });
  card(s, 5.15, 2.75, 4.35, 1.6, { title: `Safe: one conditional update · ${rB[1].rounds_oversold}/30`, body: "findOneAndUpdate({seats: {$gt: 0}}, {$inc: {seats: -1}}), w: majority → exactly 3", fill: "E3F2EF", bodySize: 12 });
  banner(s, "16 clients released together · 30 rounds · no artificial delay · write concern ≠ isolation", HEX.navy, 4.5);
  s.addNotes("The safeguard is one atomic step on one document. Remaining gap: seat counter and enrollment are on different shards; a transaction or compensation would close it.");

  s = content(pres, "T4: what can still take a campus down");
  table(s, [["Single point of failure", "Production fix"], ["Campus router (mongos)", "2+ routers per campus, or mongos on each app server; list several in the connection string"],
    ["One host / Docker engine / disk", "Separate machines per member, different power and network"], ["Each campus as a site", "2 members local + 1 in another campus; off-site backup for payroll"]], 0.5, 1.05, 5.6, [2.0, 3.6], { fontSize: 11, rowH: 0.62 });
  stat(s, 6.4, 1.05, 3.1, 1.4, "22.1 s", "outage for a Lahore office that knew only router-l", HEX.coral);
  stat(s, 6.4, 2.6, 3.1, 1.4, "0 of 449", "failed requests when router-m was also listed", HEX.teal);
  card(s, 0.5, 3.75, 5.6, 0.8, { body: "Not SPOFs: config servers (3, one per campus) and the reference set (3 members).", bodySize: 12 });
  s.addNotes("Bonus test: tests/t4_router_spof.sh kills router-l for 20 s while two probes run.");

  s = content(pres, "Scorecard against our Week 14 targets");
  const sc = [["Target", "Result", "Status"], ["1  RPO = 0 when a node fails", "57,378 / 57,378 stored; 0 lost with majority", "Met"],
    ["2  Pause ≤ 15 s", "10.2 / 10.4 / 11.4 s; 0 client errors", "Met"], ["3  Q2 + registration on one shard", "SINGLE_SHARD / SHARD_WRITE on shardL", "Met"],
    ["4  ≥ 80% throughput, read p95 ≤ 1.5×", "27% and 4.2× (2 cores, 18 processes)", "Not met"], ["5  Payroll only at Main", "1,200 on m1–m3, 0 elsewhere", "Met"]];
  table(s, sc, 0.5, 1.05, 9.0, [3.2, 4.4, 1.4], { fontSize: 12, rowH: 0.5, fills: { "1,2": "DFF1E4", "2,2": "DFF1E4", "3,2": "DFF1E4", "4,2": "F9DCD6", "5,2": "DFF1E4" } });
  banner(s, "4 of 5 met · target 4 was set wrong for one laptop, not for the design", HEX.navy, 4.25);
  s.addNotes("We would set target 4 per core, or measure on separate machines.");

  s = content(pres, "Lessons and recommendations");
  card(s, 0.5, 1.0, 4.35, 3.55, { title: "What we learned", body: ["Check routing with explain(): our first zones looked right and were not.", "The fastest number we saw (w: 1, 2,800 writes/s) came from writes that were all thrown away.", "Durability ≠ isolation: majority kept data safe, the atomic update kept seats right.", "Retryable writes turned a crash into a pause."], bodySize: 14 });
  card(s, 5.15, 1.0, 4.35, 3.55, { title: "What we recommend", body: ["Keep w: \"majority\", j: true for registration.", "List two routers in every campus connection string.", "Equal member priorities: no second election after recovery.", "Benchmark on separate machines with WAN delay (tc netem); index cgpa for Q1."], bodySize: 14, fill: "E3F2EF" });
  s.addNotes("Thank you. Questions?");
  await write(pres, "docs/Deliverable_3_Slides.pptx");
}

(async () => { await deck1(); await deck2(); await deck3(); })();
