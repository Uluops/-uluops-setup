import { readFile } from "node:fs/promises";
import { copyIfChanged, isEnoent } from "./file-ops.js";
import { fileHash } from "./hash.js";

/**
 * Which definition a rendered file is, read from its last line:
 * `*Generated from CDL v2.0.0 | Command: validate v1.0.3*`.
 *
 * The footer, not the frontmatter: `version:` exists only in Claude Code and OpenCode agents,
 * while every rendered agent and command, in every harness's format, ends with this line.
 */
export interface DefinitionStamp {
  /** `Agent: code-validator`. Two files are comparable only if this matches. */
  id: string;
  version: string;
  /** Definition language version (ADL, CDL, WDL, PDL): orders two renders of one version. */
  language: string;
}

const FOOTER = /^\*Generated from [A-Z]+ v(\d+\.\d+\.\d+) \| (\w+: \S+) v(\d+\.\d+\.\d+)\S*\*\s*$/gm;

/** The file's own stamp: the last footer line, since a definition may quote another's. */
export function readStamp(content: string): DefinitionStamp | null {
  const m = [...content.matchAll(FOOTER)].at(-1);
  return m ? { language: m[1]!, id: m[2]!, version: m[3]! } : null;
}

function compareVersions(a: string, b: string): number {
  const x = a.split(".").map(Number);
  const y = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i]! - y[i]!;
  return 0;
}

/** Positive when `a` is newer than `b`, 0 when their stamps are equal, null when not comparable. */
export function compareStamps(a: DefinitionStamp, b: DefinitionStamp): number | null {
  if (a.id !== b.id) return null;
  return compareVersions(a.version, b.version) || compareVersions(a.language, b.language);
}

/**
 * An installed file setup does not simply update: newer than the bundled one, or not that
 * definition at all (`installed` is null). Kept, or overwritten by --replace-newer.
 */
export interface NewerDefinition {
  file: string;
  installed: string | null;
  bundled: string;
}

export type DefinitionCopy =
  | { action: "copied"; sameVersion: boolean; newer?: { installed: string | null; bundled: string } }
  | { action: "skipped" }
  | { action: "kept"; installed: string | null; bundled: string };

/** What the manifest knows about the installed file. */
export interface InstallRecord {
  recorded: boolean;
  /** Hash of what setup last wrote; absent in a manifest from before 0.26.0. */
  hash?: string;
}

/**
 * Copy a bundled definition unless the installed one is newer (tracker 18a83a06: setup
 * bundles a snapshot, so a re-run used to downgrade whoever kept newer definitions).
 *
 * A file with no readable stamp, or another definition's, is somebody else's file under our
 * name (tracker 166b45d8: a hand-written command was replaced and not even named). It is kept
 * unless setup wrote it: releases before 0.21.0 shipped files without a stamp. Where the
 * manifest lists it but has no hash, nobody can tell, so it is replaced and named.
 *
 * A file with the bundled version and different content is replaced as well: nothing in it
 * says which side is newer, and keeping it would block a corrected render. `sameVersion` lets
 * the caller name it, an older language version included: a render change and a user's edit
 * look alike there.
 * `newer` is set when a newer or unrecognised file was overwritten.
 */
export async function copyDefinition(
  srcPath: string,
  destPath: string,
  opts: { dryRun: boolean; replaceNewer: boolean; record?: InstallRecord },
): Promise<DefinitionCopy> {
  let sameVersion = false;
  let newer: { installed: string | null; bundled: string } | undefined;
  try {
    const onDisk = await readFile(destPath, "utf-8");
    const source = await readFile(srcPath, "utf-8");
    const installed = readStamp(onDisk);
    const bundled = readStamp(source);
    // An empty file is nobody's work: a re-run repairs it.
    if (bundled && installed?.id !== bundled.id && onDisk.trim() !== "") {
      const { recorded = false, hash } = opts.record ?? {};
      if (!recorded || hash !== fileHash(onDisk)) {
        newer = { installed: null, bundled: bundled.version };
        if (!opts.replaceNewer && !(recorded && hash === undefined)) return { action: "kept", ...newer };
      }
    }
    if (installed && bundled) {
      const order = compareStamps(installed, bundled);
      if (order !== null && order > 0) {
        const label = (s: DefinitionStamp) =>
          installed.version === bundled.version ? `${s.version}, language ${s.language}` : s.version;
        newer = { installed: label(installed), bundled: label(bundled) };
        if (!opts.replaceNewer) return { action: "kept", ...newer };
      }
      sameVersion = order !== null && !newer && installed.version === bundled.version;
    }
  } catch (err) {
    if (!isEnoent(err)) throw err; // see copyIfChanged
  }
  const result = await copyIfChanged(srcPath, destPath, opts.dryRun);
  return result === "skipped" ? { action: "skipped" } : { action: "copied", sameVersion, newer };
}
