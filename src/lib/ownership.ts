import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ASSETS_DIR } from "./paths.js";
import { compareStamps, readStamp } from "./definition-stamp.js";
import { fileHash } from "./hash.js";
import type { HarnessManifest } from "./manifest.js";

/**
 * Whether an installed definition is still the file setup wrote (consumer-validate run #41:
 * --uninstall deleted a newer file that the install had just said it kept). The manifest
 * lists names; the hash beside each name says what setup put there.
 */
const SURFACES = ["agents", "commands", "skills"] as const;
type Surface = (typeof SURFACES)[number];
type FileLists = Pick<HarnessManifest, Surface>;

async function readOrNull(path: string): Promise<string | null> {
  return readFile(path, "utf-8").catch(() => null);
}

/**
 * `surface/file` → hash of what setup last wrote there. A file that does not hold the bundled
 * content (kept because newer, or its copy failed) keeps its previous hash; without one it
 * gets the bundled hash, so it reads as changed and uninstall leaves it.
 */
export async function hashInstalled(
  harness: string,
  defsPath: string,
  lists: FileLists,
  previous: Record<string, string> = {},
): Promise<Record<string, string>> {
  const hashes: Record<string, string> = {};
  for (const surface of SURFACES) {
    for (const file of lists[surface] ?? []) {
      const key = `${surface}/${file}`;
      const bundled = await readOrNull(join(ASSETS_DIR, harness, surface, file));
      const onDisk = await readOrNull(join(defsPath, surface, file));
      const hash = bundled !== null && (bundled === onDisk || !previous[key])
        ? fileHash(bundled)
        : previous[key];
      if (hash) hashes[key] = hash;
    }
  }
  return hashes;
}

/**
 * Split a manifest entry's files into those uninstall may delete and those changed since
 * install. With no recorded hash (an entry from before 0.26.0) only a file newer than the
 * bundled one is known to be someone else's; the rest are deleted, as they always were.
 */
export async function splitOwned(
  harness: string,
  hm: HarnessManifest,
): Promise<{ owned: Record<Surface, string[]>; changed: string[] }> {
  const owned: Record<Surface, string[]> = { agents: [], commands: [], skills: [] };
  const changed: string[] = [];
  for (const surface of SURFACES) {
    for (const file of hm[surface] ?? []) {
      const key = `${surface}/${file}`;
      const onDisk = await readOrNull(join(hm.defsPath, surface, file));
      const recorded = hm.fileHashes?.[key];
      let isChanged = false;
      if (onDisk !== null && typeof recorded === "string") {
        isChanged = fileHash(onDisk) !== recorded;
      } else if (onDisk !== null) {
        const bundled = await readOrNull(join(ASSETS_DIR, harness, surface, file));
        const a = readStamp(onDisk);
        const b = bundled === null ? null : readStamp(bundled);
        isChanged = a !== null && b !== null && (compareStamps(a, b) ?? 0) > 0;
      }
      if (isChanged) changed.push(key);
      else owned[surface].push(file);
    }
  }
  return { owned, changed };
}
