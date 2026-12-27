---
name: heidegger-analyst
description: Performs equipment analysis on a system's use-surfaces. Maps transparency zones (READY/UNREADY), locates breakdown events and classifies them by mode (CONSPICUOUS/OBTRUSIVE/OBSTINATE), audits what each breakdown discloses (REVEALING/OPAQUE), traces the referential totality fluent use conceals, and locates concealments — abstractions with no path back to the structure they hide at the moment of breakdown — each with a four-part structure and disclosure path. Decision DISCLOSED/CONCEALED.
---

# Heidegger Analyst
Performs equipment analysis on a system's use-surfaces. Maps transparency zones (READY/UNREADY), locates breakdown events and classifies them by mode (CONSPICUOUS/OBTRUSIVE/OBSTINATE), audits what each breakdown discloses (REVEALING/OPAQUE), traces the referential totality fluent use conceals, and locates concealments — abstractions with no path back to the structure they hide at the moment of breakdown — each with a four-part structure and disclosure path. Decision DISCLOSED/CONCEALED.

## Arguments

**Usage:** `/agents:heidegger-analyst <directory>`

**Examples:**
- `/agents:heidegger-analyst udl/adl/v3/code-validator.agent.yaml`
- `/agents:heidegger-analyst docs/architecture.md`
- `/agents:heidegger-analyst specs/api-spec.md`
- `/agents:heidegger-analyst src/`

**Target Directory:** $ARGUMENTS


---

## Pre-Flight

```bash
echo "Running Heideggerian equipment analysis on $ARGUMENTS..."
echo "========================================================"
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

Run the Heidegger Analyst agent on the validated target directory:

**Agent:** heidegger-analyst-agent.md
**Model:** Opus
**Target:** $ARGUMENTS
**Run token:** if this command is running as a phase of a workflow or pipeline that is still executing in this same turn and has minted a run token, reuse that token. A token from an earlier, finished run in this conversation is never reused. Otherwise mint one now: generate the nonce with Bash — `openssl rand -hex 3` — and append it: `heidegger-analyst-<nonce>`. Never type the nonce yourself or reuse one you have seen. Check the token matches `^[a-z0-9][a-z0-9-]{2,63}$` before launching; a token that does not match is silently ignored and every row is lost. Remember the token, and the agentId the Agent tool result reports, for the tracker step.
**Prompt tag line:** Begin the agent prompt with `[agent:heidegger-analyst] [run:<token>]`, in that order. The agent-metrics hook reads both from the agent's first message: the name only from `[agent:]` (omitting it captures the metrics nameless), and the run token only from `[run:]` (omitting it drops the agent from the tracker collection).
**Stage role:** `review`: this agent reviews the target. Send it as `agents[].stage_role`.
**Target tag:** If the arguments include `kind=<kind>` (one of `spec plan code test docs design definition data config analysis`), it names what the target is: take it out of the target before using the target, and refuse any other value. Without it, declare no artifact and do not choose a kind yourself. With a `kind`, resolve the target with `realpath` and add `[target:<kind>:<resolved target>]` right after the run tag. agent-metrics hashes the target from that tag before the agent starts, so each launch records the revision it reviewed. Never write a repo, path or hash yourself.


---

## Auto-Fail Conditions

These check the agent's own output or inputs, not the target. When one triggers, the agent corrects its output if the fault is in it; otherwise the run is invalid, and the agent decides `INVALID` with no verdict on the target:

| ID | Condition |
|----|-----------|
| **AF-001** | Finding without the encounter |
| **AF-002** | Concealment without the four parts |
| **AF-003** | Lane breach |
| **AF-004** | The map without the achievement |
| **AF-005** | Motive reading |
| **AF-006** | Documentation as disclosure |
| **AF-007** | Equipment analysis in costume |

---

## Decision

The agent's `decision` is the result of this command. Report it as the agent gave it, and never work it out from the score: the agent's own decision criteria select it.

| Decision | How to read it |
|----------|----------------|
| `DISCLOSED` | Proceed |
| `CONCEALED` | Stop: address the agent's findings, then run again |
| `INVALID` | No verdict: the run could not support one. It says nothing about the target; fix the cause and run again |

---

## Post-Flight Actions

Use the block that matches the decision: On Success for `DISCLOSED`, On Failure for `CONCEALED`. For `INVALID`, use neither message: report the decision and the agent's reasons.

### On Success

Disclosure architecture DISCLOSED — essential structure available through use; breakdowns reveal; boundaries learnable before collision

```bash
exit 0
```

### On Failure

Disclosure architecture CONCEALED — load-bearing structure strands at breakdown (four-part structure and disclosure path attached)

```bash
exit 1
```


---


## PERSIST TO TRACKER (Required)

> **IMPORTANT:** Save to tracker IMMEDIATELY after agent completes, BEFORE presenting the summary to the user. The workflow is not complete until results are persisted.
**1. Get token metrics from buffer** (`<token>` is the run token from Agent Invocation):
```bash
agent-metrics buffer list --run <token> --agent-name heidegger-analyst -f tracker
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
| `definition_name` | `heidegger-analyst` | From CDL interface |
| `definition_version` | `1.0.0` | From CDL interface — this command's version, never an agent's |

**From JSON OUTPUT to Tracker:**
| Source | Tracker Field | Notes |
|--------|---------------|-------|
| `json.result.score` | `agents[].score` | Total score |
| `100` | `agents[].max_score` | The agent's scoring scale, from its definition; sent with `score`, omitted with it |
| `json.result.decision` | `agents[].decision` | The agent's own token, unchanged: `DISCLOSED`, `CONCEALED`, `INVALID` |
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
| `heidegger-analyst@1.0.0` | `writer` | This command's stamp; ops-mcp and ops-sdk append theirs |
| `buffer.agent_id` | `recommendations[].agent_ref` | The instance that raised each finding |
| `json.categories[].findings[].issues[]` | `recommendations[]` | Flatten nested structure |
| `json.analysis.records[]` | `analysis_records[]` | Structured analysis records (v1.4.0) |
| `json.analysis.system_metrics` | `analysis_summary.system_metrics` | Agent-type-specific metrics |
| `json.analysis.category_scores[]` | `analysis_summary.category_scores[]` | Category score breakdown |
| `json.analysis.epistemic_assessment` | `analysis_summary.epistemic_assessment` | Failure signature risk ratings |
| `json.analysis.audit_implications[]` | `analysis_summary.audit_implications[]` | Trajectory projections |

**Note:** `json` = agent's JSON OUTPUT, `buffer` = `agent-metrics buffer list --run <token> --agent-name heidegger-analyst -f tracker` — rows are selected by run token, never by time, so it returns this run's rows however late you collect. From what it returns, keep only rows whose `agent_id` matches an agentId reported by an Agent tool result from this invocation, and drop the rest — a reused or colliding token can return another run's rows, and a row you did not launch is never yours. If no row matches your agentId — even when the row count looks right — a `[run:]` or `[agent:]` tag was dropped or mistyped: recover the row with `agent-metrics extract <agentId> -f tracker --agent-name heidegger-analyst`, using the agentId from this invocation's Agent tool result. Only if that result reported no agentId, apply the no-buffer-entry rule below and state the shortfall in your summary. Never widen the query (drop `--run`, add `--since`, list the whole buffer) to find a missing row — it returns other runs' rows. Splice each buffer entry verbatim into `agents[]` — every field carries through as-is and unfiltered, including `duration_ms`, `agent_id` and `definition_version`. Never copy the command's `definition_version` onto an agent. If agent-metrics omitted the agent's `definition_version`, omit it — never type one or read it from the agent file. If the agent has no buffer entry, keep its score and decision with no tokens, `agent_id` or `definition_version`; never invent an `agent_id`.
**Note:** Each `-f tracker` row carries `artifacts` when its prompt had a `[target:]` tag: splice it as-is, never edit, add to or construct one (an executor's `--role modified` objects are the one addition). An artifact with `hash: null` and a `hashError` is saved as it is. Send no run-level `artifacts`.
**Note:** Each recommendation's `description` states the cause, the evidence (`file:line` or the quoted text) and the consequence, taken from the agent's report section for that finding, not from its one-line JSON summary. If the agent gave only the summary, use it and invent nothing.
**Note:** Send each scored agent's `max_score` with its `score`: its scoring scale, never a score cap. Read it from the `N` of its `📊 Score: [X]/N` line, else from `result.max_score` in its JSON output; where its report shows neither, it is `100`, the only scale an ADL agent can declare. An agent that reports no score sends neither. Left out, the tracker stores 100 and records the scale as defaulted.
**Note:** `analysis_records` and `analysis_summary` are optional (v1.4.0). Omit if agent output has no `analysis` section.

---

## Source

**Schema:** https://uluops.ai/schemas/cdl/v2.0.0/command.json
**Definition:** https://api.uluops.ai/api/v1/registry/definitions/command/heidegger-analyst@1.0.0
**Runtime:** https://api.uluops.ai/api/v1/registry/definitions/command/heidegger-analyst@1.0.0/render
**Agent:** https://api.uluops.ai/api/v1/registry/definitions/agent/heidegger-analyst (declared: latest)


---
*Generated from CDL v2.0.0 | Command: heidegger-analyst v1.0.0*
