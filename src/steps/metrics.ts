/**
 * Metrics Step
 *
 * Installs agent-metrics tool files and configures post-agent hooks.
 * Only active for harnesses that expose a hook strategy (Claude Code and
 * Gemini CLI).
 */

import { mkdir, readdir, copyFile, rm, access, readFile } from "node:fs/promises";
import { isEnoent } from "../lib/file-ops.js";
import { warn } from "../lib/display.js";
import { digestOf, pinnedHookCommand } from "../lib/hook-pin.js";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import type { HarnessProfile } from "../harnesses/index.js";

/** Where agent-metrics dist files are installed (derived from profile) */
function getMetricsToolDir(profile: HarnessProfile): string | null {
  return profile.paths.toolsDir;
}

/**
 * The hook command registered for the harness's hook events (for Claude Code
 * SubagentStop and its companions; the command dispatches on the event), pinned
 * to the files in the tool dir as they are now. Call it after copying them.
 * @internal Exported for testing only — not part of the public API.
 */
export function getHookCommand(profile: HarnessProfile, version: string | null = null): string {
  const toolDir = getMetricsToolDir(profile);
  if (!toolDir) throw new Error("No tool dir for this harness");
  return pinnedHookCommand({ node: process.execPath, toolDir, pin: digestOf(toolDir), version });
}

export interface MetricsResult {
  toolFilesCopied: number;
  hookConfigured: boolean;
  /**
   * Version of @uluops/agent-metrics whose dist was installed into the
   * harness tree. Null when the metrics step was skipped or the source
   * package.json could not be read.
   */
  hooksInstalledVersion: string | null;
  skippedReason?: string;
}

/** Source package info returned by findMetricsSource. */
interface MetricsSource {
  /** Absolute path to the package root (parent of dist/) */
  pkgRoot: string;
  /** Version string from the package's package.json, or null if unreadable */
  version: string | null;
}

/**
 * Find the agent-metrics package source directory.
 * Looks for it as a sibling package in the monorepo or as an npm dependency.
 *
 * Also reads the source package.json's version so the manifest can record
 * which agent-metrics version was actually copied — the shared version
 * ledger across the setup↔agent-metrics seam.
 */
async function findMetricsSource(): Promise<MetricsSource | null> {
  try {
    const resolved = import.meta.resolve("@uluops/agent-metrics");
    // resolved is a file:// URL like file:///path/to/dist/index.js. Convert
    // to a filesystem path via fileURLToPath, which handles Windows drive
    // letters correctly. The previous `.pathname` access produced
    // `/C:/path/to/...` on Windows (and WSL-mounted Windows paths),
    // breaking the subsequent readFile of package.json — silently returning
    // a null version and defeating verify's drift detection.
    const distFile = fileURLToPath(resolved);
    const distDir = dirname(distFile);
    const pkgRoot = join(distDir, "..");
    const version = await readSourceVersion(pkgRoot);
    return { pkgRoot, version };
  } catch {
    return null;
  }
}

async function readSourceVersion(pkgRoot: string): Promise<string | null> {
  try {
    const raw = await readFile(join(pkgRoot, "package.json"), "utf-8");
    const parsed = JSON.parse(raw) as { version?: unknown };
    return typeof parsed.version === "string" ? parsed.version : null;
  } catch {
    return null;
  }
}

/**
 * Read the installed agent-metrics version from the harness tree.
 * Returns null when the file is missing or unparseable.
 * Exported so verify.ts can detect drift between installed and source.
 */
export async function readInstalledMetricsVersion(toolDir: string): Promise<string | null> {
  return readSourceVersion(toolDir);
}

/**
 * The agent-metrics version THIS setup would copy on a re-run (its bundled
 * dependency), or null when it cannot be resolved. Verify compares the
 * installed copy against it to say whether a re-run would update the hook.
 */
export async function bundledMetricsVersion(): Promise<string | null> {
  return (await findMetricsSource())?.version ?? null;
}

/** Copy .js files from a source dir to a dest dir, skipping test files. */
async function copyJsDir(
  srcDir: string,
  destDir: string,
  dryRun: boolean,
): Promise<number> {
  let count = 0;
  try {
    const files = await readdir(srcDir);
    for (const file of files) {
      if (!file.endsWith(".js") || file.includes(".test.") || file === "test-utils.js") continue;
      if (!dryRun) await copyFile(join(srcDir, file), join(destDir, file));
      count++;
    }
  } catch (err) {
    // ENOENT = optional subdir absent. Anything else throws — swallowing it
    // after the destructive rm below turns a read failure into a destroyed
    // previously-working install reporting 0 files with no error.
    if (!isEnoent(err)) throw err;
  }
  return count;
}

async function copyToolFiles(
  srcRoot: string,
  destRoot: string,
  dryRun: boolean,
): Promise<number> {
  const srcDist = join(srcRoot, "dist");
  const destDist = join(destRoot, "dist");
  const subDirs = ["commands", "display"];

  // Replace, don't merge. The previous behavior copied new files over old
  // ones without removing stale entries — if agent-metrics renames or
  // removes a file in a future version, the stale file would persist on
  // disk and shadow the new one. Wipe dist/ before repopulating so the
  // installed tree matches the source tree exactly.
  if (!dryRun) {
    // Verify the SOURCE is readable BEFORE the destructive wipe — an
    // unreadable source after the rm leaves a destroyed install. A missing
    // source dist (ENOENT) skips the whole copy without wiping. Subdirs are
    // probed too: a readable top level with an EACCES subdir would otherwise
    // throw with the installed tree already gone.
    try {
      await readdir(srcDist);
      for (const sub of subDirs) {
        try {
          await readdir(join(srcDist, sub));
        } catch (subErr) {
          if (!isEnoent(subErr)) throw subErr; // absent subdir is fine
        }
      }
    } catch (err) {
      if (isEnoent(err)) return 0;
      throw err;
    }
    await rm(destDist, { recursive: true, force: true });
    await mkdir(destDist, { recursive: true });
    for (const sub of subDirs) {
      await mkdir(join(destDist, sub), { recursive: true });
    }
  }

  let filesCopied = await copyJsDir(srcDist, destDist, dryRun);
  for (const sub of subDirs) {
    filesCopied += await copyJsDir(join(srcDist, sub), join(destDist, sub), dryRun);
  }

  // Copy package.json (needed for CLI bin resolution and version detection)
  try {
    if (!dryRun) {
      await copyFile(join(srcRoot, "package.json"), join(destRoot, "package.json"));
    }
    filesCopied++;
  } catch (err) {
    // Non-fatal, but not silent: this file is what
    // readInstalledMetricsVersion reads — a silent miss surfaces later as
    // "version unknown" / spurious drift in verify.
    warn(
      `Could not copy agent-metrics package.json: ${err instanceof Error ? err.message : String(err)} — installed-version detection will be degraded`,
    );
  }

  return filesCopied;
}

/**
 * Install agent-metrics: copy tool files and configure hook.
 * Skips entirely if the harness doesn't support hooks.
 */
export async function installMetrics(
  profile: HarnessProfile,
  dryRun: boolean,
): Promise<MetricsResult> {
  if (!profile.hooks || !profile.paths.toolsDir || !profile.paths.settingsPath) {
    return {
      toolFilesCopied: 0,
      hookConfigured: false,
      hooksInstalledVersion: null,
      skippedReason: "no-hook-support",
    };
  }

  const toolDir = profile.paths.toolsDir;
  const settingsPath = profile.paths.settingsPath;

  const source = await findMetricsSource();
  if (!source) {
    // Unresolvable source is a DEGRADED state, not a silent no-op: a prior
    // install's hook may stay configured below while the files go stale. Say so.
    warn(
      "@uluops/agent-metrics could not be resolved — tool files not refreshed (a previously installed hook, if any, keeps running its old version)",
    );
  }

  let toolFilesCopied = 0;
  if (source) {
    if (!dryRun) {
      await mkdir(toolDir, { recursive: true });
    }
    toolFilesCopied = await copyToolFiles(source.pkgRoot, toolDir, dryRun);
  }

  let hookConfigured = false;
  const hookJsPath = join(toolDir, "dist", "hook.js");
  // A dry run copies nothing, so a first install has no hook.js on disk
  // yet — but a real run would copy it from the bundled package. Ask the
  // SOURCE in that case, or the dry run reports "tool files not found" for
  // an install that would have configured the hook (consumer-validate run
  // #39, dx-validator #2).
  const hookJsExists = await access(hookJsPath).then(
    () => true,
    () => false,
  );
  const hookJsWouldExist =
    dryRun &&
    !hookJsExists &&
    source !== null &&
    (await access(join(source.pkgRoot, "dist", "hook.js")).then(
      () => true,
      () => false,
    ));
  // The pin vouches for the files, so it is written only for files THIS run copied. With no
  // source to copy from, what is on disk is of unknown origin: leave the entry as it is.
  if (hookJsExists && !dryRun && toolFilesCopied > 0) {
    const hookCommand = getHookCommand(profile, source?.version ?? null);
    await profile.hooks.install(settingsPath, hookCommand, false);
    hookConfigured = true;
  } else if ((hookJsExists || hookJsWouldExist) && dryRun) {
    hookConfigured = true;
  } else {
    // hook.js absent, or not copied by this run: the SETTINGS entry may still
    // exist (externally cleared tool dir, unresolvable package) — recording false from disk-existence alone would
    // falsify a live hook. Ask the settings file, which is the authority
    // verify already consults.
    try {
      hookConfigured = await profile.hooks.check(settingsPath);
    } catch (err) {
      // Unreadable settings = hook state UNKNOWN, not false. Recording an
      // observed false here would make uninstall skip hook removal over a
      // possibly-live hook — return unobserved so the manifest keeps its
      // prior record (the metricsObserved gate exists for exactly this).
      warn(
        `Could not read ${settingsPath} (${err instanceof Error ? err.message : String(err)}) — hook state unknown; keeping the previously recorded value`,
      );
      const hooksInstalledVersionUnknown =
        source?.version ?? (await readInstalledMetricsVersion(toolDir));
      return {
        toolFilesCopied,
        hookConfigured: false,
        hooksInstalledVersion: hooksInstalledVersionUnknown,
        skippedReason: "hook-state-unknown",
      };
    }
  }

  // Prefer the source version (from import.meta.resolve); fall back to reading
  // the just-copied package.json from the harness tree so the manifest still
  // records something useful when the source resolution returned null but a
  // prior install left files behind.
  const hooksInstalledVersion =
    source?.version ?? (hookJsExists ? await readInstalledMetricsVersion(toolDir) : null);

  return { toolFilesCopied, hookConfigured, hooksInstalledVersion };
}

/**
 * Uninstall agent-metrics: remove hook and tool files.
 */
export async function uninstallMetrics(
  profile: HarnessProfile,
  dryRun: boolean,
): Promise<void> {
  if (!profile.hooks || !profile.paths.toolsDir || !profile.paths.settingsPath) {
    return;
  }

  if (!dryRun) {
    try {
      await profile.hooks.remove(profile.paths.settingsPath, false);
    } catch (err) {
      // A malformed settings file must not abort the rest of uninstall —
      // mirror the try/catch the MCP-removal path already has.
      warn(
        `Could not remove metrics hook from ${profile.paths.settingsPath}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  if (!dryRun) {
    try {
      await rm(profile.paths.toolsDir, { recursive: true, force: true });
    } catch (err) {
      // force:true already tolerates ENOENT, so anything landing here is a
      // REAL failure (EACCES/EBUSY) — name it, matching the hook-removal
      // catch above.
      warn(
        `Could not remove tool files at ${profile.paths.toolsDir}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
}
