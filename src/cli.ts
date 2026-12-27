#!/usr/bin/env node

/**
 * The `uluops-setup` binary: parses flags with commander, resolves which
 * harnesses to target (selectHarnesses), and dispatches to one of four flows
 * — `--list` (printAgentList), `--verify` (runVerify), `--uninstall`
 * (runUninstall), or the default install (runSetup). Typed errors from those
 * flows are turned into exit codes and one-line messages here.
 */

import { Command, Option } from "commander";
import chalk from "chalk";

import { info, printAgentList } from "./lib/display.js";
import { getVersion } from "./lib/version.js";
import { isInteractive } from "./lib/interactive.js";
import {
  listHarnesses,
  detectHarnesses,
  detectExcludedExperimental,
  getProfile,
  HarnessNotTestedError,
} from "./harnesses/index.js";
import type { HarnessProfile } from "./harnesses/index.js";
import { InstallLockHeldError } from "./lib/install-lock.js";
import { runSetup } from "./commands/setup.js";
import { runUninstall } from "./commands/uninstall.js";
import { runVerify } from "./commands/verify.js";
import { ConflictRejectedError } from "./commands/errors.js";
import {
  selectHarnesses,
  HarnessSelectionError,
} from "./cli/select-harnesses.js";

async function main(): Promise<void> {
  const version = await getVersion();

  const program = new Command()
    .name("uluops-setup")
    .description(
      "Configure UluOps in your agent harnesses (Claude Code, Codex, Gemini CLI, OpenCode)",
    )
    .version(version)
    .option("--api-key <key>", "API key (skip prompt)")
    .option(
      "--signup",
      "Create a new account (email + password, no browser)",
    )
    // The value stays "claude-code" (selectHarnesses tells it apart from an
    // explicit flag via getOptionValueSource), but --help described it as the
    // default until 0.19.0 — the real default is detection: every detected
    // stable harness (a terminal run with several detected asks first).
    .addOption(
      new Option(
        "--harness <name>",
        `Target harness: ${listHarnesses().join(", ")} (aliases: claude, oc, gemini). Accepts comma-separated subset ("claude-code,codex") or "all" to install into every detected stable harness.`,
      ).default(
        "claude-code",
        "every detected stable harness; claude-code when none is detected",
      ),
    )
    .option(
      "--all-detected",
      "Every detected stable harness (with --uninstall: every harness in the manifest). Canonical form; equivalent to --harness all.",
      false,
    )
    .addOption(
      new Option(
        "--scope <mode>",
        'MCP config scope: "global" (the harness\'s user config, e.g. ~/.claude.json) or "local" (the project config, e.g. .mcp.json)',
      ).default("global", "global; a re-run keeps the recorded scope"),
    )
    .option(
      "--local-defs",
      "Copy agents/commands/skills into <project root>/uluops/<harness>/ instead of the harness home. A re-run without this flag keeps a harness's recorded location.",
      false,
    )
    .option(
      "--no-local-defs",
      "Install agents/commands/skills into the harness home, moving a harness recorded with --local-defs back. The old project tree is left in place and reported.",
    )
    .option(
      "--replace-newer",
      "Overwrite installed agents and commands even when they are newer than the bundled ones, or are your own files under the same name (kept by default)",
      false,
    )
    .option(
      "--replace-keys",
      "Write this run's API key to both MCP entries even when they hold different keys (kept by default)",
      false,
    )
    .option("--shell", "Write API key export to shell profile", false)
    .option(
      "--with-cli",
      "Install @uluops/cli globally without prompting",
    )
    .option(
      "--no-cli",
      "Skip @uluops/cli install without prompting (takes precedence over --with-cli)",
    )
    .option(
      "--with-agent-metrics-cli",
      "Install @uluops/agent-metrics globally without prompting",
    )
    .option(
      "--no-agent-metrics-cli",
      "Skip @uluops/agent-metrics install without prompting (takes precedence over --with-agent-metrics-cli)",
    )
    .option(
      "--no-metrics",
      "Skip the agent-metrics hook install (no hook configured, no tool files copied)",
    )
    .option(
      "--skip-validation",
      "Accept the API key without verifying it, and skip the API health check",
      false,
    )
    .option(
      "--list",
      "Show available workflows, pipelines and agents without installing",
    )
    .option("--verify", "Check existing installation health")
    .option(
      "--uninstall",
      "Remove what setup installed — files it recorded, MCP entries, the hook; never other files — for every harness in the manifest, or only --harness's. Keeps ~/.uluops/credentials.json",
    )
    .option(
      "--dry-run",
      "Show what would happen: no files written, no account created, no npm install",
      false,
    )
    .option(
      "--username <name>",
      "Set your UluOps username (your personal org's slug; required to publish) without prompting",
    )
    .option(
      "-y, --yes",
      "Skip every prompt and confirmation (stdin not being a terminal has the same effect)",
      false,
    );

  program.parse();
  const opts = program.opts<{
    apiKey?: string;
    username?: string;
    signup: boolean;
    harness: string;
    allDetected: boolean;
    scope: string;
    localDefs: boolean;
    replaceNewer: boolean;
    replaceKeys: boolean;
    shell: boolean;
    withCli?: boolean;
    cli: boolean;
    withAgentMetricsCli?: boolean;
    agentMetricsCli: boolean;
    metrics: boolean;
    skipValidation: boolean;
    list: boolean;
    verify: boolean;
    uninstall: boolean;
    dryRun: boolean;
    yes: boolean;
  }>();

  if (opts.list) {
    console.log();
    console.log(
      `  ${chalk.dim("⟨u⟩")} ${chalk.cyan.bold("ulu")}${chalk.bold("·ops")} v${version} — available agents and workflows`,
    );
    console.log();
    await printAgentList();
    info(`Install with: ${chalk.cyan("npx @uluops/setup")}`);
    console.log();
    return;
  }

  if (opts.verify) {
    await runVerify();
    return;
  }

  if (opts.uninstall) {
    // --harness / --all-detected on uninstall acts as a FILTER over the
    // manifest's recorded harnesses, not a selection over what's detected
    // on disk. Pass through the raw flag values; runUninstall delegates
    // parsing + validation to resolveUninstallFilter (which mirrors the
    // install-side conflict detection).
    await runUninstall({
      dryRun: opts.dryRun,
      harnessArg: opts.harness,
      harnessFromCli: program.getOptionValueSource("harness") === "cli",
      allDetected: opts.allDetected,
    });
    return;
  }

  if (opts.scope && opts.scope !== "local" && opts.scope !== "global") {
    console.error(
      chalk.red(
        `\n  Invalid --scope "${opts.scope}". Expected "global" or "local".\n`,
      ),
    );
    process.exit(1);
  }
  // Only an explicit flag overrides what the manifest recorded for a harness
  // (lib/scope.ts); the commander defaults must not look like a choice.
  const scope =
    program.getOptionValueSource("scope") === "cli"
      ? opts.scope === "local"
        ? "local"
        : "global"
      : undefined;
  // Three states: --local-defs (true), --no-local-defs (false), neither
  // (undefined: keep each harness's recorded location).
  const localDefs =
    program.getOptionValueSource("localDefs") === "cli" ? opts.localDefs : undefined;

  // Resolve harness selection through the pure selection module so the
  // matrix of (--harness, --all-detected, detection count, TTY) lives in
  // one tested place. cli.ts only wires the prompt and emit-info callbacks.
  const detected = detectHarnesses();
  // Name the exclusion: auto-detection only returns stable profiles, and a
  // user who can see an experimental harness installed reads silence as a
  // detection bug rather than a policy.
  for (const p of detectExcludedExperimental()) {
    console.log(
      chalk.dim(
        `  Detected ${p.displayName} (experimental) — excluded from auto-detection; opt in with --harness ${p.name}`,
      ),
    );
  }

  let harnessNames: string[];
  try {
    harnessNames = await selectHarnesses({
      harnessArg: opts.harness,
      harnessFromCli: program.getOptionValueSource("harness") === "cli",
      allDetected: opts.allDetected,
      detected,
      defaultHarness: "claude-code",
      isInteractive: isInteractive({ yes: opts.yes }),
      emitInfo: (msg) => info(chalk.dim(msg)),
      promptCheckbox: async (profiles: HarnessProfile[]) => {
        const { checkbox } = await import("@inquirer/prompts");
        const chosen = await checkbox({
          message:
            "Multiple harnesses detected. Which would you like to install into?",
          choices: profiles.map((p) => ({
            name: p.displayName,
            value: p.name,
            checked: true,
          })),
        });
        console.log();
        return chosen;
      },
    });
  } catch (err) {
    if (err instanceof HarnessSelectionError) {
      console.error(chalk.red(`\n  ${err.message}\n`));
      process.exit(1);
    }
    throw err;
  }

  // Resolve every name through getProfile up front. This catches typos
  // (e.g. `--harness claude-cod,codex`) before any state is touched and
  // surfaces the canonical "Available: ..." error. Aliases ('claude' →
  // 'claude-code') are normalized here as a side effect.
  let resolvedHarnesses: string[];
  try {
    resolvedHarnesses = harnessNames.map((n) => getProfile(n).name);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(chalk.red(`\n  ${msg}\n`));
    process.exit(1);
  }

  await runSetup({
    apiKey: opts.apiKey,
    username: opts.username,
    signup: opts.signup ?? false,
    scope,
    localDefs,
    replaceNewer: opts.replaceNewer,
    replaceKeys: opts.replaceKeys,
    shell: opts.shell,
    withCli: opts.withCli,
    cli: opts.cli,
    withAgentMetricsCli: opts.withAgentMetricsCli,
    agentMetricsCli: opts.agentMetricsCli,
    noMetrics: !opts.metrics,
    skipValidation: opts.skipValidation,
    dryRun: opts.dryRun,
    yes: opts.yes,
    harnesses: resolvedHarnesses,
  });
}

main().catch((err: unknown) => {
  if (err instanceof ConflictRejectedError) {
    // Single-harness path: user declined the conflict prompt. Exit 0
    // (today's UX — no error). The multi-harness orchestrator catches
    // this inside its loop and never lets it bubble to here when there
    // are siblings to install; this handler only fires when the declined
    // harness was the only target (the loop continues, finds nothing
    // installed, and... actually the loop swallows it before propagating,
    // so this handler is defense-in-depth for any future caller of
    // checkConflicts outside the loop). Either way: exit 0, no message.
    process.exit(0);
  }
  if (err instanceof HarnessNotTestedError) {
    console.error(chalk.yellow(`\n  ${err.message}\n`));
    process.exit(1);
  }
  if (err instanceof InstallLockHeldError) {
    console.error(chalk.yellow(`\n  ${err.message}\n`));
    // The recovery differs by case — a live holder is reclaimed after it
    // dies or ages out, an unverifiable one never is — so the hint comes
    // from the error, not from one sentence that is true of only the first.
    console.error(
      chalk.dim(
        err
          .recoveryHint()
          .split("\n")
          .map((l) => `  ${l}`)
          .join("\n") + "\n",
      ),
    );
    process.exit(1);
  }
  const msg = err instanceof Error ? err.message : String(err);
  console.error(chalk.red(`\n  Error: ${msg}\n`));
  process.exit(1);
});
