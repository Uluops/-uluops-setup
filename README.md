**[UluOps](https://uluops.ai)** · The operations layer for agentic work

UluOps turns agent runs into tracked findings — scored, fingerprinted, and carried forward until they're resolved.

---

# @uluops/setup

Configures [UluOps](https://uluops.ai) in your agent harnesses — Claude Code, Codex, Gemini CLI and OpenCode. One command sets up the MCP servers, agents, and slash commands (for Codex, a skill) in each.

```bash
npx @uluops/setup
```

> Requires **Node.js >= 22.12** ([full requirements](#requirements)).

> **⚠️ Windows Users:** Native Windows is not yet supported. Please use **WSL2 (Ubuntu)** and run the setup inside your WSL environment.

**Contents:** [Supported harnesses](#supported-harnesses) · [Choosing harnesses](#choosing-harnesses) · [What it does](#what-it-does) · [Usage](#usage) · [Options](#options) · [Advanced commands](#advanced-commands) · [Examples](#examples) · [How updates work](#how-updates-work) · [Environment variables](#environment-variables) · [Exit codes](#exit-codes) · [Troubleshooting](#troubleshooting) · [Uninstall](#uninstall) · [Data & privacy](#data--privacy) · [Requirements](#requirements)

## Supported harnesses

**To upgrade, run `npx @uluops/setup@latest`, then restart the affected harness** (or its MCP connections). Without `@latest`, npx runs a globally installed setup at whatever version that is. A re-run refreshes the MCP entries and the hook files. Setup 0.27.0 bundles agent-metrics **0.15.1** and pins tracker MCP **0.38.0** and registry MCP **0.21.0** in the configs it writes; what changed inside each server is in its own CHANGELOG.

Optional global CLI installs resolve npm's current release when the CLI is absent. Setup preserves an existing global CLI rather than upgrading it; update existing `@uluops/cli` or `@uluops/agent-metrics` global installs with npm.

| Harness | Alias | Config | What setup installs |
|---------|-------|--------|---------------------|
| Claude Code | `claude` | `~/.claude.json` | MCP servers, agents, slash commands, metrics hook |
| OpenCode | `oc` | `~/.config/opencode/opencode.json` | MCP servers, agents |
| Gemini CLI | `gemini` | `~/.gemini/settings.json` | MCP servers, agents, slash commands, metrics hook |
| Codex | — | `~/.codex/config.toml` | MCP servers, agents, the `uluops-operator` skill (in place of slash commands) |

All four are stable targets; they differ in what each harness can load. How to pick which ones: [Choosing harnesses](#choosing-harnesses).

> **⚠️ Gemini CLI: setup turns off its confirmation prompt for every UluOps tool.** It writes `trust: true` on both UluOps server entries in `~/.gemini/settings.json`, so Gemini CLI runs every tool on those servers without asking — write-side tools included. That covers the tracker's 12 destructive tools (`delete_run`, `soft_delete_project`, `merge_issues`, …), which stay enabled unless `ULUOPS_ALLOW_DESTRUCTIVE=false` is set in the tracker server's `env` (setup does not set it). To be asked before tool calls, set `"trust": false` on either entry; a re-run keeps it (a removed `trust` is written back).

> **Codex is the opposite:** the TOML writer seeds `approval_mode = "approve"` only for the read-side MCP tools exported by `@uluops/ops-mcp` and `@uluops/registry-mcp`, so interactive sessions don't prompt on every `list_*`/`get_*`/`query_*` call. Write-side tools (`save_run`, `bulk_update_status`, `publish_definition`, etc.) are intentionally NOT pre-approved — Codex still asks before any state-changing operation. A re-install over a hand-tuned config (any `[mcp_servers.<server>.tools.*]` block present) keeps those tool blocks and skips the seed step; in the server's main and `env` tables it updates the command, the pinned version and the API key (unless the two servers hold different keys) and keeps the rest.

## Choosing harnesses

```bash
npx @uluops/setup                                  # every detected stable harness (see below)
npx @uluops/setup --harness opencode               # one harness, by name or alias (claude, oc, gemini)
npx @uluops/setup --harness claude-code,gemini-cli # a subset
npx @uluops/setup --all-detected                   # every detected stable harness (same as --harness all)
```

`--harness` takes a name, a comma-separated list, or `all`; it cannot be combined with `--all-detected` unless it is `all`. Passing `--harness <name>` always wins — detection is skipped, and the harness's config folder is created if it does not exist yet. Detection only returns harnesses marked stable.

With neither flag, setup probes your home directory for known harness install markers:

- **None detected** — falls back to `claude-code`, so `npx @uluops/setup` always does something useful on a fresh machine.
- **One detected** — that harness. A dimmed `Detected <Name>` line confirms the choice (suppressed when it is `claude-code`).
- **Several detected, on a terminal** — a multi-select, every option checked, so "install everywhere" is one Enter:

  ```text
  ? Multiple harnesses detected. Which would you like to install into?
  ❯ ◉ Claude Code
    ◉ OpenCode
    ◉ Gemini CLI
  ```
- **Several detected, non-interactive** ([`--yes` or stdin not a terminal](#interactive-and-non-interactive-runs)) — every detected stable harness, with a dimmed notice listing them. Name the ones you want with `--harness`.

### One run, several harnesses

Once-per-run steps (API key, signup, CLI install) run a single time across the batch. Each harness gets its own block in the summary:

```text
  Setup complete: 3 installed of 3 harnesses

  ✓ [Claude Code] installed (48 agents · 56 commands · metrics)
  ✓ [OpenCode] installed (48 agents)
  ✓ [Gemini CLI] installed (48 agents · 56 commands · metrics)

  Restart each of Claude Code, OpenCode, Gemini CLI to load agents.
```

**Failure isolation:** one harness failing does not abort the others. The failing harness lands as `✗ [<Name>] failed — <reason>` in the summary with a `Re-run: npx @uluops/setup --harness <name>` hint (plus `--scope local` / `--local-defs` when that harness was installed with them, so the re-run lands in the same place); siblings install cleanly. The process exits 1 when any harness failed operationally, 0 when every harness either succeeded or was declined at the conflict prompt (user choice is not failure).

**Partial state:** if a per-harness step throws after MCP succeeded (e.g., a `mkdir` permission error during the agents step), the manifest records what landed plus `partial: "<step>"` naming the failed step. `--verify` surfaces this with a `partial install — failed at "<step>"` warning so you know a re-run is needed.

## What it does

| Artifact | Count | Destination (Claude Code) |
|----------|-------|---------------------------|
| MCP servers | 2 | `~/.claude.json` |
| Agent definitions | 48 | `~/.claude/agents/` |
| Agent commands | 47 | `~/.claude/commands/agents/` |
| Workflow commands | 3 | `~/.claude/commands/workflows/` |
| Pipeline commands | 6 | `~/.claude/commands/pipelines/` |
| Agent metrics hook | 1 | `~/.claude/tools/agent-metrics/` |

> Paths shown are for Claude Code (default). Gemini CLI installs agents as `.md` and commands as `.toml` to `~/.gemini/`. OpenCode installs agents to `~/.config/opencode/agents/`. Codex installs agents as `.toml` to `~/.codex/agents/` and ships a single `uluops-operator` skill under `~/.codex/skills/` instead of slash commands. Agent definitions and commands are rendered for each harness from a single source when the package is built, and copied as-is at install time.

The six pipelines run several agents and gate on the results: `pre-implementation` (a design, before you build), `post-implementation` (after each phase), `ship` (before you merge), `consumer-validate` (a package other people install), `prompt-audit` (agent prompts) and `aristotle`. The three workflow commands are labelled LEGACY: they still work and are frozen, and each names the `/pipelines:` command that replaced it.

`dignaga-dharmakirti-analyst` has no command of its own; `/pipelines:pre-implementation` runs it. `executor` is the one agent that edits files. The rest are told to report and not edit, but they can run shell commands, under your harness's permission rules.

The installer runs these steps in sequence:

1. **Authenticate** — Asks whether you're creating a new account. New users sign up with email + password (this needs a terminal); returning users paste an API key. The question is skipped when a key is already supplied (`--api-key`, `ULUOPS_API_KEY`), with `--signup`, when credentials are already saved, and in [non-interactive runs](#interactive-and-non-interactive-runs).
2. **UluOps username** *(optional)* — Offers to set your UluOps username (the slug of your personal org), the one-time prerequisite for creating or publishing definitions. Never forced: consumers who only run definitions don't need one, and non-interactive runs skip it silently unless `--username <name>` is supplied.
3. **MCP config** — Writes tracker and registry server entries to the harness config. Setup first asks npm whether the pinned MCP versions exist: a 404 stops the install for that harness before anything is written (see [Troubleshooting](#troubleshooting)); an unreachable npm only warns.
4. **Definitions** — Copies pre-rendered agent definition files
5. **Metrics hook** — Configures a post-agent hook for automatic run capture (Claude Code and Gemini CLI); see [the metrics hook](#the-metrics-hook).
6. **`ulu` CLI** *(optional)* — Offers to install `@uluops/cli` globally. Interactive runs are prompted (default Y); non-interactive runs skip unless `--with-cli` is passed. `--no-cli` always skips. The install is best-effort: if `npm install -g` fails (permissions, nvm prefix, etc.) the rest of setup still completes and a manual install command is printed.
7. **Health check** — Verifies both API endpoints are reachable (skipped by `--skip-validation` and `--dry-run`)

> When this setup installs the CLI, the install is recorded in the manifest so `--uninstall` removes it symmetrically. If the CLI was already on your PATH before running setup, it is left alone on uninstall.

### The metrics hook

On Claude Code, setup registers the same command on `SubagentStart` and `SubagentStop` and, with agent-metrics 0.14.0 or later, on `PreToolUse` for the Agent tool (matcher `Agent|Task`). The start event records which agent definition each subagent was spawned with, so saved runs carry each agent's own `definition_version`. The `PreToolUse` event hashes the files an agent's prompt names with `[target:<kind>:<path>]` before the agent starts, so a saved run records what each agent reviewed (agent-metrics README, "Artifact capture"). It is never registered for an older agent-metrics, which would approve every Agent call on that event. A setup from before 0.14.0, or one missing the `PreToolUse` entry, is detected and upgraded on re-run. Gemini CLI gets one `AfterTool` hook. What the hook captures: [Data & privacy](#data--privacy).

Tags in an agent's prompt (`[agent:]`, `[run:]`, `[target:]`) count only on its first non-blank line (agent-metrics 0.15.0). The commands setup installs put them there.

**The hook is pinned to the files setup copied** (0.24.0). The command in your settings holds a SHA-256 of `tools/agent-metrics/` and checks it each time, before running any of the hook's code. If a file there was edited, added or removed, the hook does not run: it prints `agent-metrics hook not run: pin mismatch; run uluops-setup` and exits 1, which blocks nothing. Re-run `npx @uluops/setup` to restore the files and the pin. The command also starts node with only `HOME`, `TMPDIR`, `PATH` and `CODEX_HOME` (when set), so variables such as `NODE_OPTIONS` do not reach it. The pin does not cover the `node` binary, `git` (which the hook runs from your `PATH`) or the settings file itself. If you remove or move the node version you ran setup with, re-run setup.

## Usage

```bash
npx @uluops/setup
```

On a terminal, setup asks the questions listed under [Interactive and non-interactive runs](#interactive-and-non-interactive-runs) below — first, whether you're creating a new UluOps account — and uses defaults for everything else. [What it does](#what-it-does) lists every change it makes.

> **🛑 IMPORTANT:** You must restart your harness (e.g., restart Claude Code) after setup to load the new agents and commands.

### Interactive and non-interactive runs

A run is **non-interactive when you pass `--yes` or stdin is not a terminal** — nothing else. `--api-key` and `ULUOPS_API_KEY` only supply the key; they do not silence any prompt except the account question, which they make moot.

On a terminal, setup can ask:

- whether you're creating a new UluOps account (not when a key is supplied, `--signup` is given, or credentials are saved);
- which harnesses to install into, when several are detected;
- for an optional UluOps username;
- whether to install `@uluops/cli` and `@uluops/agent-metrics` globally (unless `--with-…` / `--no-…` decide);
- to confirm writing your shell profile, if you passed `--shell`;
- to confirm overwriting existing files that have the name of a UluOps definition and different content (first install, or after a partial one).

A non-interactive run never prompts. Every detected stable harness installs; the username and the global CLIs are skipped unless you pass `--username` / `--with-cli` / `--with-agent-metrics-cli`; `--shell` writes the profile without asking; `--signup` cannot run (it needs to ask for an email and password). With `--yes`, existing files that have the name of a UluOps definition and different content are overwritten without a backup, except agents and commands newer than the bundled ones ([how that is decided](#how-updates-work)); with no terminal and no `--yes`, setup refuses to overwrite them (exit 1) rather than guess.

### Options

```text
npx @uluops/setup [options]

  --api-key <key>      API key (skip prompt)
  --harness <value>    Target harness(es): a name, a comma-separated list, or
                       "all" (see "Choosing harnesses"). Names: claude-code,
                       opencode, gemini-cli, codex. Aliases: claude, oc, gemini.
                       Default: every detected stable harness; claude-code when
                       none is detected.
  --all-detected       Every detected stable harness. Canonical synonym for
                       --harness all; cannot be combined with --harness
                       <single-name>. With --uninstall: every harness in the
                       manifest.
  --signup             Create account from terminal (email + password). Needs
                       a terminal: not with --yes or piped stdin.
  --username <name>    Set your UluOps username (the slug of your personal org:
                       lowercase, e.g. jane-doe) without prompting. One-time
                       prerequisite for creating/publishing definitions —
                       optional if you only run them. Non-interactive runs skip
                       the username step unless this flag is passed.
  --scope <mode>       MCP config scope: "global" or "local" (project config).
                       Default: global — but a re-run without this flag keeps
                       each harness's recorded scope.
  --local-defs         Copy definitions into <project root>/uluops/<harness>/
                       instead of the harness's home directory (see below). A
                       re-run without this flag keeps a harness's recorded
                       location.
  --no-local-defs      Install definitions into the harness's home directory,
                       moving a harness recorded with --local-defs back (the
                       old project folder is left in place and reported).
  --replace-newer      Overwrite installed agents and commands even when they
                       are newer than the bundled ones, or are your own
                       files under the same name (kept by default)
  --replace-keys       Write this run's API key to both MCP entries even when
                       they hold different keys (kept by default)
  --shell              Write API key export to shell profile
  --with-cli           Install @uluops/cli globally (skip prompt)
  --no-cli             Skip @uluops/cli install (skip prompt)
  --with-agent-metrics-cli
                       Install @uluops/agent-metrics globally (skip prompt)
  --no-agent-metrics-cli
                       Skip @uluops/agent-metrics install (skip prompt)
  --no-metrics         Skip the agent-metrics hook install (no hook
                       configured, no tool files copied). The downstream
                       @uluops/agent-metrics CLI prompt is also suppressed.
  --skip-validation    Accept the API key without server verification, and skip
                       the API health check
  --list               Show available workflows, pipelines and agents without
                       installing
  --verify             Check installation health: manifest, files, MCP config, API key (no changes)
  --uninstall          Remove what setup installed — files it recorded, MCP
                       entries, the hook — for every harness in the manifest,
                       or only the --harness subset. Files setup did not install
                       are left alone, and ~/.uluops/credentials.json is kept.
                       Subset uninstalls preserve shared infrastructure
                       (@uluops/cli, @uluops/agent-metrics, shell export).
  --dry-run            Show what would happen: no files written, no account
                       created, no npm install
  -y, --yes            Skip every prompt and confirmation
  -V, --version        Print the setup version
  -h, --help           Print this option list
```

**What `--local-defs` is for.** It keeps a copy of the agent, command and skill files inside the project (`<project root>/uluops/<harness>/`, the project root being the nearest directory upward with `.git` or `package.json`, or `ULUOPS_PROJECT_ROOT`) instead of in the harness's home directory. Setup configures no harness to read that folder — it only writes the MCP config entries — so installing there does not by itself make a harness load the agents; the install summary says so. Use it to vendor or review the definitions with the project; to have a harness load them, install without the flag.

### Advanced Commands

#### Preview available agents (`--list`)
Displays all workflows, pipelines and agents included in the current version of the setup tool.

```text
  ⟨u⟩ ulu·ops v0.27.0 — available agents and workflows

  WORKFLOWS
    /workflows:post-implementation      LEGACY, frozen (canonical pipeline is /pipelines:post-implementation).
    /workflows:pre-implementation       LEGACY, frozen (canonical pipeline is /pipelines:pre-implementation).
    /workflows:prompt-audit             LEGACY, frozen (canonical pipeline is /pipelines:prompt-audit).

  PIPELINES
    /pipelines:aristotle                Sequential four-phase Aristotelian analysis.
    /pipelines:consumer-validate        Validates consumer-facing package quality in parallel.
    /pipelines:post-implementation      Iterative validation pipeline for post-implementation phases.
    /pipelines:pre-implementation       Validates a design BEFORE implementation.
    /pipelines:prompt-audit             Comprehensive prompt audit with ecosystem context.
    /pipelines:ship                     Final ship gate.

  AGENTS (run individually)                                   MODEL
    /agents:adoption-drift-detector     Models the gap bet... sonnet
    /agents:anxiety-reader              Reads from the pos... sonnet
    /agents:api-contract                Run API Contract V... sonnet
    /agents:architect                   Run Pre-Implementa... sonnet
    /agents:aristotle-analyst           Performs Aristotel... sonnet
    /agents:aristotle-explorer          Performs Aristotel... sonnet
    /agents:aristotle-forecaster        Performs Aristotel... sonnet
    /agents:aristotle-validator         Performs Aristotel... sonnet
    /agents:assumption-excavator        Surfaces implicit ... sonnet
    /agents:audit                       Deep runtime corre... sonnet
    /agents:austin-validator            Performs a felicit... sonnet
    /agents:bored-observer              Reads through host... sonnet
    /agents:circumvention-forecaster    Models an adversar... sonnet
    /agents:contradiction-detector      Surfaces internal ... sonnet
    /agents:data-science                Run Data Science A... sonnet
    /agents:data-science-analyst        Assesses whether d... sonnet
    /agents:dieter-rams-analyst         Performs a reducti... sonnet
    /agents:docs-validate               Validates comprehe... sonnet
    /agents:dx-validate                 Developer advocate... sonnet
    /agents:epicurus-analyst            Performs Epicurean... sonnet
    /agents:executor                    Run the general-pu... sonnet
    /agents:experiment-design           Run Experiment Des... sonnet
    /agents:frontend                    Validates React/Ta... sonnet
    /agents:heidegger-analyst           Performs equipment... sonnet
    /agents:hume-analyst                Performs empirical... sonnet
    /agents:husserl-analyst             Performs phenomeno... sonnet
    /agents:laozi-analyst               Performs Daoist wu... sonnet
    /agents:logic-error-detector        Detects structural... sonnet
    /agents:machiavelli-analyst         Performs Machiavel... sonnet
    /agents:mcp-validate                Validate Model Con... sonnet
    /agents:open-analyst                General-purpose an... opus
    /agents:optimize                    Run Optimizer agen... sonnet
    /agents:pattern-analyzer            Analyzes ecosystem... sonnet
    /agents:perverse-outcome-detector   Identifies failure... sonnet
    /agents:prompt-quality              Validates prompts ... sonnet
    /agents:prompt-security             Run adversarial se... sonnet
    /agents:prompt-validate             Validates AI agent... sonnet
    /agents:public-interface            Validates public-f... sonnet
    /agents:release                     Final release gate... sonnet
    /agents:security                    Run a static secur... sonnet
    /agents:sql-validate                Reviews the SQL a ... sonnet
    /agents:test-review                 Run Test Architect... sonnet
    /agents:trust-boundary-cartographer Map every point wh... sonnet
    /agents:type-safety                 Run Type Safety Va... sonnet
    /agents:validate                    Validates code qua... sonnet
    /agents:wittgenstein-analyst        Performs Wittgenst... sonnet
    /agents:workflow-synthesis          Synthesizes cross-... sonnet

    This is the starter set. Browse more agents at registry.uluops.ai

  Install with: npx @uluops/setup
```

#### Check installation health (`--verify`)
Validates your current installation against the local manifest and checks your API key. Rows marked `·` are measurements, not verdicts; `⚠` rows could not be checked.

```text
  ⟨u⟩ ulu·ops Installation Check v0.27.0

  ✓ Manifest found (v0.27.0, installed 2026-12-27)
  · [Claude Code] Config since install — config file not modified after install — restart the harness to load it
  ✓ [Claude Code] MCP config present in /home/you/.claude.json (2 servers)
  ✓ [Claude Code] 48/48 agents in /home/you/.claude/agents
  ✓ [Claude Code] 56/56 commands
  ✓ [Claude Code] Agent metrics hook configured — v0.15.1
  ✓ API key valid (user: you@example.com) — key from ~/.uluops/credentials.json
  ✓ MCP packages resolvable on npm

  All checks passed.
```

> With multiple harnesses installed, `--verify` prints one `[<Harness>]` block per manifest entry.
>
> The API key is found the way install finds it: `ULUOPS_API_KEY` first, then `~/.uluops/credentials.json`. With no key in either place the row reads `⚠ API key check skipped` and does not fail the run. A key the server rejects fails it with the same remedy install gives.
>
> The `Config since install` row compares the harness config file's modification time with the install time. A config changed since install may mean the harness has started and rewritten it — or that something else touched it; an unchanged one says only that the file is as setup left it (a project-local `.mcp.json` is never rewritten). It never fails the run; restart the harness if you haven't since installing.
>
> The metrics hook row fails when the hook would refuse to run or cannot run: its files no longer match their pin or what setup recorded (they were changed outside setup), or the node it was installed with is gone. It passes with `not pinned` for a hook installed before 0.24.0 until you re-run setup, and with a note such as `vX — this setup bundles vY; re-run setup to update` when a newer hook is available. The npm row fails if npm answers 404 for a pinned MCP version; if npm cannot be reached it shows `⚠ … check skipped` instead. The `Manifest found` row shows the first-install and last-run dates (`installed <date>` when they are the same day; a manifest written by an older setup shows only `last run <date>`). When any check fails, `--verify` ends with the command that repairs each harness where it is installed, for example `npx @uluops/setup --harness claude-code --scope local --local-defs`.

### Examples

```bash
# Default — on a terminal, asks "creating a new account?" then either signs
# you up or prompts for an existing API key
npx @uluops/setup

# Skip the account question and go straight to signup
npx @uluops/setup --signup

# Set your UluOps username during setup (required to publish definitions)
npx @uluops/setup --username jane-doe

# CI: non-interactive (-y), every detected harness
npx @uluops/setup --api-key "$ULUOPS_API_KEY" -y

# CI: one harness, no global CLI installs
npx @uluops/setup --api-key "$ULUOPS_API_KEY" -y --harness claude-code --no-cli --no-agent-metrics-cli

# Local (project) MCP config; a later bare re-run keeps it local
npx @uluops/setup --scope local

# Keep the definitions inside the project (<project root>/uluops/<harness>/)
npx @uluops/setup --harness claude-code,gemini-cli --local-defs

# Skip the agent-metrics hook (no run capture, no hook tool files)
npx @uluops/setup --no-metrics

# Preview without changes while offline (creates nothing, even with --signup)
npx @uluops/setup --dry-run --api-key ulr_abc123 --skip-validation

# Persist API key in shell profile (~/.zshrc, ~/.bashrc, etc.)
npx @uluops/setup --shell

# Install the ulu and agent-metrics CLIs globally alongside harness setup
npx @uluops/setup --with-cli --with-agent-metrics-cli
```

## How updates work

Re-running `npx @uluops/setup` is designed to be safe to repeat:

- **A re-run without `--scope` / `--local-defs` / `--no-local-defs` keeps each harness where it was installed** (the scope the manifest recorded for it); a harness not yet in the manifest gets the defaults (global). An explicit `--scope` moves the MCP config — setup then warns that the entries in the old file were left in place.
- In the two UluOps MCP server entries, setup updates the command, the pinned version and the API key. Settings you added, such as `ULUOPS_ALLOW_DESTRUCTIVE=false` in `env`, are kept
- **If the two entries hold different API keys, both keys are kept** and setup names the entries that do not use this run's key. That is how you give the registry a separate publishing account. When you renew one of the two keys, edit that entry yourself; `--replace-keys` writes this run's key to both. Two equal keys, or a single entry, are updated to this run's key
- Unchanged files are skipped (content hash comparison)
- Files older than the bundled version are updated
- **An installed agent or command newer than the bundled one is kept and named**; `--replace-newer` overwrites it. Setup bundles a snapshot of the definitions, so yours can be ahead. The version compared is the one in the `*Generated from … | Agent: name v1.2.3*` line at the end of the file (not `version:` at the top), then the definition language version on the same line
- **An edit you make to an installed definition is not kept.** A file with the bundled version but different content is replaced and named in the output, without a backup. Raising the version in the `*Generated from …*` line protects an edit only until setup bundles that version or a later one. To keep a changed command, save it under a filename setup does not ship; for an agent, change its `name:` too. Codex skill files are replaced whenever they differ
- **Your own file under a bundled name is kept and named**: one without that line, or with another definition's. `--replace-newer` overwrites it. Two exceptions are replaced: an empty file, and a file recorded by a setup older than 0.26.0, which did not note what it had written (that one is named)
- Definitions no longer shipped are cleaned up, edited or not
- Custom agents and non-UluOps MCP servers are left alone, with two known
  edges: a hook whose command *contains* the UluOps ownership marker (e.g. a
  hand-forked copy of our agent-metrics hook) is treated as ours and replaced
  on re-run, and a re-run that puts definitions somewhere else — running a
  local install from another project, or from where the project root now
  resolves differently — starts a fresh tree. The previous tree stays on disk
  untracked, and setup warns naming it.
- **Local definitions are per harness** (`<project root>/uluops/<harness>/agents`, `commands/`, `skills/`). A harness still recorded in the retired shared `uluops/` tree is moved out of it by a re-run, and its files there are deleted once no installed harness still records that tree; until then setup leaves it and names the harnesses still using it (with the command that moves them).
- **The project is the nearest directory upward with `.git` or `package.json`** (or `ULUOPS_PROJECT_ROOT`). If a re-run resolves a different root than the one recorded, setup warns that the old location is no longer tracked.

Setup manages five surfaces: agent files, command files, skill files (Codex), MCP config entries, and the metrics hook. A manifest at `~/.uluops/manifest.json` tracks what was installed so `--uninstall` can reverse it. The manifest supports multiple harnesses — each gets its own installation state. `--uninstall` leaves `~/.uluops/credentials.json` in place, because `@uluops/cli` and the SDKs read the same file.

## Environment variables

| Variable | Effect |
|----------|--------|
| `ULUOPS_API_KEY` | Supplies the API key (the same as `--api-key`; the flag wins). Read by install and by `--verify`. It does not make a run non-interactive. |
| `ULUOPS_PROJECT_ROOT` | Absolute path to use as the project root for `--scope local` and `--local-defs`, instead of walking up from the current directory. |
| `ULUOPS_HEALTH_TIMEOUT` | Milliseconds to wait for the API health check and `--verify`'s API calls (default 10000). |
| `ULUOPS_HOOK_TYPE` | Claude Code only. Registers the metrics hook on this event instead of `SubagentStop`. With a custom event setup registers only that one: the `SubagentStart` and `PreToolUse` companions are installed with the default event only. Setup warns if the name is not a known Claude Code hook type. Gemini CLI ignores it. |
| `CLAUDE_HOME` | Absolute path to use instead of `~/.claude` for Claude Code's agents, commands, settings and tool files. |
| `CLAUDE_JSON_PATH` | Absolute path to use instead of `~/.claude.json` for Claude Code's MCP config. |
| `XDG_CONFIG_HOME` | Where OpenCode's config lives (`$XDG_CONFIG_HOME/opencode/`); must be absolute. Default `~/.config`. |
| `SHELL` | Picks the profile `--shell` writes (zsh, bash or fish). |

## Exit codes

| Code | When |
|------|------|
| `0` | Success: every harness installed or declined the conflict prompt; `--list`; `--verify` with no failed check; `--uninstall` completed (an individual removal that could not be done is a warning, not a failure). |
| `1` | A harness failed operationally (config unreadable or unwritable, a step threw, **a pinned MCP version npm answers 404 for**); an invalid or conflicting flag (`--scope`, `--harness` with `--all-detected`, an unknown harness name, `--signup` without a terminal); the API key was rejected; another setup holds the install lock; `--verify` with any failed check; `--uninstall` with an unknown or conflicting `--harness` filter. |

An unreachable npm does not fail an install or `--verify`; it prints a warning (install) or a skipped row (`--verify`).

## Troubleshooting

- **Agents not appearing:** Ensure you have restarted your harness (Claude Code, etc.) after running setup. For Claude Code, simply exit and restart the CLI.
- **MCP errors:** If the harness fails to start the MCP servers, ensure `npx` is available in your PATH. You can check your config at `~/.claude.json` or `~/.config/opencode/opencode.json`.
- **`<package>@<version> is not published on npm (HTTP 404)`:** This setup version pins an MCP server release that npm does not have, so setup stopped before writing that harness's config (the API key had already been saved to `~/.uluops/credentials.json`; nothing else was written). Run `npx @uluops/setup@latest`, or [report it](https://github.com/Uluops/-uluops-setup/issues). If npm merely can't be reached, setup warns and continues.
- **Another setup is running / lock held:** Setup keeps `~/.uluops/install.lock` while it runs. The message says which case you are in: a live holder (wait; a crashed one is reclaimed automatically once its process is gone or after 30 minutes) or one that could not be verified (never reclaimed automatically — remove the directory it names if no setup is running).
- **API key rejected:** Verify your key at [app.uluops.ai](https://app.uluops.ai). Behind a corporate proxy, note that setup's own API calls do **not** honor `HTTPS_PROXY` (Node's fetch ignores proxy env vars) — use `--skip-validation` to complete setup offline and verify the key later from a network that can reach `api.uluops.ai`.
- **`@uluops/cli` install warning:** If setup warns it could not install the CLI globally (EACCES, nvm prefix mismatch, network), the rest of setup still completes. Run `npm install -g @uluops/cli` yourself when convenient — once it's on your PATH, every subsequent `npx @uluops/setup` will see it and skip the install step.
- **Windows issues:** Remember that native Windows is not supported; you must run the installer and your harness within **WSL2**.

## Uninstall

```bash
# Uninstall everything (every harness in the manifest + globals + shell export)
npx @uluops/setup --uninstall

# Uninstall from a specific harness only — other harnesses + globals preserved
npx @uluops/setup --uninstall --harness opencode

# Uninstall from a comma-separated subset
npx @uluops/setup --uninstall --harness opencode,gemini-cli

# Same as no filter — uninstall everything
npx @uluops/setup --uninstall --all-detected
```

**A definition you changed after setup installed it, or replaced with a newer one, is left in place and named.** (For an install last run with setup 0.25.0 or earlier, only newer ones can be recognized; re-run setup first to protect edits made after that.)

Removes only UluOps-managed files: agents, commands, skills, MCP config entries, the metrics hook, shell profile export (if `--shell` was used), and the global `@uluops/cli` package (only if this setup installed it — a CLI you installed yourself is left alone). Your custom agents and other MCP servers are preserved. `--harness` accepts the same names and aliases as install (`claude` works for `claude-code`).

**Subset uninstall** (`--uninstall --harness <name>`) removes only the named harness(es) from the manifest and disk. Shared infrastructure (the global `@uluops/cli`, `@uluops/agent-metrics`, and the shell-profile export) is left in place because remaining harnesses still need it. The manifest is updated rather than deleted. A subset uninstall that names a harness not in the manifest fails fast with an error listing what IS in the manifest — no silent no-op.

## Data & privacy

The metrics hook (step 5) captures **agent execution metadata, not prompts or
output** — token and tool-call counts, start and end times, model and agent names,
session, prompt and agent ids, the session's name, the working directory, project
path and git branch, the harness version, the version, path and content hash of
the agent definition file that ran (agent-metrics 0.12.0+), and, on Claude Code
with agent-metrics 0.14.0+, the **paths and content hashes of the files an
agent's prompt names with `[target:<kind>:<path>]`** (the `PreToolUse` event)
— into a **local buffer** on your machine. The hook itself sends nothing anywhere: data reaches the UluOps
tracker only when a run is explicitly saved (by you, or by tooling you run).
Artifact content being validated is never stored — only validation results.

Validation run and issue data saved to the tracker is **retained
indefinitely by design** (the immutable forensics model); account and data
deletion is available on request. Full details:
[uluops.ai/privacy](https://uluops.ai/privacy).

Opt-outs: `--no-metrics` skips the hook install entirely; `--uninstall`
removes it later. If you're installing on a work machine or a shared project,
check your employer's or organization's telemetry policy before enabling the hook.

## Requirements

- **Node.js:** >= 22.12.0 (setup refuses to run on anything older; Node 20 reached end of life on 2026-04-30)
- **Platform:** Linux, macOS, or WSL2 (native Windows not supported)
- **Harness:** Claude Code, OpenCode, Gemini CLI, or Codex
- **Auth:** UluOps API key ([get one here](https://app.uluops.ai/settings/api-keys))

---
**Global install:** If you prefer, install once with `npm i -g @uluops/setup` then run `uluops-setup`.
