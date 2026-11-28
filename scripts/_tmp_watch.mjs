// Temporary: prints a run's events as they arrive, until the run ends.
import pg from "pg";

const id = process.argv[2];
const c = new pg.Client({ connectionString: process.env.DATABASE_OWNER_URL });
await c.connect();
let seq = 0;
for (let i = 0; i < 200; i++) {
  const e = await c.query(
    "select seq, step, kind, title, status, data from run_events where run_id=$1 and seq > $2 and kind not in ('model.call','model.reasoning','node.finished','check.started') order by seq",
    [id, seq],
  );
  for (const x of e.rows) {
    seq = x.seq;
    const extra =
      x.kind === "attempt"
        ? `\n      patch: ${String(x.data?.patch ?? "").slice(0, 900).replace(/\n/g, " | ")}`
        : x.kind === "gate" && x.status === "fail"
          ? `\n      ${String(x.data?.detail ?? "").slice(0, 300).replace(/\n/g, " | ")}`
          : "";
    console.log(`#${x.seq} [${x.step}/${x.kind}] ${x.status ?? ""} ${x.title.slice(0, 220)}${extra}`);
  }
  const r = (await c.query("select status, outcome, reason, pr_url, cost_usd, duration_ms from runs where run_id=$1", [id])).rows[0];
  if (!["running", "paused"].includes(r.status)) {
    console.log(`\nEND ${r.status}/${r.outcome} pr=${r.pr_url} $${Number(r.cost_usd).toFixed(4)} ${Math.round(r.duration_ms / 1000)}s ${r.reason ?? ""}`);
    break;
  }
  await new Promise((res) => setTimeout(res, 5000));
}
await c.end();
