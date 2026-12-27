import { readdir, mkdir } from "node:fs/promises";
import { join } from "node:path";
import type { HarnessProfile } from "../harnesses/index.js";
import { ASSETS_DIR, localDefsRoot } from "../lib/paths.js";
import { unlinkFiles, removeStaleFiles, isEnoent } from "../lib/file-ops.js";
import { copyDefinition, type NewerDefinition } from "../lib/definition-stamp.js";

export interface AgentsResult {
  copied: number;
  skipped: number;
  removed: number;
  files: string[];
  /** Installed files newer than the bundled ones, or not those definitions at all, left as they were. */
  kept: NewerDefinition[];
  /** Files replaced although they had the bundled version: edited, or rendered differently. */
  replacedSameVersion: string[];
  /** The same two kinds, overwritten. */
  replacedNewer: NewerDefinition[];
  /**
   * Per-file copy failures. The loop continues past errors so a single bad
   * file (EACCES, ENOSPC, ENAMETOOLONG) cannot abort the whole install and
   * leave the destination half-populated. The caller surfaces these via
   * `warn()` and a re-run will pick up the failed files. Files in this list
   * are NOT counted in `copied` (or `skipped`).
   */
  failures: { file: string; error: string }[];
}

/** Copy pre-rendered agent definitions from harness-specific assets to the target directory. */
export async function installAgents(
  profile: HarnessProfile,
  localDefs: boolean,
  dryRun: boolean,
  existingManifestAgents?: string[],
  replaceNewer = false,
  previousHashes: Record<string, string> = {},
): Promise<AgentsResult> {
  const srcDir = join(ASSETS_DIR, profile.name, "agents");
  const destDir = localDefs
    ? join(await localDefsRoot(profile.name), "agents")
    : profile.paths.agentsDir;

  if (!dryRun) {
    await mkdir(destDir, { recursive: true });
  }

  const ext = profile.agentExtension;
  let files: string[];
  try {
    files = (await readdir(srcDir)).filter((f) => f.endsWith(ext));
  } catch (err) {
    // ENOENT = this harness ships no agents (legit empty). Anything else
    // must THROW: returning files:[] here is persisted to the manifest as
    // authoritative and orphans every previously-recorded agent.
    if (!isEnoent(err)) throw err;
    return { copied: 0, skipped: 0, removed: 0, files: [], kept: [], replacedSameVersion: [], replacedNewer: [], failures: [] };
  }

  let copied = 0;
  let skipped = 0;
  const installedFiles: string[] = [];
  const kept: NewerDefinition[] = [];
  const replacedSameVersion: string[] = [];
  const replacedNewer: NewerDefinition[] = [];
  const failures: AgentsResult["failures"] = [];

  for (const file of files) {
    try {
      const result = await copyDefinition(join(srcDir, file), join(destDir, file), {
        dryRun,
        replaceNewer,
        record: { recorded: existingManifestAgents?.includes(file) ?? false, hash: previousHashes[`agents/${file}`] },
      });
      if (result.action === "kept") {
        kept.push({ file, installed: result.installed, bundled: result.bundled });
        // Recorded only if setup installed an earlier copy: uninstall deletes what the
        // manifest lists, and it must not delete a file setup never wrote.
        if (existingManifestAgents?.includes(file)) installedFiles.push(file);
        continue;
      }
      if (result.action === "copied") {
        copied++;
        if (result.sameVersion) replacedSameVersion.push(file);
        if (result.newer) replacedNewer.push({ file, ...result.newer });
      } else skipped++;
      // Only files that actually landed on disk enter installedFiles.
      // A failed copy must not appear here — the manifest treats this list
      // as authoritative, and uninstall would later attempt to unlink a
      // file that was never written. Aligned with installCommands /
      // installSkills behavior; required by the multi-target install
      // partial-state contract (§7.6.2 / §7.6.6).
      installedFiles.push(file);
    } catch (err) {
      // Continue past per-file failures so one bad file (EACCES, ENOSPC,
      // ENAMETOOLONG) does not abort the whole install and leave the
      // destination half-populated. The caller `warn()`s these and a re-run
      // will retry — setup is idempotent on success.
      failures.push({
        file,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // Stale = "no longer SHIPPED", never "failed to copy today": reconciling
  // against installedFiles deleted a previously-working file whenever its
  // copy failed (ENOSPC wiped the whole installed set). Reconcile against
  // the source list; a failed file's prior copy survives on disk.
  const removed = await removeStaleFiles(
    destDir,
    existingManifestAgents,
    files,
    dryRun,
  );

  // The manifest record keeps failed files that were previously installed —
  // their prior copy is still on disk (see above) and uninstall must be able
  // to remove it. Never-installed failures stay out (nothing to unlink).
  const recordedFiles = [
    ...installedFiles,
    ...failures
      .map((f) => f.file)
      .filter((f) => existingManifestAgents?.includes(f) ?? false),
  ];

  return { copied, skipped, removed, files: recordedFiles, kept, replacedSameVersion, replacedNewer, failures };
}

/** Remove previously installed agent files by name. */
export async function uninstallAgents(
  files: string[],
  defsPath: string,
): Promise<number> {
  return unlinkFiles(join(defsPath, "agents"), files);
}
