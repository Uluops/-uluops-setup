# Changelog

All notable changes to `@uluops/setup` will be documented in this file.

## [Unreleased]

## [0.27.0] - 2026-12-27

**A re-run no longer overwrites a second API key or your own files.** Both happened on an install of 0.26.0.

### Added

- **`--replace-keys`** writes this run's API key to both MCP entries even when they hold different keys.

### Changed

- **`--replace-newer` also overwrites your own files under a bundled name**, which are now kept without it (below).
- **`open-analyst` 0.1.3 runs on Opus.** 0.1.2 declared no model and was rendered as Sonnet, while its command said Opus.

### Fixed

- **Different API keys in the two MCP entries are kept** (tracker 0170a241). Setup wrote its one key to both, so a registry entry with a publishing account's key silently got the tracker's, and publishing was refused later. The run now names the entries that keep another key. Two equal keys, or a lone entry, are still updated, and the run says when it replaced a different key. **If you use two keys and renew one, edit that entry yourself:** setup cannot tell which one the new key replaces.
- **Your own agent or command under a bundled name is kept and named** (tracker 166b45d8): a file without the `*Generated from …*` line, or with another definition's. It was replaced without a word. It no longer triggers the overwrite prompt on a first install either. Still replaced: an empty file; a file setup itself wrote; and a file recorded by a setup older than 0.26.0, which kept no record of the content (named in the output).
- **Two setup runs started at the same moment can no longer both hold the install lock** because the second read the first's lock file while it was still being written. An empty or half-written lock file is now read again after 250 ms before it is treated as left over from a crash, as a missing one already was.

## [0.26.0] - 2026-12-26

**Re-run setup to get the hook fixes; an installed hook keeps running its old agent-metrics until then.**

### Added

- **`--replace-newer`** overwrites installed agents and commands that are newer than the bundled ones, naming each with both versions. Without it they are kept.
- **25 more agents and 28 more commands (48 and 56 in all).** They add files to every harness you re-run setup for, and each installed agent's description takes room in the harness's context: about 10,700 more characters in total.
  - **Pipelines:** `/pipelines:pre-implementation`, `/pipelines:post-implementation`, `/pipelines:consumer-validate` and `/pipelines:prompt-audit`, with every agent they launch.
  - **For code:** `executor` (applies fixes; the only bundled agent that edits files), `logic-error-detector`, `sql-validator`, `dx-validator`, `trust-boundary-cartographer`, `circumvention-forecaster`.
  - **For specs and documents:** `contradiction-detector`, `austin-validator`, `wittgenstein-analyst`, `bored-observer`, `perverse-outcome-detector`, `adoption-drift-detector`, `dieter-rams-analyst`, `epicurus-analyst`, `laozi-analyst`, `heidegger-analyst`, `husserl-analyst`, `machiavelli-analyst`, `hume-analyst`, `dignaga-dharmakirti-analyst`.
  - **For statistics:** `data-science`, `data-science-analyst`, `experiment-design`.
  - **`open-analyst`** has no method, score or verdict. It reads what you give it and reports what it finds.
  - `prompt-security-analyst`, with `/agents:prompt-security`.

### Changed

- **A re-run no longer replaces a newer installed definition** (tracker 18a83a06). Setup bundles a snapshot of the agents and commands and used to write it over whatever was installed, so upgrading the metrics hook could put two-month-old agents over current ones without a word. It now compares versions, keeps the newer file and names it with both versions. Applies to every harness, `--yes` and `--dry-run` included.
  - **What is compared:** the version in the line at the end of the file (`*Generated from CDL v2.0.0 | Command: validate v1.0.3*`), then the definition language version on that line. Not the frontmatter: commands, Gemini CLI agents and Codex agents have no version there.
  - **Same version, different content:** still replaced, now named in the output. Nothing in the file says which side is newer, and corrected renders do ship without a version bump (16 files in this release). An older definition language version counts as the same version here, so an edited file is always named. An edit in place is not kept: save it under a name setup does not ship (README, "How updates work").
  - A file without that line, and Codex skill files, are replaced whenever they differ, as before.
  - A kept file that setup never installed is not added to the manifest.
- **`--uninstall` leaves and names a definition that changed since setup installed it**, edited or replaced by a newer one; it used to delete it. The manifest now records a hash of what setup wrote (`fileHashes`, optional). For an entry written by an older setup only a newer version can be recognized, so re-run setup before relying on this for edits.
- **A re-run keeps settings you added to the two UluOps MCP entries**, on all four harnesses. It used to rewrite them whole and silently drop, for example, `ULUOPS_ALLOW_DESTRUCTIVE=false`, which turned the destructive tracker tools back on. **If you set that, check that it is still there.** Setup still updates the command, the pinned version and the API key, and replaces a remote (`url`) entry whole. On Gemini CLI, `"trust": false` now survives; removing `trust` does not.
- **The bundled agents and commands are current again:** rendered from uluops-agent-workflows `ed8269eb` with udl 0.65.0. They dated from 2026-10-30 (`41658a03`).
  - The three `/workflows:` commands are now labelled LEGACY and frozen, and each names the `/pipelines:` command that replaced it.
- **Bundled agent-metrics 0.15.0 -> 0.15.1** (the hook setup copies and pins). Its CHANGELOG has the full list. A global `agent-metrics` CLI is not upgraded by setup: run `npm install -g @uluops/agent-metrics@0.15.1`.
- **`--list` shows the pipelines setup installs**, and each LEGACY workflow's successor in full. It names a command by its file, which is what you type: `/pipelines:aristotle`, not `aristotle-pipeline`.
- **The conflict check counts only files that would change.** A first install no longer asks about, or refuses over, files that are identical to the bundled ones or newer than them.
- **"Run again to update" now prints `npx @uluops/setup@latest`.** Without `@latest`, npx runs a globally installed setup at its old version.
- The metrics hook notice and the README name everything the hook stores. Session ids, working directory and git branch were missing.

### Fixed

- **Two LEGACY workflows launched agents setup did not install.** `/workflows:pre-implementation` named five (`machiavelli-analyst`, `dieter-rams-analyst`, `adoption-drift-detector`, `circumvention-forecaster`, `trust-boundary-cartographer`) and `/workflows:prompt-audit` one (`prompt-security-analyst`). All six are now bundled, and a test fails if a bundled command uses an agent or command that is not.
- **`--harness codex`, `gemini-cli` or `opencode` failed with a raw `ENOENT` when that harness had never been started.** Setup now creates the config folder. A dry run had reported success.
- **Dry runs claimed changes they had not made:** `--shell` said the key was added and stored, and `--uninstall` said UluOps had been removed.
- `--uninstall` says that the API key stays in `~/.uluops/credentials.json`.
- The summary counts a kept file that setup never installed, so it agrees with the step above it.
- `package.json` has a `bugs` address; some messages ask you to report a problem.

In the bundled agent-metrics:

- **Some agents were recorded with a start time hours too early**, so `duration_ms` was far too long and `prompt_id` was empty. Runs already recorded are not corrected.
- **Under Claude Code Remote Control, the hash of every `[target:]` file was lost.**

## [0.25.0] - 2026-12-26

**Re-run setup to get the hook fix; an installed hook keeps running its old agent-metrics until then.**

### Changed

- **Bundled agent-metrics 0.14.0 -> 0.15.0** (the hook setup copies and pins). Its CHANGELOG has the full list. What reaches you through the hook:
  - **`[agent:]`, `[run:]` and `[target:]` count only on the first non-blank line of an agent's prompt.** A tag on a later line is ignored without an error, so move any you write by hand. The commands setup installs already begin the prompt with their tags.
  - A global `agent-metrics` CLI is not upgraded by setup. Run `npm install -g @uluops/agent-metrics@0.15.0`; it changes some exit codes and output labels.

### Fixed

- **The metrics hook could approve an Agent call without your permission prompt** (agent-metrics 0.14.0). It printed an approve decision when the call's prompt was over 1 MiB or reached the hook late. 0.15.0 prints a decision only for a subagent stop.

## [0.24.0] - 2026-12-23

**Re-run setup to get the pinned hook; an installed hook keeps its old entry until then.**

### Changed

- **The metrics hook is pinned to the files setup copied** (`src/lib/hook-pin.ts`; Claude Code and Gemini CLI). The registered command was `"<node>" "<tool dir>/dist/hook.js"`: it ran whatever was in the tool dir on every subagent spawn and stop, with the harness's whole environment. It now hashes every file in the tool dir first and runs the hook only on a match.
  - **On a mismatch** none of the hook's code runs. It prints `agent-metrics hook not run: pin mismatch; run uluops-setup` to stderr and exits 1, which blocks nothing in either harness. No metrics are recorded until setup is re-run. If you patch files in `tools/agent-metrics/` by hand, that patch now stops the hook.
  - **Environment:** `env -i` with `HOME`, `TMPDIR`, `PATH` (the hook runs `git` by name) and `CODEX_HOME` when set. `NODE_OPTIONS`, `NODE_PATH` and everything else are dropped.
  - **Upgrade:** a re-run replaces the old entry on each event and leaves other hooks alone. `--uninstall` removes both kinds.
  - Finder's `.DS_Store` is ignored, so opening the folder does not stop the hook.
  - Setup pins only files the same run copied. If it cannot find its bundled agent-metrics, it leaves the existing entry as it is and warns.
  - Not covered: the node binary, `git`, and the settings file.
- **`--verify`'s metrics hook row now fails when the hook would not run**: a pin that no longer matches, or a node binary that is gone. A missing `package.json` in the tool dir used to pass as `version unknown`. An entry from before 0.24.0 passes with `not pinned … re-run setup to pin it`.
- **An install path containing `$`, a backtick, a backslash or a newline is refused** for the metrics hook, as a double quote already was: the shell would expand it inside the command.
- **Pins moved to the current published servers** (bump rule, `src/lib/mcp-packages.ts`):

  | Pin | 0.23.0 | 0.24.0 | What a re-run picks up |
  |---|---|---|---|
  | `@uluops/ops-mcp` (tracker MCP) | 0.37.0 | **0.38.0** | Requests refused before sending say so (`applied: false`) and name the field; an id of `.` or `..` is refused; delegated tokens are redacted from tool errors; ops-sdk 8.0.0 |
  | `@uluops/registry-mcp` | 0.19.0 | **0.21.0** | **`search_definitions` returns compact rows by default**: pass `format: "full"` for `id`, counts or timestamps. The same refusal reporting as above; registry-sdk 0.66.0 |

  The Codex read-tool seeds were re-checked against the new pins and are unchanged: `TRACKER_READ_TOOLS` (33) and `REGISTRY_READ_TOOLS` (32) equal the `sideEffects: 'read'` set in each server's published `dist/config/tool-registry.js` (55 and 44 tools).

### Fixed

- **Gemini CLI's metrics hook had a 30 ms timeout.** Setup wrote `timeout: 30` for both harnesses. Claude Code reads seconds; Gemini CLI reads milliseconds, less than node takes to start, so the hook could be killed before it recorded anything. It is now `30000`. Re-run setup to correct an existing entry.

## [0.23.0] - 2026-12-01

### Added

- **`--no-local-defs`**: installs definitions into the harness's home directory, moving a harness recorded with `--local-defs` back. With a re-run now keeping each harness's recorded location, this is the explicit way off a local install (before it, the only way was to uninstall and install again). The old project folder is left in place and reported, as for any location change. Alex 2026-12-01.

- **`Manifest.updatedAt`** (optional; no migration — older setups ignore it): the time of the last run. `installedAt` now stays the FIRST install, where every run used to rewrite it. `--verify` prints both (`first installed 2026-11-02, last run 2026-12-01`). **For a manifest written before 0.23.0, `installedAt` is the date of its last run before the upgrade**, not of the first install, and `--verify` says `last run <date>` for it until the next run adds `updatedAt`. The per-harness `installedAt` is unchanged (still the last time that harness's entry was written): `--verify`'s config-since-install row compares the config file's mtime against it.
- **`--verify` rows can be informational** (`VerifyCheck.info`, rendered `·`): a measurement, not a verdict. `VerifyResult.ok` is now derived from the rows (`every(c => c.passed)`), so a ✗ row can no longer sit above "All checks passed."
- README: an **Environment variables** table (`ULUOPS_API_KEY`, `ULUOPS_PROJECT_ROOT`, `ULUOPS_HEALTH_TIMEOUT`, `ULUOPS_HOOK_TYPE`, `CLAUDE_HOME`, `CLAUDE_JSON_PATH`, `XDG_CONFIG_HOME`, `SHELL`; `ULUOPS_KEY_PREFIX` is a development override and is marked internal in the source), an **Exit codes** table, a description of what `--local-defs` is for, and `-V` / `-h` in the options block.

### Changed

- **Pins moved to the current published servers** (bump rule, `src/lib/mcp-packages.ts`):

  | Pin | 0.22.0 | 0.23.0 | What a re-run picks up |
  |---|---|---|---|
  | `@uluops/ops-mcp` (tracker MCP) | 0.35.0 | **0.37.0** | `save_run` no longer defaults `timestamp`, so a retry of identical input deduplicates; `merged` is no longer settable through the status tools (the server always refused it); a warning when run-level artifacts reach no `review` agent; run artifacts and the writer stamp (0.36.0); ops-sdk 7.4.2 |
  | `@uluops/registry-mcp` | 0.18.2 | **0.19.0** | `retranslate_definition` loses `force` (it did nothing); `fork_definition` takes `display_name`; `update_definition` and `update_and_publish` create the requested version and refuse a published one by name; every tool input field is described; registry-sdk 0.64.5, sdk-core 0.23.0 |

  Both servers also move `cross-spawn` to 7.1.2 (GHSA-ghv9-86vm-4v8m) and raise their `hono` overrides to patched versions. Each server's CHANGELOG has the full list, including the behaviour changes above. Re-run setup to refresh existing configs, then restart the affected MCP connections. The Codex read-tool seeds were re-checked against the new pins and are unchanged: `TRACKER_READ_TOOLS` (33) and `REGISTRY_READ_TOOLS` (32) equal the `sideEffects: 'read'` set in each pinned server's published `dist/config/tool-registry.js` (55 and 44 tools).
- **"Non-interactive" has one definition: `--yes` was passed OR stdin is not a TTY** (`src/lib/interactive.ts`). `--api-key` and `ULUOPS_API_KEY` only supply the key. Four sites each decided for themselves before — harness selection counted the flag and the env var, the CLI install prompts counted the flag but not the env var, the username prompt and the shell-write confirm counted neither — so one command line prompted at some steps and not at others. **What changes for you:** with a key on a terminal, setup now asks which harnesses (when several are detected) and whether to install the CLIs; with `--yes`, or with piped stdin and no `--yes`, nothing prompts. Three consequences you may trip over: `--shell` without a terminal now writes the profile without the y/N (the flag is the consent; the question used to be asked on a stdin that cannot answer); `--signup` with `--yes` or no terminal now fails with a message instead of prompting for an email and password; and with no terminal and no `--yes`, setup now refuses (exit 1) to overwrite existing files that match UluOps definitions, where it used to fail on inquirer's raw cancellation. `--yes` still overwrites them.
- **Non-interactive runs install into every detected stable harness**, not the first detected one — what the README said and what `--all-detected` does. A script that relied on "first detected only" must name the harness with `--harness`. `--help` and the README say so (`default: every detected stable harness; claude-code when none is detected`).
- **A re-run without `--scope` / `--local-defs` keeps each harness's recorded scope** (`src/lib/scope.ts`). Flags override only when passed; a harness with no manifest entry gets the old defaults. Before, a bare `npx @uluops/setup` over a local install wrote a second, global one and left the local tree untracked, and every "re-run setup" hint in the output (and the README) led there. Re-run hints that print a command still carry the scope flags, grouped per scope when harnesses differ. `--no-local-defs` (below) and `--scope global` override the inherited location (setup warns that the old project folder or the old config entries were left in place).
- **A pinned MCP version that npm answers 404 for now fails the install; an unreachable npm only warns.** The probe used to put both in one list, so an offline run reported every pin as "not found" and a real 404 only warned — the opposite of what its own comment said. Now `checkMcpPackageAvailability` returns `missing` (npm answered 404/410), `unreachable` (network failure, timeout, 5xx, 429) and `available`. Install throws `McpPinNotPublishedError` for a 404 **before the harness config is read or written** (dry runs too), so nothing is written for that harness; the harness is recorded as failed and the run exits 1. The API key has already been saved to `~/.uluops/credentials.json` by then (auth precedes the harness loop); nothing else has. `--verify` fails on a 404 and reports an unreachable npm as `⚠ MCP packages resolvable on npm — check skipped: could not reach registry.npmjs.org`, without failing the run. Messages say "npm" for the npm registry; "registry" now means the UluOps registry only.
- **The `--verify` readiness row no longer claims the harness "loaded" anything.** "Readiness — Active (loaded)" was a config-file mtime comparison that always passed. It is now the informational row `Config since install — config file modified after install / not modified after install — restart the harness …`.
- **`--local-defs` prints the resolved path** (`<project root>/uluops/<harness>/…`, the nearest directory upward with `.git` or `package.json`), not `./uluops/<harness>/`. Setup configures no harness to read that folder, so the summary now says "Restart X to load the MCP servers" and names the folder instead of promising agents load; the README says what `--local-defs` is for.
- **Help and wording:** setup is described as configuring UluOps in your agent harnesses (Claude Code, Codex, Gemini CLI, OpenCode), not as an "installer for agentic harnesses"; `--uninstall` and `--all-detected` help describe the actual uninstall scope; `--skip-validation` help says it also skips the API health check, and the credentials line reads `(key not verified)` under it; the username is called "UluOps username (your personal org's slug)" and examples use a personal-style slug; the install disclosure and the README's Data & privacy section list the paths and content hashes captured for `[target:]` files.
- **README reorganised:** harness selection syntax is stated once ("Choosing harnesses"); the Gemini CLI note (every tool on those servers runs without a prompt) leads, before Codex's opposite one; the metrics-hook detail is a short subsection; `--list` and `--verify` samples are regenerated from a 0.23.0 run; hand-maintained facts about other packages and version history around the samples were removed (the history is in the entries below).
- The Codex `uluops-operator` skill says "source of truth" once, folds its definition-hygiene section into the surface rules, has one tagline, and uses neutral project names in its examples.

### Removed

- `MCP_PACKAGES` and the exported `OPS_MCP_PACKAGE` / `REGISTRY_MCP_PACKAGE` constants (nothing used them but tests; the `*_VERSION` and `*_SPEC` constants stay), and `maskKey` (see Fixed).

### Fixed

- **The API health check pinged two routes that do not exist.** `/api/v1/health` and `/api/v1/registry/health` answer 404, so every validated first run printed "Tracker and Registry API unreachable (MCP tools may have limited functionality)". It now pings `/ready` (the tracker) and `/api/v1/registry/languages` (unauthenticated, small, side-effect free — the registry has no health route), derived from one address list (`src/lib/api-urls.ts`) that signup, username and key validation share. A 404 from either now reads "health route not found … a bug in this setup version, not an outage" instead of an outage.
- **`--dry-run` no longer signs up.** `--dry-run --signup` prompted for an email and password and called `POST /auth/register` and `/auth/keys` — creating an account and minting a key it then did not save, so the next real run answered "Email already registered". A dry run now describes the signup and creates nothing.
- **`--uninstall --harness claude` now works.** The filter compared the raw token with the manifest's canonical names, so every alias the help advertises (`claude`, `oc`, `gemini`) failed with "Unknown harness in --harness filter". It resolves names the way install does and de-duplicates.
- **`--dry-run` output:** it no longer says "Agent metrics hook not configured (tool files not found)" for an install that would configure it (it asks the bundled package, not the not-yet-copied destination), and ends "Dry run complete — nothing was changed" with no "Setup complete!" and no "Restart … to load agents".
- **A failed install no longer ends with "For SDK/CLI usage, add to your shell profile".** The summary no longer prints a masked `export ULUOPS_API_KEY="****abcd"` line as an instruction at all (it could not be run as written, and `@uluops/cli` and the SDKs read `~/.uluops/credentials.json`): it says where the key is, or that `--shell` wrote the export. The failed-install path exits 1 (now tested end to end). The signup recovery text no longer points at "the MCP config block written above" (the config is written next).
- **The install-lock error describes the case it is in.** Every `InstallLockHeldError` said "the lock auto-releases after 30 minutes", which is false for a lock whose holder could not be verified (never reclaimed, by design). A live holder, an unverifiable lock and a contended race now print different hints, and the unverifiable one names the real lock path. The lock is still taken after the credentials write; the comment that said "before touching any shared state" now says so and why (moving it earlier is not a contained change: `initContext` exits the process on an auth failure, which would skip the release, and its prompts would hold the lock).
- **"Already installed at v0.23.0" after "Updating 0.21.0 → 0.23.0"** now prints the recorded version.
- **The Claude Code hook-type probe no longer runs for Gemini CLI**, which ignores `ULUOPS_HOOK_TYPE` (its hook is registered under a fixed `AfterTool` event) — a set but unrecognised value gave a spurious "Metrics may silently fail" warning there. Docstrings that said the hook was "Claude Code only / SubagentStop" are corrected.
- README: the `--verify` and `--list` samples named 0.19.0/0.21.0 and hook v0.12.1/v0.13.1 as current.

## [0.22.0] - 2026-11-27

### Added

- **A third Claude Code hook: `PreToolUse` on the Agent tool** (matcher `Agent|Task`), for agent-metrics 0.14.0's `[target:]` artifact capture (effectiveness-analytics D67). It is the only hook that sees an agent's prompt before the agent starts, which is when the reviewed file must be hashed. `check` (and `verify`) reads an install without it as needing a re-run once the installed agent-metrics is 0.14.0 or later; `remove` clears it with the others.
  - **Version-gated for safety.** agent-metrics before 0.14.0 answers every event but `SubagentStart` with `{"decision":"approve"}`, which on `PreToolUse` permits the call without the permission prompt. Setup registers the event only when the agent-metrics installed beside `settings.json` (`tools/agent-metrics/package.json`) is at least 0.14.0, and removes its entry when it is not. `installMetrics` copies the tool files before it installs hooks, so the version read is the one about to run. A version it cannot read counts as too old.
  - The matcher keeps the hook off every other tool call. User `PreToolUse` entries are preserved.

### Changed

- **`@uluops/agent-metrics` 0.13.1 → 0.14.0** (exact). It needs Node 20.3 or later (was 18).

- The Codex `uluops-operator` skill now opens with the category line and one-liner, and uses *finding* for the content of the `recommendations` wire key.

## [0.21.0] - 2026-11-18

### Changed

- **Pins moved to the current published servers and hook.** Setup 0.20.0 stamped versions that had since been superseded:

  | Pin | 0.20.0 | 0.21.0 | What a re-run picks up |
  |---|---|---|---|
  | `@uluops/agent-metrics` (bundled hook) | 0.12.1 | **0.13.1** | Claude Code token usage counted once per API response, not once per content block |
  | `@uluops/ops-mcp` (tracker MCP) | 0.34.0 | **0.35.0** | `save_run` / `validate_run` say when the server rejected an agent's analysis; entry rules match the server; ops-sdk 7.1.0 → 7.3.0 |
  | `@uluops/registry-mcp` | 0.18.0 | **0.18.2** | `registry-sdk` id-validation fix and the `hono` security override (below); no tool, schema or response changes |

  Re-run setup to refresh existing configs and hook files, then restart the affected MCP connections.

### Fixed

- **`npm test` builds first (`pretest`).** `install-lock-integration.test.ts` spawns child processes that import the compiled `dist/lib/install-lock.js`. With no `dist/`, both children failed to import and the test failed, so `prepublishOnly` (`npm test && …`) could not pass from a clean clone. Worse, with an old `dist/` present the test passed against stale compiled code, not the source under test. That is the only reason it passed on `main`. Control: in a fresh worktree with no `dist/`, the test failed 6 of 6 runs before this change. After it, 481/481 pass from a removed `dist/`.

### Security

- **Through `@uluops/registry-mcp` 0.18.2:** the `hono` override moves from 4.13.7 to 4.13.14, for GHSA-5r4p-p66f-jhc7 (moderate: `serveStatic` path decoding). Configs written by setup ≤ 0.20.0 keep launching registry-mcp 0.18.0 until setup is re-run.

### Upgrade impact

- **Claude Code subagent token figures roughly halve after the hook is refreshed.** agent-metrics ≤ 0.12.1 counted a response once per content block, about 2× high across 2,466 measured transcripts. Figures from before and after the re-run are not comparable. Tracker rows saved earlier are not rewritten. agent-metrics' CHANGELOG (0.13.0) has the detail.
- **Setup installs the global `agent-metrics` CLI unpinned when it is absent, so a fresh install now gets 0.13.1 for both CLI and hook.** An existing global CLI is preserved, not upgraded (see *Supported harnesses*). A machine with a pre-0.13 CLI keeps recounting per line in `buffer list -f tracker` until the CLI is updated with npm.

## [0.20.0] - 2026-10-30

### Changed

- **Assets regenerated at `udl` 0.51.0 (definition-factory 0.87.0) from `uluops-agent-workflows`
  main `41658a03`.** They were last rendered at 0.41.0 (0.19.0's release). What a re-run installs:
  - **The `ship` and `aristotle` pipeline commands carry PDL 1.6.0's Execution Rules.** These cover
    reading an agent's decision and score, the 13-token register, gate modes including `fail`,
    ERRORED stages, and the run decision. Neither command had them before. **ship 1.3.0 is
    stricter:**
    - its parallel validation gates each agent at its own bar: type-safety 80, test-architect 75,
      public-interface 75 (all three were 70);
    - its security gate requires SECURE, so a CONDITIONAL now fails ship.
  - **Every starter agent's frontmatter now carries `agentType`, and 22 of 23 carry
    `decision_vocabulary`** (0 of 23 before), which runtimes read to classify decisions.
  - **Nine starter agents move version:** security-analyst 2.7.1 → 3.0.3, api-contract-validator
    2.3.7 → 2.5.1, docs-validator 2.5.2 → 2.5.4, plus patch moves for anxiety-reader,
    aristotle-analyst, aristotle-forecaster, assumption-excavator, pre-implementation-architect and
    release-readiness. **docs-validator and assumption-excavator are now declared blocking**
    (`safety` / `gate`): pre-implementation's design review may fail on them.
  - The `pre-implementation` *workflow* command is unchanged in behaviour (WDL 2.2.0). The PDL
    pre-implementation 1.5.0 is not a starter pipeline.
- **`generate-assets.sh` refuses a stale corpus, and takes `WORKFLOWS_REPO`.** The fidelity check
  compares renders to the corpus checkout they came from, so it could not see a stale one. On
  2026-10-30 the shared sibling checkout sat on an old feature branch, 50 commits behind main at
  `renderer.udl` 0.48.0, and a run from it would have passed. The script now prints the corpus
  commit it renders from, and refuses unless `udl --version` equals the corpus's
  `package.json#renderer.udl`. `WORKFLOWS_REPO` points it at a checkout of the commit you mean to
  ship. Control: the stale sibling checkout is refused (`udl 0.51.0 is not the corpus renderer
  … 0.48.0`).

The Gemini read-tool policy (`gemini-read-tool-policy` spec v0.1.0) was targeted at 0.20.0. This
assets release takes that number, so the policy now targets 0.21.0.

## [0.19.0] - 2026-10-25

### Changed

- **Pins `@uluops/ops-mcp` 0.32.0 → 0.34.0 and `@uluops/registry-mcp` 0.17.0 → 0.18.0** (bump rule, `src/lib/mcp-packages.ts`). 0.33.0 shipped without a setup release, so this catches up two tracker releases. What a re-run brings (details in each server's changelog):
  - **Both servers move to `mcp-secure-server` 0.1.1-security.** A compound emoji in a tool argument no longer refuses the whole call (the zero-width joiner was rejected outright), and every bidirectional control character is refused, not only U+202E (Trojan Source).
  - **ops-mcp: transport limits now match what the tracker API accepts.** A `save_run` at the API's limits (500 recommendations, a 500,000-character report) used to be refused at the protocol layer: the key-count cap stopped saves at roughly 150–230 recommendations.
  - **ops-mcp: `get_latest_run` on a project with no runs** returns `{ run: null, message }` instead of an error (`@uluops/ops-sdk` 7.1.0).
  - **registry-mcp: tool schemas refuse what the registry API refuses, by field name** (YAML over 153,600 characters, and on `update_and_publish` over 153,600 UTF-8 bytes, which publishing enforces). Its transport envelope now matches the API's 1 MiB definition-route body limit, and the README documents `ULUOPS_REGISTRY_URL`.
- **Codex read-tool seeds re-checked against the new pins, unchanged.** `TRACKER_READ_TOOLS` (33) and `REGISTRY_READ_TOOLS` (32) equal the `sideEffects: 'read'` set in each pinned server's `tool-registry` (installed 0.34.0 and 0.18.0; ops-mcp 55 tools, registry-mcp 44, matching their `tools/list`). Both pins resolve on npm (tarball 200; a 9.9.9 control 404s).
- **BREAKING (for `--local-defs`): local definitions are per harness — `./uluops/<harness>/{agents,commands,skills}`** (`localDefsRoot` in `src/lib/paths.ts`, the one place the path is built; five call sites built it by hand before). **Why:** every harness wrote to one shared `./uluops/` tree, and the harnesses ship identically named files rendered differently (all four ship the same 23 agent names), so the last harness installed overwrote the others, and a subset `--uninstall --harness <name>` deleted files the remaining harnesses still recorded. **Migration:** a re-run with `--local-defs` moves each harness out of the old shared tree and records the new path. Its files in the old tree are deleted only once no harness in the manifest still records that tree (a harness not in this run may still be installed there, and the names overlap); until then setup leaves the tree and names who still uses it. Only recorded files are removed, as `--uninstall` does. **What breaks:** anything that read local definitions from `./uluops/agents/` directly.
- **File lists are inherited only for the same tree — scope AND path** (`src/commands/setup.ts`). Before, only the scope was compared, so a local re-run landing at a new path (the layout above, the project-root fix below, or a local install in another project) carried the old list onto the new tree. Any move other than the retired shared layout now warns, naming the old location, and deletes nothing: from inside setup, a local install in a second project looks the same as a move. A changed MCP config location warns too; the UluOps entries in the old file are left in place.
- **Re-run hints keep the recorded scope** (`src/lib/rerun.ts`). The hints on a failed harness in the setup summary, on a partial install in `--verify`, the summary's "Run again to update" line, and `--verify`'s failure footer all said `npx @uluops/setup [--harness X]` without flags. Following one on a local install re-ran with the defaults, wrote a global install and left the local tree untracked. They now add `--scope local` / `--local-defs` as recorded. `--verify` prints one command per group of harnesses installed with the same flags.
- **`--verify`'s metrics-hook row separates two conditions** (`checkHooks`, `src/steps/verify.ts`). *Changed outside setup* (manifest version ≠ installed copy): the row fails. It used to pass while failing the run, so the output could be all ticks followed by "Some checks failed". *Update available* (installed copy ≠ the version this setup bundles, the condition the code comment always described and nothing checked): the row passes with `v0.12.0 — this setup bundles v0.12.1; re-run setup to update`.
- **`--verify` prints every row's detail, passed rows included** (`src/commands/verify.ts`), so rows read `Readiness — Waiting for restart` and the hook row's version.
- **The first-install conflict check covers commands and skills, not only agents** (`findDefinitionConflicts`, `src/commands/helpers.ts`). A user's own command with a shipped name was overwritten without a prompt, recorded in the manifest, and deleted on uninstall.
- **Harnesses without slash commands say so, not "coming soon"**: Codex reads "No slash commands for Codex — the uluops skill covers the workflows instead" (the skill replaces them by design), OpenCode "No slash commands ship for OpenCode". The README's harness table lists what each harness gets instead of "Fully supported" for all four.
- **`--help` describes the `--harness` default as auto-detection** (`default: auto-detect; claude-code when none is detected`). The value is unchanged; it used to read `(default: "claude-code")`. `--scope` help names no Claude-only paths; `--local-defs` help names `./uluops/<harness>/`.
- **README: the Gemini CLI approval behaviour is documented.** setup writes `trust: true` on both UluOps servers in `~/.gemini/settings.json`, which skips Gemini CLI's confirmation prompt for every tool, the tracker's 12 destructive tools included. Only the Codex policy (read tools pre-approved, writes prompt) was written down before. The behaviour is unchanged in this release; matching it to Codex is specified in `uluops-specifications/specs/packages/-uluops-setup/drafts/gemini-read-tool-policy/` (target 0.20.0). Also in the README: `--local-defs` and `--no-metrics` examples, `--list`/`--verify` samples regenerated from a 0.19.0 run (they showed 0.12.0), "five surfaces" (skills were missing), a note that `--uninstall` keeps `~/.uluops/credentials.json` (shared with `@uluops/cli`), and "rendered at build time, copied at install time" (it said "transformed at install time").

### Fixed

- **The project root is found by walking up to the filesystem root** (`findProjectRoot`, `src/lib/paths.ts`). The loop bound was `dirname(cwd)`, computed once (4527c9a), so only the current directory and its parent were checked despite the doc comment saying "walk upward". A local install (`--scope local`, `--local-defs`) run from two or more levels inside a repo landed in the subdirectory. Re-running from there now targets the repo root; setup warns that the old location is no longer tracked and leaves it in place.
- **`--verify` checked the wrong endpoint, and only when the key was exported** (`src/steps/verify.ts`). Found by consumer-validate run #38.
  - It called `GET /api/v1/registry/users/me`. That is registry-api's public `/users/:id` lookup, which validates the id as a UUID before any auth and answers 400 to every key: an exported key, valid or not, always failed with "Server returned 400". b177631 (2026-06-05) moved install's key validation off that route to `/api/v1/auth/me` and missed this copy. Both now read one constant, `SELF_IDENTITY_URL` in `src/steps/auth.ts`.
  - It read `ULUOPS_API_KEY` only and, without it, left the row out and still printed "All checks passed". That is the normal state after `--api-key` without `--shell`. The key is now resolved the way install resolves it: `ULUOPS_API_KEY`, then `~/.uluops/credentials.json`. With neither, the row reads `⚠ API key check skipped` and does not fail the run; setup cannot tell a deliberately keyless machine from a broken one. An unreadable or malformed credentials file fails the row.
  - A 401 now gives install's remedy ("Invalid API key — generate a new one at app.uluops.ai/settings/api-keys") and names where the key came from, instead of a bare status code.
  - Control: the five new API-key tests in `verify.test.ts` and the two renderer tests in `run-verify.test.ts` fail against 0.18.0's code and pass on this one. The test fetch stub had answered 200 to every URL, which is how the wrong endpoint passed; the new stub answers `/registry/users/` 400 the way production does.
- **Controls for the 0.19.0 changes above:** the new tests in `local-defs-layout.test.ts` (project-root walk, per-harness layout, command conflicts, the commands message), `run-setup.test.ts` (migration: cleanup, shared tree still in use, another project), `verify.test.ts` / `verify-hooks.test.ts` / `display-summary.test.ts` (scoped hints, hook conditions) and `cli-help.test.ts` fail against e8f9409's code — 15 failures: 14 on the behaviour under test, and `localDefsRoot` because it is new — and pass here. The tests that pass on both are controls written to (marker in cwd, no-marker fallback, no conflicts, versions agreeing). One existing fixture changed: `run-setup.test.ts`'s prior record used `defsPath: "/fake/home"`, which nothing compared until lists became path-gated; it now records the profile's real home.

## [0.18.0] - 2026-10-25

### Changed

- **BREAKING: Node.js 22.12 or later is required (was 20).** setup now refuses to run on Node 20, 21 or 22.0–22.11, with `Unsupported Node.js version: <v>. @uluops/setup requires Node.js 22.12 or higher.` (`src/steps/detect.ts`). `engines.node` is `>=22.12.0`, and the README says the same. **Why:** 0.17.0 left the floor open while its dependencies had already moved past it. `commander` 15 declares `>=22.12.0` and `chalk` 6 `>=22`, so on Node 20 npm printed `EBADENGINE`, and setup ran on releases its own dependencies do not support. Node 20 reached end of life on 2026-04-30. **What breaks:** a user on Node 20 who installed 0.17.0 with a warning now gets a refusal. Upgrade Node, or stay on `@uluops/setup@0.17.0`.
  - **The runtime gate is the enforcement, not `engines`:** npm only warns on `engines` unless `engine-strict` is set.
  - **At major 22 the minor decides, so it must parse.** `v22.x.y` is refused as an unparseable version, not let through. Above 22 the minor is still not read (`v24.x.y` passes), as before.
  - `NODE_FLOOR` in `detect.ts` is the one source of the floor. A test pins `engines.node` to it, so the two cannot drift apart.
  - Control: the new rejection tests (Node 18, 20, 22.11 and `v22.x.y`) fail against 0.17.0's `< 20` gate, and all 23 version-gate tests pass on this one.

## [0.17.0] - 2026-10-25

### Changed

- **Pins `@uluops/ops-mcp` 0.30.0 → 0.32.0 and `@uluops/registry-mcp` 0.15.0 → 0.17.0** (bump rule, `src/lib/mcp-packages.ts`). Both are the zod-4 release-train builds (spec v0.2.1, T4): zod 4.6.7, which clears GHSA-mrhx-c7xc-m3w5, with ops-sdk 7.0.0 / registry-sdk 0.63.0. Their `tools/list` accepts exactly what the previous pins accepted (measured, see their changelogs). Both pins verified to resolve on npm (tarball 200, shasum equal to the Verdaccio-rehearsed build; a 9.9.9 control 404s).
- **Codex read-tool seeds re-checked against the new pins, unchanged.** `TRACKER_READ_TOOLS` (33) and `REGISTRY_READ_TOOLS` (32) equal the `sideEffects: 'read'` set in each pinned server's `tool-registry.ts` (ops-mcp 55 tools, registry-mcp 44, matching their `tools/list`).
- **`@uluops/agent-metrics` 0.12.0 → 0.12.1** (bundled for hook installation): a transcript record containing a raw U+2028/U+2029 was dropped, undercounting its tokens. **`@inquirer/prompts` 8.6.0 → 8.7.4**, **`chalk` 5.6.2 → 6.0.1** (its one breaking change is "Require Node.js 22"; setup uses only color/style methods), dev `tsx` 4.23.15, `vitest` 4.1.12. `npm audit`: 0 (was 2 high in dev `vite`/`source-map-js`, 2 moderate in `vitest`).

### Notes

- **Node.js 20 still works; npm will warn there.** `commander` 15.0.0 (pinned since 0.9.8) declares `node >=22.12.0` and `chalk` 6 declares `>=22`, so on Node 20/21 npm prints `EBADENGINE`. setup itself runs: the CLI starts on Node 20.20, 21.7, 22.11 and 22.12, and the full suite (445 tests) passes on Node 20.20.2 (2026-10-25). `engines`, the README and the runtime gate (`detect.ts`, `< 20`) keep `>= 20`. Raising the floor to 22.12 to match the dependencies is a separate decision. Held back as majors: `typescript` 7, `vitest` 5, `@types/node` 26.

## [0.16.0] - 2026-10-09

### Changed

- **Generated MCP configs now pin `@uluops/ops-mcp@0.30.0` (was 0.28.0) and `@uluops/registry-mcp@0.15.0` (was 0.12.0).** Re-run setup to pick them up, then restart the MCP connections. The pins had fallen behind the bump rule in `src/lib/mcp-packages.ts`: two tracker releases and three registry releases shipped without a setup release. What a re-run brings:
  - **Tracker MCP 0.29.0–0.30.0:** `get_project_log` accepts `format: "actionable"`; `get_org_audit_feed` adds `hasMore`/`nextCursor` beside its existing aliases; `get_agent_reliability`, `get_analytics`, `get_agent_matrix` and `get_agent_runs_analysis` add a caveat content block saying their figures carry no definition version (`content[0]` unchanged); ops-sdk 6.16.0; `@modelcontextprotocol/sdk` 1.32.1 (GHSA-6qxp-vccf-f47h).
  - **Registry MCP 0.13.0–0.15.0:** `get_model`/`list_models` return `capabilities.reasoning` (registry-sdk 0.61.0); `get_execution_stats` and `get_ecosystem_overview` add the same unversioned-figures caveat block; `list_definitions` gains exact-name/prefix `name`/`match`, `search_definitions` gains `match`, paging and sort; `batch_users` gains `format: 'envelope'`; `@modelcontextprotocol/sdk` 1.32.1. (That MCP published 0.12.0–0.14.0 without per-version headings; its CHANGELOG groups them.)
  - Nothing is removed or renamed. One behaviour change: list requests with no `limit` now send 50 explicitly, so the offset arithmetic matches the server's page size.
- **Not pinned: `@uluops/rah-mcp-server`.** Setup has never configured it, and this release does not start.

## [0.15.0] - 2026-10-05

### Fixed

- **Starter-pack agents shipped without their failure taxonomy.** `scripts/generate-assets.sh` rendered agents with `udl`'s default `core` profile. That profile silently strips the Failure Taxonomy Reference, the priority mapping, the failure codes and the tracker frontmatter, and still exits 0. All 23 starter agents, on all four harnesses, shipped without a taxonomy table, so they invented out-of-taxonomy failure codes at runtime. Agents now render with `--render-profile uluops-full`, as the corpus does.
- **Starter commands shipped without their Auto-Fail Conditions.** `udl generate` resolves a command's invoked agent relative to the current directory. When it can't find the agent, it drops the agent-derived sections without warning. The script ran from this package's directory, so every starter command lost its auto-fail table. It now renders from inside `uluops-agent-workflows`.
- **The assets were three months stale.** They were last generated on 2026-07-06. This regeneration, at `udl` 0.41.0 (definition-factory 0.76.0), brings every starter agent up to its current version (for example `code-auditor` 2.4.0 → 2.7.3). It also brings every command and workflow up to the current tracking instructions:
  - the `[agent:]` tag line;
  - each agent's own spawn-captured `definition_version`, never copied from the run;
  - metrics collected by run token and `agent_id`, never by time.

### Added

- **A fidelity check in `generate-assets.sh`.** After rendering, every Claude Code asset must be byte-identical to the file `uluops-agent-workflows` commits. Those renders use no `--target` and no `--model`, so any difference means a different renderer, a different profile, or a stale corpus, and the script exits 1. This check found the working-directory drop. Control: tampering with one asset fails it, naming the file.
- `udl` errors are no longer sent to `/dev/null`.

### Why this matters

Setup is how anyone other than the maintainers gets UluOps definitions. Until this release, everything built for definition-version attribution (agent-metrics 0.12.0, ops-mcp 0.28.0, factory 0.75.0/0.76.0) stopped at setup's July-era starter pack.

## [0.14.1] - 2026-10-04

### Changed

- **Pin registry MCP to 0.12.0 (was 0.11.4).** This release adds exact-name and literal-prefix discovery (`name`/`match` on `list_definitions`, `match` on `search_definitions`), plus page, sort and order on `search_definitions`. All of it is additive, on existing read tools.
  - The Codex read-only auto-approve list was checked against the `sideEffects: 'read'` entries in the published 0.12.0 `dist/config/tool-registry.js`: 32 tools, matching. No change.
  - The 0.12.0 tarball was smoke-tested with `npx -y @uluops/registry-mcp@0.12.0` and an MCP `initialize` from an empty directory. It reported version 0.12.0.
- **Pin tracker MCP to 0.28.0 (was 0.27.1).** `save_run` and `validate_run` responses now carry a `warnings` block when a payload would lose definition-version attribution (definition-version-comparison checklist X4-9). The warnings only report: the server never refuses a run or fills in a value.
  - The Codex read-only auto-approve list was checked against the published 0.28.0 tool-registry: 33 tools, matching. `npx -y @uluops/ops-mcp@0.28.0` and an MCP `initialize` report 0.28.0.
  - The tracker pin was added to this release once 0.28.0 reached npm (tarball 200). A pin must resolve before it ships, because the install-time probe checks the pinned version.

## [0.14.0] - 2026-10-04

### Changed

- **Claude Code: the metrics hook is also registered on `SubagentStart`** (definition-version-dispositions checklist X4-1a). agent-metrics 0.12.0 records which agent definition each subagent was spawned with at SubagentStart and confirms it at SubagentStop. Claude Code loads a subagent's definition at spawn, so a stop-time read alone would record a definition reinstalled mid-run.
  - The same command serves both events; the hook dispatches on `hook_event_name`.
  - The start entry is added only with the default `SubagentStop` event. A `ULUOPS_HOOK_TYPE` override installs exactly the overridden event.
  - `--uninstall` removes UluOps hook entries from every event type present in `settings.json`, not just the ones the current environment would install, so an install made under a different `ULUOPS_HOOK_TYPE` still comes out. User hooks are left in place.
  - The installed-hook check now requires both events, so an install from before 0.14.0 reads as out of date and re-running setup upgrades it.
- **Pin tracker MCP to 0.27.1 (was 0.20.1) and registry MCP to 0.11.4 (was 0.8.0).** Both pins had fallen several releases behind; under the bump rule in `src/lib/mcp-packages.ts` a setup release stamps whatever it pins, so the old pair would have shipped again. Tracker MCP 0.27.1 uses ops-sdk 6.14.0.
  - The Codex read-only auto-approve lists were checked against the `sideEffects: 'read'` entries in each pinned package's published `dist/config/tool-registry.js` (33 tracker, 32 registry): both already matched, so no change.
  - Tracker MCP ≥ 0.22.0 gates 12 destructive tools behind `ULUOPS_ALLOW_DESTRUCTIVE`. Setup does not write it, so they stay enabled (the pre-0.22 behaviour) and the server logs a boot warning. Setting it is the operator's call, not setup's.
- `prepublishOnly` now runs `npm test && npm run typecheck && npm run build` (was build only).
- Bundle `@uluops/agent-metrics` **0.12.0** (previously 0.11.0). Tracker output from the hook buffer now carries `definition_version`, and contended buffer writes are spilled rather than dropped.

## [0.13.1] - 2026-09-17

### Changed

- Bundle `@uluops/agent-metrics` 0.11.0 (previously 0.8.0) for metrics hook
  installs and refreshes, including the Codex extraction and discovery fixes.
- Pin tracker MCP to 0.20.1, which uses ops-sdk 6.5.2 and preserves harness,
  token components and raw model identity across the metrics transport path.
- Pin registry MCP to 0.8.0 (previously 0.3.7), verified against the published
  package's tool registry and all four harness config writers. Its read-tool
  approval list remains compatible.
- Seed the tracker read tools `get_org_audit_feed`, `get_project_log` and
  `get_log_stat` in fresh Codex configs. Existing custom tool approvals remain
  untouched.

- **`@uluops/ops-mcp` pin 0.17.2 → 0.20.0** (`OPS_MCP_VERSION`). Stale since ops-mcp 0.18.0
  (org routing, 2026-09-14): fresh installs were stamping a server with no `org` argument on
  any tool and none of the `get_project_log` / `get_log_stat` reads that 0.20.0 added
  (ulu log Phase 5). Nothing checks this pin against npm; it was found by the ulu log
  Phase 7 residue list, not by a test.
- **Setup banner tagline** `operating intelligence as infrastructure` → `the operations layer
  for agentic work` (messaging foundation 0.5.3 §4.1/§4.10 — the banner is an agent-read
  surface, and the category string is the same on every surface by decision D6). uluops.ai's
  install walkthrough mirrors this line and was changed in the same day's commit, so the
  site shows the banner of this release, not of 0.13.0, until this ships.

## [0.13.0] - 2026-09-11

### Changed

- **`@uluops/ops-mcp` pin 0.13.0 → 0.17.2** (`OPS_MCP_VERSION`). Every harness
  writer stamps this into the MCP config, so this is the release that moves
  first-launch users off a server that **silently stripped `cluster_key`** from
  every recommendation on `save_run` / `update_run` / `validate_run` — the
  schema was a plain `z.object()` and never declared the field, so within-run
  convergence was recorded as NULL and read by the tracker as a collapsing
  pipeline (ops-mcp 0.17.2 changelog; tracker issue `105c478f`). The jump also
  crosses ops-mcp's 0.17.0 breaking train (strict ops-sdk 6.0.0; `list_agents`
  and the list/query tools now return the `{data, total}` envelope; `get_run`
  is a 14-key read projection). Setup itself calls none of these tools, but an
  MCP client written against the 0.13.0 shapes will see the difference on
  first launch after reattestation. Harness configs already on disk keep
  resolving 0.13.0 until `npx @uluops/setup` runs again.
- **Codex read-tool seed gains `preview_update_run`** (`src/harnesses/codex.ts`).
  A read tool since ops-mcp 0.14 (2026-08-21) that the hand-maintained
  `TRACKER_READ_TOOLS` list never picked up — three setup releases seeded a
  Codex config that prompted on first use of it. Nothing checks this list
  against the pinned package; the comment now says so, and deriving it is
  tracked separately. Seeded only on fresh Codex configs, as before.

### Not changed — deliberately

- **`@uluops/registry-mcp` stays pinned at 0.3.7** while npm `latest` is
  0.8.0. Two trees publish under that name — `packages/-uluops-registry-mcp`
  (0.3.7) and `uluops-registry-mcp` (0.8.0), the latter being the live
  registry registration's copy — and the 0.3.7 → 0.8.0 span has not been
  validated against setup's Codex read-tool seed or the harness writers. That
  is its own bump with its own changelog entry, not a rider on this one.

## [0.12.0] - 2026-08-21

### Added

- **Per-file write coordinator** (`src/lib/write-coordinator.ts`). Every
  config read-merge-write cycle (MCP step, hook install/remove, both JSON
  profiles) is now serialized per resolved path, closing the Gemini CLI
  same-file pair (`~/.gemini/settings.json` holds both the MCP config and
  the hook) against interleaved cycles — including under any future
  concurrent step orchestration. Every `atomicWrite` additionally attests a
  content hash of what this process wrote (`fileMatchesLastWrite`), so any
  future rollback mechanism can refuse to clobber content it didn't write.
  Deliberately NOT single-write coalescing: the hook entry has a hard data
  dependency on the metrics tool files landing first (a hook pointing at a
  missing hook.js fires a failing command in the user's harness), so
  coalescing would couple MCP-config success to the metrics step.
- **Metrics-step privacy disclosure.** The install output now states, at the
  point of hook installation, that the hook captures agent token/duration
  metadata to a local buffer and sends nothing itself, with the `--no-metrics`
  opt-out and the privacy-policy URL. A README "Data & privacy" section
  grounds the full picture in the policy's actual terms (local buffer; data
  leaves only on explicit tracker saves; indefinite retention by design;
  org-policy note for shared installs).

- **`--verify` checks MCP package resolvability on npm.** The install-time
  probe is non-blocking by design; the harness runs `npx -y <spec>` at
  startup, so an unresolvable package fails long after setup succeeded.
  `--verify` now re-asks the question on demand (a registry outage is
  reported but does not double-fail a run the connectivity checks already
  failed).

### Changed

- **MCP server pins bumped to the current release contract:**
  `@uluops/ops-mcp` 0.11.0 → **0.13.0** (the update-run merge-mode + echo
  release), `@uluops/registry-mcp` 0.3.5 → **0.3.7**. A fresh install now
  wires the servers this release was validated against.
- **The npm availability probe now checks the PINNED VERSIONS, not the bare
  package names** — reversing the earlier deliberate choice. The harness
  runs `npx -y <pinned spec>`, so an unresolvable pin is exactly the
  condition that must fail loudly at install time instead of hours later as
  an opaque npx error at first MCP launch. "A pin is not a publish"; the
  probe now enforces it. `--verify`'s resolvability check inherits the same
  version precision.
- **Auto-detection now names its exclusions.** When an experimental
  harness's home directory is present, detection prints a dimmed
  `Detected <Name> (experimental) — excluded from auto-detection; opt in
  with --harness <name>` line instead of silently omitting it (the policy —
  detected = safe to install — is unchanged and now visible).
- **Conflict check distinguishes "fresh install" from "broken bundle".**
  A missing destination dir still skips silently (expected on first
  install); the *bundled assets* being unreadable now warns loudly before
  skipping — that condition means the package is broken, not that the
  machine is fresh.
- **Dependency refresh to latest minors/patches (exact pins kept):**
  `@inquirer/prompts` 8.5.2 → 8.6.0, `tsx` 4.22.4 → 4.23.12, `vitest`
  4.1.9 → 4.1.11. The three majors available at review time were deliberately
  held: `chalk` 6 requires Node >= 22 (this package supports >= 20),
  `typescript` 7 is the native-compiler migration and gets its own pass, and
  `@types/node` 26 describes APIs outside the supported Node floor.
- `CHANGELOG.md` now ships in the npm tarball (added to `files`), and the
  build stamps the executable bit on `dist/cli.js` directly (`postbuild
  chmod +x`) instead of relying on npm's bin-link chmod at install time.

### Fixed

- **Fish users no longer get bash syntax written into `config.fish`.**
  `--shell` now writes `set -gx ULUOPS_API_KEY …` for fish (the `export`
  form printed a parse error on every new fish shell while never setting
  the variable — visible breakage plus silent auth failure), and the
  profile's parent directory is created first (a fresh fish user may have
  no `~/.config/fish/` yet).
- **README honesty pass (anxiety-read findings):** the `HTTPS_PROXY`
  troubleshooting remedy was inert (Node's fetch ignores proxy env vars) —
  replaced with the working `--skip-validation` path; "safe and idempotent"
  / "never touched" absolutes replaced with the two known edges the repo
  itself documents (ownership-marker hook replacement on re-run, and the
  `--local-defs` scope-flip leaving the prior tree untracked).
- **Round-7: unknown is never observed.** When `hook.js` is absent and the
  settings file cannot be read, the metrics step now returns
  `skippedReason: "hook-state-unknown"` (with a named warning) instead of an
  observed `false` — the manifest keeps its prior hook record and uninstall
  keeps removing the hook. The hookless short-circuit gained the same
  `skippedReason` for shape parity; `defsScope` is validated at manifest
  load (the inheritance gate branches on it); a summary-render failure can
  no longer report a completed install as exit-1 (render is advisory,
  `classifyExit` is the authority) and the catalog's per-file read names
  unreadable bundled files instead of throwing; the skill-dir prune skips
  top-level assets.
- **Round-6 gate corrections (the falsified-state class, final ring).**
  The defs-scope inheritance gate no longer covers the scope-INDEPENDENT
  hook fields — a `--local-defs` re-run of a global install can no longer
  record `hooksInstalled: false` over a live hook (uninstall/verify branch
  on that field); a scope flip now warns naming the old, now-untracked
  defsPath. An operational conflict-check failure (unreadable destination,
  non-TTY refusal) is classified per-harness and the run continues —
  previously it escaped the loop, leaving installed sibling harnesses with
  no manifest record at all. `skills` entries are element-typed like
  agents/commands; `hookConfigured` consults the settings file when
  hook.js is absent instead of recording false from disk-existence alone;
  the metrics package.json copy and skill-dir prune failures are named.
- **Failed copies are no longer deleted as "stale", and skipped steps no
  longer falsify the record** (fifth audit round — the falsified-state
  class one ring further out). Stale reconciliation now compares against
  what the package SHIPS, not what copied successfully this run — an
  ENOSPC re-run previously deleted the entire previously-working installed
  set and reported it as routine cleanup; failed-but-previously-installed
  files stay in the manifest record so uninstall can still remove their
  surviving prior copies. `--no-metrics` (and unsupported harnesses) no
  longer downgrade `hooksInstalled` to false — a step that never observed
  the hook state cannot change its record, so uninstall keeps removing the
  hook it previously installed. Prior file lists are inherited only within
  the same defs scope (a `--local-defs` flip no longer points uninstall at
  the wrong tree); a present manifest with an unrecognized shape refuses
  loudly instead of reading as absent (behavior change: was silently
  treated as no-manifest); manifest agents/commands entries are
  element-typed; the non-TTY unknown-conflicts refusal exits 1 as an
  operational failure (not a user-decline exit 0); the tool-file removal
  catch names its error; the unidentifiable-lock message no longer invents
  "PID -1".
- **The read-error-means-absent inference is now eliminated at every
  read-then-act site, not only the overwrite-shaped ones.** Third audit
  round: the conflict-overwrite guard treated an unreadable destination as
  "no conflicts" and destroyed a user's own agent file with no prompt (now:
  conflicts unknown → explicit confirm, default No); the bundled-asset
  readers returned empty lists on read errors that the manifest then
  recorded as authoritative, orphaning previously-installed files (now:
  only ENOENT means "ships none"; anything else fails the step, records
  partial state, and — fourth round — the manifest entry PRESERVES the
  prior file lists for every step that produced no result, so the partial
  record can never itself become the orphaning vector); an unreadable lock `meta.json` was classified stale and a
  LIVE lock stolen (now: unverifiable = held, never reclaimed), and the
  mkdir→meta window got a grace-recheck before stale-claiming; the metrics
  tool copy verifies its source is readable before wiping the installed
  tree.
- **Uninstall reports the truth.** `removeShellExport` and `deleteManifest`
  return results their callers consult: an unremovable shell export warns
  that the plaintext key survives (previously "✓ Removed export" over an
  untouched file), an undeletable manifest warns instead of "✓ Manifest
  deleted", and per-file unlink failures during uninstall are named instead
  of silently excluded from a truthful-looking count. Returning-user
  detection (`hasCredentialsFile`) now counts unreadable-but-present as
  present, so a permissions hiccup no longer steers into a duplicate
  signup.
- **The install manifest can no longer be silently replaced or misread as
  absent.** `readManifestFile` collapsed every read error AND malformed
  JSON into "no manifest" — after which a save would overwrite the file it
  couldn't read, orphaning every recorded agent/command/hook, and uninstall
  would report "nothing to uninstall". Unreadable-but-present now refuses
  loudly; malformed JSON refuses with the recovery path named. (Behavior
  change: malformed manifests previously read as absent.)
- **`writeCredentialsFile` honors its preserve promise.** The merge only
  starts fresh on genuine absence now — an unreadable or unparseable
  credentials file (which may hold other profiles shared with @uluops/cli)
  refuses instead of being overwritten. (Behavior change: unparseable files
  previously read as absent.)
- **`--uninstall` with an invalid harness filter exits 1 again** — the
  previous fix's in-try `return` made the trailing exit unreachable, so the
  fatal error exited 0; the path now rides `process.exitCode`.
- **An unreadable-but-present config can no longer be silently replaced.**
  Every read-then-overwrite path (Claude config, harness settings, Codex
  TOML, OpenCode JSONC, shell profile) treated ANY read error as "file
  absent" and proceeded to write a fresh file over it — an EACCES on a
  root-owned `~/.claude.json` or `~/.zshrc` would have destroyed the user's
  content with a green checkmark. All five sites now discriminate via a
  shared `isEnoent` predicate: only a genuinely missing file reads as
  fresh; anything else refuses loudly with nothing modified. (This class
  was fixed once before at the gitignore path — the predicate exists so it
  cannot recur site-by-site.)
- **Malformed OpenCode JSONC is refused instead of silently truncated.**
  `jsonc-parser`'s `parse()` is error-recovering and never throws, so the
  previous guard was unreachable: everything after a syntax error was
  dropped, merged, and written back. Parse errors are now collected via
  the errors out-param and refuse the file by name.
- **`--uninstall` no longer leaks the install lock on an invalid harness
  filter** — same exit-inside-try defect fixed for `runSetup` earlier,
  now fixed as the class: the exit is recorded and fired after the
  `finally` releases the lock.
- **npm failures diagnose themselves**: a spawn failure (npm not on PATH)
  now reports the real cause instead of `exit null`, with the timeout
  diagnosis taking precedence when both signals are present.
- **Slow-network timeouts get the friendly message**: `AbortSignal.timeout`
  rejections (DOMException `TimeoutError`) are now classified alongside
  network `TypeError`s in auth, signup, and username flows — previously the
  exact case the "check your connection / --skip-validation" messages were
  written for never triggered them. A 200 with a non-JSON body (captive
  portal) is also handled in signup/username, matching auth.
- **Codex TOML removal no longer drops a user's block after an unparseable
  header** — array-of-tables (`[[x]]`) and quoted-`]` headers now end the
  skip region instead of leaving it sticky.
- **`stripDangerousKeys` strips `__proto__` only** — own-property
  `constructor`/`prototype` keys assigned by `Object.assign` are inert data
  properties, and stripping them silently ate legitimate user keys
  (JSON-schema fragments) on the round-trip.
- **Install-lock release deregisters the dir only after removal completes**,
  closing a signal-window leak; the coordinator's `fileMatchesLastWrite`
  now answers true only on ENOENT (an unverifiable read must never
  authorize a write), and its docblock states plainly that attestation has
  no production consumer until a rollback mechanism exists.
- **A verify API-key decode failure no longer suppresses the npm
  resolvability check**, and `getVersion` wraps its own JSON parse in the
  deliberate broken-publish error.
- **Hook ownership is now decided by one predicate across merge/remove/has.**
  The merge tolerated malformed matcher entries while `removeUluopsHook` and
  `hasUluopsHook` dereferenced them unguarded — the same hand-edited
  settings file merged fine but crashed `--uninstall` and `--verify`. All
  three now share `isUluopsMatcher` (anything not positively ours is user
  data: preserved by remove, invisible to has, never a crash), the two
  crash-reachable callers (`uninstallMetrics`, verify's `checkHooks`) are
  wrapped to degrade to a warning/failed check, and the OpenCode config
  reader gained the same top-level shape gate as its siblings.
- **Agent/command/skill file copies are atomic** (`copyIfChanged`/
  `writeIfChanged` now write via temp+rename) — a crash mid-copy can no
  longer leave a torn definition file for the harness to load.
- **Parsed configs are stripped of `__proto__`/`constructor`/`prototype`
  own-keys at the read boundary.** Our own merges are spread-based and
  were never pollutable, but a hostile key read from disk would have been
  written back for assign-semantics consumers to trip on. Break-test
  proves an `Object.assign` over the stripped parse cannot pollute.
- **Pre-existing invalid JSON is named as pre-existing.** Both mergers'
  parse errors now state the file failed to parse *before* any UluOps
  change was made — previously indistinguishable from installer-caused
  corruption.
- **`npm install -g` EACCES failures explain themselves** (both the CLI and
  agent-metrics installers): the error now names the unwritable-prefix
  cause and points at version managers / the npm permissions doc.
- **Health-check failures name the endpoint** (Tracker vs Registry) instead
  of "some APIs unreachable".
- **`getVersion` fails loudly on a malformed package.json** instead of
  stamping `undefined` into banners and the manifest.
- **Credentials reads only ever return a string key** — a malformed
  `credentials.json` (numeric/object apiKey) reads as "no stored key"
  rather than flowing a non-string into Bearer headers.
- **Manifest save clones instead of aliasing the loaded manifest**, and the
  gitignore-update warning routes through the standard display helper.

- **`process.exit` no longer fires inside `runSetup`'s try block.** The
  non-zero exit-code path skipped the `finally` that releases the install
  lock (the signal handlers were the only cleanup actually running).
  `classifyExit` still runs inside; the exit happens after the lock release.
- **Settings/config reads now reject unmergeable shapes instead of crashing
  or corrupting.** Valid-JSON-wrong-shape user files (top-level array or
  string; `hooks` as a string — which the merge would have spread into
  per-character keys and written back; a hooks entry that is not an array)
  now throw the same friendly named-path error as invalid JSON. The hook
  merge additionally preserves matcher entries it cannot parse instead of
  TypeErroring on them. Applies to both `settings-merger` and
  `config-merger` reads.
- **Install-lock `meta.json` is written mode 0600** — it carries the owning
  PID/hostname and was world-readable.
- **Non-TTY invocation without `-y` no longer dies on a raw inquirer
  cancellation.** The API-key prompt's `interactive` gate now checks
  `process.stdin.isTTY` (mirroring the existing guard on the account prompt),
  so a piped/CI run with no key falls through to the actionable error —
  `No API key found. Pass --api-key or set ULUOPS_API_KEY…` — instead of
  `User force closed the prompt`. Found by live dx validation
  (consumer-validate run #36).
- **README caught up to the shipped CLI.** The `--username` flag and its
  registry-username step (live since 0.9.9) are now in the Options table,
  the installer step list, and the Examples; the `--list`/`--verify` sample
  outputs were regenerated from v0.11.0 (the old captures showed v0.9.5 and
  pre-rename agent slugs like `code-validator` for what is now `validate`);
  the Node >= 20 requirement is stated at the quick-start instead of only in
  the bottom Requirements section; a contents line was added and all code
  fences carry language tags.

### Known gap (deferred)

- **`process.exit` immediately after console output can truncate piped
  stdout** (`npx @uluops/setup | tee` may lose the tail of the summary).
  Converting the exit paths to `process.exitCode` requires an open-handle
  audit first — a lingering inquirer/stdin handle would turn a truncated
  log into a hung process, which is the worse failure. Tracked for its own
  pass; uninstall's filter-error path already rides `process.exitCode`
  (safe there: no prompt has run).

### Security

- **Uninstall path containment (CWE-22).** Manifest-supplied file names are
  now resolved and verified to stay inside the managed directory before any
  `unlink` — a hand-edited or foreign-written manifest entry containing
  `../` can no longer turn uninstall into an arbitrary-delete primitive
  (same-UID confused-deputy amplifier; security-analyst ship-gate finding).
  Escape attempts are refused by name; break-tested with traversal and
  absolute entries, outside files surviving.

## [0.11.0] - 2026-07-18

### Changed

- **Bumped the pinned MCP server versions to the current release contract:**
  `@uluops/ops-mcp` 0.9.1 → 0.11.0, `@uluops/registry-mcp` 0.2.18 → 0.3.5.
  These are the specs stamped into every harness config (`npx -y <spec>`), so a
  fresh setup install now resolves the current MCP servers — including the
  registry MCP's list-grain risk scalars + `analyzerStale` verdict-currency
  passthrough (registry-sdk 0.45.0) and the mcp-secure-server
  0.0.19-security hardening — instead of a six-week-old pin. Single source of
  truth: `src/lib/mcp-packages.ts`.
- **Bumped `@uluops/agent-metrics` 0.4.0 → 0.8.0** (exact pin): the installed
  metrics hook now carries run-scoped token attribution (`[run:]` tag →
  `run_id` on buffer entries → `--run` queries), symlink/TOCTOU hardening, and
  the CODEX guards. The hook a fresh install wires is the one current
  pipelines (pdl-executor Phase 4b `--run` collection) are written against.

## [0.10.0] - 2026-07-06

### Changed

- **Bumped the pinned MCP server versions to the current release contract:**
  `@uluops/ops-mcp` `0.5.0` → `0.9.1`, `@uluops/registry-mcp` `0.2.14` → `0.2.18`.
  These are the specs stamped into every harness config (`npx -y <spec>`), so a
  fresh setup install now resolves the tracker/registry MCP servers users are
  actually tested against — including the dataset-export-era tracker tooling — instead
  of a months-old pin. Single source of truth: `src/lib/mcp-packages.ts`.
- **Codex agent assets regenerated to `gpt-5.5`** (all 23 `assets/codex/agents/*.toml`
  bumped `gpt-5.3` → `gpt-5.5`, with refreshed scoring-calibration examples).

## [0.9.9] - 2026-06-17

### Added

- **Optional `--username` step.** Offers to set a registry username during setup —
  the one-time prerequisite for creating/publishing definitions — via native
  fetch `PATCH /auth/profile` with the resolved api key (no SDK dependency).
  Allow, never force: `--username <slug>` sets it non-interactively; an
  interactive run prompts once (Enter skips); non-interactive runs with no flag
  skip silently. Failures warn and never abort setup.

### Changed

- **Bumped MCP pins** in `src/lib/mcp-packages.ts`:
  - `OPS_MCP_VERSION` 0.4.7 → **0.5.0** — adds the `update_profile` tool (set/confirm registry username from an MCP client).
  - `REGISTRY_MCP_VERSION` 0.2.13 → **0.2.14** — raises the per-string cap so full definition YAML passes through direct MCP fields.

  Fresh `npx -y @uluops/setup` installs and harness reattestations after 0.9.9
  stamp these specs into Claude Code / Codex / Gemini / OpenCode configs,
  replacing the prior 0.4.7 / 0.2.13 pins.

## [0.9.8] - 2026-06-17

### Changed

- **Bumped MCP pins to current** in `src/lib/mcp-packages.ts`:
  - `OPS_MCP_VERSION` 0.4.4 → **0.4.7**
  - `REGISTRY_MCP_VERSION` 0.2.9 → **0.2.13** — picks up the `@uluops/registry-mcp@0.2.13` `get_language` `format` parameter (compact digest default | full), an MCP-layer transform that cuts the ADL signature-string payload substantially without dropping conditionals/enums/forbidden fields.

  Fresh `npx -y @uluops/setup` installs and harness reattestations after 0.9.8 will stamp these specs into Claude Code / Codex / Gemini / OpenCode harness configs, replacing the prior 0.4.4 / 0.2.9 pins. Existing installs need a re-attestation (`npx @uluops/setup`) to pick up the new specs — harness configs already on disk continue resolving the old versions.

  `@uluops/cli` install (`src/steps/cli.ts:56`) remains unpinned (`npm install -g @uluops/cli`) — intentional; the CLI is a user-installable global managed via `npm update -g`, not a harness-stamped MCP spec.

- **Dependency + toolchain bumps to current.** Two were breaking majors requiring code/config changes:
  - `@inquirer/prompts` 7.10.1 → **8.5.2** — v8 removed the `instructions` option on `checkbox`. Dropped the one usage in `src/cli.ts`; v8 auto-renders the equivalent "space to toggle, enter to confirm" help tip by default via `theme.style.keysHelpTip`, so behavior is preserved.
  - `typescript` 5.9.3 → **6.0.3** — TS 6.0 no longer auto-includes `@types/*` the way 5.x did, which broke the build with `Cannot find name 'process'` across every Node-importing module. Fixed by adding `"types": ["node"]` to `tsconfig.json`.
  - `commander` 12.1.0 → **15.0.0** (3 majors; CLI `--version`/`--help` parse verified), `@types/node` 22.19.15 → **25.9.3**, `tsx` 4.21.0 → **4.22.4**, `vitest` 4.1.8 → **4.1.9**.

Suite 360/360 pass on the bumped deps and pins. Published tarball validated via clean-room install before going live (shasum `fdc83ac0…`, identical npm↔local).

## [0.9.7] - 2026-06-08

### Changed

- **Bumped `OPS_MCP_VERSION` 0.4.3 → 0.4.4** in `src/lib/mcp-packages.ts`. Picks up the `@uluops/ops-mcp@0.4.4` ship: `validate_run` tool now accepts and previews `analysis_records` and `analysis_summary` (mirrors `save_run` shape), tool description advertises the new return fields (`would_create_analysis_records`, `would_create_analysis_summaries`), and the SDK dep moves to `@uluops/ops-sdk@3.2.2` for the matching wire-side forwarding + response parsing. The change cascades through the harness reattestation flow — fresh `npx -y @uluops/setup` installs and existing `npx @uluops/setup` reattestations after 0.9.7 will stamp `@uluops/ops-mcp@0.4.4` into Claude Code / Codex / Gemini / OpenCode harness configs, replacing the prior 0.4.3 pin. Harness configs already on disk continue resolving 0.4.3 until reattestation runs.

  Companion releases shipped same day: `ops-uluops-api@1.58.1` (dry-run completeness on `/runs/validate` + enriched Zod error envelope with `code`/`expected`/`received` per issue), `@uluops/ops-sdk@3.2.2`. Together these close the Codex friction surfaced on the 2026-06-08 foundations skill run where `validate_run` accepted runs that `save_run` later rejected on analysis-record shape. Tracker: `ops-uluops-api` `c29dd21e` (PRA-DRI/H — dry-run incomplete), `f5a04d90` (EPI-OPA/M — Zod error opacity); `ops-uluops-mcp` `6f3e5b4c` (SEM-VAL/M — analysis_records advertised as any[]), `a2dda4d5` (EPI-OPA/M — record_id maxLength undocumented). All four resolved with this wave.

  `REGISTRY_MCP_VERSION` remains 0.2.9 — no changes in this release.

## [0.9.6] - 2026-06-08

### Changed

- **Bumped MCP pins to pick up the live-tests T2 wave.** `src/lib/mcp-packages.ts`:
  - `OPS_MCP_VERSION` 0.3.1 → **0.4.3** — F10 `get_issue_history` description rewrite + dropped dead `include_diffs` parameter; F8 `get_analytics` `cross_project_patterns` placeholder note; @uluops/ops-sdk 3.0.4 → 3.2.1 (CWE-20 `.max()` bounds on history-event fields, BREAKING `IssueHistoryEnvelope` return shape for `getHistory` with `transitionType`/`revertedChangeId` tombstone fields); vitest dev pin 2.1.9 → 3.2.6 (closes CVSS 9.8 UI server file-read/exec); description-text anchor tests; `prepublishOnly` safety net added.
  - `REGISTRY_MCP_VERSION` 0.2.7 → **0.2.9** — @uluops/registry-sdk 0.30.2 → 0.31.1 (R12 envelope rewrite — `DependencyGraphResponse` recursive graph + `flat[]` + `totalCount` + `maxDepth`; `DependentsResponse` with `Dependent[].context`; CWE-674 pre-parse depth guard at `MAX_SAFE_GRAPH_DEPTH=50`; CWE-20 `.max()` bounds on `name`/`version`/`context`); `prepublishOnly` safety net added.

  Fresh `npx -y @uluops/setup` installs and harness reattestations after 0.9.6 will stamp these specs into Claude Code / Codex / Gemini / OpenCode harness configs, replacing the prior 0.3.1 / 0.2.7 pins. Existing installs need a re-attestation (`npx @uluops/setup`) to pick up the new specs — harness configs already on disk continue resolving the old versions.

  `@uluops/cli` install (`src/steps/cli.ts:56`) remains unpinned (`npm install -g @uluops/cli`) — intentional, since the CLI is a user-installable global tool managed via `npm update -g`, not a harness-stamped MCP spec. Users who want the 0.13.2 CLI run `npm update -g @uluops/cli` independently.

Suite 360/360 pass on the bumped pins.

## [0.9.5] - 2026-06-08

### Added

- **`--no-metrics` flag opts out of the agent-metrics hook install.** Threaded through `cli.ts` → `runSetup` → `configureMetricsStep`. When set, the metrics step short-circuits with `skippedReason: "no-metrics-flag"` before any I/O and emits a dim `Metrics hook skipped (--no-metrics)` line in the summary. The downstream `@uluops/agent-metrics` CLI prompt is also suppressed because its gate (`anyHookConfigured`) requires at least one harness with a configured hook. Closes the adoption-drift finding that the metrics install lacked an opt-out vocabulary for privacy- or compliance-sensitive environments; the bigger question (default opt-in vs opt-out, data-minimization surface, organizational consent) remains a roadmap item.

### Fixed

- **`--local-defs` README description corrected.** README line 140 said `Save definitions to ./uluops/ for review`, implying a review-only export. The flag actually does a project-scoped install — it redirects `installAgents/Commands/Skills` to write into `./uluops/agents/`, `./uluops/commands/`, etc. instead of the harness's home directory. CLI help text (`"Save agents/commands locally (./uluops/) for project isolation"`) was already correct; README now matches reality. Closes the adoption-drift finding that users could mistake the flag's purpose.

### Changed

- **`asset-catalog.ts` names the canonical-source-of-truth choice via `CATALOG_COMMANDS_DIR` constant.** Two hard-coded `"claude-code"` string literals in `getAgentCommands()` and `getWorkflowCommands()` were replaced by a single named constant with a comment explaining that `assets/claude-code/commands/` is the reference set rendered for all harnesses at install time. Other harnesses (codex, gemini-cli, opencode) do not ship parallel command-markdown trees — the listing is the catalog, not a per-harness manifest. Closes the PRA-MAT finding by making the intentional design choice explicit rather than implicit.
- **`hintPassword` split into pure `getPasswordHint(): string | null` + I/O wrapper.** The pure function returns the first applicable hint message (or null) and has zero I/O; the wrapper emits the hint via `console.warn` and remains the inquirer `validate` callback. Closes the PRA-MAT finding tangling computation with display. Both functions are exported (internal-only) for testing; 7 new direct tests on the pure path.

### Tests

- **4 new direct unit tests for `installMetrics` orchestration** in `src/test/metrics.test.ts`: the three no-hook-support short-circuit paths (`hooks` null, `toolsDir` null, `settingsPath` null) and the dry-run no-write contract. Previously `installMetrics` was only exercised indirectly via integration tests.
- **1 new test for `configureMetricsStep` `--no-metrics` short-circuit** asserting the skipped-via-flag outcome with no I/O attempted, even on a profile that fully supports hooks.

Test suite: 348 → **360 passing**.

## [0.9.4] - 2026-06-07

### Fixed

- **Quoted `description` in bundled `assets/codex/skills/uluops-operator/SKILL.md`.** The skill's YAML frontmatter contained `description: Use when operating inside UluOps from Codex: using UluOps MCP tools…` — the second unquoted colon (inside the description value) caused Codex's skill loader to throw `invalid YAML: mapping values are not allowed in this context at line 2` and silently skip the skill on startup. Every user installed via `@uluops/setup` ≤ 0.9.3 received the malformed file. The install summary's `✓ 1 skills → ~/.codex/skills/` line actively masked the failure — the skill landed on disk but never loaded. Wrapping the description in double quotes is the minimal fix; the value is unchanged.
- **Added bundled-asset frontmatter scanner** (`src/test/asset-frontmatter.test.ts`). Recursively enumerates every `.md` under `assets/`, extracts each file's YAML frontmatter, and asserts no frontmatter line contains more than one top-level (unquoted) colon. Catches the same class of bug for any future asset addition — the scanner is structural, not allow-listed to a specific file. The current asset surface (76 markdown files across all four harnesses) clears the check.

## [0.9.3] - 2026-06-07

### Fixed

- **Bumped `REGISTRY_MCP_VERSION` 0.2.6 → 0.2.7** (`src/lib/mcp-packages.ts:27`) to pin every harness's MCP config at `@uluops/registry-mcp@0.2.7`. The new registry-mcp version pulls in `mcp-secure-server@0.0.15-security`, which closes a `top`/`whoami` false-positive in the COMMAND_INJECTION layer. Pre-fix symptom — calling `get_ecosystem_overview({ fields: ["topPerformers"] })` from Codex or Claude Code was rejected by layer 2 as `Top Process Monitor` before reaching the registry's subscription-tier check. The bug affected every harness simultaneously because the pinned spec lives in the shared `mcp-packages.ts` constants module — the same property that amplified the 0.2.5 silent-exit incident in 0.9.1. Verified end-to-end via Verdaccio: mcp-secure-server 0.0.15-security published locally → installed into registry-mcp → live regex probe confirmed `topPerformers` and friends pass through while real shell invocations remain blocked.

## [0.9.2] - 2026-06-07

### Fixed

- **Bumped `REGISTRY_MCP_VERSION` 0.2.5 → 0.2.6** (`src/lib/mcp-packages.ts:27`). The 0.9.1 pin to `@uluops/registry-mcp@0.2.5` exposed a silent-exit bug in that version's ESM entry-point guard — `argv[1] === fileURLToPath(import.meta.url)` returned false under `npx -y` symlink invocation, so `main()` never ran and the process exited 0 with no output on either stream. Every harness (Claude Code, OpenCode, Gemini CLI, Codex) inherited the broken pin from the shared spec constant and silently failed to connect to the registry MCP server post-setup. `@uluops/registry-mcp@0.2.6` resolves both sides of the entry-guard comparison through `realpathSync` before equality testing; the npx symlink case now succeeds.

### Known gap (deferred)

- **No npx smoke gate before config-write.** `runHealthCheck` in `src/commands/helpers.ts` probes the API endpoints, not the MCP binaries it's about to stamp into harness configs. A `npx -y <pinned-spec> --version` probe per server would have caught 0.2.5's silent-exit bug before setup declared success — the silent-exit symptom is structurally indistinguishable from a working server until a real handshake is attempted. Tracked for 0.9.3.

## [0.9.1] - 2026-06-07

### Changed

- **Pinned MCP server versions stamped into every harness config.** All four harness writers now emit `@uluops/ops-mcp@0.3.1` and `@uluops/registry-mcp@0.2.5` in their `npx -y …` argument lists instead of bare package names. Pinning makes a `@uluops/setup` release self-contained — what users get on first MCP launch is the exact combination the setup release was tested against, regardless of when later MCP server versions ship. A downstream regression in `@uluops/ops-mcp@0.3.2` or `@uluops/registry-mcp@0.2.6` cannot silently land on a setup user the day after publish; the next setup release picks up the new combination explicitly. Surfaced on 2026-06-07 when `@uluops/registry-mcp@0.2.4` shipped with a stale `@uluops/definition-factory` dep that blocked external connections — without pinning, every setup user picked up the broken version automatically on the first `npx -y` resolution.
- **Single source of truth for MCP package + version constants** (`src/lib/mcp-packages.ts`). `OPS_MCP_PACKAGE`, `OPS_MCP_VERSION`, `OPS_MCP_SPEC`, `REGISTRY_MCP_PACKAGE`, `REGISTRY_MCP_VERSION`, `REGISTRY_MCP_SPEC` exported from one module. Each harness writer (`config-merger.ts` for Claude Code / Gemini CLI, `opencode.ts`, `codex.ts`) imports the spec constants instead of literal strings. A version bump is now one edit in one file; the prior layout had three independent literal sites that could drift. The npm availability probe still uses the bare package names (`MCP_PACKAGES`) — that probe asks "does this name exist on the registry," not "does this version exist," so a temporary registry blip on an older version cannot fail setup when the latest version is reachable.

## [0.9.0] - 2026-06-07

### Added

- **Codex promoted to stable.** `--all-detected` (and the interactive multi-select checkbox) now includes Codex when `~/.codex/` exists on disk, matching the relational promise made by the other three stable harnesses (Claude Code, OpenCode, Gemini CLI). Previously `codexProfile.status = "experimental"` filtered Codex out of `detectHarnesses()`, so a WSL user with all four harnesses installed had to run `npx @uluops/setup --harness codex` separately to pick it up — silently defeating the multi-target install positioning. The HarnessNotTestedError surface is preserved as a structural slot for the next experimental scaffold; its message now lists all four stable harnesses.
- **Codex MCP config writer auto-approves read-side tools.** First-time installs now seed `[mcp_servers.uluops-tracker.tools.<NAME>]` and `[mcp_servers.uluops-registry.tools.<NAME>]` blocks with `approval_mode = "approve"` for every `sideEffects: "read"` tool exported by `@uluops/ops-mcp` and `@uluops/registry-mcp` (29 tracker reads + 32 registry reads). Without these, Codex prompts the user on every read call — making interactive sessions hostile to inspection workflows that the harness was specifically promoted to support. Write-side tools (`save_run`, `bulk_update_status`, `publish_definition`, etc.) are deliberately NOT seeded, so state-changing operations retain a per-call approval gate.

### Changed

- **Codex TOML uses bare keys, not JSON-quoted keys.** `[mcp_servers.uluops-tracker]` rather than `[mcp_servers."uluops-tracker"]`. Both are valid TOML (hyphens are permitted in bare keys per the TOML v1.0.0 spec), but the unquoted form is what Codex's own writer emits — matching it keeps re-merge diffs minimal for users who interleave `npx @uluops/setup` with Codex's interactive config edits. The merge logic accepts either form on read so existing 0.8.x-installed configs are upgraded in place without re-quoting; the strip step continues to match both quoted and unquoted variants.
- **Re-install preserves user-customized tool approvals.** When the merge detects ANY `[mcp_servers.<SERVER>.tools.*]` block already present under one of the UluOps server names, it treats the whole tools surface for that server as user-managed and skips seeding — leaving denials, additions, and write-tool approvals untouched. A re-install over a hand-tuned config replays only the main + env blocks (with the current API key + canonical package args), preserving every per-tool choice the user made between installs.

### Known issues (deferred from 0.8.1)

- **Gemini settings.json double-write race** (`src/harnesses/gemini-cli.ts`). Still tracked for a future patch — fix is to extend `HookStrategy` with an optional `installWithMcp` that coalesces the MCP-config write and the hook-settings write into a single atomic boundary.

## [0.8.1] - 2026-06-07

### Added

- **API key persistence on signup and first-key-via-flag/prompt runs.** `signup()` previously returned a freshly-minted key that was embedded in MCP config blocks but never written to `~/.uluops/credentials.json` — the file `@uluops/cli` and the SDK read first when resolving keys. A new user running `npx @uluops/setup --signup` without `--shell` (default off) would open a fresh terminal and discover their account did not exist as far as `ulu` was concerned, with no recovery path short of minting another key. `initContext` now captures `hasCredentialsFile()` before auth runs and calls the new `writeCredentialsFile(apiKey, { email, source })` exporter after a successful signup OR when no prior credentials file was found. File is created with mode `0o600` under a `0o700` parent dir; merging into an existing file preserves any non-`default` profiles. Round-trip with `readCredentialsFile` verified in `src/test/auth.test.ts` (7 new tests).

### Security

- **Bumped vitest 3.2.4 → 4.1.8** to close GHSA-5xrq-8626-4rwp (CVSS 9.8 — unauthenticated arbitrary file read/exec via Vitest UI server). devDependency only; npm-published artifact (controlled by `files` glob) was never exposed, but local dev/CI machines running `npm test` were. `npm audit` now reports 0 vulnerabilities. 340/340 → 345/345 tests pass on the new major.
- **Atomic-write symlink race closed** (`src/lib/atomic-write.ts`). Temp filenames are now `${path}.uluops-tmp.${randomBytes(8).hex}` (unpredictable) instead of the fixed `.uluops-tmp` suffix, and `writeFile` opens with `flag: "wx"` (O_CREAT|O_EXCL) so a pre-positioned symlink or file at the temp path causes an atomic failure instead of a follow-through write to the attacker's target. CWE-377 resolved.
- **Shell profile permission preservation** (`src/steps/shell.ts`). The update-block, append-new-block, and remove-block paths now all pass `{ mode: 0o600 }` to `atomicWrite`. Previously, rewriting an existing `~/.zshrc` that contained the UluOps fence downgraded the file from whatever mode it had (often `0o600` on hardened dotfiles) to the umask default (`0o644`/`0o666`), exposing any other secrets in the profile to group/world readers. CWE-732 resolved on three call sites.
- **`writeSettings` mode tightened** (`src/lib/settings-merger.ts:117`). Now passes `{ mode: 0o600 }`, matching the security level `config-merger.writeConfig` already applied to MCP config files. Aligns the hook-settings write path with the rest of the credential-bearing file writes.

### Removed

- **Backup machinery deleted** — `backupFile` from `src/lib/file-ops.ts`, `getBackupDir` from `src/lib/paths.ts`, internal `backupConfig`/`backupProfile` helpers from `src/steps/mcp.ts` and `src/steps/shell.ts`, plus the related test block. The mechanism wrote timestamped `.bak` copies into `~/.uluops/backups/<harness>/` on every install/uninstall, but **no code path in the package ever read them** — backups were forensic-only archaeology that accumulated unboundedly with each install. Recovery was always intended to flow through the manifest's `partial: "<step>"` marker plus idempotent re-run (the path documented in the README), which remains in place. Aligning implementation with the README's actual recovery promise removes ~80 lines of unused-by-the-tool code and closes the unbounded disk accumulation issue.

### Known issues (deferred)

- **Gemini settings.json double-write race** (`src/harnesses/gemini-cli.ts`). `installMcp` and `installMetrics` both read-merge-atomic-write the same `~/.gemini/settings.json` file sequentially with a tool-file copy in between (Gemini's vendor consolidated MCP config and hook settings into one file; Claude Code's two-step sequence was extended mechanically without recognizing the invariant collapse). A process kill or ENOSPC between the two writes leaves Gemini with MCP-but-no-hooks while the manifest, saved post-loop, has no record of partial state. Tracked for v0.9.0 — fix is to extend `HookStrategy` with an optional `installWithMcp` that coalesces both writes into a single atomic boundary.

## [0.8.0] - 2026-06-07

### Added

- **Multi-target install — one invocation, every detected harness.** `@uluops/setup` is positioned as the zero-friction installer for any agentic stack a user has. Before this release, a user with Claude Code + Codex + Gemini CLI on the same machine had to run setup three separate times, repeating the API-key resolution, signup decision, npm-availability probe, and health check on every invocation. That contradicted the positioning the moment a user had two harnesses. New CLI surface:
  - `--harness all` and `--all-detected` install into every detected stable harness in one run.
  - `--harness claude-code,codex` installs into a specific comma-separated subset.
  - Interactive multi-detection now uses a `@inquirer/prompts/checkbox` with every option checked by default — the "install everywhere" case is a single Enter press; uncheck entries with space to install into a subset.
  - Non-interactive multi-detection preserves today's first-detected behavior to keep CI scripts predictable; CI users opt in to multi-install explicitly with `--all-detected`.
  - `--harness <single-name> --all-detected` is a conflicting-flags error that fails fast with no state touched.
  - `--harness all` with zero detected falls back to the default (`claude-code`) so the landing-page "just run npx @uluops/setup" promise is preserved.
- **Per-target failure isolation.** One harness failing does not abort the others. The orchestrator splits each per-harness step into its own `try`/`catch`; a failing harness lands as `failed` (operational error) or `declined` (user-rejected conflict prompt) in the per-harness summary while siblings install cleanly. The new `HarnessManifest.partial` field records which step threw when a post-MCP-success step (agents, commands, skills, metrics) fails — earlier steps' file lists are preserved so `--verify` and `--uninstall` operate on honest state.
- **4-tier exit-code classifier (spec §7.5).** Exit 0 when every harness succeeded, every harness was declined, or the run was a no-op (user unchecked everything on the prompt). Exit 1 only when at least one harness failed operationally (EACCES, ENOSPC, parse error, etc.). User-rejected conflict prompts no longer poison the exit code — CI scripts wrapping `--harness all` only fail on actionable errors.
- **Multi-harness summary block with per-status icons.** New unified rendering in `src/lib/display.ts` produces a `[<Harness>] installed/failed/skipped` line per target with ✓/✗/⊘/⚠ icons, partial-state markers, and a per-failure `Re-run: npx @uluops/setup --harness <name>` hint. The combined restart instruction at the end names every successfully-installed harness. Single-harness runs preserve today's `Setup complete!` banner format exactly (regression baseline).
- **`--uninstall --harness <name>` filter (symmetric to install).** Uninstall now accepts the same syntax as install: single name, comma-separated subset, `all` sentinel, `--all-detected` synonym, with the same fail-fast flag-conflict detection. Subset uninstall removes only the named harnesses, updates the manifest in place (instead of deleting it), and **preserves shared infrastructure** — the global `@uluops/cli`, `@uluops/agent-metrics`, and shell-profile export are only removed on a full uninstall, since remaining harnesses still need them. Unknown harness in the filter fails fast with an error message listing what IS in the manifest so the user can correct typos.
- **`--verify` partial-install warning.** When the manifest records `partial: "<step>"` on a harness entry, verify surfaces a `[<Harness>] partial install — failed at "<step>"` row with a re-run hint. The per-file checks still run because the recorded lists are honest — the warning adds context about why a re-run is needed. Verify exits non-zero on partial state — partial isn't "passes", it's "incomplete".
- **Full Codex harness implementation** (lifted from scaffold to first-class support). Real TOML `mcp_servers` write/read/remove with nested table + env subtable handling, plus a skills install step delivering `ULUOPS_OPERATOR` under `~/.codex/skills`. Codex is still flagged `status: "experimental"` so it's excluded from `--all-detected` detection; opt in explicitly with `--harness codex`.

### Fixed

- **`installAgents.files` now tracks only successfully-copied files.** Previously returned the source `readdir` listing including failed files — so a failed copy ended up in `manifest.agents[]` even though the file was never on disk. Subsequent `--uninstall` would attempt to remove a never-written file (harmless but noisy), and `--verify` falsely reported drift. Aligned with `installCommands`/`installSkills` which already only push to their files lists inside the try-block. Prerequisite for the multi-target install partial-state contract (the manifest treats `agents`/`commands`/`skills` as the authoritative list of what's on disk; all three installers must honor that).
- **`src/cli/select-harnesses.ts` added to the package tarball.** The Phase 2 selection module was missing from `package.json`'s `files` glob — the unit suite imported from source so vitest passed, but the published tarball would have shipped a broken `cli.js` with an unresolvable `ERR_MODULE_NOT_FOUND` import. Caught by the docker test substrate on its first multi-target scenario run. Fixed by adding `dist/cli/**` to the `files` field.

### Internal

- **New module structure** for the multi-target orchestration:
  - `src/commands/per-harness.ts` — `PerHarnessResult` type + `classifyExit` 4-tier classifier (extracted from `setup.ts` so `display.ts` can import the type without circular dependency).
  - `src/commands/errors.ts` — typed `ConflictRejectedError` (replaces `process.exit(0)` in `checkConflicts` so the per-harness loop can catch and continue).
  - `src/cli/select-harnesses.ts` — pure selection logic for the §5 behavior matrix (prompt callback injected for testability; cli.ts wires the real `@inquirer/prompts/checkbox`).
  - `src/commands/uninstall-filter.ts` — pure filter parser + validator mirroring the install-side syntax.
- **`runSetup` restructured** into outer (once-per-run: `initContext`, install-lock, manifest load) and inner (per-harness: conflict check, MCP, agents, commands, skills, metrics) phases plus once-per-run-after globals (CLI install, agent-metrics CLI install gated on aggregate `anyHookConfigured`, health check, shell, single `saveManifest`). Each iteration reads its own slice of `existingManifest?.harnesses[harnessName]` for drift detection — no cross-iteration state reuse.
- **`HarnessManifest.partial?: PartialStep | null`** additive field with `isNewManifest` validation when present. Absent on pre-multi-target manifests (assumed fully installed). Re-runs against a partial entry re-prompt `checkConflicts` (gated on `existingHarness.partial == null`) so the safety check isn't bypassed on the recovery path.
- **Suite: 240 → 340 tests (+100):**
  - `src/test/select-harnesses.test.ts` (26) — every row of the §5 behavior matrix.
  - `src/test/per-harness.test.ts` (10) — every row of the §7.5 4-tier exit-code table.
  - `src/test/display-summary.test.ts` (10) — single-harness regression baseline + multi-harness mixed-outcome rendering + partial entry + all-declined + `maskKey` behavior; captures stdout, strips ANSI, asserts on substrings.
  - `src/test/uninstall-filter.test.ts` (16) — CLI matrix + conflict detection + unknown-harness validation + edge cases.
  - `src/test/verify.test.ts` (+2) — partial-install warning emitted; absent partial field does NOT emit the warning row.
  - `src/test/agents.test.ts` (+1 assertion) — failed file not in `installedFiles`.
- **Docker test substrate: 12 → 16 scenarios:**
  - `multi-all-detected` — 3 detected harnesses install in one invocation; manifest aggregates all three.
  - `multi-explicit-subset` — `--harness claude-code,codex` honors explicit list when 4 harnesses detected; user-typed order preserved; no cross-harness contamination.
  - `multi-flag-conflict` — `--harness codex --all-detected` exits non-zero, no state touched.
  - `multi-non-interactive-default` — CI compatibility: `--yes` + multi-detect preserves first-detected + dimmed notice.
  - `multi-harness-all-zero-detected` — `--harness all` with no detection falls back to claude-code.
  - `multi-mcp-fail-one` — sabotages opencode (pre-create `opencode.json` as a directory → EISDIR), asserts failure isolation: siblings install, exit 1, per-harness summary surfaces failure + re-run hint, opencode absent from manifest.
  - `multi-verify-partial` — installs, sabotages manifest to set `partial: "agents"` (with recomputed contentHash), runs `--verify`, asserts partial warning row + non-zero exit + per-file checks still ran.
  - `multi-uninstall-subset` — installs 3 harnesses, `--uninstall --harness opencode`, asserts opencode removed + others preserved + manifest updated (not deleted) + globals-preservation notice.
  - `multi-uninstall-unknown-harness` — install claude-code, `--uninstall --harness opencode`, asserts non-zero exit + error names unknown harness + lists manifest contents + state untouched.

### Breaking changes

- `runSetup` programmatic signature: `harness: string` → `harnesses: string[]`. The CLI is the only documented caller; internal callers (if any) need a one-line change to wrap their single-harness invocation in `[harnessName]`.

### Spec / process

This release ships against a specification authored and reviewed via the pre-implementation pipeline:
- **Spec:** `plans/multi-harness/setup-multi-target-install-spec-v0_1_0.md` (v0.2.2, Option A — multi-select checkbox + `--all-detected` + comma-split — locked in after pre-implementation pipeline produced architect / docs-validator / assumption-excavator reviews; persona-evidence claim was rewritten to ground in product-positioning consistency after the assumption-excavator surfaced the unsourced claim).
- **Checklist:** `plans/multi-harness/setup-multi-target-install-checklist-v0_2_1.md` tracks each phase with gates between them; every checked item maps to a commit on `feature/multi-target-install`.

## [0.7.1] - 2026-06-05

### Fixed

- **`@uluops/agent-metrics` global-install detection no longer false-positives under `npx`.** v0.7.0's `defaultAgentMetricsExecutor.detect` ran `spawnSync("agent-metrics", ["--version"])` to decide whether to skip the global install. But `@uluops/agent-metrics` is a runtime dependency of `@uluops/setup` itself (used by `findMetricsSource` to resolve files to copy), so when setup runs under `npx @uluops/setup`, npx prepends its transient cache `.bin/` to PATH for the spawned process — the bin resolves there even when the user has nothing installed globally. Detect returned "0.4.0", setup reported "already installed — no change", user hit `command not found` after npx exited. Detect now queries npm directly via `npm ls -g --depth=0 --json` and parses the result, answering the actual question ("is it in the user's global install") instead of a PATH-resolution proxy. Pure JSON-parsing logic split out as `parseGlobalAgentMetricsVersion` for direct unit coverage. 5 regression tests added covering: package-present, package-absent (empty + no-deps shapes), unrelated-deps-only, version-field-missing, and unparseable-stdout. The companion `@uluops/cli` flow does NOT have this bug because setup doesn't depend on `@uluops/cli` transitively; its detect is left as-is.
- **`--help` and `--uninstall` now work for users with a malformed `XDG_CONFIG_HOME`.** The opencode harness module previously ran a module-load IIFE that threw on a non-absolute or traversal-containing `XDG_CONFIG_HOME` — and the throw fired during `harnesses/index.ts` imports for every CLI entry point, blocking the user from running the very commands they would need to recover. Validation is now deferred to harness selection: the module loads with a fallback path, the error is captured, and `assertOpencodeEnvironment()` is invoked from `getProfile("opencode")` only when the user actually targets opencode. Selecting an unrelated harness (or running `--help`, `--uninstall` of claude-code, etc.) is now unblocked. Surfaced by ship-pipeline code-auditor on `uluops-setup` run #19 as PRA-CON/H.
- **`checkMcpPackageAvailability` now surfaces the real network failure reason** instead of a literal "unknown" string. The previous `?? "unknown"` fallback could put `unknown` into the missing-packages list, producing the unactionable warning `npm packages not found in registry: unknown`. Per-index correspondence between `Promise.allSettled` results and `MCP_PACKAGES` is now asserted directly; on rejection (DNS, timeout, TLS, etc.) the package name is annotated with `(network: <reason>)`, on non-2xx the bare package name is used. Surfaced as STR-INC/H.
- **Empty `harnesses: {}` is no longer accepted as a valid manifest.** `isNewManifest` previously iterated `Object.values(harnesses)` and vacuously returned `true` for the zero-entry case. A truncated/partial write produced a file that loaded "successfully" — then uninstall would iterate zero harness entries, delete the manifest, and report `UluOps has been removed` while leaving every MCP config, agent, hook, and shell export in place. `isNewManifest` now requires at least one harness entry. Surfaced as SEM-COM/H.
- **`validateManifest` no longer emits a false "Cannot read manifest file" warning when the manifest came from legacy.** `loadManifest` migrates a legacy manifest in memory without writing it back to the new location, but `validateManifest` hardcoded `getManifestPath()` (new) for the hash check — the read failed on every uninstall after migration, training users to ignore real corruption signals. The hash verification now reads whichever manifest file actually exists (new path tried first, legacy as fallback) and silently skips when neither is on disk. The "modified since installation" hash-mismatch warning is preserved for the genuine tamper case. Surfaced as SEM-INC/H.
- **`npm install -g` and `npm uninstall -g` now timeout after 5 minutes.** Both `defaultExecutor` (in `src/steps/cli.ts`) and `defaultAgentMetricsExecutor` (in `src/steps/agent-metrics-cli.ts`) called `spawnSync` without a `timeout` option. A corporate proxy stall, registry slow-response storm, or a lifecycle script awaiting input could block setup indefinitely with no recovery path other than `^C`. Both executors now use a 5-minute upper bound, and the `detect` paths use a 30-second bound. Timeout-driven SIGTERM produces a clear `npm install exceeded 300s timeout and was terminated` error instead of a misleading exit-code failure. Surfaced as SEM-COM/H.
- **Windows/WSL path resolution for `@uluops/agent-metrics`.** `findMetricsSource` in `src/steps/metrics.ts` accessed `new URL('.', resolved).pathname` to derive the package root from `import.meta.resolve`. On Windows (including WSL when a path surfaces through a Windows mount), `.pathname` yields `/C:/path/...` — the leading slash before the drive letter is invalid, the subsequent `readFile(pkgRoot/package.json)` fails, and `findMetricsSource` returns `null` with `version: null`, defeating verify's drift detection. Now uses `fileURLToPath(resolved)` from `node:url`, which handles drive letters correctly. Surfaced as SEM-COR/H.
- **`acquireInstallLock` now creates the parent `~/.uluops/` directory before the atomic lock-dir mkdir.** First-time users with no `~/.uluops/` on disk hit `ENOENT: no such file or directory, mkdir '/home/.../.uluops/install.lock'` from `acquireInstallLock` because the lock-dir mkdir uses `recursive: false` (intentional — `mkdir` atomicity is the lock primitive) and ENOENT on the missing parent is not the same as EEXIST on the lock itself. The parent is now pre-created with `recursive: true` while the lock-dir mkdir keeps its atomicity contract. Surfaced by the new `docker/scenarios/fresh-install.sh` substrate on its very first run against a clean WSL-shaped Ubuntu container — exactly the bug class that local `npm test` cannot reproduce because dev machines always have `~/.uluops/` from prior runs. Regression test pinned at `src/test/install-lock.test.ts`.

### Internal

- 17 new regression tests across the affected modules:
  - 5 for the `agent-metrics` detect fix (covering present/absent/unrelated-deps/missing-version/unparseable-stdout shapes of `npm ls -g --json`).
  - `src/test/config-merger.test.ts` — `checkMcpPackageAvailability` rejection-reason annotation + bare-package-name on registry miss (2 tests, mocked `fetch`).
  - `src/test/manifest.test.ts` — empty-harnesses rejection + legacy-only validate no-false-warning + hash-mismatch tamper detection (3 tests).
  - `src/test/cli.test.ts` — `summarizeSpawnResult` SIGTERM-timeout recognition + stderr-on-non-zero + clean-exit ok-path (3 tests, real subprocesses with tight timeouts).
  - `src/test/harnesses.test.ts` — opencode module-load no-throw under invalid XDG + `assertOpencodeEnvironment` throws on demand + claude-code selection unaffected (3 tests with `vi.resetModules`).
- `summarizeSpawnResult` exported as `@internal` from `src/steps/cli.ts` for direct test access to the timeout branch.
- `assertOpencodeEnvironment` exported from `src/harnesses/opencode.ts` and invoked from `getProfile` in the harness registry.
- 1 install-lock test for the missing-parent-dir regression on first-time users.
- Suite: 223 → 240 tests (+17).

## [0.7.0] - 2026-06-05

### Added

- **Process-level install lock.** `runSetup` and `runUninstall` now acquire `~/.uluops/install.lock/` before touching shared state. A second concurrent `npx @uluops/setup` (or `uluops-setup --uninstall`) running on the same machine now fails fast with a clear message naming the holding PID, hostname, and how long it has been running — instead of silently racing the read-merge-write windows on `~/.claude.json`, `~/.gemini/settings.json`, `~/.config/opencode/opencode.json`, `~/.claude/settings.json`, `~/.bashrc`/`.zshrc`, and `~/.uluops/manifest.json` (six surfaces, not the one originally identified). Surfaced by ship-pipeline code-auditor as AF-006 on `uluops-setup` run #19. Hand-rolled around `mkdir`-atomicity — no new runtime dependency. Lock metadata `{pid, hostname, startedAt}` is written inside the lock dir; stale locks are reclaimed when the holding PID is detected as dead (same host) or when the lock is older than 30 minutes (cross-host fallback). SIGINT/SIGTERM/uncaughtException all release the lock before exit. Dry-run is read-only and bypasses the lock.
- **`agent-metrics` CLI prompt.** Setup now offers to install `@uluops/agent-metrics` globally so the `agent-metrics` command is available on PATH after install — previously the package was copied into `~/.claude/tools/agent-metrics/` only so the SubagentStop hook could invoke `dist/hook.js`, but the `bin` entry never reached PATH and users hit `command not found` when trying to inspect captures. The prompt fires only when the metrics hook itself was configured (i.e., when there are captures to read). New `--with-agent-metrics-cli` and `--no-agent-metrics-cli` flags mirror the existing `--with-cli` / `--no-cli` pair. Non-interactive runs (`--yes`, `--api-key`, no TTY) skip the prompt and require the explicit flag to install. Manifest gains `agentMetricsCliInstalled` + `agentMetricsCliInstalledVersion`; uninstall reverses the global install only when this setup performed it (same ownership rule as `@uluops/cli`).

### Known limitations

- **Setup-vs-harness races remain unaddressed.** This lock excludes other `uluops-setup` processes only. If the user is actively using Claude Code, Gemini CLI, or OpenCode while running setup, the harness CLI may write to its own state file (e.g. `~/.claude.json`) concurrently with our read-merge-write, and those harness writes can still be lost. A future spec will address this via content compare-and-swap on the merge target. Mitigation today: close the harness CLI before running setup.

### Internal

- New `src/lib/install-lock.ts` (~220 lines) with `acquireInstallLock`, `LockHandle.release()`, `InstallLockHeldError`, signal-handler registration, and a test seam for handler reset.
- New `src/lib/paths.ts:getInstallLockDir()` reusing `getUluopsDir()`.
- 11 unit tests in `src/test/install-lock.test.ts` covering acquire/release, fail-fast on held lock, stale-by-dead-PID, stale-by-timeout, stale-by-corrupt-meta, stale-by-missing-meta, `waitMs` polling success and timeout, idempotent release, and cross-host lock semantics.
- 1 integration test in `src/test/install-lock-integration.test.ts` spawning two real child `node` processes against the compiled dist — true OS-level concurrency serializes as expected.
- `src/cli.ts` formats `InstallLockHeldError` with a hint about stale-lock auto-recovery rather than emitting a stack trace.
- New `src/steps/agent-metrics-cli.ts` mirrors `src/steps/cli.ts` — `AgentMetricsCliExecutor` interface with `detect`/`install`/`uninstall`, `installAgentMetricsCli` + `uninstallAgentMetricsCli`, executor injection for tests.
- New `configureAgentMetricsCliStep` helper in `src/commands/helpers.ts` carries the decision matrix and user-facing prompt; `runSetup` invokes it after `configureMetricsStep`, gated on `metricsResult.hookConfigured`.
- 11 unit tests in `src/test/agent-metrics-cli.test.ts` covering install (already-present, success, failure, post-install detect miss, dryRun) and uninstall (absent, present, post-uninstall recovery, persistent failure, dryRun).
- Suite: 200 → 223 tests (+23 total for this release — 12 from install-lock + 11 from agent-metrics-cli).

## [0.6.5] - 2026-06-05

### Fixed

- **`.gitignore` no longer clobbered when `.gitignore` exists but cannot be read.** The previous `addToGitignore` (`src/steps/mcp.ts`) wrapped the `readFile` call in a bare `catch {}` that unconditionally wrote a single-line file. `ENOENT` was the intended trigger — the catch path exists to create `.gitignore` when it doesn't exist yet — but `EACCES`, `EISDIR`, `EBUSY`, and transient I/O errors were silently treated the same way, destroying any existing user content. The new `ensureGitignoreEntry` helper discriminates `err.code === "ENOENT"` for the fresh-write path and warns-and-skips on all other read errors. Surfaced by ship-pipeline code-auditor as AF-002 on `uluops-setup` run #19. The function is now exported from `src/steps/mcp.ts` with an injectable `reader` parameter so the non-ENOENT-no-clobber contract is directly testable.
- **Shell-profile fence handling now collapses duplicate UluOps blocks** left by earlier buggy installs. `writeShellExport` and `removeShellExport` in `src/steps/shell.ts` used `content.indexOf(FENCE_END)` (first occurrence) while a code comment at line 45 explicitly claimed "use last FENCE_END after FENCE_START to handle duplicates". The mismatch meant: (a) on re-install, the new block replaced only the first half of a duplicate-block region, leaving a stale block — and its stale `ULUOPS_API_KEY` export — sitting below the new one; (b) on uninstall, the second block was never removed. Both sites now use `content.lastIndexOf(FENCE_END)`. Surfaced by code-auditor as a SEM-INC/H finding.

### Internal

- New `ensureGitignoreEntry` tests in `src/test/mcp.test.ts` covering ENOENT (file creation), append-to-existing, idempotency on already-present entry, and the regression guard — non-ENOENT read failure must not clobber existing content.
- New `writeShellExport` and `removeShellExport` tests in `src/test/shell.test.ts` covering the duplicate-fence-block scenario for both install and uninstall.
- Suite now 200 cases (+12).

## [0.6.4] - 2026-06-05

### Fixed

- **`validateKey()` now hits the correct self-identity endpoint.** Server
  validation called `GET /api/v1/registry/users/me` — the registry-api's
  public user-lookup route, which Zod-validates the path param as a UUID and
  returns `400 { id: ["Invalid uuid"] }` for the literal `me`. Endpoint has
  been wrong since the initial `feat: implement @uluops/setup zero-friction
  installer` (commit `70a01a2`); users hit it any time they ran setup with a
  freshly-minted key and no `--skip-validation`. Now points at
  `GET /api/v1/auth/me` (ops-uluops-api) and unwraps the
  `{ data: { email, ... } }` envelope. Five regression tests added covering
  URL, header, response unwrap, 401 path, 500 path, and network-failure path.

### Changed

- **Stopped stamping backend URLs into MCP host configs.** Previously
  `mergeUluopsMcp` (Claude) and the OpenCode harness wrote
  `ULUOPS_BASE_URL: "https://api.uluops.ai/api/v1"` for `uluops-tracker` and
  `ULUOPS_REGISTRY_URL: "https://api.uluops.ai/api/v1/registry"` for
  `uluops-registry` into every generated config. Both URLs are already
  resolved automatically by `@uluops/ops-mcp` / `@uluops/registry-mcp` via
  their bundled SDKs (prod by default), so stamping was redundant — and
  worse, would pin every user to a static URL that could go stale if our
  production endpoints ever shifted. The generated `env` block now contains
  only `ULUOPS_API_KEY`. Pairs with `@uluops/ops-mcp@0.2.1` which made
  `ULUOPS_BASE_URL` officially optional on the consumer side.

## [0.6.3] - 2026-06-05

### Changed

- **Setup now auto-detects the installed harness** when `--harness` was not passed explicitly. Previously the detection logic ran but its result was discarded — every default invocation wrote Claude Code-shaped config regardless of what was actually present. A Gemini-CLI-only user running `npx @uluops/setup` from the landing page no longer ends up with an inert `~/.claude/` tree.
  - One harness detected → use it silently (no message for Claude Code to keep the common case quiet; a dim "Detected … — using as target" line for the other harnesses).
  - Multiple harnesses detected → interactive runs prompt with a `select`; non-interactive runs (`--yes`, `--api-key`, no TTY) default to the first match and print a hint about `--harness`.
  - No harnesses detected → fall back to `claude-code` (preserves the landing-page "just works" promise for fresh installs).
  - `--harness <name>` passed explicitly → always honored, detection is skipped.

## [0.6.2] - 2026-06-05

### Changed

- **New users now get an "Are you creating a new account?" prompt as the first interactive question** instead of being dropped straight into an API-key input box. Default Y. Picking Y runs the email + password signup flow; picking n falls through to the existing API-key prompt. Eliminates the friction where the landing-page instruction (`npx @uluops/setup`) hit new users with a key prompt before they had any idea where to get a key.
- The new prompt is skipped automatically when the user has already provided a signal about who they are: `--api-key`, `--signup`, `--yes`, `ULUOPS_API_KEY` set in env, no TTY attached, or `~/.uluops/credentials.json` already on disk. Returning users see zero new prompts.
- `--signup` is preserved as an explicit override (skips the question, goes straight to signup) — useful for CI scripts or anyone who wants to bypass the confirm step.

### Added

- **`hasCredentialsFile()` exported from `steps/auth.ts`** — existence-only probe for `~/.uluops/credentials.json` used by the prompt-skip gate.

## [0.6.1] - 2026-06-05

### Changed

- **MCP package names switched to scoped `@uluops/*` form.** Setup now writes `npx -y @uluops/ops-mcp` and `npx -y @uluops/registry-mcp` into harness configs (Claude Code, Gemini CLI, OpenCode) instead of the legacy `uluops-tracker-mcp-client` / `uluops-registry-mcp-client` names. The MCP server names in config (`uluops-tracker`, `uluops-registry`) are unchanged — every `mcp__uluops-tracker__*` reference across the agent corpus keeps working. Only the npm package resolved by `npx` differs.
- **`checkMcpPackageAvailability` updated** to probe the new package names against the npm registry. Users who run setup before the two MCP packages are published will see the warning name the actual missing packages.

## [0.6.0] - 2026-06-05

### Added

- **Optional global `@uluops/cli` install during setup.** New `--with-cli` flag forces install without prompting; `--no-cli` forces skip. With neither flag, interactive runs prompt (default Y) and non-interactive runs (`--yes`, `--api-key`, no TTY) skip silently. The install step is best-effort — if `npm install -g` fails (permissions, nvm prefix surprise, network), setup surfaces a warning with the one-line cause and a manual install command, but the overall flow does not abort. If `ulu` is already on PATH, the step detects it and makes no changes. `manifest.cliInstalled` records ownership, so `--uninstall` removes the global package only when this setup installed it.
- **LICENSE file (MIT).** Aligns the setup package with the open-tooling stance for SDKs/CLIs/installers (proprietary surfaces remain in analytics/platform/tier-gate). `package.json` license field updated to `"MIT"` to match.

### Fixed

- **`dist/commands/**` was missing from the `files` field.** `cli.js` imports `runSetup`, `runUninstall`, and `runVerify` from `./commands/*`, but the `files` array shipped only `dist/cli`, `dist/lib`, `dist/steps`, and `dist/harnesses`. The v0.5.0 tarball crashed on first invocation with `ERR_MODULE_NOT_FOUND` before any user-visible output. v0.5.0 was never published to npm, so no consumers were affected.

### Changed

- **All `dependencies` and `devDependencies` pinned to exact versions** — removed caret ranges across the board (`@inquirer/prompts`, `@uluops/agent-metrics`, `chalk`, `commander`, `jsonc-parser`, and all dev tooling). Aligns this package with the UluOps-wide exact-pinning policy adopted 2026-06-01 in response to the RedHat-class supply-chain attack pattern.

## [0.5.0] - 2026-05-29

### Added

- **`hooksInstalledVersion` field on `HarnessManifest`** — records the agent-metrics version copied into the harness tree. The shared version ledger across the setup↔agent-metrics seam that the Confucius forecaster named as the missing piece.
- **`HarnessInstanceKey` type alias on `Manifest.harnesses`** — documents that today's `{profile.name}` keying assumes one install per profile, and names where future multi-instance support would extend.
- **`HarnessStatus` field on `HarnessProfile` (`"stable" | "experimental"`)** — `detectHarnesses()` now excludes experimental profiles so auto-detection never returns a profile that throws `HarnessNotTestedError`. Codex marked experimental; Claude Code, Gemini CLI, OpenCode marked stable. `getProfile()` still resolves experimental profiles so `--harness <name>` surfaces the explicit error.
- **`CLAUDE_HOOK_TYPES` and `DEFAULT_CLAUDE_HOOK_TYPE` exported** with anchor tests that surface drift in PR review. When Claude Code's hook schema evolves, the snapshot tests fail and point at downstream surfaces needing re-evaluation.

### Changed

- **`@uluops/agent-metrics` moved from `optionalDependencies` to `dependencies`** — it was always required for the headline metrics-hook feature; the optionality was a runtime-level skip for harnesses without hook support, not a declaration-level optionality. `installMetrics` still gracefully skips for OpenCode/Codex.
- **`copyToolFiles` now `rm -rf`s `dist/` before copying** — replaces instead of merges. Stale files from a previous agent-metrics version no longer persist on disk to shadow new files.
- **`verify` now reads the installed agent-metrics version** and compares it to the manifest's `hooksInstalledVersion`. Existence-only check is gone; drift surfaces as a verify failure with the version delta in the detail string.
- **`ULUOPS_HOOK_MARKER` renamed to `HOOK_OWNERSHIP_SIGNATURE`** and its value changed from `"tools/agent-metrics"` (path-coupled) to `"agent-metrics/dist/hook.js"` (suffix-based, path-independent). Existing hook commands match the new signature because all real commands end with this suffix; the rename makes the path/sentinel separation explicit in the type.
- **`getBackupDir` JSDoc** now discloses that backups cover config files only, not tool files in `~/.claude/tools/agent-metrics/`.

### Tracker

- Closes 11 of 12 Confucius-pair findings on this package. The remaining one (metrics-terminology overspecialization) is deferred — speculative rename pending the SubagentStop hook actually gaining non-metric responsibilities.

## [0.4.1] - 2026-05-29

### Fixed

- **agent-metrics dependency stuck at `^0.2.0`** — bumped to `^0.4.0` so `npx @uluops/setup` installs the v0.4.0 hook (slug-drop fix + explicit-tag-only detection). Previously, the caret range resolved to `>=0.2.0 <0.3.0`, silently excluding both v0.3.x and v0.4.x. Setup users were receiving a hook two minor versions behind npm. Closes the declarative form of the install.sh "stuck at v0.1.0" trap surfaced by Confucius analyst/forecaster runs on this package.

## [0.4.0] - 2026-05-04

### Added

- **Gemini CLI command support**: Commands, workflows, and pipelines now install as `.toml` files for Gemini CLI via transform-at-install (no per-harness asset duplication)
- **Pipelines namespace**: New `pipelines/` subdirectory for pipeline commands (ship, aristotle)
- **Agent transform-at-install**: Single source of truth for agent assets — frontmatter is transformed per harness at install time (Claude Code passthrough, Gemini CLI tool name mapping + envelope, OpenCode permission mapping)
- `anxiety-reader` agent added to starter pack (required by ship pipeline)

### Changed

- Agent assets flattened from `assets/agents/{harness}/` to `assets/agents/` (single source, -19K lines)
- `ship` pipeline moved from `workflows/` to `pipelines/` (correctly classified as PDL)
- `aristotle` pipeline moved from `workflows/` to `pipelines/` and regenerated from PDL source
- Pipeline assets regenerated from actual PDL sources (were incorrectly WDL-rendered)
- Commands install expanded to 3 subdirs: `agents/`, `workflows/`, `pipelines/`
- Starter pack: 23 agents, 23 agent commands, 3 workflows, 2 pipelines

### Fixed

- 30 validation issues resolved across 4 commits (type safety, test coverage, dead code, security)
- Manifest contentHash self-referential bug fixed
- `readCredentialsFile` now throws on malformed JSON instead of swallowing
- Dev dependency vulnerabilities resolved (picomatch, postcss, vite)
- Shell profile fence marker ordering guard added
- MCP config backups now timestamped to prevent overwrites
- Strict unused checks enabled in test tsconfig

## [0.3.0] - 2026-04-30

### Added
- Multi-harness architecture: OpenCode, Gemini CLI, and Codex harness profiles
- Slash command installation (agents + workflows) for Claude Code
- Agent metrics hook integration with SubagentStop event
- `--signup` flag for inline account creation (email + password)
- `--list` flag to preview available agents and workflows without installing
- `--verify` flag for installation health checks (manifest, files, API connectivity)
- `--local-defs` flag to install definitions in the project directory
- Harness aliases (`claude`, `oc`, `gemini`)
- Manifest-based installation tracking with per-harness state
- Atomic writes for all config file modifications
- Backup creation before config changes
- Dynamic agent/workflow catalog derived from assets at runtime

### Changed
- Renamed `/agents:validate` to `/agents:code-validate` for naming clarity
- Config files containing API keys now written with 0o600 permissions (owner-only)
- readConfig/readSettings now throw on malformed JSON instead of silently returning empty object
- Hook command paths are now quoted to handle spaces in installation paths
- .gitignore writes use atomic write pattern for crash safety
- Extracted display functions to dedicated module (cli.ts reduced from 758 to 647 lines)

### Fixed
- Package name misattribution in MCP availability check when fetch rejects
- Hardcoded TOOL_COUNT and AGENT_LIST replaced with dynamic asset scanning

## [0.2.0] - 2026-03-15

### Added
- Environment variable overrides for all paths
- Path probing and manifest validation
- Comprehensive test suite (140 tests across 18 files)
- Branded CLI banner

## [0.1.0] - 2026-03-01

### Added
- Initial release: zero-friction installer for Claude Code
- MCP server configuration (tracker + registry)
- Agent definition file installation
- API key resolution (flag, env var, credentials file, interactive prompt)
- Shell profile export with `--shell` flag
- `--uninstall` for clean removal
- `--dry-run` for previewing changes
