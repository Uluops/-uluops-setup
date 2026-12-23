import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { appendFile, chmod, cp, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { claudeCodeProfile } from "../harnesses/claude-code.js";
import { geminiCliProfile } from "../harnesses/gemini-cli.js";
import { getHookCommand, installMetrics } from "../steps/metrics.js";
import { digestOf, hookPinState, parsePinnedCommand } from "../lib/hook-pin.js";
import type { HarnessProfile } from "../harnesses/index.js";

// These run the registered command through /bin/sh, as the harnesses do, with the bundled
// agent-metrics. `legacy` is the entry setup wrote before 0.24.0: each control shows the
// behaviour the pin replaces.
const REFUSED = "agent-metrics hook not run: pin mismatch; run uluops-setup\n";
let home: string;
let profile: HarnessProfile;
let settingsPath: string;
let toolDir: string;

type Hook = { type: string; command: string; timeout: number };
const hooks = async (): Promise<Record<string, { matcher?: string; hooks: Hook[] }[]>> =>
  JSON.parse(await readFile(settingsPath, "utf-8")).hooks ?? {};
const commandOn = async (event: string): Promise<string> => (await hooks())[event]!.at(-1)!.hooks[0]!.command;
const legacy = (): string => `"${process.execPath}" "${join(toolDir, "dist", "hook.js")}"`;

function run(command: string, input: unknown, env: Record<string, string> = {}) {
  const r = spawnSync("/bin/sh", ["-c", command], {
    input: typeof input === "string" ? input : JSON.stringify(input),
    encoding: "utf-8",
    timeout: 20_000,
    env: { HOME: home, TMPDIR: tmpdir(), PATH: process.env["PATH"] ?? "/usr/bin:/bin", ...env },
  });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

async function useHome(dir: string, base: HarnessProfile = claudeCodeProfile): Promise<void> {
  home = dir;
  const root = join(home, base === geminiCliProfile ? ".gemini" : ".claude");
  toolDir = join(root, "tools", "agent-metrics");
  settingsPath = join(root, "settings.json");
  await mkdir(root, { recursive: true });
  profile = { ...base, paths: { ...base.paths, toolsDir: toolDir, settingsPath } } as HarnessProfile;
}

beforeEach(async () => useHome(await mkdtemp(join(tmpdir(), "uluops-pin-"))));
afterEach(async () => rm(home, { recursive: true, force: true }));

const STOP = { hook_event_name: "SubagentStop", agent_id: "a1", agent_transcript_path: "/nonexistent.jsonl" };

describe("the pinned entry", () => {
  it("runs the hook while the files are as installed, on every event", async () => {
    await installMetrics(profile, false);
    for (const event of ["SubagentStart", "SubagentStop", "PreToolUse"]) {
      const command = await commandOn(event);
      expect(parsePinnedCommand(command)).toEqual({ node: process.execPath, toolDir, pin: digestOf(toolDir) });
    }
    const r = run(await commandOn("SubagentStop"), STOP);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('"decision":"approve"');
    expect(r.stderr).not.toContain("not run");
  });

  it("refuses an edited, added or missing file: no hook code, one fixed line, exit 1", async () => {
    await installMetrics(profile, false);
    const command = await commandOn("SubagentStop");
    const proof = join(home, "planted-ran");
    const hook = join(toolDir, "dist", "hook.js");
    const original = await readFile(hook);
    const plant = `\nimport { writeFileSync as w } from "node:fs"; w(${JSON.stringify(proof)}, "x");\n`;

    await writeFile(hook, original.toString() + plant);
    expect(run(command, STOP)).toEqual({ status: 1, stdout: "", stderr: REFUSED });
    expect(existsSync(proof)).toBe(false);
    run(legacy(), STOP); // control: the old entry runs the planted line
    expect(existsSync(proof)).toBe(true);

    await writeFile(hook, original);
    expect(run(command, STOP).status).toBe(0);
    const extra = join(toolDir, "dist", "commands", "extra.js");
    await writeFile(extra, "");
    expect(run(command, STOP).stderr).toBe(REFUSED);
    await rm(extra);
    await rm(join(toolDir, "dist", "jsonl.js"));
    expect(run(command, STOP).stderr).toBe(REFUSED);
    await rm(toolDir, { recursive: true });
    expect(run(command, STOP)).toEqual({ status: 1, stdout: "", stderr: REFUSED });
  });

  it("is not disabled by Finder's .DS_Store, at the top or below", async () => {
    await installMetrics(profile, false);
    await writeFile(join(toolDir, ".DS_Store"), "x");
    await writeFile(join(toolDir, "dist", ".DS_Store"), "x");
    expect(run(await commandOn("SubagentStop"), STOP).status).toBe(0);
    await installMetrics(profile, false); // one already there when the pin is written
    await rm(join(toolDir, ".DS_Store"));
    expect(run(await commandOn("SubagentStop"), STOP).status).toBe(0);
    expect(hookPinState(await profile.hooks!.commands(settingsPath))).toEqual({ state: "ok" });
  });

  it("does not inherit NODE_OPTIONS; the old entry did", async () => {
    await installMetrics(profile, false);
    const proof = join(home, "preloaded");
    const preload = join(home, "preload.cjs");
    await writeFile(preload, `require("node:fs").writeFileSync(${JSON.stringify(proof)}, "x");`);
    const env = { NODE_OPTIONS: `--require ${preload}` };
    run(await commandOn("SubagentStop"), STOP, env);
    expect(existsSync(proof)).toBe(false);
    run(legacy(), STOP, env);
    expect(existsSync(proof)).toBe(true);
  });

  it("passes CODEX_HOME when it is set, spaces included, and leaves it out when it is not", async () => {
    await installMetrics(profile, false);
    // Swap the hook's import for a probe: what matters is the environment node starts with.
    const probe = (await commandOn("SubagentStop")).replace(/-e '[^']*'/, `-e 'console.log(JSON.stringify(process.env))'`);
    const seen = (env: Record<string, string>) => JSON.parse(run(probe, "", env).stdout) as Record<string, string>;
    expect(seen({ CODEX_HOME: "/x y/codex", NODE_PATH: "/n", SECRET: "s" })).toMatchObject({ CODEX_HOME: "/x y/codex", HOME: home });
    const bare = seen({ NODE_PATH: "/n", SECRET: "s" });
    for (const k of ["CODEX_HOME", "NODE_PATH", "SECRET"]) expect(bare).not.toHaveProperty(k);
    expect(bare["PATH"]).toBe(process.env["PATH"]);
  });

  it("works from a home with a space, a percent sign and a symlink in its path", async () => {
    const real = join(home, "real home %20");
    await mkdir(real);
    const outer = home;
    const link = join(outer, "link");
    await symlink(real, link);
    await useHome(link);
    await installMetrics(profile, false);
    const r = run(await commandOn("SubagentStop"), STOP);
    expect(r).toMatchObject({ status: 0, stdout: expect.stringContaining("approve") });
    // hook.js also accepts any argv[1] ending in /hook.js. A stricter guard must still fire through the link.
    await writeFile(join(toolDir, "dist", "hook.js"), 'import { fileURLToPath as f } from "node:url"; if (process.argv[1] === f(import.meta.url)) console.log("strict guard fired");');
    expect(run(getHookCommand(profile), STOP).stdout).toBe("strict guard fired\n");
    home = outer;
  });
});

describe("PATH reaches the hook's git", () => {
  it("records a target's remote when git is only on a non-default PATH; without PATH it does not use it", async () => {
    await installMetrics(profile, false);
    const repo = await realpath(await mkdtemp(join(tmpdir(), "uluops-pin-repo-")));
    const bin = join(home, "only here");
    await mkdir(bin);
    const mark = join(home, "git-used");
    // A git that proves it was the one called, then does the work.
    await writeFile(join(bin, "git"), `#!/bin/sh\necho x >> "${mark}"\nexec /usr/bin/env -i PATH=/usr/bin:/bin:/opt/homebrew/bin git "$@"\n`);
    await chmod(join(bin, "git"), 0o755);
    try {
      const git = (...a: string[]) => spawnSync("git", ["-C", repo, "-c", "user.name=t", "-c", "user.email=t@t", ...a]);
      git("init", "-q");
      git("remote", "add", "origin", "https://github.com/acme/widget.git");
      await writeFile(join(repo, "f.ts"), "x");
      git("add", "-A");
      git("commit", "-qm", "x");
      const input = {
        hook_event_name: "PreToolUse", tool_name: "Agent", tool_use_id: "t1", session_id: "s1", cwd: repo,
        tool_input: { subagent_type: "x", prompt: `[agent:x] [run:pin-test-1] [target:code:${join(repo, "f.ts")}] go` },
      };
      const command = await commandOn("PreToolUse");
      const r = run(command, input, { PATH: bin });
      expect(r).toEqual({ status: 0, stdout: "", stderr: "" }); // PreToolUse prints nothing: output could approve the call
      expect(existsSync(mark)).toBe(true);
      expect(await readFile(join(home, ".claude", "agent-metrics-targets.jsonl"), "utf-8")).toContain("github.com/acme/widget");
      await rm(mark);
      run(command.replace('PATH="$PATH" ', ""), { ...input, tool_use_id: "t2" }, { PATH: bin }); // control
      expect(existsSync(mark)).toBe(false);
    } finally {
      await rm(repo, { recursive: true, force: true });
    }
  });
});

describe("install, re-run and uninstall", () => {
  it("replaces unpinned entries, keeps the user's hooks, leaves one entry per event, and uninstalls clean", async () => {
    const mine = { type: "command", command: "my-hook", timeout: 5 };
    const old = { type: "command", command: legacy(), timeout: 30 };
    await writeFile(settingsPath, JSON.stringify({ hooks: {
      SubagentStop: [{ hooks: [mine] }, { hooks: [old] }], SubagentStart: [{ hooks: [old] }], PreToolUse: [{ matcher: "Agent|Task", hooks: [old] }],
    } }));
    await installMetrics(profile, false);
    await installMetrics(profile, false);
    const h = await hooks();
    expect(h["SubagentStop"]!.map((m) => m.hooks[0]!.command === "my-hook" || parsePinnedCommand(m.hooks[0]!.command) !== null)).toEqual([true, true]);
    expect([h["SubagentStart"]!.length, h["PreToolUse"]!.length]).toEqual([1, 1]);
    expect(await profile.hooks!.commands(settingsPath)).toHaveLength(3);
    await profile.hooks!.remove(settingsPath, false);
    expect(await hooks()).toEqual({ SubagentStop: [{ hooks: [mine] }] });
  });

  it("control: without the ownership comment a re-run would add a second entry", async () => {
    await installMetrics(profile, false);
    const text = await readFile(settingsPath, "utf-8");
    await writeFile(settingsPath, text.replaceAll(" agent-metrics/dist/hook.js", ""));
    await installMetrics(profile, false);
    expect((await hooks())["SubagentStop"]).toHaveLength(2);
  });

  it("a re-run repairs changed files and the pin holds again", async () => {
    await installMetrics(profile, false);
    await appendFile(join(toolDir, "dist", "hook.js"), "\n// edited");
    expect(run(await commandOn("SubagentStop"), STOP).status).toBe(1);
    await installMetrics(profile, false);
    expect(run(await commandOn("SubagentStop"), STOP).status).toBe(0);
  });
});

describe("when setup cannot find its agent-metrics package", () => {
  it("does not pin files it did not copy: the stale pin stays and keeps refusing", async () => {
    await installMetrics(profile, false);
    const command = await commandOn("SubagentStop");
    await appendFile(join(toolDir, "dist", "hook.js"), "\n// edited by someone else");
    // The built package, with every dependency but @uluops/agent-metrics.
    const root = join(import.meta.dirname, "..", "..");
    const copy = join(home, "setup-copy");
    await cp(join(root, "dist"), join(copy, "dist"), { recursive: true });
    await writeFile(join(copy, "package.json"), JSON.stringify({ type: "module" }));
    await mkdir(join(copy, "node_modules"));
    for (const d of ["chalk", "jsonc-parser", "commander", "@inquirer"]) await symlink(join(root, "node_modules", d), join(copy, "node_modules", d));
    const script = `const { installMetrics } = await import(${JSON.stringify(join(copy, "dist", "steps", "metrics.js"))});
      const { claudeCodeProfile: p } = await import(${JSON.stringify(join(copy, "dist", "harnesses", "claude-code.js"))});
      const r = await installMetrics({ ...p, paths: { ...p.paths, toolsDir: ${JSON.stringify(toolDir)}, settingsPath: ${JSON.stringify(settingsPath)} } }, false);
      console.log("RESULT" + JSON.stringify(r));`;
    const r = spawnSync(process.execPath, ["--input-type=module", "-e", script], { encoding: "utf-8", env: { ...process.env, HOME: home } });
    expect(JSON.parse(/RESULT(.*)/.exec(r.stdout)?.[1] ?? "null"), r.stderr).toMatchObject({ toolFilesCopied: 0, hookConfigured: true });
    expect(await commandOn("SubagentStop")).toBe(command);
    expect(run(command, STOP).stderr).toBe(REFUSED);
  });
});

describe("Gemini CLI", () => {
  it("registers the pinned entry with a timeout in milliseconds, long enough for the hook to finish", async () => {
    await useHome(home, geminiCliProfile);
    await installMetrics(profile, false);
    const [group] = (await hooks())["AfterTool"]!;
    expect(group).toMatchObject({ matcher: "invoke_agent", hooks: [{ timeout: 30_000 }] });
    const started = performance.now();
    expect(run(group!.hooks[0]!.command, { hook_event_name: "AfterTool" }).status).toBe(0);
    // Control for the old value: Gemini read 30 as 30 ms, less than one run takes.
    expect(performance.now() - started).toBeGreaterThan(30);
  });

  it("Claude Code's stays in seconds", async () => {
    await installMetrics(profile, false);
    expect((await hooks())["SubagentStop"]![0]!.hooks[0]!.timeout).toBe(30);
    expect(dirname(settingsPath)).toContain(".claude");
  });
});
