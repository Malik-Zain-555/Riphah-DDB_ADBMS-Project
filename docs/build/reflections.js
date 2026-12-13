// Individual reflections (half a page each) - DRAFTS for each member to edit
const L = require("./lib");
const { P, H1, H2, cover, doc, save } = L;

const body = [
  H1("Individual Reflections"),
  P("**Draft for each member to edit.** The work split below is a placeholder: change it to what each of you actually did before submitting.", { run: { color: "A33A2B" } }),

  H2("Zain Ali — SAP 57113"),
  P("**What I contributed.** [Edit to match: I built the cluster: the Compose file with 18 processes and the `init_cluster.py` script that creates the replica sets, shards, zones and shard keys. I ran the failure tests T1 and T2 and wrote the scripts that find the current primary and compare acknowledged writes with stored ones.]"),
  P("**What I learned about working in a team and explaining technical ideas.** The hardest part to explain was not a command but a number. When T2 showed that w: 1 had lost more than 12,000 \"successful\" registrations, my first explanation (\"rollback after a partition\") meant nothing to my teammate. What worked was one timeline chart and one sentence: the old primary kept saying yes for ten seconds after nobody could hear it. I learned to lead with the consequence for a real person, a student who thinks they are enrolled and is not, and keep the mechanism for the questions. I also learned to share half-working scripts early. The zone-boundary mistake was found because my teammate ran `explain()` on my cluster and asked why a Lahore query touched Main's shard."),

  H2("Ehtisham Hussain — SAP 56305"),
  P("**What I contributed.** [Edit to match: I wrote the seeded data generator and the load script, ran the baseline and cluster benchmarks, and produced the comparison table and charts. I designed and ran the concurrency test T3 and the router test T4, and drafted the scorecard.]"),
  P("**What I learned about working in a team and explaining technical ideas.** Our benchmark result, a cluster four times slower than one server, felt like a failure, and my first instinct in our discussion was to defend it. It went much better once we agreed to explain it with evidence instead: we took a CPU snapshot during the run and showed where every share of the two cores went (replicas, routers, load generator). I learned that a team needs to agree on what a result means before presenting it, and that an honest \"our target was set wrong for this machine\" is easier to defend in front of the class than a weak excuse. Agreeing on file names and one results folder at the start also saved us a lot of time when we merged our work."),
];

save(doc([...cover("Individual Reflections", "Deliverable 3 – Distributed MongoDB for Riphah University"), ...body],
  "Deliverable 3 · Individual Reflections"), "docs/Individual_Reflections_DRAFT.docx");
