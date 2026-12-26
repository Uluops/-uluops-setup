---
name: prompt-audit
description: Comprehensive prompt audit with ecosystem context. Prompt security analyst hard-gates against injection, jailbreak, and exfiltration patterns before quality passes run. Pattern analyzer provides ecosystem baseline, prompt engineer validates structure and scoring (median-of-3 when the score lands in a decision-boundary band), prompt quality validates clarity and effectiveness. Sequential with gating.
tools: Read, Grep, Glob, Bash
model: opus
---

# Prompt Audit Pipeline

> Comprehensive prompt audit with ecosystem context. Prompt security analyst hard-gates against injection, jailbreak, and exfiltration patterns before quality passes run. Pattern analyzer provides ecosystem baseline, prompt engineer validates structure and scoring (median-of-3 when the score lands in a decision-boundary band), prompt quality validates clarity and effectiveness. Sequential with gating.

| Field | Value |
|-------|-------|
| Name | `prompt-audit` |
| Version | 1.3.0 |
| Domain | software |
| Subdomain | prompt-engineering |
| Tags | `prompt-engineering`, `audit`, `quality`, `validation` |

## Triggers

- **Manual**
  - Parameters:
    - `file`: string

## Stage Dependency Graph

```
preflight (Pre-Flight Detection) [parallel]
  -> prompt-security (Prompt Security Scan)
    -> pattern-analysis (Ecosystem Pattern Analysis)
      -> prompt-engineering (Prompt Engineering Validation)
        -> prompt-quality (Prompt Quality Validation)
```

## Execution Rules

These rules are normative (PDL 1.6.0 specification, *Execution Semantics*). Follow them exactly; where a stage below is silent, these decide.

**Stage status.** Every stage ends in exactly one status:
- `PASSED`: it ran and its gate passed (or it has no gate, every step succeeded and no agent was unjudgeable).
- `WARNED`: it ran and a `warn` gate failed; or a step failed behind a `warn` gate or in a stage with no gate; or a stage with no gate has an agent whose decision is negative.
- `FAILED`: a blocking gate failed, or a step without continue-on-error failed behind a blocking gate.
- `SKIPPED`: it did not run, because its condition was false, every agent in it was skipped by its own condition, a stage it depends on (directly or transitively) ended FAILED or ERRORED behind `abort`, or the run was stopped before it launched.
- `ERRORED`: it could not be judged: an agent was unjudgeable (no score and no classifiable decision; or no score at a gate that has a threshold; or, behind a blocking gate, an absent decision, whatever its score; a timeout included), a condition ended as an error value (below), or the stage was in flight when the run was stopped.
- Report every ERRORED stage as `STAGE_ERRORED` with the stage and the reason: `agent_unjudgeable` for an unjudgeable agent, `condition_error` for a condition, `stopped` for a stop. An ERRORED stage takes its gate's failure mode.

**Dependencies.** Launch a stage once every stage in its `depends_on` has a terminal status. Any status satisfies, except that a stage downstream of one that ended FAILED or ERRORED behind `abort` is SKIPPED. A stage receives the results of its direct dependencies (unless one forwards nothing or it receives nothing, as marked below). A dependency that produced no output is passed on as `### <id> — no output (<reason>)`: `condition_not_met` for a stage its condition skipped, otherwise the failure's error text.

**Failure modes.** `abort` (the default): the stage is FAILED and its transitive dependents are SKIPPED; every other stage still runs. `fail`: FAILED, and the run continues. `warn`: WARNED, and the run continues. `skip` is a deprecated name for `fail`. A stage with no gate never fails the run: it is WARNED instead, and an ERRORED stage with no gate counts as WARNED. `abort`, `fail` and `skip` are blocking; `warn` is not. Never relaunch an agent because of its decision or score; relaunch only an agent that failed to start.

**Reading an agent's result.** Read only these; nothing else in the output counts.
- Decision: the JSON value at `result.decision`, else the top-level `decision`, else the agent's `Decision:` line. A JSON value that does not classify never overrides a `Decision:` line that does; when both classify and disagree, the JSON value is used (`DECISION_CONFLICT`).
- The JSON is the agent's output object, the one that carries `result`. An object without `result` (a fragment of a cut-off JSON block, say) is not the agent's output: read neither its decision nor its score.
- Score: `result.score`, else the top-level `score`, else the number on the agent's `Score:` line. It must be a number from 0 to 100, or a string that is exactly such a number (`"85"`); anything else there is no score (`SCORE_INVALID`).
- A decision or score found anywhere else is shown but does not count: the decision is absent (`FALLBACK_DECISION_SOURCE`), the score is none (`FALLBACK_SCORE_SOURCE`).
- Token: cut the decision to 200 characters, drop leading characters that are not letters, and take the first run of letters, digits and underscores, upper-cased. It counts only when followed by the end of the value, closing punctuation (`)` `]` `.` `,` `:` `;` `!` `*`), or whitespace and then a non-letter or the end of the value. Otherwise the decision is neutral: `NOT SECURE`, `SECURE WITH CONDITIONS` and an unfilled `[A|B]` placeholder are neutral.
- Class: look the token up in the agent's `decision_vocabulary` (its frontmatter), then in this register. Positive: `PASS` `SHIP` `COMPLETE` `EXPLORED` `APPROVED` `PROCEED`. Negative: `FAIL` `FAILED` `BLOCK` `BLOCKED`. Conditional: `WARN` `HOLD` `PARTIAL`. Any other token is neutral; synonyms such as `OK` or `REJECT` are neutral.
- Save each agent's decision as the token when it classifies; otherwise the value as written, whitespace collapsed, cut to 50 characters (the first 49 and `…` when longer); `UNKNOWN` when there is no decision.

**Gates.** A gate judges the agents its stage ran (not those their own condition skipped).
- Score: with per-agent thresholds, each agent must reach its own threshold (or the gate's, as a fallback). Otherwise the aggregate of the scores (`min` unless stated) must reach the gate threshold. A gate with no threshold compares decisions only.
- Decision `not_negative` (the default on a blocking gate): a negative fails the gate; a conditional passes it, and at a blocking gate `all_gates_passed` becomes false (`CONDITIONAL_ACCEPTED`). `positive`: a negative or a conditional fails it. `ignore` (the default on a `warn` gate): the decision is not compared.
- A neutral decision (`NEUTRAL_DECISION`) never fails a gate: the score decides. An absent one (`ABSENT_DECISION`) is handled the same way at a `warn` gate or in a stage with no gate; behind a blocking gate it makes the agent unjudgeable, whatever its score, so the stage is ERRORED. That applies to agents, not to workflow or command refs.
- If its own conditions skipped every agent in a stage, the stage is SKIPPED and its gate is not evaluated.

**The run verdict.** `all_gates_passed` is false when a stage ended FAILED, a stage ended ERRORED behind a blocking gate, a blocking gate accepted a conditional decision, or the run was stopped before every stage finished; otherwise it is true. That value, and nothing else, decides the run outcome and is what you save.
The run decision is `PASS` when `all_gates_passed` is true and no stage ended WARNED or ERRORED behind `warn`, `WARN` when it is true and one did, and `FAIL` when it is false.

**Warnings.** Report each warning code named above (with its stage or agent) in your final report and in the saved `raw_markdown`.

## Stages

**Run token:** before the first stage, mint one run token for the whole pipeline — generate the nonce with Bash — `openssl rand -hex 3` — and append it: `prompt-audit-<nonce>`. Never type the nonce yourself or reuse one you have seen. Check the token matches `^[a-z0-9][a-z0-9-]{2,63}$` before launching; a token that does not match is silently ignored and every row is lost. Record the agentId each Agent tool result reports, paired with the agent name from the same call. Every agent launched in this pipeline, directly or through a workflow or command, carries this one token.

**Agent launch protocol:** Launch each stage agent via the Agent tool with `subagent_type` set to the agent ref, and begin the prompt with the explicit tags `[agent:<agent-ref>] [run:<token>]` (lowercase kebab-case, in that order). The agent-metrics hook resolves agent names only from `[agent:]` and the run token only from `[run:]`: omitting `[agent:]` captures the agent's metrics nameless, and omitting `[run:]` drops it from the tracker collection.

**Artifacts:** If the arguments include `kind=<kind>` (one of `spec plan code test docs design definition data config analysis`), it names what the target is: take it out of the target before using the target, and refuse any other value. Without it, declare no artifact and do not choose a kind yourself. For each agent whose stage role (Stages) is `review`: With a `kind`, resolve the target with `realpath` and add `[target:<kind>:<resolved target>]` right after the run tag. agent-metrics hashes the target from that tag before the agent starts, so each launch records the revision it reviewed. Never write a repo, path or hash yourself. An `execute` agent: With a `kind`, after the agent finishes, run `ulu artifact describe <file> --kind <kind> --role modified` for each file its report says it changed, and add each printed object, verbatim, to this agent's `artifacts`. Its prompt carries no `[target:]` tag. A workflow or command stage passes `kind=<kind>` on with the target, and that definition applies its own rule.

### Stage 1: Pre-Flight Detection

- **ID:** `preflight`
- **Execution:** parallel

**Steps:**

1. **Verify target file exists** [continue-on-error]
   ```bash
   [ -f "{{ params.file }}" ] && echo "DETECTED" || echo "NOT_DETECTED"
   ```
1. **Detect agent definition** [continue-on-error]
   ```bash
   grep -qE "^(name|description|type):" "{{ params.file }}" 2>/dev/null && echo "DETECTED" || echo "NOT_DETECTED"
   ```
1. **Detect agent command** [continue-on-error]
   ```bash
   grep -qE "subagent_type|\[agent:" "{{ params.file }}" 2>/dev/null && echo "DETECTED" || echo "NOT_DETECTED"
   ```

**Gate:**
- On failure: abort (blocking)

### Stage 2: Prompt Security Scan

- **ID:** `prompt-security`
- **Depends on:** `preflight`
- **Sees earlier findings:** yes; send `sees_peer_findings: true` for its review agents

**Agents:**
- `prompt-security-analyst` [stage role: review]

**Gate:**
- Threshold: 85
- Decision: not_negative (default for a blocking gate)
- On failure: abort (blocking)

### Stage 3: Ecosystem Pattern Analysis

- **ID:** `pattern-analysis`
- **Depends on:** `prompt-security`
- **Sees earlier findings:** yes; send `sees_peer_findings: true` for its review agents

**Agents:**
- `prompt-pattern-analyzer` [stage role: review]

**Gate:**
- Threshold: 50
- Decision: ignore (default for a warn gate)
- On failure: warn (not blocking)

### Stage 4: Prompt Engineering Validation

- **ID:** `prompt-engineering`
- **Depends on:** `pattern-analysis`
- **Sees earlier findings:** yes; send `sees_peer_findings: true` for its review agents

**Agents:**
- `prompt-engineer` [stage role: review]
  - orchestration_note: `MEDIAN-OF-3 PROTOCOL (executor instruction, not agent steering): run this agent once. If the resulting score lands within a decision-boundary band — 67-78 (covers the CONDITIONAL floor 70 and this stage's abort gate 75) or 82-88 (covers DEPLOY 85) — launch the agent twice more as fresh independent invocations.
SCORE. Use the MEDIAN of the three scores as the stage score for the gate and the tracker save. Record all draws in the report (e.g. "draws: 84, 87, 83 -> median 84"). Scores outside the bands: single run governs, no re-runs.
AUTO-FAIL. An auto-fail is a SWITCH, not a score. It cannot be medianed and it overrides the score entirely, so the median settles nothing about it. Resolve it by MAJORITY of the draws' auto-fail verdicts (2 of 3). Record EVERY draw's disposition — including a documented decline — so a 2-1 split stays visible rather than collapsing to one verdict; the split is evidence the artifact is genuinely ambiguous at the contested point, not reviewer noise. A majority-fired auto-fail sets the stage DECISION to the agent's negative token (REVISE) regardless of the median score.
GATE. A majority-fired auto-fail is a RUN FAILURE, not an abort: set summary.all_gates_passed = false AND continue to the remaining stages. The downstream quality pass is an independent corroboration, and it is most valuable exactly when this stage trips. The numeric threshold below still governs abort on its own.
FINDINGS. Submit the DEDUPLICATED UNION of all draws' findings, not the median draw's set. This protocol constrains the score, never the finding set — draws that lose the median vote still surface real defects, and discarding them is data loss.
Recorded from code-auditor run #1 (2026-08-29): draws 78/76/78, AF-003 fired in 2 of 3, and because gates are numeric-only every gate passed while both quality stages returned failing decisions — the run reported all_gates_passed=true over a REVISE and a FAIL. The durable fix is a PDL gate construct that can read an auto-fail override; until that ships, this note is the mechanism. NOTE: gate has no additionalProperties:false, so an invented gate.on_auto_fail key would validate silently — do not add one outside the schema-evolution flow.`

**Gate:**
- Threshold: 75
- Decision: not_negative (default for a blocking gate)
- On failure: abort (blocking)

### Stage 5: Prompt Quality Validation

- **ID:** `prompt-quality`
- **Depends on:** `prompt-engineering`
- **Sees earlier findings:** yes; send `sees_peer_findings: true` for its review agents

**Agents:**
- `prompt-quality-validator` [stage role: review]

**Gate:**
- Threshold: 70
- Decision: ignore (default for a warn gate)
- On failure: warn (not blocking)

## Postflight

### Tracker Persistence

After all stages complete, save results to the tracker using `save_run`:

- **definition_type:** `pipeline`
- **definition_name:** `prompt-audit`
- **definition_version:** `1.3.0`
- **workflow_type:** `prompt-audit`
- **project:** `$ARGUMENTS` (the target project name)
- **writer:** `prompt-audit@1.3.0` (ops-mcp and ops-sdk append theirs)
- **agents:** Collect each agent result with name, score, decision (its saved form, Execution Rules), and summary. Splice the `-f tracker` output verbatim for the metrics fields (tokens, model, harness, duration_ms, agent_id, definition_version, artifacts) — do not hand-restructure or copy a subset. Add each agent's `stage_role` (Stages) and, for a review agent in a stage that sees earlier findings, `sees_peer_findings: true`. Send each scored agent's `max_score` with its `score`: its scoring scale, never a score cap. Read it from the `N` of its `📊 Score: [X]/N` line, else from `result.max_score` in its JSON output; where its report shows neither, it is `100`, the only scale an ADL agent can declare. An agent that reports no score sends neither. Left out, the tracker stores 100 and records the scale as defaulted. Each `-f tracker` row carries `artifacts` when its prompt had a `[target:]` tag: splice it as-is, never edit, add to or construct one (an executor's `--role modified` objects are the one addition). An artifact with `hash: null` and a `hashError` is saved as it is. Send no run-level `artifacts`.
- **recommendations:** Collect ALL issues from ALL stages into a single recommendations array with agent, agent_ref (the raising agent's `agent_id`), title, priority, severity, failure_code, file_path, line_number, description, and type. Each recommendation's `description` states the cause, the evidence (`file:line` or the quoted text) and the consequence, taken from the agent's report section for that finding, not from its one-line JSON summary. If the agent gave only the summary, use it and invent nothing.
- **summary:** `{ all_gates_passed: <false if any stage ended FAILED, any stage ended ERRORED behind a blocking gate, a blocking gate accepted a conditional decision, or the run was stopped early; otherwise true (Execution Rules)>, average_score: <mean of all agent scores> }`
- **raw_markdown:** begin with a `params:` line listing every resolved run parameter as `name=value`, so an override is visible on the saved run; then the run decision (`PASS`, `WARN` or `FAIL`) and every warning reported, `STAGE_ERRORED` included

This MUST be a single bulk call — do NOT create individual issues. The `save_run` tool auto-increments the run number and detects regressions from prior runs.

**Token Metrics:**

Get token metrics from the agent-metrics buffer before saving, selecting rows by this pipeline's run token:
```bash
agent-metrics buffer list --run <token> -f tracker
```

This pipeline declares `agent-metrics buffer list --since 15m -f tracker`; its time window is not used, because it returns other runs' rows.

From what it returns, keep only rows whose `agent_id` matches an agentId reported by an Agent tool result from this run, and drop the rest. Splice each kept entry verbatim into `agents[]` — every field, including `duration_ms`, `agent_id` (the provenance join key to the buffer entry and transcript), `definition_version` and `artifacts`. Do not hand-restructure: `input_tokens`, `output_tokens`, `cache_creation_tokens`, `cache_read_tokens`, `cached_input_tokens`, `reasoning_output_tokens`, `thinking_tokens`, `tool_tokens`, `total_effective_tokens`, `harness`, `model`, `duration_ms`, and `agent_id` all carry through as-is.

**Field Mappings:**

| Source | Tracker Field | Notes |
|--------|---------------|-------|
| `stage.gate.score` | `agents[].score` | Total score |
| `N` of the agent's `📊 Score: [X]/N` line, else its JSON `result.max_score`, else `100` | `agents[].max_score` | The scale of the score; sent with `score`, omitted with it |
| `stage.gate.decision` | `agents[].decision` | Agent decision, in its saved form (Execution Rules): the stage's reported verdict, never the gate's `Decision:` mode |
| `agent-metrics` | `agents[].model` | Model identifier |
| `stage.output.issues` | `recommendations[]` | Flatten nested structure |

**Verification:** After saving, compare `json.summary.total_issues` with the saved count. Alert if mismatch.

### On Success

Run these when `all_gates_passed` is true.

- **APPROVED — Prompt meets quality standards**

### On Failure

Run these when `all_gates_passed` is false.

- **REVISION REQUIRED — Critical prompt issues found**

## Source

**Schema:** https://uluops.ai/schemas/pdl/v1.6.0/pipeline.json
**Definition:** https://api.uluops.ai/api/v1/registry/definitions/pipeline/prompt-audit@1.3.0
**Runtime:** https://api.uluops.ai/api/v1/registry/definitions/pipeline/prompt-audit@1.3.0/render

---
*Generated from PDL v1.6.0 | Pipeline: prompt-audit v1.3.0*
