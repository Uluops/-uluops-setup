/**
 * Hook Pin
 *
 * The agent-metrics hook command, pinned to the files setup copied. The hook runs on every
 * subagent spawn and stop; until 0.24.0 its entry ran whatever was in the tool dir at that
 * moment, with the harness's whole environment (`NODE_OPTIONS` included). Now the entry hashes
 * the tool dir first and runs the hook only if the hash is the one written at install. On a
 * mismatch it runs none of the hook's code, prints one fixed line to stderr and exits 1, which
 * blocks nothing in either harness.
 *
 * What the pin does not cover: the `node` binary, the programs the hook starts (`git`, found
 * through the PATH passed on), and the settings file itself. Whoever can write that can remove
 * the entry. The pin stops a change to the files from running unnoticed; it is not a sandbox.
 */

import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/** Finder writes this into any folder it shows. Nothing imports it, so it must not disable the hook. */
const IGNORED = ".DS_Store";

/**
 * Digest of every regular file under `dir`: `path\0length\0bytes` each, in sorted order. An added
 * file changes it too. {@link CHECK} computes the same thing inside the hook command.
 */
export function digestOf(dir: string): string {
  const hash = createHash("sha256");
  for (const p of readdirSync(dir, { recursive: true }).map(String).sort()) {
    const file = join(dir, p);
    if (p.split("/").pop() === IGNORED || !statSync(file).isFile()) continue;
    const bytes = readFileSync(file);
    hash.update(`${p}\0${bytes.length}\0`);
    hash.update(bytes);
  }
  return hash.digest("hex");
}

/**
 * Runs as `node -e`, argv: tool dir, pin. No single quotes: it is pasted into a single-quoted
 * shell word. The dir is realpath'd because the ESM loader reports `import.meta.url` with
 * symlinks resolved, and hook.js compares that with argv[1].
 */
const CHECK = String.raw`import{createHash}from"node:crypto";import{readFileSync as r,readdirSync as l,statSync as s,realpathSync as q}from"node:fs";import{pathToFileURL as u}from"node:url";const[,a,x]=process.argv;let ok=false,d=a;try{d=q(a);const h=createHash("sha256");for(const p of l(d,{recursive:true}).map(String).sort()){const f=d+"/"+p;if(p.split("/").pop()===".DS_Store"||!s(f).isFile())continue;const b=r(f);h.update(p+"\0"+b.length+"\0");h.update(b)}ok=h.digest("hex")===x}catch{}if(ok){const e=d+"/dist/hook.js";process.argv=[process.argv[0],e];await import(u(e).href)}else{process.stderr.write("agent-metrics hook not run: pin mismatch; run uluops-setup\n");process.exitCode=1}`;

/**
 * The settings command. `env -i` drops everything but what the hook needs: HOME and TMPDIR, PATH
 * (it runs `git` by name to identify a target's repo; without it the target is recorded as
 * `local:<hash>`, silently) and CODEX_HOME when set. The trailing comment carries the ownership
 * text the settings merger looks for (`agent-metrics/dist/hook.js`): without it setup would not
 * recognise its own entry and would add another on every run.
 */
export function pinnedHookCommand(opts: { node: string; toolDir: string; pin: string; version: string | null }): string {
  for (const [what, value] of [["node path", opts.node], ["tool dir", opts.toolDir]] as const) {
    if (/["$`\\\n]/.test(value)) {
      throw new Error(`Hook command paths must not contain double quotes, $, backticks, backslashes or newlines (${what}: ${value})`);
    }
  }
  const version = /^[0-9A-Za-z.+-]{1,64}$/.test(opts.version ?? "") ? opts.version : "unknown";
  return (
    `/usr/bin/env -i HOME="$HOME" TMPDIR="$TMPDIR" PATH="$PATH" \${CODEX_HOME:+CODEX_HOME="$CODEX_HOME"} ` +
    `"${opts.node}" --input-type=module -e '${CHECK}' "${opts.toolDir}" ${opts.pin} ` +
    `# agent-metrics-hook/1 pin=${opts.pin} ver=${version} agent-metrics/dist/hook.js`
  );
}

const PINNED = / "([^"]+)" --input-type=module -e '[^']*' "([^"]+)" ([0-9a-f]{64}) # agent-metrics-hook\/1 pin=\3 /;

/** What a pinned command runs, or null for any other command (an entry from before 0.24.0). */
export function parsePinnedCommand(command: string): { node: string; toolDir: string; pin: string } | null {
  const m = PINNED.exec(command);
  return m ? { node: m[1]!, toolDir: m[2]!, pin: m[3]! } : null;
}

/**
 * Whether the registered commands would run the hook. `unpinned` still runs (an entry from before
 * 0.24.0); `refused` and `no-node` do not. The worst state among the commands wins.
 */
export function hookPinState(commands: readonly string[]): { state: "ok" | "unpinned" | "refused" | "no-node"; detail?: string } {
  let unpinned = false;
  for (const command of commands) {
    const parsed = parsePinnedCommand(command);
    if (!parsed) {
      unpinned = true;
      continue;
    }
    if (!existsSync(parsed.node)) return { state: "no-node", detail: parsed.node };
    let actual: string | null;
    try {
      actual = digestOf(parsed.toolDir);
    } catch {
      actual = null;
    }
    if (actual !== parsed.pin) return { state: "refused", detail: parsed.toolDir };
  }
  return { state: unpinned ? "unpinned" : "ok" };
}
