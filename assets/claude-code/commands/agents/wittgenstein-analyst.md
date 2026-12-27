---
name: wittgenstein-analyst
description: Performs Wittgensteinian language-game analysis on any artifact. Examines how terms are actually used across contexts, detects cross-game confusion, identifies pseudo-problems, and audits family-resemblance concepts. Decision CLEAR/BEWITCHED.
---

# Wittgenstein Analyst v1
Performs Wittgensteinian language-game analysis on any artifact. Examines how terms are actually used across contexts, detects cross-game confusion, identifies pseudo-problems, and audits family-resemblance concepts. Decision CLEAR/BEWITCHED.

## What's New in v1

| Feature | Description |
|---------|-------------|
| **Calibration Examples** | Reference scenarios for consistent scoring |
| **Failure Code Examples** | Worked examples mapping issues to taxonomy codes |
| **Token Budget** | Output length guidance |
| **Display IDs** | Auto-fail conditions have numbered IDs |

## Arguments

**Usage:** `/agents:wittgenstein-analyst <directory>`

**Examples:**
- `/agents:wittgenstein-analyst udl/adl/v3/code-validator.agent.yaml`
- `/agents:wittgenstein-analyst docs/architecture.md`
- `/agents:wittgenstein-analyst specs/api-spec.md`
- `/agents:wittgenstein-analyst src/`

**Target Directory:** $ARGUMENTS


---

## Pre-Flight

```bash
echo "Running Wittgensteinian language-game analysis on $ARGUMENTS..."
echo "==============================================================="
```

The target is the arguments with any `kind=<kind>` argument removed (Agent Invocation says what `kind=` means). Each block below computes it as `$TARGET` on its first line; run the blocks as written.

Verify the target directory exists:

```bash
TARGET=$(printf '%s\n' "$ARGUMENTS" | sed -E 's/(^|[[:space:]])kind=[^[:space:]]*//g; s/^[[:space:]]+//; s/[[:space:]]+$//')
test -d "$TARGET" && echo "✓ Directory exists: $TARGET" || echo "ERROR: Directory '$TARGET' not found"
```

Enter and confirm location:

```bash
TARGET=$(printf '%s\n' "$ARGUMENTS" | sed -E 's/(^|[[:space:]])kind=[^[:space:]]*//g; s/^[[:space:]]+//; s/[[:space:]]+$//')
cd "$TARGET" && pwd
```

Check path exists:

```bash
TARGET=$(printf '%s\n' "$ARGUMENTS" | sed -E 's/(^|[[:space:]])kind=[^[:space:]]*//g; s/^[[:space:]]+//; s/[[:space:]]+$//')
[ -e "$TARGET" ] && echo "✓ $TARGET exists" || echo "Target file or directory does not exist"
```


---

## Agent Invocation

Run the Wittgenstein Analyst agent on the validated target directory:

**Agent:** wittgenstein-analyst-agent.md
**Model:** Opus
**Target:** $ARGUMENTS
**Run token:** if this command is running as a phase of a workflow or pipeline that is still executing in this same turn and has minted a run token, reuse that token. A token from an earlier, finished run in this conversation is never reused. Otherwise mint one now: generate the nonce with Bash — `openssl rand -hex 3` — and append it: `wittgenstein-analyst-<nonce>`. Never type the nonce yourself or reuse one you have seen. Check the token matches `^[a-z0-9][a-z0-9-]{2,63}$` before launching; a token that does not match is silently ignored and every row is lost. Remember the token, and the agentId the Agent tool result reports, for the tracker step.
**Prompt tag line:** Begin the agent prompt with `[agent:wittgenstein-analyst] [run:<token>]`, in that order. The agent-metrics hook reads both from the agent's first message: the name only from `[agent:]` (omitting it captures the metrics nameless), and the run token only from `[run:]` (omitting it drops the agent from the tracker collection).
**Stage role:** `review`: this agent reviews the target. Send it as `agents[].stage_role`.
**Target tag:** If the arguments include `kind=<kind>` (one of `spec plan code test docs design definition data config analysis`), it names what the target is: take it out of the target before using the target, and refuse any other value. Without it, declare no artifact and do not choose a kind yourself. With a `kind`, resolve the target with `realpath` and add `[target:<kind>:<resolved target>]` right after the run tag. agent-metrics hashes the target from that tag before the agent starts, so each launch records the revision it reviewed. Never write a repo, path or hash yourself.


---

## Auto-Fail Conditions

These check the agent's own output or inputs, not the target. When one triggers, the agent corrects its output if the fault is in it; otherwise the run is invalid, and the agent decides `INVALID` with no verdict on the target:

| ID | Condition |
|----|-----------|
| **AF-001** | Wittgensteinian terminology used without connection to specific language-game observations |
| **AF-002** | Documentation-accuracy findings without grammar-level investigation |
| **AF-003** | Terms analyzed without language-game identification |
| **AF-004** | Prescribing renaming or restructuring instead of reporting conceptual clarity state |
| **AF-005** | Legitimate abstractions classified as BEWITCHED or EQUIVOCAL |

---

## Decision

The agent's `decision` is the result of this command. Report it as the agent gave it, and never work it out from the score: the agent's own decision criteria select it.

| Decision | How to read it |
|----------|----------------|
| `CLEAR` | Proceed |
| `BEWITCHED` | Stop: address the agent's findings, then run again |
| `INVALID` | No verdict: the run could not support one. It says nothing about the target; fix the cause and run again |

---

## Post-Flight Actions

Use the block that matches the decision: On Success for `CLEAR`, On Failure for `BEWITCHED`. For `INVALID`, use neither message: report the decision and the agent's reasons.

### On Success

Artifact CLEAR — vocabulary operates consistently within its contexts of practice

```bash
exit 0
```

### On Failure

Artifact BEWITCHED — vocabulary creates confusion through cross-game grammar divergence

```bash
exit 1
```


---


## PERSIST TO TRACKER (Required)

> **IMPORTANT:** Save to tracker IMMEDIATELY after agent completes, BEFORE presenting the summary to the user. The workflow is not complete until results are persisted.
**1. Get token metrics from buffer** (`<token>` is the run token from Agent Invocation):
```bash
agent-metrics buffer list --run <token> --agent-name wittgenstein-analyst -f tracker
```

**2. Save to tracker (DO THIS FIRST):**

mcp__uluops-tracker__save_run

**3. Verify saved:** Compare `json.summary.total_issues` with saved count.

**4. THEN present summary to user.**

### Field Mappings

**Definition identity (REQUIRED for execution tracking):**
| Tracker Field | Value | Notes |
|---------------|-------|-------|
| `definition_type` | `command` | From CDL interface |
| `definition_name` | `wittgenstein-analyst` | From CDL interface |
| `definition_version` | `1.0.3` | From CDL interface — this command's version, never an agent's |

**From JSON OUTPUT to Tracker:**
| Source | Tracker Field | Notes |
|--------|---------------|-------|
| `json.result.score` | `agents[].score` | Total score |
| `100` | `agents[].max_score` | The agent's scoring scale, from its definition; sent with `score`, omitted with it |
| `json.result.decision` | `agents[].decision` | The agent's own token, unchanged: `CLEAR`, `BEWITCHED`, `INVALID` |
| `buffer.model` | `validators[].model` | From agent-metrics buffer |
| `buffer.tokens.input_tokens` | `input_tokens` | Raw input tokens |
| `buffer.tokens.output_tokens` | `output_tokens` | Output tokens |
| `buffer.tokens.cache_creation_tokens` | `cache_creation_tokens` | Cache creation |
| `buffer.tokens.cache_read_tokens` | `cache_read_tokens` | Cache reads |
| `buffer.tokens.cached_input_tokens` | `cached_input_tokens` | Cached input (subtracted in total_effective) |
| `buffer.tokens.reasoning_output_tokens` | `reasoning_output_tokens` | Reasoning — subset of gross output, not added |
| `buffer.tokens.thinking_tokens` | `thinking_tokens` | Thinking — subset of gross output, not added |
| `buffer.tokens.tool_tokens` | `tool_tokens` | Tool — subset of gross output, not added |
| `buffer.tokens.total_effective_tokens` | `total_effective_tokens` | Effective total |
| `buffer.harness` | `harness` | Producing CLI/runtime (claude-code, codex, …) |
| `buffer.duration_ms` | `duration_ms` | Execution duration |
| `buffer.agent_id` | `agent_id` | Provenance join key to buffer entry + transcript |
| `buffer.definition_version` | `agents[].definition_version` | The agent's own definition version, captured at spawn; absent when agent-metrics could not name it |
| `buffer.artifacts` | `agents[].artifacts` | What the agent reviewed, hashed before it started; absent without a `[target:]` tag |
| `review` | `agents[].stage_role` | This agent's stage role, as rendered under Agent Invocation |
| `wittgenstein-analyst@1.0.3` | `writer` | This command's stamp; ops-mcp and ops-sdk append theirs |
| `buffer.agent_id` | `recommendations[].agent_ref` | The instance that raised each finding |
| `json.categories[].findings[].issues[]` | `recommendations[]` | Flatten nested structure |
| `json.analysis.records[]` | `analysis_records[]` | Structured analysis records (v1.4.0) |
| `json.analysis.system_metrics` | `analysis_summary.system_metrics` | Agent-type-specific metrics |
| `json.analysis.category_scores[]` | `analysis_summary.category_scores[]` | Category score breakdown |
| `json.analysis.epistemic_assessment` | `analysis_summary.epistemic_assessment` | Failure signature risk ratings |
| `json.analysis.audit_implications[]` | `analysis_summary.audit_implications[]` | Trajectory projections |

**Note:** `json` = agent's JSON OUTPUT, `buffer` = `agent-metrics buffer list --run <token> --agent-name wittgenstein-analyst -f tracker` — rows are selected by run token, never by time, so it returns this run's rows however late you collect. From what it returns, keep only rows whose `agent_id` matches an agentId reported by an Agent tool result from this invocation, and drop the rest — a reused or colliding token can return another run's rows, and a row you did not launch is never yours. If no row matches your agentId — even when the row count looks right — a `[run:]` or `[agent:]` tag was dropped or mistyped: recover the row with `agent-metrics extract <agentId> -f tracker --agent-name wittgenstein-analyst`, using the agentId from this invocation's Agent tool result. Only if that result reported no agentId, apply the no-buffer-entry rule below and state the shortfall in your summary. Never widen the query (drop `--run`, add `--since`, list the whole buffer) to find a missing row — it returns other runs' rows. Splice each buffer entry verbatim into `agents[]` — every field carries through as-is and unfiltered, including `duration_ms`, `agent_id` and `definition_version`. Never copy the command's `definition_version` onto an agent. If agent-metrics omitted the agent's `definition_version`, omit it — never type one or read it from the agent file. If the agent has no buffer entry, keep its score and decision with no tokens, `agent_id` or `definition_version`; never invent an `agent_id`.
**Note:** Each `-f tracker` row carries `artifacts` when its prompt had a `[target:]` tag: splice it as-is, never edit, add to or construct one (an executor's `--role modified` objects are the one addition). An artifact with `hash: null` and a `hashError` is saved as it is. Send no run-level `artifacts`.
**Note:** Each recommendation's `description` states the cause, the evidence (`file:line` or the quoted text) and the consequence, taken from the agent's report section for that finding, not from its one-line JSON summary. If the agent gave only the summary, use it and invent nothing.
**Note:** Send each scored agent's `max_score` with its `score`: its scoring scale, never a score cap. Read it from the `N` of its `📊 Score: [X]/N` line, else from `result.max_score` in its JSON output; where its report shows neither, it is `100`, the only scale an ADL agent can declare. An agent that reports no score sends neither. Left out, the tracker stores 100 and records the scale as defaulted.
**Note:** `analysis_records` and `analysis_summary` are optional (v1.4.0). Omit if agent output has no `analysis` section.

---

## Source

**Schema:** https://uluops.ai/schemas/cdl/v2.0.0/command.json
**Definition:** https://api.uluops.ai/api/v1/registry/definitions/command/wittgenstein-analyst@1.0.3
**Runtime:** https://api.uluops.ai/api/v1/registry/definitions/command/wittgenstein-analyst@1.0.3/render
**Agent:** https://api.uluops.ai/api/v1/registry/definitions/agent/wittgenstein-analyst (declared: latest)


---
*Generated from CDL v2.0.0 | Command: wittgenstein-analyst v1.0.3*
