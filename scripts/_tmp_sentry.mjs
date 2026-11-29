// Temporary: sends one signed Sentry issue.created webhook for a real issue to the local route,
// then prints the run it started and the saved model.
import { createHmac, randomUUID } from "node:crypto";
import pg from "pg";

const body = JSON.stringify({
  action: "created",
  installation: { uuid: "local-replay" },
  data: {
    issue: {
      id: "164241707",
      title:
        "TypeError: Cannot destructure property 'perUsd' of 'RATES[code]' as it is undefined.",
      culprit: "Object.priceIn(catalog.service.ts)",
      level: "error",
      status: "unresolved",
      permalink: "https://vrsa-solution-6q.sentry.io/issues/164241707/",
      project: { id: "4512485660426320", slug: "api" },
    },
  },
});
const sig = createHmac("sha256", process.env.SENTRY_CLIENT_SECRET)
  .update(body, "utf8")
  .digest("hex");
const sent = new Date();
const r = await fetch("http://localhost:3000/api/webhooks/sentry", {
  method: "POST",
  headers: {
    "content-type": "application/json",
    "sentry-hook-resource": "issue",
    "sentry-hook-signature": sig,
    "request-id": randomUUID(),
  },
  body,
});
console.log("webhook", r.status, await r.text());

const c = new pg.Client({ connectionString: process.env.DATABASE_OWNER_URL });
await c.connect();
for (let i = 0; i < 24; i++) {
  const q = await c.query(
    "select run_id, status, model, pr_action from runs where source='sentry' and started_at > $1 order by started_at desc limit 1",
    [sent],
  );
  if (q.rows[0]) {
    console.log(q.rows[0]);
    break;
  }
  await new Promise((res) => setTimeout(res, 5000));
}
await c.end();
