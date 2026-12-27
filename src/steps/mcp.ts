import { readFile, access, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { HarnessProfile } from "../harnesses/index.js";
import { checkMcpPackageAvailability } from "../lib/config-merger.js";
import { findProjectRoot } from "../lib/paths.js";
import { atomicWrite } from "../lib/atomic-write.js";
import { serialize } from "../lib/write-coordinator.js";
import { warn } from "../lib/display.js";
import { planServerKeys, type ServerName } from "../lib/server-keys.js";

/**
 * Thrown by installMcp when npm answers 404 for a pinned MCP server version:
 * the harness would run `npx -y <spec>` and fail to start the server. Raised
 * BEFORE the harness config is read or written, so nothing is written for
 * that harness. runSetup records the harness as failed (exit 1) and goes on
 * to the next one. The API key has already been saved by then (once-per-run
 * auth precedes the harness loop); nothing else has.
 */
export class McpPinNotPublishedError extends Error {
  constructor(
    public readonly harness: string,
    public readonly missing: string[],
  ) {
    super(
      `${missing.join(", ")} is not published on npm (HTTP 404), so ${harness} could not start the MCP server. Nothing was written for ${harness}. This setup version pins a release that does not exist — upgrade @uluops/setup (npx @uluops/setup@latest) or report it.`,
    );
    this.name = "McpPinNotPublishedError";
  }
}

export interface McpResult {
  configPath: string;
  scope: "global" | "local";
  packageWarnings: string[];
  /** Entries left with a key other than this run's, because the two entries held different keys. */
  keptKeys: ServerName[];
  /** Entries whose different key was overwritten. */
  replacedKeys: ServerName[];
}

/** Write UluOps MCP server entries into a harness's config file. */
export async function installMcp(
  profile: HarnessProfile,
  apiKey: string,
  scope: "global" | "local",
  dryRun: boolean,
  replaceKeys = false,
): Promise<McpResult> {
  const configPath =
    scope === "global"
      ? profile.paths.globalMcpConfig
      : join(await findProjectRoot(), profile.paths.localMcpConfig);

  const packageWarnings: string[] = [];
  // A confirmed 404 fails here, before any read or write of the harness
  // config (dry runs too: the real run would fail the same way). An
  // unreachable npm only warns — it says nothing about the pin.
  const { missing, unreachable } = await checkMcpPackageAvailability();
  if (missing.length > 0) {
    throw new McpPinNotPublishedError(profile.displayName, missing);
  }
  if (unreachable.length > 0) {
    packageWarnings.push(
      `Could not reach npm to confirm the MCP packages are published (${unreachable.join(", ")}). Continuing; the harness resolves them with npx when it starts the servers.`,
    );
  }

  // Serialized read-merge-write: on profiles where the MCP config file is
  // also the hooks settings file (Gemini CLI), this cycle and the hook
  // install's cycle must never interleave.
  const plan = await serialize(configPath, async () => {
    const config = await profile.mcpConfig.read(configPath);
    const planned = planServerKeys(profile.mcpConfig.keys(config), apiKey, replaceKeys);
    const merged = profile.mcpConfig.merge(config, planned.keys);
    if (!dryRun) {
      // The harness may never have been started, so its config folder may not exist. Created
      // here, not in atomicWrite: uninstall writes too and must not create folders.
      await mkdir(dirname(configPath), { recursive: true });
      await profile.mcpConfig.write(configPath, merged);
    }
    return planned;
  });

  if (scope === "local" && !dryRun) {
    await addToGitignore(profile.paths.localMcpConfig);
  }

  return { configPath, scope, packageWarnings, keptKeys: plan.kept, replacedKeys: plan.replaced };
}

/** Remove UluOps MCP server entries from the harness config. */
export async function uninstallMcp(
  profile: HarnessProfile,
  configPath: string,
): Promise<void> {
  await serialize(configPath, async () => {
    const config = await profile.mcpConfig.read(configPath);
    const cleaned = profile.mcpConfig.remove(config);
    await profile.mcpConfig.write(configPath, cleaned);
  });
}

async function addToGitignore(localConfigFilename: string): Promise<void> {
  const root = await findProjectRoot();
  try {
    await access(join(root, ".git"));
  } catch {
    return;
  }
  await ensureGitignoreEntry(join(root, ".gitignore"), localConfigFilename);
}

/**
 * Append `entry` to a .gitignore file, creating it if missing.
 *
 * Discriminates ENOENT (file does not exist → create fresh) from other read
 * errors (permission denied, I/O error, EISDIR → warn and skip). The previous
 * implementation caught everything and wrote a single-line file, silently
 * clobbering user content on any read failure.
 *
 * `reader` is injected for testing the error-discrimination behavior; defaults
 * to the real fs reader.
 */
export async function ensureGitignoreEntry(
  gitignorePath: string,
  entry: string,
  reader: (path: string) => Promise<string> = (p) => readFile(p, "utf-8"),
): Promise<void> {
  let content: string;
  try {
    content = await reader(gitignorePath);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      await atomicWrite(gitignorePath, `${entry}\n`);
      return;
    }
    warn(
      `Could not read ${gitignorePath} (${(err as Error).message}). Skipping .gitignore update.`,
    );
    return;
  }

  if (content.includes(entry)) return;
  await atomicWrite(gitignorePath, content.trimEnd() + `\n${entry}\n`);
}
