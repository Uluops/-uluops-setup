import { readFile } from "node:fs/promises";
import { copyIfChanged, isEnoent } from "./file-ops.js";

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

/** An installed definition newer than the bundled one: kept, or overwritten by --replace-newer. */
export interface NewerDefinition {
  file: string;
  installed: string;
  bundled: string;
}

export type DefinitionCopy =
  | { action: "copied"; sameVersion: boolean; newer?: { installed: string; bundled: string } }
  | { action: "skipped" }
  | { action: "kept"; installed: string; bundled: string };

/**
 * Copy a bundled definition unless the installed one is newer (tracker 18a83a06: setup
 * bundles a snapshot, so a re-run used to downgrade whoever kept newer definitions).
 *
 * A file whose stamp cannot be read or names another definition is replaced, as it always
 * was. So is one with the bundled version and different content: nothing in it says which side
 * is newer, and keeping it would block a corrected render. `sameVersion` lets the caller name
 * it, an older language version included: a render change and a user's edit look alike there.
 * `newer` is set when `replaceNewer` overwrote a newer file.
 */
export async function copyDefinition(
  srcPath: string,
  destPath: string,
  opts: { dryRun: boolean; replaceNewer: boolean },
): Promise<DefinitionCopy> {
  let sameVersion = false;
  let newer: { installed: string; bundled: string } | undefined;
  try {
    const installed = readStamp(await readFile(destPath, "utf-8"));
    const bundled = readStamp(await readFile(srcPath, "utf-8"));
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
