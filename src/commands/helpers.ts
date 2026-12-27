import chalk from "chalk";
import { join } from "node:path";
import { detect } from "../steps/detect.js";
import { signup } from "../steps/signup.js";
import { resolveApiKey, hasCredentialsFile, writeCredentialsFile } from "../steps/auth.js";
import { installMcp } from "../steps/mcp.js";
import type { McpResult } from "../steps/mcp.js";
import { installAgents } from "../steps/agents.js";
import type { AgentsResult } from "../steps/agents.js";
import { installCommands } from "../steps/commands.js";
import type { CommandsResult } from "../steps/commands.js";
import { installSkills } from "../steps/skills.js";
import type { SkillsResult } from "../steps/skills.js";
import { installMetrics } from "../steps/metrics.js";
import type { MetricsResult } from "../steps/metrics.js";
import { installCli, CLI_PACKAGE } from "../steps/cli.js";
import type { CliExecutor, CliInstallResult } from "../steps/cli.js";
import {
  installAgentMetricsCli,
  AGENT_METRICS_PACKAGE,
  AGENT_METRICS_BIN,
} from "../steps/agent-metrics-cli.js";
import type {
  AgentMetricsCliExecutor,
  AgentMetricsCliInstallResult,
} from "../steps/agent-metrics-cli.js";
import { writeShellExport } from "../steps/shell.js";
import { probeHookSupport } from "../lib/settings-merger.js";
import { localDefsRoot, ASSETS_DIR } from "../lib/paths.js";
import { listFilesRecursive } from "../lib/file-ops.js";
import { copyDefinition, type NewerDefinition } from "../lib/definition-stamp.js";
import type { HarnessManifest } from "../lib/manifest.js";
import { getHealthTimeout } from "../lib/health.js";
import { TRACKER_HEALTH_URL, REGISTRY_HEALTH_URL } from "../lib/api-urls.js";
import { ok, warn, fail, info } from "../lib/display.js";
import type { HarnessProfile } from "../harnesses/index.js";
import { ConflictRejectedError } from "./errors.js";
import { isInteractive, isNonInteractive } from "../lib/interactive.js";

/**
 * Decide whether to ask the user "Are you creating a new account?".
 * The prompt is the new-user friction-reducer — it should fire only when
 * the user has provided no other signal about who they are.
 *
 * Skip the prompt when:
 *  - the run is non-interactive (`--yes` or stdin is not a TTY; see
 *    lib/interactive.ts)
 *  - `--signup` is set (forces signup path)
 *  - `--api-key` or `ULUOPS_API_KEY` supplies a key — not because the run
 *    is non-interactive (it is not), but because the question is moot: the
 *    user has told us who they are
 *  - a credentials file already exists (returning user)
 */
async function shouldPromptForAccount(opts: {
  apiKey?: string;
  signup: boolean;
  yes: boolean;
}): Promise<boolean> {
  if (opts.signup) return false;
  if (opts.apiKey) return false;
  if (process.env["ULUOPS_API_KEY"]) return false;
  if (isNonInteractive(opts)) return false;
  if (await hasCredentialsFile()) return false;
  return true;
}

/**
 * Stands in for the key a signup would mint during a dry run. It is stamped
 * into in-memory config only (a dry run writes nothing) and never sent.
 */
const DRY_RUN_KEY_PLACEHOLDER = "ulr_dry-run-would-be-minted-at-signup";

/** Resolve API key via flag, env, file, signup, or interactive prompt. Returns env detection + key. */
export async function initContext(opts: {
  apiKey?: string;
  signup: boolean;
  skipValidation: boolean;
  yes: boolean;
  dryRun?: boolean;
}): Promise<{ env: Awaited<ReturnType<typeof detect>>; apiKey: string }> {
  const env = await detect();
  let apiKey: string;
  let resolvedEmail: string | null = null;
  // Capture before auth runs — a successful resolve via the credentials file
  // would otherwise create the appearance of "no prior file" after the fact.
  const credsExistedAtStart = await hasCredentialsFile();

  let creatingAccount = opts.signup;
  if (!opts.signup && (await shouldPromptForAccount(opts))) {
    const { confirm } = await import("@inquirer/prompts");
    creatingAccount = await confirm({
      message: "Are you creating a new UluOps account?",
      default: true,
    });
    console.log();
  }

  let credsSource: "signup" | "flag" | "prompt" = "flag";
  try {
    if (creatingAccount && opts.dryRun) {
      // A dry run changes nothing — and signup is not reversible: it
      // creates an account and mints a key we would not persist (a later
      // real run then answers "Email already registered"). Describe it,
      // prompt for nothing, call nothing (consumer-validate run #39,
      // wittgenstein F-2).
      info(
        "Would create your UluOps account (email and password prompts, then POST /auth/register and /auth/keys) — skipped in a dry run; no account or key was created",
      );
      apiKey = DRY_RUN_KEY_PLACEHOLDER;
      credsSource = "signup";
    } else if (creatingAccount) {
      if (isNonInteractive(opts)) {
        // Signup asks for an email and a password; with --yes or no TTY
        // nothing may prompt, so it cannot run. Say so rather than hang or
        // die on inquirer's raw cancellation.
        throw new Error(
          "--signup asks for an email and password, so it needs an interactive terminal (no --yes, stdin a TTY). Sign up at app.uluops.ai or run it in a terminal, then pass the key with --api-key.",
        );
      }
      info("Create your UluOps account\n");
      const auth = await signup();
      apiKey = auth.apiKey;
      resolvedEmail = auth.email;
      credsSource = "signup";
      ok(`Account created (${auth.email})`);
      ok(`API key generated`);
    } else {
      // Non-TTY must fall through to resolveApiKey's no-key error (which
      // names --api-key / ULUOPS_API_KEY) — prompting against a closed stdin
      // dies on inquirer's raw cancellation instead. Mirrors the isTTY guard
      // in shouldPromptForAccount.
      // resolveApiKey consults the flag, env var and credentials file
      // before it would prompt, so a supplied key never reaches the prompt.
      const auth = await resolveApiKey({
        apiKeyFlag: opts.apiKey,
        skipValidation: opts.skipValidation,
        interactive: isInteractive(opts),
      });
      apiKey = auth.apiKey;
      resolvedEmail = auth.email;
      credsSource =
        opts.apiKey || process.env["ULUOPS_API_KEY"] ? "flag" : "prompt";
      if (auth.email) ok(`Key validated (${auth.email})`);
      else if (opts.skipValidation) ok("Key accepted (validation skipped)");
      else ok("Key validated");
    }
  } catch (err) {
    fail(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }

  // Persist the key locally so @uluops/cli and the SDK can read it from disk.
  // Always write after signup (key was just minted, nothing else holds it).
  // Otherwise write only if there was no prior file — avoids churning
  // createdAt on every returning-user invocation.
  if (credsSource === "signup" || !credsExistedAtStart) {
    try {
      await writeCredentialsFile(apiKey, {
        email: resolvedEmail,
        source: credsSource,
        dryRun: opts.dryRun,
      });
      if (!opts.dryRun) {
        ok(
          `Credentials saved → ~/.uluops/credentials.json${opts.skipValidation ? " (key not verified)" : ""}`,
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      warn(`Could not save credentials to ~/.uluops/credentials.json: ${msg}`);
      // On signup, the warn() above is the ONLY surface that names the failure.
      // The key was just minted; if we don't persist it and don't surface it,
      // the user has no path back to it short of minting another one.
      // Print recovery context so the message is actionable, not just a flag.
      if (credsSource === "signup") {
        warn(
          "  Your key was generated but is not on disk for @uluops/cli to read.",
        );
        warn(
          "  It will be written into the MCP config entries this run creates next (the ULUOPS_API_KEY",
        );
        warn(
          "  value of the uluops-tracker and uluops-registry servers) — copy it from there,",
        );
        warn("  or pass --skip-validation --api-key <key> on the next run.");
      }
    }
  }

  return { env, apiKey };
}

/** Write MCP server entries to harness config and report warnings. */
export async function configureMcpStep(
  profile: HarnessProfile,
  apiKey: string,
  opts: { scope: "global" | "local"; dryRun: boolean; replaceKeys?: boolean },
): Promise<McpResult> {
  const res = await installMcp(profile, apiKey, opts.scope, opts.dryRun, opts.replaceKeys);
  ok(`MCP config → ${res.configPath} (2 servers)`);
  for (const w of res.packageWarnings) warn(w);
  if (res.keptKeys.length > 0) {
    warn(`The two MCP entries hold different API keys, so both were kept. Not this run's key: ${res.keptKeys.join(", ")} (--replace-keys writes this run's key to both)`);
  }
  if (res.replacedKeys.length > 0) {
    info(chalk.dim(`  ${opts.dryRun ? "Would replace" : "Replaced"} a different API key in: ${res.replacedKeys.join(", ")}`));
  }
  return res;
}

/**
 * Name what a definition step did not simply copy: newer files and files that are not the
 * bundled definition, which it kept or overwrote, and files it replaced that already had the bundled version
 * (a local edit there is gone, so it is said).
 */
function reportVersionOutcomes(
  noun: string,
  res: Pick<AgentsResult, "kept" | "replacedSameVersion" | "replacedNewer">,
  dryRun: boolean,
): void {
  const report = (verb: string, all: NewerDefinition[], hint: string): void => {
    const newer = all.filter((k) => k.installed !== null);
    const foreign = all.filter((k) => k.installed === null);
    if (newer.length > 0) {
      warn(`${verb} ${newer.length} ${noun}(s) newer than the ones bundled here${hint}:`);
      for (const k of newer) info(`    ${k.file}: installed ${k.installed ?? ""}, bundled ${k.bundled}`);
    }
    if (foreign.length > 0) {
      warn(`${verb} ${foreign.length} file(s) with the name of a bundled ${noun} that do not carry its version line${hint}:`);
      for (const k of foreign) info(`    ${k.file}: bundled ${k.bundled}`);
    }
  };
  report("Kept", res.kept, " (--replace-newer overwrites them)");
  report(dryRun ? "Would overwrite" : "Overwrote", res.replacedNewer, "");
  if (res.replacedSameVersion.length > 0) {
    info(
      chalk.dim(
        `  ${dryRun ? "Would replace" : "Replaced"} ${res.replacedSameVersion.length} ${noun}(s) with the same version but different content: ${res.replacedSameVersion.join(", ")}`,
      ),
    );
  }
}

/** Copy agent definitions from assets to harness directory. */
export async function installAgentsDefs(
  profile: HarnessProfile,
  opts: { localDefs: boolean; dryRun: boolean; replaceNewer?: boolean },
  prev?: string[],
  prevHashes?: Record<string, string>,
): Promise<AgentsResult> {
  const res = await installAgents(profile, opts.localDefs, opts.dryRun, prev, opts.replaceNewer, prevHashes);
  const parts: string[] = [];
  if (res.copied > 0) parts.push(`${res.copied} copied`);
  if (res.skipped > 0) parts.push(`${res.skipped} unchanged`);
  if (res.kept.length > 0) parts.push(`${res.kept.length} kept`);
  if (res.removed > 0) parts.push(`${res.removed} removed`);
  const dest = opts.localDefs
    ? `${await localDefsRoot(profile.name)}/agents/`
    : `${profile.paths.agentsDir.replace(process.env["HOME"] ?? "", "~")}/`;
  ok(
    `${res.copied + res.skipped + res.kept.length} agents → ${dest}${parts.length ? ` (${parts.join(", ")})` : ""}`,
  );
  reportVersionOutcomes("agent", res, opts.dryRun);
  // Per-file copy failures are non-fatal — surface them so the user knows
  // re-running setup will retry the unwritten files.
  for (const f of res.failures) {
    warn(`Failed to copy agent ${f.file}: ${f.error} — re-run setup to retry`);
  }
  return res;
}

/** Copy slash-command definitions from assets (harnesses that ship them: Claude Code, Gemini CLI). */
export async function installCommandsDefs(
  profile: HarnessProfile,
  opts: { localDefs: boolean; dryRun: boolean; replaceNewer?: boolean },
  prev?: string[],
  prevHashes?: Record<string, string>,
): Promise<CommandsResult> {
  const res = await installCommands(
    profile,
    opts.localDefs,
    opts.dryRun,
    prev,
    opts.replaceNewer,
    prevHashes,
  );
  if (res.skippedReason === "not-supported") {
    // Not "coming soon": until 0.19.0 this said so for every harness without
    // commands, including Codex, whose skill replaces them by design.
    info(
      chalk.dim(
        profile.paths.skillsDir
          ? `No slash commands for ${profile.displayName} — the uluops skill covers the workflows instead`
          : `No slash commands ship for ${profile.displayName}`,
      ),
    );
    return res;
  }
  const total = res.agentCommands + res.workflowCommands + res.pipelineCommands;
  const parts: string[] = [];
  if (total > 0) parts.push(`${total} copied`);
  if (res.skipped > 0) parts.push(`${res.skipped} unchanged`);
  if (res.kept.length > 0) parts.push(`${res.kept.length} kept`);
  if (res.removed > 0) parts.push(`${res.removed} removed`);
  const dest = opts.localDefs
    ? `${await localDefsRoot(profile.name)}/commands/`
    : `${profile.paths.commandsDir.replace(process.env["HOME"] ?? "", "~")}/`;
  ok(
    `${total + res.skipped + res.kept.length} commands → ${dest}${parts.length ? ` (${parts.join(", ")})` : ""}`,
  );
  reportVersionOutcomes("command", res, opts.dryRun);
  // Per-file copy failures are non-fatal — surface them so the user knows
  // re-running setup will retry the unwritten files.
  for (const f of res.failures) {
    warn(`Failed to copy command ${f.file}: ${f.error} — re-run setup to retry`);
  }
  return res;
}

/** Copy Codex-style skills from assets to the harness directory. */
export async function installSkillsDefs(
  profile: HarnessProfile,
  opts: { localDefs: boolean; dryRun: boolean },
  prev?: string[],
): Promise<SkillsResult> {
  const res = await installSkills(profile, opts.localDefs, opts.dryRun, prev);
  if (res.skippedReason === "not-supported") {
    return res;
  }
  const parts: string[] = [];
  if (res.copied > 0) parts.push(`${res.copied} copied`);
  if (res.skipped > 0) parts.push(`${res.skipped} unchanged`);
  if (res.removed > 0) parts.push(`${res.removed} removed`);
  const dest = opts.localDefs
    ? `${await localDefsRoot(profile.name)}/skills/`
    : `${(profile.paths.skillsDir ?? "").replace(process.env["HOME"] ?? "", "~")}/`;
  ok(
    `${res.files.length} skills → ${dest}${parts.length ? ` (${parts.join(", ")})` : ""}`,
  );
  for (const f of res.failures) {
    warn(`Failed to copy skill ${f.file}: ${f.error} — re-run setup to retry`);
  }
  return res;
}

/** Install the agent-metrics hook and tool files (harnesses with a hook strategy: Claude Code, Gemini CLI). */
export async function configureMetricsStep(
  profile: HarnessProfile,
  opts: { dryRun: boolean; noMetrics?: boolean },
): Promise<MetricsResult> {
  if (opts.noMetrics) {
    info(
      chalk.dim(
        `Metrics hook skipped (--no-metrics)`,
      ),
    );
    return {
      toolFilesCopied: 0,
      hookConfigured: false,
      hooksInstalledVersion: null,
      skippedReason: "no-metrics-flag",
    };
  }

  if (!profile.hooks) {
    info(
      chalk.dim(
        `Metrics hooks not supported for ${profile.displayName}`,
      ),
    );
    // skippedReason for shape parity with installMetrics' own hookless
    // branch — metricsObserved must read this run as non-observing.
    return {
      toolFilesCopied: 0,
      hookConfigured: false,
      hooksInstalledVersion: null,
      skippedReason: "no-hook-support",
    };
  }

  // The hook-type probe validates ULUOPS_HOOK_TYPE, which only Claude Code
  // reads (Gemini CLI's hook is registered under a fixed AfterTool event), so
  // probing for any other harness warns about a setting that harness ignores.
  if (profile.name === "claude-code") {
    const probe = probeHookSupport();
    if (probe.warning) warn(probe.warning);
  }

  const res = await installMetrics(profile, opts.dryRun);
  if (res.hookConfigured) {
    const parts: string[] = [];
    if (res.toolFilesCopied > 0) parts.push(`${res.toolFilesCopied} files`);
    parts.push("hook configured");
    const toolPath = profile.paths.toolsDir?.replace(
      process.env["HOME"] ?? "",
      "~",
    );
    ok(
      opts.dryRun
        ? `Would configure agent metrics → ${toolPath}/ (${parts.join(", ")})`
        : `Agent metrics → ${toolPath}/ (${parts.join(", ")})`,
    );
    // Disclosure, not decoration: the hook captures execution metadata to a
    // LOCAL buffer and sends nothing itself — say so where it's installed,
    // and say ALL of what it captures: besides token/duration metadata, the
    // paths and content hashes of files an agent's prompt names with
    // [target:<kind>:<path>] (the PreToolUse hook, agent-metrics 0.14.0+).
    info(
      chalk.dim(
        (profile.name === "claude-code"
          ? "  Captures agent token/duration metadata, session ids, project folder and git branch, plus the\n" +
            "  paths and content hashes of files an agent's prompt names with [target:…], to a local buffer\n" +
            "  (nothing is sent).\n"
          : "  Captures agent token/duration metadata, session ids, project folder and git branch to a local buffer (nothing is sent).\n") +
          "  Skip with --no-metrics · uluops.ai/privacy",
      ),
    );
  } else if (res.skippedReason === "hook-state-unknown") {
    // installMetrics already warned with the settings path and the
    // keeping-prior-record note — do not follow it with a message that
    // misnames the cause (tool files may well have copied).
  } else {
    warn(
      opts.dryRun
        ? "Agent metrics hook would not be configured (tool files not found)"
        : "Agent metrics hook not configured (tool files not found)",
    );
  }
  return res;
}

/**
 * Decide whether to install `@uluops/cli` globally and do it (or not).
 *
 * Decision matrix:
 * - `--no-cli` (opts.cli === false) → skip, no prompt
 * - `--with-cli` (opts.withCli === true) → install, no prompt
 * - Neither flag + non-interactive (--yes / no TTY; lib/interactive.ts) → skip
 * - Neither flag + interactive → prompt (default Y)
 *
 * Returns null when the step did not run (skipped). Returns a `CliInstallResult`
 * when an install attempt was made, with details for the manifest.
 */
export async function configureCliStep(opts: {
  withCli?: boolean;
  cli?: boolean;
  yes: boolean;
  dryRun: boolean;
  executor?: CliExecutor;
}): Promise<CliInstallResult | null> {
  if (opts.cli === false) {
    info(chalk.dim(`Skipped global ${CLI_PACKAGE} install (--no-cli)`));
    return null;
  }

  let shouldInstall: boolean;
  if (opts.withCli === true) {
    shouldInstall = true;
  } else {
    if (isNonInteractive(opts)) {
      info(
        chalk.dim(
          `Skipped global ${CLI_PACKAGE} install (non-interactive — pass --with-cli to install)`,
        ),
      );
      return null;
    }
    const { confirm } = await import("@inquirer/prompts");
    shouldInstall = await confirm({
      message: `Install ${CLI_PACKAGE} globally (provides the ${chalk.cyan("ulu")} command)?`,
      default: true,
    });
    if (!shouldInstall) {
      info(chalk.dim(`Skipped global ${CLI_PACKAGE} install`));
      return null;
    }
  }

  const res = await installCli({
    dryRun: opts.dryRun,
    executor: opts.executor,
  });

  if (opts.dryRun && !res.alreadyPresent) {
    ok(`Would install ${CLI_PACKAGE} globally`);
    return res;
  }
  if (res.alreadyPresent) {
    ok(
      `${CLI_PACKAGE} already installed${res.version ? ` (${res.version})` : ""} — no change`,
    );
    return res;
  }
  if (res.installed) {
    ok(
      `${CLI_PACKAGE} installed globally${res.version ? ` (${res.version})` : ""}`,
    );
    return res;
  }
  warn(
    `Could not install ${CLI_PACKAGE} globally — try ${chalk.cyan(`npm install -g ${CLI_PACKAGE}`)} manually`,
  );
  if (res.error) {
    const oneLine = res.error.split("\n")[0]?.slice(0, 120) ?? "";
    if (oneLine) info(chalk.dim(`  ${oneLine}`));
  }
  return res;
}

/**
 * Decide whether to install `@uluops/agent-metrics` globally and do it.
 *
 * Only meaningful when the SubagentStop hook actually got configured —
 * otherwise the CLI has no captures to read. Caller gates on
 * `metricsResult.hookConfigured`.
 *
 * Decision matrix mirrors `configureCliStep`:
 * - `--no-agent-metrics-cli` (opts.agentMetricsCli === false) → skip, no prompt
 * - `--with-agent-metrics-cli` (opts.withAgentMetricsCli === true) → install, no prompt
 * - Neither flag + non-interactive (--yes / no TTY; lib/interactive.ts) → skip
 * - Neither flag + interactive → prompt (default Y)
 *
 * Returns null when the step did not run (skipped). Returns an install result
 * when an attempt was made, for manifest recording.
 */
export async function configureAgentMetricsCliStep(opts: {
  withAgentMetricsCli?: boolean;
  agentMetricsCli?: boolean;
  yes: boolean;
  dryRun: boolean;
  executor?: AgentMetricsCliExecutor;
}): Promise<AgentMetricsCliInstallResult | null> {
  if (opts.agentMetricsCli === false) {
    info(
      chalk.dim(
        `Skipped global ${AGENT_METRICS_PACKAGE} install (--no-agent-metrics-cli)`,
      ),
    );
    return null;
  }

  let shouldInstall: boolean;
  if (opts.withAgentMetricsCli === true) {
    shouldInstall = true;
  } else {
    if (isNonInteractive(opts)) {
      info(
        chalk.dim(
          `Skipped global ${AGENT_METRICS_PACKAGE} install (non-interactive — pass --with-agent-metrics-cli to install)`,
        ),
      );
      return null;
    }
    const { confirm } = await import("@inquirer/prompts");
    shouldInstall = await confirm({
      message: `Install ${AGENT_METRICS_PACKAGE} globally (provides the ${chalk.cyan(AGENT_METRICS_BIN)} command for reading captures)?`,
      default: true,
    });
    if (!shouldInstall) {
      info(chalk.dim(`Skipped global ${AGENT_METRICS_PACKAGE} install`));
      return null;
    }
  }

  const res = await installAgentMetricsCli({
    dryRun: opts.dryRun,
    executor: opts.executor,
  });

  if (opts.dryRun && !res.alreadyPresent) {
    ok(`Would install ${AGENT_METRICS_PACKAGE} globally`);
    return res;
  }
  if (res.alreadyPresent) {
    ok(
      `${AGENT_METRICS_PACKAGE} already installed${res.version ? ` (${res.version})` : ""} — no change`,
    );
    return res;
  }
  if (res.installed) {
    ok(
      `${AGENT_METRICS_PACKAGE} installed globally${res.version ? ` (${res.version})` : ""}`,
    );
    return res;
  }
  warn(
    `Could not install ${AGENT_METRICS_PACKAGE} globally — try ${chalk.cyan(`npm install -g ${AGENT_METRICS_PACKAGE}`)} manually`,
  );
  if (res.error) {
    const oneLine = res.error.split("\n")[0]?.slice(0, 120) ?? "";
    if (oneLine) info(chalk.dim(`  ${oneLine}`));
  }
  return res;
}

/**
 * Ping the tracker and registry endpoints (lib/api-urls.ts). Three outcomes
 * are kept apart: reachable, "the route is not there" (a 404 — setup is
 * pointing at the wrong place; it must never read as an outage), and
 * unreachable (network failure, timeout, 5xx, anything else).
 */
export async function runHealthCheck(opts: {
  skipValidation: boolean;
  dryRun: boolean;
}): Promise<void> {
  if (!opts.skipValidation && !opts.dryRun) {
    try {
      const probes = [
        { name: "Tracker", url: TRACKER_HEALTH_URL, result: await checkEndpoint(TRACKER_HEALTH_URL) },
        { name: "Registry", url: REGISTRY_HEALTH_URL, result: await checkEndpoint(REGISTRY_HEALTH_URL) },
      ];
      if (probes.every((p) => p.result.state === "ok")) {
        ok("Health check passed — both APIs reachable");
      } else {
        // Name the failing endpoint — "some APIs" gives the user nothing to
        // report or retry against.
        const missing = probes.filter((p) => p.result.state === "route-missing");
        const down = probes.filter((p) => p.result.state === "unreachable");
        for (const p of missing) {
          warn(
            `${p.name} health route not found (HTTP 404 from ${p.url}) — this is a bug in this setup version, not an outage; please report it`,
          );
        }
        if (down.length > 0) {
          warn(
            `${down.map((p) => p.name).join(" and ")} API unreachable (${down.map((p) => (p.result as { detail: string }).detail).join("; ")}) — MCP tools may have limited functionality`,
          );
        }
      }
    } catch {
      warn("Health check skipped (network issue)");
    }
  }
}

/** Optionally write ULUOPS_API_KEY export to shell profile. */
export async function configureShell(
  env: { shellProfile: string | null },
  apiKey: string,
  opts: { shell: boolean; yes: boolean; dryRun: boolean },
): Promise<boolean> {
  let modified = false;
  if (opts.shell && env.shellProfile) {
    // --shell is itself the consent; the confirm is a second chance for a
    // person at a terminal, so non-interactive runs (--yes, no TTY) write.
    if (isInteractive(opts) && !opts.dryRun) {
      const confirmed = await confirmShellWrite(env.shellProfile);
      if (!confirmed) {
        warn("Skipped writing API key to shell profile");
        return false;
      }
    }
    await writeShellExport(env.shellProfile, apiKey, opts.dryRun);
    ok(`${opts.dryRun ? "Would add ULUOPS_API_KEY" : "ULUOPS_API_KEY added"} to ${env.shellProfile}`);
    warn(
      `API key ${opts.dryRun ? "would be stored" : "stored"} in plaintext in shell profile. Consider rotating if shared machine.`,
    );
    modified = true;
  } else if (opts.shell) {
    warn(
      "--shell requested but no supported shell detected ($SHELL). Skipping.",
    );
  }
  return modified;
}

/** Interactive y/N confirmation before writing API key to shell profile. */
export async function confirmShellWrite(profilePath: string): Promise<boolean> {
  const readline = await import("node:readline/promises");
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  const answer = await rl.question(
    `Write ULUOPS_API_KEY to ${profilePath}? (y/N) `,
  );
  rl.close();
  return answer.trim().toLowerCase() === "y";
}

/**
 * Files a first install would overwrite, across every surface setup writes:
 * agents, commands and skills. Returns paths like `agents/x.md`,
 * `commands/agents/audit.md`, `skills/uluops/SKILL.md`, plus each destination
 * that exists but could not be read (conflicts there are unknown). A file this run would
 * leave as it is (identical, or newer without `replaceNewer`) is not a conflict.
 *
 * Until 0.19.0 only agents were checked, so a user's own command with a
 * shipped name was overwritten without a prompt, recorded in the manifest,
 * and deleted on uninstall (consumer-validate run #38, wittgenstein FR-1).
 */
export async function findDefinitionConflicts(
  profile: HarnessProfile,
  localDefs: boolean,
  replaceNewer = false,
  previous?: HarnessManifest,
): Promise<{ conflicts: string[]; unreadable: { dir: string; error: string }[] }> {
  const localRoot = localDefs ? await localDefsRoot(profile.name) : null;
  const surfaces: { name: "agents" | "commands" | "skills"; src: string; dest: string | null | undefined }[] = [
    {
      name: "agents",
      src: join(ASSETS_DIR, profile.name, "agents"),
      dest: localRoot ? join(localRoot, "agents") : profile.paths.agentsDir,
    },
    {
      name: "commands",
      src: join(ASSETS_DIR, profile.name, "commands"),
      dest: localRoot ? join(localRoot, "commands") : profile.paths.commandsDir,
    },
    {
      name: "skills",
      src: join(ASSETS_DIR, profile.name, "skills"),
      dest: localRoot ? join(localRoot, "skills") : profile.paths.skillsDir,
    },
  ];

  const conflicts: string[] = [];
  const unreadable: { dir: string; error: string }[] = [];
  for (const surface of surfaces) {
    if (!surface.dest) continue; // harness has no such surface
    let shipped: string[];
    try {
      shipped = await listFilesRecursive(surface.src);
    } catch (err) {
      // The BUNDLED assets being unreadable means the package itself is
      // broken, not that there is nothing to conflict with. Say so; the copy
      // step will surface the hard failure.
      warn(
        `Could not read bundled ${surface.name} (${err instanceof Error ? err.message : String(err)}) — conflict check for ${surface.name} skipped`,
      );
      continue;
    }
    if (shipped.length === 0) continue;
    let existing: string[];
    try {
      existing = await listFilesRecursive(surface.dest);
    } catch (err) {
      unreadable.push({
        dir: surface.dest,
        error: err instanceof Error ? err.message : String(err),
      });
      continue;
    }
    const present = new Set(existing);
    for (const file of shipped) {
      if (!present.has(file)) continue;
      const outcome = await copyDefinition(join(surface.src, file), join(surface.dest, file), {
        dryRun: true,
        replaceNewer,
        record: {
          recorded: previous?.[surface.name]?.includes(file) ?? false,
          hash: previous?.fileHashes?.[`${surface.name}/${file}`],
        },
      }).catch(() => null); // unreadable: ask rather than assume it is safe
      if (outcome === null || outcome.action === "copied") conflicts.push(`${surface.name}/${file}`);
    }
  }
  return { conflicts, unreadable };
}

/** Warn if existing definition files will be overwritten and prompt for confirmation. */
export async function checkConflicts(
  profile: HarnessProfile,
  localDefs: boolean,
  replaceNewer = false,
  previous?: HarnessManifest,
): Promise<void> {
  const { conflicts, unreadable } = await findDefinitionConflicts(profile, localDefs, replaceNewer, previous);

  if (unreadable.length > 0) {
    // Unreadable destination = conflicts UNKNOWN, never "no conflicts":
    // proceeding silently overwrites files we could not enumerate. Ask.
    for (const u of unreadable) {
      warn(
        `Could not read ${u.dir} (${u.error}) — cannot check for existing files that would be overwritten.`,
      );
    }
    if (isNonInteractive()) {
      // Non-TTY can't answer the prompt; fail-safe is refusal, not a hang
      // and not a silent overwrite. This is an OPERATIONAL failure (EACCES
      // class), not a user policy choice — it must exit 1 for CI, so a
      // plain Error (failed path), not ConflictRejectedError (exit 0).
      // (--yes skips checkConflicts entirely.)
      throw new Error(
        `Cannot verify conflicts in ${unreadable.map((u) => u.dir).join(", ")} and no TTY to ask — refusing to risk overwriting existing files. Fix the directory permissions or pass --yes to proceed without the check.`,
      );
    }
    const { confirm } = await import("@inquirer/prompts");
    const proceed = await confirm({
      message: "Continue anyway (existing files may be overwritten)?",
      default: false,
    });
    if (!proceed) {
      throw new ConflictRejectedError(profile.name);
    }
    return;
  }

  if (conflicts.length === 0) return;

  warn(
    `Found ${conflicts.length} existing file(s) with the name of a UluOps definition and different content:`,
  );
  for (const f of conflicts.slice(0, 5)) {
    info(`  ${f}`);
  }
  if (conflicts.length > 5) {
    info(`  ... and ${conflicts.length - 5} more`);
  }
  console.log();
  info("These will be overwritten.");
  console.log();

  if (isNonInteractive()) {
    // Same rule as the unreadable-destination branch above: no TTY, no
    // prompt — and an unanswered question is a refusal, not a yes. (`--yes`
    // never reaches here; it skips the conflict check.) A plain Error so the
    // run exits 1 and CI sees it.
    throw new Error(
      `${conflicts.length} existing file(s) would be overwritten and there is no TTY to ask — refusing. Pass --yes to overwrite them.`,
    );
  }

  const { confirm } = await import("@inquirer/prompts");
  const proceed = await confirm({ message: "Continue?", default: true });
  if (!proceed) {
    // Throw instead of process.exit so the multi-harness loop can catch and
    // continue with sibling harnesses. The single-harness CLI top-level
    // handler catches ConflictRejectedError and exits 0 cleanly, preserving
    // today's UX. (Spec §7.5; replaces the prior process.exit(0).)
    throw new ConflictRejectedError(profile.name);
  }
}

type EndpointState =
  | { state: "ok" }
  | { state: "route-missing" }
  | { state: "unreachable"; detail: string };

/** GET a URL: 2xx is ok, 404 means the route is not there, anything else (or a network failure) is unreachable. */
async function checkEndpoint(url: string): Promise<EndpointState> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(getHealthTimeout()),
    });
    if (res.ok) return { state: "ok" };
    if (res.status === 404) return { state: "route-missing" };
    return { state: "unreachable", detail: `HTTP ${String(res.status)}` };
  } catch (err) {
    return {
      state: "unreachable",
      detail: err instanceof Error ? err.message : String(err),
    };
  }
}
