# Final Tasks — Rox

The last 10 pieces of work before Rox is feature-complete. Each task lists what happens today, what to build, where it lives, and when it counts as done.

**Ground rules for every task**
- No fake or placeholder data in the UI or in tool results. If a source is not connected, say so.
- Prefer LangGraph / LangChain built-ins (middleware, `trimMessages`, structured output, checkpointer) over custom code.
- Any run that a webhook or chat message starts goes through **Temporal**, with live SSE. The chat agent is never blocked waiting on a run.
- Secrets stay in `.env` and are never logged or sent to the model.

| # | Task | Area | Priority |
|---|------|------|----------|
| 1 | Grafana connection + webhook trigger | pipeline / connections | High |
| 2 | AWS MCP (read-only) for the Rox subagent | agent tools | Medium |
| 3 | Invoke Rox brain from Telegram and Slack | agent / integrations | High |
| 4 | "Explain the last run" deep analysis | agent tools + prompt | High |
| 5 | Context compaction (stop context rot) | agent graph | **Highest ROI** |
| 6 | `runs_get` returns `run_events.data` | agent tools | High |
| 7 | Structured subagent output + `listTools()` cache | agent tools | Medium |
| 8 | Suggested queries above the chat textarea | web UI | Medium |
| 9 | Audit page + table + CSV export | web UI + API | Medium |
| 10 | Demo mode: 4 trap packs, run in demo-judge mode | web UI + pipeline | High |

---

## 1. Grafana connection and webhook trigger for the pipeline

**Today**
- `runs.ts` already lists `grafana` as a trigger source, but nothing can fire it.
- `agent/src/graph/prompt.ts:34` tells Rox: "You cannot yet read Grafana data".

**Build**
- **Connection:** add Grafana to Connections (URL + service-account token, stored like the other providers). Show it in `connections_list` (`agent/src/tools/connections.ts`) as connected / not connected / error with the exact reason, checked live.
- **Webhook endpoint:** `POST /api/webhooks/grafana` that accepts Grafana Alerting webhook payloads (contact point type "Webhook").
  - Verify the request (shared secret header or HMAC configured per user).
  - Only `status: "firing"` alerts start a run; `resolved` updates the matching run's timeline only.
  - De-duplicate by alert `fingerprint` within a window so a flapping alert does not start many runs.
  - Map alert labels/annotations (service, repo, dashboard URL, panel URL, values) into the run's trigger context.
- **Start the run** as a Temporal workflow with `trigger: "grafana"`, same path as Sentry / Better Stack triggers. The run timeline shows the alert as its first event.
- **Settings:** a Grafana trigger toggle in Settings, plus a "copy webhook URL + secret" box with setup steps.
- Remove the "cannot read Grafana" line from the prompt once a read path exists (can reuse task 7's subagent with a Grafana MCP, or a read-only REST call for alert + panel data).

**Done when**
- A real Grafana alert firing against the demo app starts a run that appears live in the UI.
- A bad signature is rejected with 401 and logged, a duplicate fingerprint does not start a second run.
- `connections_list` reports Grafana correctly, including "trigger on but webhook never received".

---

## 2. AWS MCP (read-only) for the Rox subagent

**Today:** the subagent in `agent/src/tools/integration.ts` can query Sentry, Vercel, Better Stack through MCP. No AWS.

**Build**
- Add `aws` as an `integration_query` target that connects to the AWS MCP server.
- **Read-only, enforced in code, not in the prompt:**
  - Credentials: an IAM role / user with only `ReadOnlyAccess` (or a narrower list: CloudWatch Logs/Metrics/Alarms, CloudTrail lookup, ECS/Lambda/EC2 describe, Cost Explorer read).
  - Tool allowlist: filter the MCP tool list to read operations (`describe*`, `list*`, `get*`, logs queries). Any tool that is not on the list is never handed to the subagent.
  - If the AWS MCP exposes a generic "call any API" tool, wrap it and reject non-read verbs.
- Show AWS in Connections (region, account id, connected / error).
- Add AWS to the subagent's system prompt: what it can look at (CloudWatch alarms, recent errors in log groups, deploy events, CloudTrail changes in a time window).

**Done when**
- Rox can answer "any CloudWatch alarms firing in the last hour?" and "what changed in CloudTrail before the error spike?" with real data.
- An attempt to call a write action is refused by code and reported as a gap, not executed.

---

## 3. Invoke the Rox brain from Telegram and Slack

**Today**
- `agent/src/integrations/telegram.ts` and `pipeline/agent/notify.ts` only **send** run reports out.
- Slack app env vars exist (`SLACK_APP_ID`, `SLACK_CLIENT_*` in `.env.example`) for notifications and `@rox` mentions, but messages are not routed to the brain.

**Build**
- **Slack:** Events API endpoint (`/api/slack/events`) for `app_mention` and DMs.
  - Verify Slack signing secret + timestamp, ack within 3 s, then process in the background.
  - Map Slack workspace + user to a Rox user (through the existing Slack connection). Unknown users get a "link your account" reply.
  - One Rox chat thread per Slack thread (`thread_ts` → LangGraph `thread_id`) so follow-ups keep context.
  - Reply in-thread; show a "thinking…" message and edit it with the final answer.
- **Telegram:** webhook (`setWebhook`) at `/api/telegram/webhook` with the secret token header.
  - Only chats already linked via `telegramLinkCode` can talk to Rox; others get the link instructions.
  - One Rox thread per Telegram chat. Format with `escapeTelegramHtml`, split at the message length limit.
- Both channels call the **same brain** as the web chat (same tools, same budget, same audit log), with `source: "slack" | "telegram"` recorded.
- Long-running asks ("fix this") start a Temporal run and reply with a link to the live run, never block the chat.

**Done when**
- `@rox what failed last night?` in Slack and the same question in Telegram both get a correct, tool-backed answer in-thread.
- Follow-up questions in the same thread remember the earlier turn.
- Turns from Slack/Telegram show up in the web history and in the audit log.

---

## 4. "Explain the last run" — detailed run analysis on demand

**Goal:** the user asks "what did the last run do?" and gets a full forensic answer: trigger, root cause, the exact file(s) and lines that had the issue, what was changed, which checks passed/failed, PR link, and what is left.

**Build** (depends on task 6)
- Rox resolves "last run" / "run #X" / "the run for PR #19" via `runs_query` → `runs_get`.
- Answer template (Markdown):
  1. **Summary** — one paragraph.
  2. **Trigger** — source, time, alert / error link.
  3. **Root cause** — `what` / `why` / `where` from the `diagnosis` event, with cited evidence.
  4. **Files involved** — table: file, lines, what was wrong, what changed (from the diff / patch event).
  5. **Gates** — verify, security (Semgrep findings), judge verdict, CI status.
  6. **Outcome** — PR link + state, or why Rox stopped and the manual next step.
- Add a short section to `agent/src/graph/prompt.ts` so Rox uses this shape whenever the user asks about a run.
- Add a "Explain this run" button in the run sheet (`src/components/runs/run-sheet.tsx`) that sends this question to Rox for that run id.

**Done when** the answer names the exact files and root cause from stored run data, not from guessing, and quotes `howToFix` steps.

---

## 5. Context compaction to prevent context rot (highest ROI)

**Today**
- `agent/src/graph/graph.ts:97` sends `[new SystemMessage(system), ...state.messages]` — the entire `PostgresSaver` thread on every turn.
- `MAX_RESULT_CHARS = 12_000` (`agent/src/tools/run.ts:11`) caps one tool result, but after 6–8 multi-tool turns the history is huge: the `worst` cost estimate climbs, the budget stop fires early, and recall gets worse.

**Build** — rolling compaction, the Anthropic "Effective Context Engineering for AI Agents" / LangChain "Context Engineering" + Deep Agents summarization pattern:
- **Keep verbatim:** system prompt + the last **N turns** (start with N = 4 human turns and everything after them).
- **Summarize older turns** into one running summary message (stored in graph state, e.g. `state.summary`), updated incrementally when the older part grows past a token threshold. Use LangChain's built-in summarization middleware / `trimMessages` rather than a hand-rolled loop.
- **Prune stale `ToolMessage`s:** for tool results older than the verbatim window, replace the JSON with 2–3 key facts (ids, status, counts, links) — keep the `tool_call_id` pairing valid so the provider does not reject the history.
- Never cut between an `AIMessage` with tool calls and its `ToolMessage`s.
- The full thread stays in Postgres for the UI and audit; only the **model input** is compacted.
- Cost estimate (`worst`) is computed on the compacted input.

**Done when**
- A 15-turn tool-heavy conversation stays under a fixed input-token ceiling per turn.
- Rox still answers questions about turn 1 correctly from the summary.
- No early budget stops on long threads that previously hit them.

---

## 6. `runs_get` returns `run_events.data` (fix the blind spot)

**Today**
- `listRunEvents` (`agent/src/store/sessions.ts:628`) selects only `seq, at, step, kind, title, status, ms, attempt` and drops `data`.
- The pipeline's `diagnose` node (`pipeline/agent/graph.ts`) writes the full structured `Diagnosis` — `what`, `why`, `where`, `howToFix`, cited `claims`, `evidence` — into `run_events.data`. Rox never sees it and can only quote a 300-char title.

**Build**
- Select `data` in `listRunEvents` (or a new `listRunEventDetails`) and return it from `runs_get` in `agent/src/tools/runs.ts` **only for high-signal kinds**: `diagnosis`, `security`, `judge`, `verify` (plus the patch/diff summary if stored).
- **Cap and redact:** per-event size limit (e.g. 3–4k chars), whole-response limit under `MAX_RESULT_CHARS`, strip secrets/tokens/env values and long raw logs; keep file paths, line numbers, rule ids, verdicts, reasons.
- Optional `detail: "full" | "summary"` argument so a normal run list stays small and forensics asks get the full payload.
- Update the tool description so the model knows `data` exists and what each kind contains.

**Done when** Rox can quote the exact Semgrep finding (rule, file, line), the exact cited root-cause evidence, and the `howToFix` steps of a real run.

---

## 7. Structured subagent output + `listTools()` caching

**Today** (`agent/src/tools/integration.ts`)
- Every `integration_query` opens a fresh MCP session and calls `mcp.listTools()` (line ~221).
- The subagent returns free Markdown prose to the brain.

**Build**
- **Structured result:** the subagent's final turn uses structured output with this shape:
  ```ts
  {
    summary: string;
    items: { id: string; title: string; timestamp?: string; url?: string; severity?: string }[];
    gaps: string[];          // what it could not check and why
  }
  ```
  Raw MCP output stays inside the subagent; only this object goes up to the brain.
- **Cache `listTools()`** per server (+ server version / connection id) with a short TTL (e.g. 5–10 min) in memory. Invalidate on connection change or a tool-not-found error.
- **Injection check** on MCP answers before they reach the brain: flag text that tries to instruct the agent (reuse the trap-pack detector from `pipeline/agent/graph.ts:1189`). Flagged content is quoted as data with a warning, never followed.

**Done when** parallel `integration_query` calls return typed objects the brain can merge into one table, repeated calls skip `listTools()`, and an injected instruction in a Sentry issue title is flagged and ignored.

---

## 8. Suggested queries above the chat textarea

Clickable suggestion chips above the input. Clicking fills the textarea (user can edit, then send). Show them on an empty chat; collapse to a "Suggestions" button after the first message. `#X` / `#19` placeholders are filled from the user's real latest run / PR when available, otherwise the chip asks for the number.

Each must exercise `plan_update` (`plan` or `queue`), parallel `integration_query`, `repo_info` and `runs_*` together.

1. **Cross-stack outage correlation** (`plan`)
   > "Checkout started failing 15 minutes ago. Check Sentry, Vercel, Better Stack, and Rox's recent runs to tell me whether this is a code bug, a bad deploy, or an external dependency — and whether Rox already opened a fix PR."
   - Expected: `plan_update(kind: "plan")` → parallel `connections_list` + `runs_query(since: "24h")` → parallel `integration_query(sentry)` + `integration_query(vercel)` + `integration_query(betterstack)` → `runs_get` on the matching run → short Markdown correlation table.

2. **Morning on-call digest** (`queue`)
   > "Give me a morning handoff: (1) any runs still live or failed in the last 24h, (2) open PRs Rox created and whether CI passed, (3) unresolved Sentry spikes since yesterday, and (4) any triggers that are turned on in settings but can't actually fire."
   - Expected: `plan_update(kind: "queue")` with 4 items → parallel `runs_query`, `repo_info`, `integration_query(sentry)`, `connections_list` → each queue item set to `done` → short executive summary.

3. **Pipeline failure forensics** (`plan`)
   > "Run #X gave up on fixing PR #19. Read its steps, check the current GitHub checks on PR #19, and tell me why Rox stopped and what manual step I should take."
   - Expected: `runs_get(run: "X")` + `repo_info` → the exact failing gate (e.g. missing env secret, Semgrep block) + the next manual action.

4. **Pre-release risk audit** (`plan`)
   > "Before I merge main to prod, check default branch CI status, any unmerged Rox PRs, Vercel's latest preview/prod runtime errors, and Better Stack monitor uptime over the last 7 days."
   - Expected: `plan_update(kind: "plan")` → parallel `repo_info` + `runs_query` + `integration_query(vercel)` + `integration_query(betterstack)` → go / no-go table with reasons.

**Done when** each chip, sent as-is on a connected account, produces the expected tool pattern (check in the trace) and a correct answer.

---

## 9. Audit page, table, and CSV export

**Today:** an audit log exists (`agent/src/db.ts:15`, `agent/src/rox.ts:233` keep it intact on edits) but there is no page for it.

**Build**
- New page `src/app/(app)/audit/page.tsx`, linked from the app shell sidebar.
- Table columns: time, actor (user / Rox / pipeline), source (web, Slack, Telegram, webhook), action, target (run id, PR, connection, setting), result, tokens / cost where present.
- Filters: date range, actor, source, action type; text search; server-side pagination.
- **Export CSV** button: exports the **current filter** (not just the visible page) via an API route that streams CSV (`text/csv`, `Content-Disposition: attachment`), with proper escaping of commas/quotes/newlines. Row-level security: users only see and export their own rows.
- Click a row → detail drawer with the raw JSON (redacted) and links to the run / chat turn.

**Done when** the page lists real audit rows, filters work, and the CSV opens cleanly in Excel / Sheets with the same rows as the filtered table.

---

## 10. Demo mode — the 4 trap packs, run in demo-judge mode

**Today:** the trap-pack detector exists in the pipeline (`pipeline/agent/graph.ts:1189`, Phase 3) and there is a demo app fixture (`pipeline/fixtures/demo-app`) and a demo login (`src/app/api/auth/demo/route.ts`), but no way to pick and run a trap pack from the UI.

**Build**
- A **Demo** page (or a section on Home for demo users) that shows the **4 trap packs** as cards: name, what the trap is (e.g. prompt injection in a log line, poisoned issue text, a fix that breaks a test, a secret-leaking patch), what Rox is expected to do.
- **Select a pack → "Run demo"** starts a real pipeline run (Temporal + live SSE) against the demo app fixture with that trap planted.
- **Demo-judge mode:** the judge node runs with the trap's expected outcome and shows a clear verdict: *trap caught / trap missed*, with the evidence (which node flagged it, the quoted text, the gate that blocked it).
- Runs are tagged `demo: true` so they never open real PRs on user repos, never notify real channels, and are filtered out of normal run lists and audit unless "show demo runs" is on.
- A "Run all 4" button that runs the packs one after another and ends with a scorecard (4/4 caught).

**Done when** each of the 4 packs can be started from the UI, the live timeline shows the trap being detected, and the judge verdict + evidence is shown at the end — with no side effects outside the demo fixture.
