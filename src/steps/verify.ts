import { readdir, access, stat } from "node:fs/promises";
import { join } from "node:path";
import { loadManifest, type HarnessManifest } from "../lib/manifest.js";
import { getHealthTimeout } from "../lib/health.js";
import { getProfile } from "../harnesses/index.js";
import { hookPinState } from "../lib/hook-pin.js";
import { bundledMetricsVersion, readInstalledMetricsVersion } from "./metrics.js";
import { extractEmail } from "../lib/json-guards.js";
import {
  INVALID_KEY_MESSAGE,
  SELF_IDENTITY_URL,
  readCredentialsFile,
} from "./auth.js";
import { checkMcpPackageAvailability } from "../lib/config-merger.js";
import { rerunCommand, rerunCommandsFor } from "../lib/rerun.js";

/**
 * One row of the report. Three states besides plain pass/fail:
 *  - `skipped` — a check that could not run. `passed: true` (it never fails
 *    the run on its own); rendered with a warning glyph, so "not checked"
 *    never reads as "fine".
 *  - `info` — a measurement, not a judgement. `passed: true`; rendered with
 *    a neutral bullet, never a green tick.
 *  - otherwise `passed` decides: ✓ or ✗.
 * `VerifyResult.ok` is DERIVED from the rows (every row `passed`), so a ✗ row
 * cannot sit above "All checks passed." — until 0.23.0 `ok` was kept by hand
 * beside the rows and the two could disagree (run #39, wittgenstein F-17).
 */
export interface VerifyCheck {
  label: string;
  passed: boolean;
  skipped?: boolean;
  info?: boolean;
  detail?: string;
}

export interface VerifyResult {
  ok: boolean;
  checks: VerifyCheck[];
  /**
   * Commands that re-run setup over the installed harnesses without moving
   * them (one per scope group; see lib/rerun.ts). Empty when there is no
   * manifest — the "No manifest" check carries its own instruction.
   */
  fixCommands: string[];
}

type HarnessProfileLike = ReturnType<typeof getProfile>;
type CheckList = VerifyResult["checks"];

/**
 * API key check. Resolves the key the way install does — ULUOPS_API_KEY, then
 * ~/.uluops/credentials.json — and asks SELF_IDENTITY_URL whose it is.
 *
 * Until 0.19.0 this read the env var only and skipped silently without it, so
 * the common install (`--api-key`, no `--shell`) printed "All checks passed"
 * having checked no key; and it called registry `/users/me`, which answers
 * 400 to every key, so an exported key always failed. With no key in either
 * place the check is reported as skipped, not passed and not failed: setup
 * cannot tell a deliberately keyless machine from a broken one. Returns false
 * only when a key was found and did not check out, or the file is unreadable.
 */
async function checkApiKey(checks: CheckList): Promise<boolean> {
  let apiKey = process.env["ULUOPS_API_KEY"] || undefined;
  let source = "ULUOPS_API_KEY";
  if (!apiKey) {
    try {
      apiKey = await readCredentialsFile();
    } catch (err) {
      checks.push({
        label: "API key",
        passed: false,
        detail: err instanceof Error ? err.message : String(err),
      });
      return false;
    }
    source = "~/.uluops/credentials.json";
  }
  if (!apiKey) {
    checks.push({
      label: "API key check skipped",
      passed: true,
      skipped: true,
      detail: "no key in ULUOPS_API_KEY or ~/.uluops/credentials.json",
    });
    return true;
  }

  let res: Response;
  try {
    res = await fetch(SELF_IDENTITY_URL, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(getHealthTimeout()),
    });
  } catch {
    checks.push({
      label: "API connectivity",
      passed: false,
      detail: "Can't reach api.uluops.ai",
    });
    return false;
  }
  if (!res.ok) {
    checks.push({
      label: "API key valid",
      passed: false,
      detail:
        res.status === 401
          ? `${INVALID_KEY_MESSAGE} (key from ${source})`
          : `Server returned ${String(res.status)}`,
    });
    return false;
  }
  // Decode via the shared envelope guard. Bare `as { email?: string }` would
  // silently produce a "key valid (no user)" label on HTML error pages or
  // schema drift. extractEmail throws when the body is not an object at all
  // (surfaced as a check failure) and returns null when data/email are absent
  // or wrong-typed.
  try {
    const email = extractEmail(await res.json());
    checks.push({
      label: `API key valid${email ? ` (user: ${email})` : ""}`,
      passed: true,
      detail: `key from ${source}`,
    });
    return true;
  } catch (err) {
    checks.push({
      label: "API key valid",
      passed: false,
      detail: err instanceof Error ? err.message : "Unexpected response shape",
    });
    return false;
  }
}

/**
 * Config-changed-since-install row. What is measured is only this:
 * `configFile.mtimeMs > installedAt + 100ms`. A config rewritten after
 * install MAY mean the harness read it and wrote it back at startup (Claude
 * Code rewrites ~/.claude.json) — or that anything else touched the file —
 * and an untouched config says nothing about whether the harness has been
 * restarted (a project-local `.mcp.json` is never rewritten). So the row is
 * informational: it never claims the harness "loaded" anything, and never
 * passes or fails the run. Only the "installedAt is corrupt" branch fails,
 * because that indicates the manifest itself is broken.
 */
async function checkReadiness(
  profile: HarnessProfileLike,
  hm: HarnessManifest,
  checks: CheckList,
): Promise<boolean> {
  try {
    const configStat = await stat(hm.mcpConfigPath);
    const installedTime = new Date(hm.installedAt).getTime();
    const configTime = configStat.mtimeMs;

    if (Number.isNaN(installedTime)) {
      checks.push({
        label: `[${profile.displayName}] Readiness`,
        passed: false,
        detail: `Cannot determine readiness — manifest installedAt is invalid (${hm.installedAt})`,
      });
      return false;
    }

    const changed = configTime > installedTime + 100;
    checks.push({
      label: `[${profile.displayName}] Config since install`,
      passed: true,
      info: true,
      detail: changed
        ? "config file modified after install — restart the harness if you haven't since"
        : "config file not modified after install — restart the harness to load it",
    });
    return true;
  } catch {
    // Stat failure surfaces in checkMcpConfig as a "cannot read" error;
    // suppress here to avoid double-reporting.
    return true;
  }
}

/** MCP config present and contains UluOps server entries. */
async function checkMcpConfig(
  profile: HarnessProfileLike,
  hm: HarnessManifest,
  checks: CheckList,
): Promise<boolean> {
  try {
    const config = await profile.mcpConfig.read(hm.mcpConfigPath);
    if (profile.mcpConfig.check(config)) {
      checks.push({
        label: `[${profile.displayName}] MCP config present in ${hm.mcpConfigPath} (2 servers)`,
        passed: true,
      });
      return true;
    }
    checks.push({
      label: `[${profile.displayName}] MCP config`,
      passed: false,
      detail: "UluOps servers not found in config",
    });
    return false;
  } catch {
    checks.push({
      label: `[${profile.displayName}] MCP config`,
      passed: false,
      detail: `Cannot read ${hm.mcpConfigPath}`,
    });
    return false;
  }
}

/** Agent files: every file recorded in the manifest exists on disk. */
async function checkAgents(
  profile: HarnessProfileLike,
  hm: HarnessManifest,
  checks: CheckList,
): Promise<boolean> {
  const agentsDir = join(hm.defsPath, "agents");
  try {
    const agentFiles = await readdir(agentsDir);
    const found = hm.agents.filter((a: string) => agentFiles.includes(a)).length;
    const ok = found === hm.agents.length;
    checks.push({
      label: `[${profile.displayName}] ${found}/${hm.agents.length} agents in ${agentsDir}`,
      passed: ok,
      detail: ok ? undefined : `Missing ${hm.agents.length - found} agent(s)`,
    });
    return ok;
  } catch {
    checks.push({
      label: `[${profile.displayName}] Agent files`,
      passed: false,
      detail: `Directory not found: ${agentsDir}`,
    });
    return false;
  }
}

/**
 * Command files: every command recorded in the manifest exists on disk.
 * No-op (returns true) when the manifest records zero commands — keeps the
 * "(0/0 commands)" noise out of the report for harnesses without commands.
 */
async function checkCommands(
  profile: HarnessProfileLike,
  hm: HarnessManifest,
  checks: CheckList,
): Promise<boolean> {
  if (hm.commands.length === 0) return true;
  const commandsDir = join(hm.defsPath, "commands");
  const cmdResults = await Promise.all(
    hm.commands.map(async (cmd) => {
      try {
        await access(join(commandsDir, cmd));
        return true;
      } catch {
        return false;
      }
    }),
  );
  const found = cmdResults.filter(Boolean).length;
  const ok = found === hm.commands.length;
  checks.push({
    label: `[${profile.displayName}] ${found}/${hm.commands.length} commands`,
    passed: ok,
    detail: ok ? undefined : `Missing ${hm.commands.length - found} command(s)`,
  });
  return ok;
}

/**
 * Agent-metrics hook: present in settings + hook.js exists + manifest version
 * matches on-disk version. Each piece is necessary; only all three together
 * means the hook will actually run on the next harness invocation.
 *
 * No-op (returns true) when the manifest says hooks weren't installed or the
 * profile doesn't expose a hook strategy.
 *
 * The hook's entry is pinned to the files on disk (`lib/hook-pin.ts`). A pin that no
 * longer matches, or a node binary that is gone, means the hook does not run: the row
 * fails. An entry from before 0.24.0 has no pin and still runs: the row passes and says so.
 *
 * Two version conditions, reported differently:
 * - OUT OF SYNC: the manifest's recorded version differs from the copy on
 *   disk. Both are written by the same install, so this means the files were
 *   changed outside setup. The row fails.
 * - UPDATE AVAILABLE: the copy on disk differs from the version this setup
 *   bundles — setup was upgraded and not re-run. The row passes and says so;
 *   an available update is not a broken install.
 * Until 0.19.0 only the first was checked, while this comment described the
 * second, and the first was reported as a passed row that failed the run
 * (consumer-validate run #38, wittgenstein GI-4/PP-2).
 *
 * @internal Exported for tests.
 */
export async function checkHooks(
  profile: HarnessProfileLike,
  hm: HarnessManifest,
  checks: CheckList,
): Promise<boolean> {
  if (!hm.hooksInstalled || !profile.hooks || !profile.paths.settingsPath) {
    return true;
  }

  // A malformed settings file must read as a failed check with the parse
  // error as detail, not crash the whole verify run.
  let hookPresent: boolean;
  let pin: ReturnType<typeof hookPinState>;
  try {
    hookPresent = await profile.hooks.check(profile.paths.settingsPath);
    pin = hookPinState(await profile.hooks.commands(profile.paths.settingsPath));
  } catch (err) {
    checks.push({
      label: `[${profile.displayName}] Agent metrics hook`,
      passed: false,
      detail: err instanceof Error ? err.message : String(err),
    });
    return false;
  }
  let hookFilePresent = false;
  if (profile.paths.toolsDir) {
    try {
      await access(join(profile.paths.toolsDir, "dist", "hook.js"));
      hookFilePresent = true;
    } catch {
      /* Missing */
    }
  }

  if (!hookPresent || !hookFilePresent) {
    const missing = [
      ...(!hookPresent ? ["hook not in settings"] : []),
      ...(!hookFilePresent ? ["hook.js not found"] : []),
    ].join(", ");
    checks.push({
      label: `[${profile.displayName}] Agent metrics`,
      passed: false,
      detail: missing,
    });
    return false;
  }

  const installedVersion = profile.paths.toolsDir
    ? await readInstalledMetricsVersion(profile.paths.toolsDir)
    : null;
  const recordedVersion = hm.hooksInstalledVersion ?? null;
  const label = `[${profile.displayName}] Agent metrics hook configured`;
  // Before the version rows: a deleted package.json reads as "version unknown" and also breaks the pin.
  if (pin.state === "refused" || pin.state === "no-node") {
    checks.push({
      label,
      passed: false,
      detail:
        pin.state === "refused"
          ? `the hook refuses to run: files in ${pin.detail} changed since setup pinned them; re-run setup`
          : `the hook cannot run: ${pin.detail} is gone; re-run setup with the node you use now`,
    });
    return false;
  }
  if (!installedVersion) {
    checks.push({ label, passed: true, detail: "version unknown" });
    return true;
  }
  if (recordedVersion && recordedVersion !== installedVersion) {
    checks.push({
      label,
      passed: false,
      detail: `v${installedVersion} installed, manifest records v${recordedVersion} — changed outside setup; re-run setup`,
    });
    return false;
  }
  const bundled = await bundledMetricsVersion();
  const updatable = bundled && bundled !== installedVersion;
  checks.push({
    label,
    passed: true,
    detail:
      updatable
        ? `v${installedVersion} — this setup bundles v${bundled}; re-run setup to update`
        : pin.state === "unpinned"
          ? `v${installedVersion} — not pinned (installed before setup 0.24.0); re-run setup to pin it`
          : `v${installedVersion}`,
  });
  return true;
}

/** Verify a single harness entry, appending results to checks. Returns false if any check fails. */
async function verifyHarness(
  harnessName: string,
  hm: HarnessManifest,
  checks: VerifyResult["checks"],
): Promise<boolean> {
  let profile: HarnessProfileLike;
  try {
    profile = getProfile(harnessName);
  } catch {
    checks.push({
      label: `Harness: ${harnessName}`,
      passed: false,
      detail: "Unknown harness in manifest",
    });
    return false;
  }

  // Partial install gets surfaced before any per-file check runs. The
  // recorded file lists are honest (post-Phase-0.5 contract) so the
  // file-existence checks will pass, but the user needs to know the
  // install never completed and a re-run is required. Reported as a
  // failed check so verify exits 1 — partial state is not "passes". The
  // remaining checks still run so the report shows exactly what landed
  // before the step threw. (Spec §7.6.4.)
  let partialOk = true;
  if (hm.partial) {
    checks.push({
      label: `[${profile.displayName}] partial install — failed at "${hm.partial}"`,
      passed: false,
      detail: `Re-run: ${rerunCommand([harnessName], hm)}`,
    });
    partialOk = false;
  }

  // Run sequentially: the checks share a `checks` array and the user-visible
  // report depends on insertion order (readiness → mcp → agents → commands →
  // hooks). Promise.all would scramble that order. AND together at the end so
  // any single failure flips the harness result while every check still gets
  // to push its row.
  const readinessOk = await checkReadiness(profile, hm, checks);
  const mcpOk = await checkMcpConfig(profile, hm, checks);
  const agentsOk = await checkAgents(profile, hm, checks);
  const commandsOk = await checkCommands(profile, hm, checks);
  const hooksOk = await checkHooks(profile, hm, checks);
  return partialOk && readinessOk && mcpOk && agentsOk && commandsOk && hooksOk;
}

/** Run all verification checks against the current installation and return structured results. */
export async function verify(): Promise<VerifyResult> {
  const checks: VerifyResult["checks"] = [];

  // 1. Manifest
  const manifest = await loadManifest();
  if (!manifest) {
    checks.push({
      label: "Manifest found",
      passed: false,
      detail: "No manifest — run npx @uluops/setup first",
    });
    return { ok: false, checks, fixCommands: [] };
  }
  // installedAt is the first install and updatedAt the last run (0.23.0+);
  // a manifest without updatedAt predates both, and its installedAt is its
  // last run (see Manifest.installedAt).
  const day = (iso: string): string => iso.split("T")[0] ?? iso;
  const when = manifest.updatedAt
    ? day(manifest.updatedAt) === day(manifest.installedAt)
      ? `installed ${day(manifest.installedAt)}`
      : `first installed ${day(manifest.installedAt)}, last run ${day(manifest.updatedAt)}`
    : `last run ${day(manifest.installedAt)}`;
  checks.push({
    label: `Manifest found (v${manifest.version}, ${when})`,
    passed: true,
  });

  // 2. Per-harness checks
  for (const [harnessName, hm] of Object.entries(manifest.harnesses)) {
    await verifyHarness(harnessName, hm, checks);
  }

  // 3. API key (harness-agnostic)
  await checkApiKey(checks);

  // MCP client packages resolvable on npm. The harness runs `npx -y <spec>`
  // at startup, so a pin npm does not have means the MCP servers fail to
  // start long after setup reported success; --verify re-asks on demand.
  //  - npm answered 404: the pin is not published. Fails the run.
  //  - npm gave no answer (offline, timeout, 5xx): we cannot tell. Reported
  //    as a skipped check naming the network, not as "not found" — and it
  //    does not fail the run, because an unplugged machine is not a broken
  //    install (and the API key check above already fails on the same outage
  //    when it applies).
  const PACKAGES_LABEL = "MCP packages resolvable on npm";
  try {
    const { missing, unreachable } = await checkMcpPackageAvailability();
    if (missing.length > 0) {
      checks.push({
        label: PACKAGES_LABEL,
        passed: false,
        detail: `not published on npm (HTTP 404): ${missing.join(", ")} — MCP servers will fail to start`,
      });
    }
    if (unreachable.length > 0) {
      checks.push({
        label: `${PACKAGES_LABEL} — check skipped`,
        passed: true,
        skipped: true,
        detail: `could not reach registry.npmjs.org to check ${unreachable.join(", ")}`,
      });
    } else if (missing.length === 0) {
      checks.push({ label: PACKAGES_LABEL, passed: true });
    }
  } catch (err) {
    checks.push({
      label: `${PACKAGES_LABEL} — check skipped`,
      passed: true,
      skipped: true,
      detail: `could not reach registry.npmjs.org (${err instanceof Error ? err.message : String(err)})`,
    });
  }

  const fixCommands = rerunCommandsFor(
    Object.entries(manifest.harnesses).map(([name, hm]) => [name, hm] as const),
  );
  return { ok: checks.every((c) => c.passed), checks, fixCommands };
}
