/**
 * Spawn the real CLI (from source, through tsx) in a throwaway HOME, with
 * the network disabled and every ULUOPS_* variable stripped. Never touches
 * the real home directory or real harness configs.
 */
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const pkgRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const TSX = pathToFileURL(createRequire(join(pkgRoot, "package.json")).resolve("tsx")).href;
const NO_NETWORK = join(pkgRoot, "src", "test", "fixtures", "no-network.mjs");

export interface Sandbox {
  home: string;
  env: NodeJS.ProcessEnv;
}

/** A fresh HOME containing the given harness home dirs (e.g. ".claude", ".codex"). */
export async function makeSandbox(
  harnessDirs: string[],
  extraEnv: Record<string, string> = {},
): Promise<Sandbox> {
  const home = await mkdtemp(join(tmpdir(), "uluops-setup-cli-"));
  for (const d of harnessDirs) await mkdir(join(home, d), { recursive: true });
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (k.startsWith("ULUOPS_") || k.startsWith("CLAUDE_") || k === "XDG_CONFIG_HOME") continue;
    env[k] = v;
  }
  env["HOME"] = home;
  env["SHELL"] = "/bin/sh"; // no supported shell profile to write
  Object.assign(env, extraEnv);
  return { home, env };
}

function cliArgv(args: string[]): string[] {
  return [
    "--import", TSX,
    "--import", pathToFileURL(NO_NETWORK).href,
    join(pkgRoot, "src", "cli.ts"),
    ...args,
  ];
}

/** Run with stdin NOT a TTY (a pipe carrying `stdin`). */
export function runCliPiped(
  sandbox: Sandbox,
  args: string[],
  stdin = "",
): { status: number | null; out: string } {
  const r = spawnSync(process.execPath, cliArgv(args), {
    cwd: sandbox.home,
    env: sandbox.env,
    input: stdin,
    encoding: "utf-8",
    timeout: 60_000,
  });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
}

const PTY_DRIVER = `
import os, pty, select, sys, time, signal
argv = sys.argv[1:]
pid, fd = pty.fork()
if pid == 0:
    os.execvp(argv[0], argv)
buf = b""
deadline = time.time() + 45
while time.time() < deadline:
    r, _, _ = select.select([fd], [], [], 0.5)
    if r:
        try:
            chunk = os.read(fd, 4096)
        except OSError:
            break
        if not chunk:
            break
        buf += chunk
        if b"Which would you like" in buf or b"Install " in buf and b"(Y/n)" in buf:
            break
    else:
        done, _ = os.waitpid(pid, os.WNOHANG)
        if done:
            break
try:
    os.kill(pid, signal.SIGKILL)
except OSError:
    pass
try:
    os.waitpid(pid, 0)
except OSError:
    pass
sys.stdout.write(buf.decode("utf-8", "replace"))
`;

/** True when python3 (needed to give the CLI a real TTY) is available. */
export function hasPty(): boolean {
  const r = spawnSync("python3", ["-I", "-c", "import pty"], { encoding: "utf-8" });
  return r.status === 0;
}

/**
 * Run with stdin a real TTY (python's pty module). Returns what the CLI
 * printed up to the first prompt it showed (or until it exited), then kills it.
 */
export function runCliTty(sandbox: Sandbox, args: string[]): string {
  const r = spawnSync("python3", ["-I", "-c", PTY_DRIVER, process.execPath, ...cliArgv(args)], {
    cwd: sandbox.home,
    env: sandbox.env,
    encoding: "utf-8",
    timeout: 90_000,
  });
  return r.stdout;
}
