---
name: pre-implementation
description: Validates a design BEFORE implementation. A blocking review gates the architect (80), docs-validator (75, when design docs exist) and assumption-excavator (70); Dignaga fact-checks its claims beside it. If it passes (or lenses=on), Machiavelli, Husserl and Heidegger read it as something to act on. Rams, Laozi and Epicurus reduce it. Security reads join on security surfaces, data-science, experiment-design and Hume on statistics. All but the review advise.
tools: Read, Grep, Glob, Bash
model: opus
---

# Pre-Implementation

> Validates a design BEFORE implementation. A blocking review gates the architect (80), docs-validator (75, when design docs exist) and assumption-excavator (70); Dignaga fact-checks its claims beside it. If it passes (or lenses=on), Machiavelli, Husserl and Heidegger read it as something to act on. Rams, Laozi and Epicurus reduce it. Security reads join on security surfaces, data-science, experiment-design and Hume on statistics. All but the review advise.

| Field | Value |
|-------|-------|
| Name | `pre-implementation` |
| Version | 1.9.0 |
| Domain | software |
| Subdomain | design |
| Tags | `pre-implementation`, `design`, `architecture`, `validation` |

## Triggers

- **Manual**
  - Parameters:
    - `target`: string
    - `security`: string [auto|on|off] (default: auto)
    - `security-lens`: string [auto|circumvention|trust-boundary] (default: auto)
    - `lenses`: string [on|off] (default: off)
    - `analytics`: string [auto|on|off] (default: auto)

## Stage Dependency Graph

```
preflight (Pre-Flight Detection) [parallel]
  -> review (Design Review) [parallel]
    -> effectual-truth (Effectual Truth Read) [conditional]
      -> essentialism (Essentialism Read)
        -> persist (Persist Results)
      -> wu-wei (Wu Wei Read)
      -> ataraxia (Ataraxia Read)
    -> experience (Experience Read) [conditional]
    -> equipment (Equipment Read) [conditional]
    -> security-analysis (Design Security Analysis) [conditional]
    -> security-circumvention (Circumvention Forecast) [conditional]
    -> security-trust-boundaries (Trust Boundary Map) [conditional]
    -> analytics-method (Analytics Method Read) [parallel, conditional]
  -> means-of-knowledge (Means-of-Knowledge Check)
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

**Conditions.** A stage or agent condition reads exactly three things: `params.<name>` or `params['<name>']` (the run parameter, as a string; declared defaults apply), `stages.<id>.passed` (true only when that stage ended PASSED), and `stages.<id>.steps['<name>'].output` (the step's trimmed output, readable only when that step passed).
- `==` and `!=` compare strings. A bare reference is false when it is empty, `false` or `0`; a parameter with no value is false and equals nothing.
- Reading a step that did not pass gives an error value E. `true || E` and `E || true` are true; `false && E` and `E && false` are false; every other expression holding E is E. A stage or agent condition that ends as E makes the stage ERRORED, reason `condition_error`.
- A false stage condition skips the stage; a false agent condition skips that agent.
- Conditions elsewhere (on triggers, workflow and command refs, rollback and postflight actions) are free text, outside these rules.

**The run verdict.** `all_gates_passed` is false when a stage ended FAILED, a stage ended ERRORED behind a blocking gate, a blocking gate accepted a conditional decision, or the run was stopped before every stage finished; otherwise it is true. That value, and nothing else, decides the run outcome and is what you save.
The run decision is `PASS` when `all_gates_passed` is true and no stage ended WARNED or ERRORED behind `warn`, `WARN` when it is true and one did, and `FAIL` when it is false.

**Warnings.** Report each warning code named above (with its stage or agent) in your final report and in the saved `raw_markdown`.

## Stages

**Run token:** before the first stage, mint one run token for the whole pipeline — generate the nonce with Bash — `openssl rand -hex 3` — and append it: `pre-implementation-<nonce>`. Never type the nonce yourself or reuse one you have seen. Check the token matches `^[a-z0-9][a-z0-9-]{2,63}$` before launching; a token that does not match is silently ignored and every row is lost. Record the agentId each Agent tool result reports, paired with the agent name from the same call. Every agent launched in this pipeline, directly or through a workflow or command, carries this one token.

**Agent launch protocol:** Launch each stage agent via the Agent tool with `subagent_type` set to the agent ref, and begin the prompt with the explicit tags `[agent:<agent-ref>] [run:<token>]` (lowercase kebab-case, in that order). The agent-metrics hook resolves agent names only from `[agent:]` and the run token only from `[run:]`: omitting `[agent:]` captures the agent's metrics nameless, and omitting `[run:]` drops it from the tracker collection.

**Artifacts:** If the arguments include `kind=<kind>` (one of `spec plan code test docs design definition data config analysis`), it names what the target is: take it out of the target before using the target, and refuse any other value. Without it, declare no artifact and do not choose a kind yourself. For each agent whose stage role (Stages) is `review`: With a `kind`, resolve the target with `realpath` and add `[target:<kind>:<resolved target>]` right after the run tag. agent-metrics hashes the target from that tag before the agent starts, so each launch records the revision it reviewed. Never write a repo, path or hash yourself. An `execute` agent: With a `kind`, after the agent finishes, run `ulu artifact describe <file> --kind <kind> --role modified` for each file its report says it changed, and add each printed object, verbatim, to this agent's `artifacts`. Its prompt carries no `[target:]` tag. A workflow or command stage passes `kind=<kind>` on with the target, and that definition applies its own rule.

### Stage 1: Pre-Flight Detection

- **ID:** `preflight`
- **Execution:** parallel

**Steps:**

1. **Detect design docs** [continue-on-error]
   ```bash
   find . \( -iname "*design*" -o -iname "*spec*" -o -iname "*prd*" -o -iname "*plan*" -o -name "README.md" \) ! -path "*/node_modules/*" ! -path "*/dist/*" ! -path "*/.venv/*" -print -quit 2>/dev/null | grep -q . && echo "DETECTED" || echo "NOT_DETECTED"
   ```
1. **Detect security surface** [continue-on-error]
   ```bash
   grep -rqiE --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=dist "(authenticat|authori[sz]|authn|authz|oauth|jwt|token|credential|secret|password|api[ _-]?key|session|permission|rbac|tenant|encrypt|pii|csrf|cors|sso|mfa)" "{{ params.target }}" 2>/dev/null && echo "DETECTED" || echo "NOT_DETECTED"
   ```
1. **Detect enforcement surface** [continue-on-error]
   ```bash
   grep -rqiE --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=dist "(allowlist|denylist|blocklist|rate[ -]?limit|throttl|quota|access[ -]control|permission check|enforce|guard)" "{{ params.target }}" 2>/dev/null && echo "DETECTED" || echo "NOT_DETECTED"
   ```
1. **Detect analytics surface** [continue-on-error]
   ```bash
   grep -rhoiE --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=dist "(confidence interval|bootstrap|wilson|p-value|chi-square|standard deviation|estimand|sample size|power analysis|kaplan|censor|effect size|a/b test|randomi[sz]|causal|kappa|percentile|hypothes|significan|statistic|variance|median|regression to the mean)" "{{ params.target }}" 2>/dev/null | tr 'A-Z' 'a-z' | sort -u | wc -l | xargs -I{} test {} -ge 3 && echo "DETECTED" || echo "NOT_DETECTED"
   ```

**Gate:**
- On failure: warn (not blocking)

### Stage 2: Design Review

- **ID:** `review`
- **Depends on:** `preflight`
- **Forwards:** full (dependents receive its results plus the raw output)
- **Execution:** parallel
- **Sees earlier findings:** yes; send `sees_peer_findings: true` for its review agents

**Agents:**
- `pre-implementation-architect` [threshold: 80] [stage role: review]
- `docs-validator` [threshold: 75] (if `stages.preflight.steps['Detect design docs'].output == 'DETECTED'`) [stage role: review]
- `assumption-excavator` [threshold: 70] [stage role: review]

**Gate:**
- Threshold: per agent, as listed
- Decision: not_negative (default for a blocking gate)
- On failure: fail (blocking)

### Stage 3: Means-of-Knowledge Check

- **ID:** `means-of-knowledge`
- **Depends on:** `preflight`
- **Receives:** nothing (its dependencies order it only)

**Agents:**
- `dignaga-dharmakirti-analyst` [stage role: review]
  - description: `This is a PRE-IMPLEMENTATION design artifact. Audit its knowledge claims about the existing system and its evidence: each load-bearing claim's means (a cited line or measurement read as perception, or an inference from it), whether what it presents as observed is a construction, the three conditions on each inference, and every absence claim against whether the search recorded beside it could have perceived the thing. Check cited file:line and commands against the repository where you can. Claims about what the design WILL do are proposals, not knowledge claims; leave them to the review. Advisory only.
`

**Gate:**
- Decision: not_negative
- On failure: warn (not blocking)

### Stage 4: Effectual Truth Read

- **ID:** `effectual-truth`
- **Depends on:** `review`
- **Condition:** `stages.review.passed || params.lenses == 'on'` (false: SKIPPED; an error value: ERRORED. See Execution Rules, Conditions)
- **Forwards:** full (dependents receive its results plus the raw output)
- **Sees earlier findings:** yes; send `sees_peer_findings: true` for its review agents

**Agents:**
- `machiavelli-analyst` [stage role: review]
  - description: `This is a PRE-IMPLEMENTATION design artifact. Read its stated commitments (guarantees, invariants, "always/never" claims, ownership, enforcement) against the mechanism the design actually specifies. Operational evidence does not exist yet: judge whether the specified mechanism CAN enact each commitment, and mark claims about the existing system you cannot verify as [VERIFY] rather than IDEALIZED. Advisory only.
`

**Gate:**
- Threshold: 75
- Decision: ignore (default for a warn gate)
- On failure: warn (not blocking)

### Stage 5: Experience Read

- **ID:** `experience`
- **Depends on:** `review`
- **Condition:** `stages.review.passed || params.lenses == 'on'` (false: SKIPPED; an error value: ERRORED. See Execution Rules, Conditions)
- **Forwards:** full (dependents receive its results plus the raw output)
- **Sees earlier findings:** yes; send `sees_peer_findings: true` for its review agents

**Agents:**
- `husserl-analyst` [stage role: review]
  - description: `This is a PRE-IMPLEMENTATION design artifact. Bracket the experience it promises (what users, operators and calling systems will be able to do, see and rely on) and audit each solicited act against what the specified mechanism would deliver. Trace evidence does not exist yet: judge fulfillment from the specification, cite the spec text for every solicitation and its delivery, and mark claims about the existing system you cannot verify as [VERIFY]. Name any metric, schema or persona the design lets stand in for the use it describes. Advisory only.
`

**Gate:**
- Threshold: 70
- Decision: ignore (default for a warn gate)
- On failure: warn (not blocking)

### Stage 6: Equipment Read

- **ID:** `equipment`
- **Depends on:** `review`
- **Condition:** `stages.review.passed || params.lenses == 'on'` (false: SKIPPED; an error value: ERRORED. See Execution Rules, Conditions)
- **Forwards:** full (dependents receive its results plus the raw output)
- **Sees earlier findings:** yes; send `sees_peer_findings: true` for its review agents

**Agents:**
- `heidegger-analyst` [stage role: review]
  - description: `This is a PRE-IMPLEMENTATION design artifact. Read the surfaces it specifies (commands, APIs, configuration, errors, defaults) as equipment in use: where will they withdraw into fluent use, where will they demand attention during normal operation, and when they break down, will the failure disclose what broke in terms its user can act on? Breakdown traces do not exist yet: work from the specified behaviour and cite the spec text. Mark what implementation must still decide as [VERIFY]. Advisory only.
`

**Gate:**
- Threshold: 70
- Decision: ignore (default for a warn gate)
- On failure: warn (not blocking)

### Stage 7: Essentialism Read

- **ID:** `essentialism`
- **Depends on:** `review`, `effectual-truth`, `experience`, `equipment`
- **Sees earlier findings:** yes; send `sees_peer_findings: true` for its review agents

**Agents:**
- `dieter-rams-analyst` [stage role: review]
  - description: `This is a PRE-IMPLEMENTATION design artifact. Audit what it proposes to build - configuration surface, options, abstraction layers, phases, endpoints - for elements its stated use cases do not need. Every removal you recommend must preserve each documented use case. Cheaper to cut now than after it ships. Advisory only.
`

**Gate:**
- Threshold: 70
- Decision: ignore (default for a warn gate)
- On failure: warn (not blocking)

### Stage 8: Wu Wei Read

- **ID:** `wu-wei`
- **Depends on:** `review`, `effectual-truth`, `experience`, `equipment`
- **Sees earlier findings:** yes; send `sees_peer_findings: true` for its review agents

**Agents:**
- `laozi-analyst` [stage role: review]
  - description: `This is a PRE-IMPLEMENTATION design artifact. Find where it proposes to force an outcome the system's existing structure would reach with less intervention: interventions that will cascade into further interventions, controls that produce the behaviour they control against, and structure added where leaving room would serve. Cite the spec text for each. Proposing less is a legitimate recommendation. Advisory only.
`

**Gate:**
- Threshold: 70
- Decision: ignore (default for a warn gate)
- On failure: warn (not blocking)

### Stage 9: Ataraxia Read

- **ID:** `ataraxia`
- **Depends on:** `review`, `effectual-truth`, `experience`, `equipment`
- **Sees earlier findings:** yes; send `sees_peer_findings: true` for its review agents

**Agents:**
- `epicurus-analyst` [stage role: review]
  - description: `This is a PRE-IMPLEMENTATION design artifact. Weigh each element it proposes against the disturbance it will carry once built: maintenance burden, cognitive load, coupling surface, failure surface, operational complexity. Name elements whose cost outweighs their contribution, dependencies out of proportion to their use, and elements added from fear of an unlikely case. Cite the spec text for each. Advisory only.
`

**Gate:**
- Threshold: 70
- Decision: ignore (default for a warn gate)
- On failure: warn (not blocking)

### Stage 10: Design Security Analysis

- **ID:** `security-analysis`
- **Depends on:** `review`
- **Condition:** `(params.security == 'on' || (params.security != 'off' && stages.preflight.steps['Detect security surface'].output == 'DETECTED'))` (false: SKIPPED; an error value: ERRORED. See Execution Rules, Conditions)
- **Sees earlier findings:** yes; send `sees_peer_findings: true` for its review agents

**Agents:**
- `security-analyst` [stage role: review]
  - description: `This is a PRE-IMPLEMENTATION design artifact, not code. Assess the threat model the design implies: authentication and authorization decisions, secrets handling, input trust, data exposure, tenant isolation. A control the spec explicitly assigns to implementation is legitimate; fault controls it never names. Cite the spec text for every finding. Advisory only; your score does not gate.
`

**Gate:**
- Threshold: 85
- Decision: ignore (default for a warn gate)
- On failure: warn (not blocking)

### Stage 11: Circumvention Forecast

- **ID:** `security-circumvention`
- **Depends on:** `review`
- **Condition:** `(params.security == 'on' || (params.security != 'off' && stages.preflight.steps['Detect security surface'].output == 'DETECTED')) && (params['security-lens'] == 'circumvention' || (params['security-lens'] != 'trust-boundary' && stages.preflight.steps['Detect enforcement surface'].output == 'DETECTED'))` (false: SKIPPED; an error value: ERRORED. See Execution Rules, Conditions)
- **Sees earlier findings:** yes; send `sees_peer_findings: true` for its review agents

**Agents:**
- `circumvention-forecaster` [stage role: review]
  - description: `This is a PRE-IMPLEMENTATION design artifact. Model an adversary against the enforcement surfaces it adds or changes (gates, permission checks, filters, rate limits, allowlists): direct subversion, boundary evasion, capability hijacking, at design level. Cite the spec text each path exploits. Advisory only.
`

**Gate:**
- Threshold: 60
- Decision: ignore (default for a warn gate)
- On failure: warn (not blocking)

### Stage 12: Trust Boundary Map

- **ID:** `security-trust-boundaries`
- **Depends on:** `review`
- **Condition:** `(params.security == 'on' || (params.security != 'off' && stages.preflight.steps['Detect security surface'].output == 'DETECTED')) && (params['security-lens'] == 'trust-boundary' || (params['security-lens'] != 'circumvention' && !(stages.preflight.steps['Detect enforcement surface'].output == 'DETECTED')))` (false: SKIPPED; an error value: ERRORED. See Execution Rules, Conditions)
- **Sees earlier findings:** yes; send `sees_peer_findings: true` for its review agents

**Agents:**
- `trust-boundary-cartographer` [stage role: review]
  - description: `This is a PRE-IMPLEMENTATION design artifact. Map every point where it confers, delegates or assumes trust across components, users and external systems, and classify each handoff explicit, implicit or violated from the spec's text. Mark what implementation must still decide as [VERIFY]. Advisory only.
`

**Gate:**
- Threshold: 85
- Decision: not_negative
- On failure: warn (not blocking)

### Stage 13: Analytics Method Read

- **ID:** `analytics-method`
- **Depends on:** `review`
- **Condition:** `(params.analytics == 'on' || (params.analytics != 'off' && stages.preflight.steps['Detect analytics surface'].output == 'DETECTED'))` (false: SKIPPED; an error value: ERRORED. See Execution Rules, Conditions)
- **Execution:** parallel
- **Sees earlier findings:** yes; send `sees_peer_findings: true` for its review agents

**Agents:**
- `data-science-analyst` [threshold: 80] [stage role: review]
  - description: `This is a PRE-IMPLEMENTATION design artifact. Assess whether the statistics it specifies will warrant the conclusions they are meant to carry: the estimand of each metric, the unit of analysis and its independence, the interval or test and its assumptions at the sample sizes the design will actually see, censoring and missingness, and leakage between what is measured and what is optimized. Data do not exist yet: judge the specified method, cite the spec text, and mark claims about existing data you cannot verify as [VERIFY]. Advisory only.
`
- `experiment-design` [threshold: 80] [stage role: review]
  - description: `This is a PRE-IMPLEMENTATION design artifact. Review the measurement design it specifies as a study: what each comparison can identify, the confounds and selection effects the design admits or controls, the replication unit, error control across the metrics it reports, power or minimum detectable effect at the volumes it expects, and what observation would falsify each claim it plans to publish. Cite the spec text for each finding. Advisory only.
`
- `hume-analyst` [threshold: 75] [stage role: review]
  - description: `This is a PRE-IMPLEMENTATION design artifact. Trace every empirical claim its statistics rest on (a measured rate, a census, a prior overrun, a claim that some path writes or never writes a value) to the observation that supports it, and every causal claim to what would show it. Search the target's own evidence directory and the documents it cites before calling a figure unsourced, and record where you searched. Advisory only.
`

**Gate:**
- Threshold: per agent, as listed
- Decision: not_negative
- On failure: warn (not blocking)

### Stage 14: Persist Results

- **ID:** `persist`
- **Depends on:** `review`, `means-of-knowledge`, `effectual-truth`, `experience`, `equipment`, `essentialism`, `wu-wei`, `ataraxia`, `security-analysis`, `security-circumvention`, `security-trust-boundaries`, `analytics-method`

**Agents:**
- `workflow-synthesis` [stage role: support]

**Gate:**
- Threshold: 0
- Decision: ignore (default for a warn gate)
- On failure: warn (not blocking)

## Postflight

### Tracker Persistence

After all stages complete, save results to the tracker using `save_run`:

- **definition_type:** `pipeline`
- **definition_name:** `pre-implementation`
- **definition_version:** `1.9.0`
- **workflow_type:** `pre-implementation`
- **project:** `$ARGUMENTS` (the target project name)
- **writer:** `pre-implementation@1.9.0` (ops-mcp and ops-sdk append theirs)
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

- **PROCEED — Design approved. Ready for implementation.**

### On Failure

Run these when `all_gates_passed` is false.

- **REVISE — Critical design flaws. Refine before implementing.**

## Source

**Schema:** https://uluops.ai/schemas/pdl/v1.6.0/pipeline.json
**Definition:** https://api.uluops.ai/api/v1/registry/definitions/pipeline/pre-implementation@1.9.0
**Runtime:** https://api.uluops.ai/api/v1/registry/definitions/pipeline/pre-implementation@1.9.0/render

---
*Generated from PDL v1.6.0 | Pipeline: pre-implementation v1.9.0*
