import chalk from "chalk";
import { getAgentCommands, getPipelineCommands, getWorkflowCommands } from "./asset-catalog.js";
import type { PerHarnessResult } from "../commands/per-harness.js";
import { rerunCommand, rerunCommandsFor, type RerunScope } from "./rerun.js";
import { localDefsRoot } from "./paths.js";

const ok = (msg: string) => console.log(`  ${chalk.green("✓")} ${msg}`);
const warn = (msg: string) => console.log(`  ${chalk.yellow("⚠")} ${msg}`);
const fail = (msg: string) => console.log(`  ${chalk.red("✗")} ${msg}`);
const info = (msg: string) => console.log(`  ${msg}`);

export { ok, warn, fail, info };

/** Blank spacer line — keeps command modules free of raw console calls. */
export function blank(): void {
  console.log();
}

/** Per-harness section header in the multi-harness install loop. */
export function printHarnessHeader(displayName: string): void {
  console.log(chalk.dim(`▸ ${displayName}`));
}

/** The branded setup banner: logo, tagline, version + target line. */
export function printSetupBanner(version: string, targetSummary: string): void {
  console.log();
  console.log(
    `  ${chalk.dim("⟨u⟩")} ${chalk.cyan.bold("ulu")}${chalk.bold("·ops")}`,
  );
  console.log(
    `      ${chalk.dim("the operations layer for agentic work")}`,
  );
  console.log();
  console.log(`  Setup v${version} — ${chalk.bold(targetSummary)}`);
  console.log();
}

const DIVIDER = `  ${chalk.dim("━".repeat(46))}`;

/**
 * Render the final post-run summary.
 *
 * Single-harness: preserves today's banner format (Setup complete!
 * + agent list + restart instruction) — regression baseline.
 *
 * Multi-harness: aggregate header line, per-harness section block with
 * status icons + counts + re-run hints, single API-key reminder, single
 * restart instruction naming each successfully-installed harness.
 *
 * Status rendering:
 *   ok       — ✓ green     installed (counts)
 *   ok+files-failed — same line, the per-step warn()s already surfaced
 *                     the failed files during install (not re-printed)
 *   failed (partial) — ⚠ yellow  partial — failed at "<step>"; re-run hint
 *   failed (pre-MCP)— ✗ red     failed — <error>; re-run hint
 *   declined — ⊘ dim       skipped — user declined conflict prompt
 */
export async function printSetupSummary(input: {
  results: PerHarnessResult[];
  /** `--shell` wrote ULUOPS_API_KEY to the shell profile this run. */
  shellModified?: boolean;
  /** Fallback install location, echoed in re-run hints (lib/rerun.ts). */
  scope?: RerunScope;
  /** Each harness's own install location this run (flags, else recorded, else global). */
  scopes?: Record<string, RerunScope>;
  /** `--dry-run`: nothing was installed, so say that instead of "complete" and "restart". */
  dryRun?: boolean;
}): Promise<void> {
  const { results } = input;
  const scope: RerunScope = input.scope ?? { mcpScope: "global", defsScope: "global" };
  const scopeOf = (name: string): RerunScope => input.scopes?.[name] ?? scope;

  if (results.length === 0) {
    // runSetup's empty-list branch already printed "nothing to install"
    // and returned; this is defense-in-depth so the summary never crashes
    // on an empty input.
    return;
  }

  console.log();
  console.log(DIVIDER);
  console.log();

  const installed = results.filter((r) => r.status === "ok").length;
  const failed = results.filter((r) => r.status === "failed").length;
  const declined = results.filter((r) => r.status === "declined").length;
  const total = results.length;

  // Header
  if (total === 1) {
    const only = results[0]!;
    if (only.status === "ok" && input.dryRun) {
      console.log(
        `  ${chalk.bold("Dry run complete — nothing was changed.")} ${chalk.dim(`(${only.profile.displayName})`)} Would install ${renderCounts(only) || "nothing new"}`,
      );
    } else if (only.status === "ok") {
      console.log(
        `  ${chalk.bold("Setup complete!")} ${chalk.dim(`(${only.profile.displayName})`)} ${renderCounts(only)}`,
      );
    } else if (only.status === "declined") {
      console.log(
        `  ${chalk.bold("Setup skipped")} ${chalk.dim(`(${only.profile.displayName})`)} — you declined the conflict prompt`,
      );
    } else {
      console.log(
        `  ${chalk.red.bold("Setup failed")} ${chalk.dim(`(${only.profile.displayName})`)} — ${only.error ?? "see output above"}`,
      );
    }
  } else {
    const summaryParts = [`${installed} ${input.dryRun ? "would install" : "installed"}`];
    if (failed > 0) summaryParts.push(`${failed} failed`);
    if (declined > 0) summaryParts.push(`${declined} declined`);
    const allOk = failed === 0 && declined === 0;
    const headerLabel = input.dryRun
      ? "Dry run complete — nothing was changed:"
      : allOk
        ? "Setup complete:"
        : "Setup finished:";
    console.log(
      `  ${chalk.bold(headerLabel)} ${summaryParts.join(", ")} of ${total} harnesses`,
    );
    console.log();
    for (const r of results) {
      printHarnessLine(r, scopeOf(r.harnessName), input.dryRun === true);
    }
  }
  console.log();

  // Agent list — only for single-harness claude-code success (the bulk of
  // single-harness installs). Multi-harness summaries omit it: it's long
  // and per-claude-code, and the multi-harness reader is more interested
  // in the per-harness status block than the agent catalog.
  if (
    total === 1 &&
    results[0]!.status === "ok" &&
    results[0]!.profile.name === "claude-code"
  ) {
    try {
      await printAgentList();
    } catch (err) {
      // The catalog is decorative; the export line and restart instruction
      // below are the actionable tail — never lose them to a listing error.
      warn(
        `Could not list bundled agents: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  // Where the key is — once per run, and only when something installed.
  // Until 0.23.0 this printed a masked `export ULUOPS_API_KEY="****abcd"`
  // line as an instruction (unusable as written, and unnecessary: @uluops/cli
  // and the SDKs read ~/.uluops/credentials.json — steps/auth.ts), even on a
  // run that had just failed and even when --shell had already written the
  // export (consumer-validate run #39, wittgenstein F-9, dx-validator #3).
  if (installed > 0 && !input.dryRun) {
    if (input.shellModified) {
      info(
        "ULUOPS_API_KEY was added to your shell profile (--shell). @uluops/cli and the SDKs also read ~/.uluops/credentials.json.",
      );
    } else {
      info(
        "@uluops/cli and the SDKs read your key from ~/.uluops/credentials.json — nothing to export. (--shell also writes ULUOPS_API_KEY to your shell profile.)",
      );
    }
    console.log();
  }
  if (!input.dryRun) {
    const rerunCmds = rerunCommandsFor(
      results.map((r) => [r.harnessName, scopeOf(r.harnessName)] as const),
      true,
    );
    info(
      rerunCmds.length === 1
        ? `Run again to update: ${chalk.cyan(rerunCmds[0]!)}`
        : "Run again to update (harnesses installed with different flags):",
    );
    if (rerunCmds.length > 1) {
      for (const cmd of rerunCmds) info(`  ${chalk.cyan(cmd)}`);
    }
    console.log();
  }

  console.log(DIVIDER);
  console.log();

  // Restart instruction — names each successfully-installed harness so
  // the user knows what to restart. Suppressed entirely when nothing
  // installed (all declined / all failed pre-MCP) — there's nothing to
  // restart.
  const restartTargets = results.filter((r) => r.status === "ok");
  if (input.dryRun) {
    // Nothing was installed, so there is nothing to restart and the
    // re-run line above is the way to do it for real.
    console.log(
      `  ${chalk.bold("This was a dry run. Run the same command without --dry-run to install.")}`,
    );
    console.log();
  } else if (restartTargets.length > 0) {
    const names = restartTargets.map((r) => r.profile.displayName).join(", ");
    const verb = restartTargets.length === 1 ? "Restart" : "Restart each of";
    // --local-defs puts the definitions in <project root>/uluops/<harness>/.
    // Setup configures no harness to read that folder (only the MCP config
    // entries are registered), so a restart loads the MCP servers there, not
    // the agents — do not promise agents.
    const localDefs = restartTargets.filter(
      (r) => scopeOf(r.harnessName).defsScope === "local",
    );
    const what = localDefs.length === restartTargets.length ? "the MCP servers" : "agents";
    console.log(`  ${chalk.yellow.bold(`${verb} ${names} to load ${what}.`)}`);
    for (const r of localDefs) {
      info(
        chalk.dim(
          `${r.profile.displayName}: definitions were copied to ${await localDefsRoot(r.harnessName)}/, which setup does not point ${r.profile.displayName} at — it will not load them from there.`,
        ),
      );
    }
    console.log();
  }
}

function printHarnessLine(r: PerHarnessResult, scope: RerunScope, dryRun: boolean): void {
  const label = chalk.bold(`[${r.profile.displayName}]`);
  switch (r.status) {
    case "ok": {
      const counts = renderCounts(r);
      console.log(`  ${chalk.green("✓")} ${label} ${dryRun ? "would install" : "installed"} ${counts}`);
      return;
    }
    case "failed": {
      if (r.partial) {
        console.log(
          `  ${chalk.yellow("⚠")} ${label} partial — failed at "${r.partial}"${r.error ? `: ${r.error}` : ""}`,
        );
      } else {
        console.log(
          `  ${chalk.red("✗")} ${label} failed — ${r.error ?? "see output above"}`,
        );
      }
      console.log(
        `     ${chalk.dim(`Re-run: ${rerunCommand([r.harnessName], scope)}`)}`,
      );
      return;
    }
    case "declined":
      console.log(
        `  ${chalk.dim("⊘")} ${label} skipped — user declined conflict prompt`,
      );
      return;
  }
}

function renderCounts(r: PerHarnessResult): string {
  const parts: string[] = [];
  const agents = countInstalled(r.agentsResult);
  const commands = countInstalled(r.commandsResult);
  const skills = r.skillsResult?.files.length ?? 0;
  if (agents > 0) parts.push(`${agents} agents`);
  if (commands > 0) parts.push(`${commands} commands`);
  if (skills > 0) parts.push(`${skills} skills`);
  if (r.metricsResult?.hookConfigured) parts.push("metrics");
  return parts.length > 0 ? `(${parts.join(" · ")})` : "";
}

/** Files in place after the run: `files` is what the manifest records, which omits a kept file setup never installed. */
function countInstalled(res: { files: string[]; kept?: { file: string }[] } | undefined): number {
  return new Set([...(res?.files ?? []), ...(res?.kept ?? []).map((k) => k.file)]).size;
}

/** A description's first sentence, cut at 80 characters: a LEGACY workflow's names its successor. */
function firstSentence(text: string): string {
  const s = text.split(/(?<=\.)\s/)[0]!;
  return s.length > 80 ? s.slice(0, 77) + "..." : s;
}

/** Render the `--list` output: workflows, pipelines, then agents from the asset catalog. */
export async function printAgentList(): Promise<void> {
  const workflows = await getWorkflowCommands();
  const pipelines = await getPipelineCommands();
  const agents = await getAgentCommands();
  const names = [
    ...workflows.map((e) => `/workflows:${e.name}`),
    ...pipelines.map((e) => `/pipelines:${e.name}`),
    ...agents.map((e) => `/agents:${e.name}`),
  ];
  const nameWidth = Math.max(0, ...names.map((n) => n.length)) + 1;
  const descWidth = 22;

  for (const [kind, entries] of [["workflows", workflows], ["pipelines", pipelines]] as const) {
    if (entries.length === 0) continue;
    info(chalk.bold(kind.toUpperCase()));
    for (const e of entries) {
      info(`  ${chalk.cyan(`/${kind}:${e.name}`.padEnd(nameWidth))}${firstSentence(e.description)}`);
    }
    console.log();
  }

  if (agents.length > 0) {
    const note = " (run individually)";
    const gap = " ".repeat(Math.max(1, 2 + nameWidth + descWidth - "AGENTS".length - note.length));
    info(`${chalk.bold("AGENTS")}${note}${gap}${chalk.dim("MODEL")}`);
    for (const agent of agents) {
      const cmd = `/agents:${agent.name}`;
      const desc = agent.description.length > 21
        ? agent.description.slice(0, 18) + "..."
        : agent.description;
      info(
        `  ${chalk.cyan(cmd.padEnd(nameWidth))}${desc.padEnd(descWidth)}${chalk.dim(agent.model)}`,
      );
    }
    console.log();
  }

  info(
    chalk.dim(
      `  This is the starter set. Browse more agents at registry.uluops.ai`,
    ),
  );
  console.log();
}
