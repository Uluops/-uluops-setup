/**
 * A re-run never replaces a newer installed definition with the bundled one (tracker
 * 18a83a06). Installed files are the bundled asset with its footer version rewritten, so
 * each case differs from the shipped file only in what the rule reads.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { installAgents } from "../steps/agents.js";
import { installCommands } from "../steps/commands.js";
import { checkConflicts, installAgentsDefs } from "../commands/helpers.js";
import { compareStamps, readStamp } from "../lib/definition-stamp.js";
import { ASSETS_DIR } from "../lib/paths.js";
import { fileHash } from "../lib/hash.js";
import type { HarnessProfile } from "../harnesses/index.js";

let dir: string;
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), "uluops-nodowngrade-")); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

const profile = (name: string): HarnessProfile => ({
  name, displayName: name, agentExtension: name === "codex" ? ".toml" : ".md",
  paths: { agentsDir: join(dir, "agents"), commandsDir: join(dir, "commands"), home: dir },
}) as unknown as HarnessProfile;

const FOOTER = /\*Generated from ([A-Z]+) v(\S+) \| (\w+): (\S+) v(\S+)\*/;
const asset = (harness: string, rel: string) => readFile(join(ASSETS_DIR, harness, rel), "utf-8");
/** The bundled file as another version would have rendered it. */
async function plant(harness: string, rel: string, version: string | null, language?: string): Promise<string> {
  const body = (await asset(harness, rel)).replace(FOOTER, (_m, l, lv, k, n, v) =>
    `*Generated from ${l} v${language ?? lv} | ${k}: ${n} v${version ?? v}*`);
  const text = `${body}\nlocal difference\n`;
  await mkdir(dirname(join(dir, rel)), { recursive: true });
  await writeFile(join(dir, rel), text);
  return text;
}
const installed = (rel: string) => readFile(join(dir, rel), "utf-8");

describe("installing over a newer definition", () => {
  it.each([
    ["claude-code", "agents/code-validator-agent.md"],
    ["gemini-cli", "agents/code-validator-agent.md"],
    ["opencode", "agents/code-validator-agent.md"],
    ["codex", "agents/code-validator-agent.toml"],
  ])("control: keeps the newer agent (%s)", async (harness, rel) => {
    const newer = await plant(harness, rel, "99.10.0");
    const res = await installAgents(profile(harness), false, false);
    expect(await installed(rel)).toBe(newer);
    expect(res.kept).toEqual([expect.objectContaining({ file: rel.slice("agents/".length), installed: "99.10.0" })]);
  });

  it.each([
    ["claude-code", "commands/agents/validate.md"],
    ["claude-code", "commands/workflows/prompt-audit.md"],
    ["claude-code", "commands/pipelines/ship.md"],
    ["gemini-cli", "commands/agents/validate.toml"],
  ])("control: keeps the newer command (%s %s)", async (harness, rel) => {
    const newer = await plant(harness, rel, "99.10.0");
    const res = await installCommands(profile(harness), false, false);
    expect(await installed(rel)).toBe(newer);
    expect(res.kept.map((k) => k.file)).toEqual([rel.slice("commands/".length)]);
  });

  it("--replace-newer overwrites it, and nothing is reported as kept", async () => {
    const rel = "agents/code-validator-agent.md";
    await plant("claude-code", rel, "99.0.0");
    const res = await installAgents(profile("claude-code"), false, false, undefined, true);
    expect(await installed(rel)).toBe(await asset("claude-code", rel));
    expect(res.kept).toEqual([]);
  });

  it("an older one is updated", async () => {
    await plant("claude-code", "agents/code-validator-agent.md", "0.0.1");
    const res = await installAgents(profile("claude-code"), false, false);
    expect(await installed("agents/code-validator-agent.md")).toBe(await asset("claude-code", "agents/code-validator-agent.md"));
    expect(res.kept).toEqual([]);
    expect(res.replacedSameVersion).toEqual([]);
  });

  it("same version: a newer language version is kept; otherwise it is replaced and named", async () => {
    const rel = "agents/code-validator-agent.md";
    const rerendered = await plant("claude-code", rel, null, "99.0.0");
    await plant("claude-code", "agents/code-auditor-agent.md", null);
    const res = await installAgents(profile("claude-code"), false, false);
    expect(await installed(rel)).toBe(rerendered);
    expect(res.kept.map((k) => k.file)).toEqual(["code-validator-agent.md"]);
    expect(res.replacedSameVersion).toEqual(["code-auditor-agent.md"]);
  });

  it("a kept file enters the manifest list only if setup had installed it", async () => {
    await plant("claude-code", "agents/code-validator-agent.md", "99.0.0");
    const first = await installAgents(profile("claude-code"), false, false);
    expect(first.files).not.toContain("code-validator-agent.md");
    const rerun = await installAgents(profile("claude-code"), false, false, ["code-validator-agent.md"]);
    expect(rerun.files).toContain("code-validator-agent.md");
    expect(await readdir(join(dir, "agents"))).toContain("code-validator-agent.md");
  });

  it("a dry run reports the same files and writes nothing; each is printed with the flag", async () => {
    await plant("claude-code", "agents/code-validator-agent.md", "99.10.0");
    const lines: string[] = [];
    const spy = vi.spyOn(console, "log").mockImplementation((...a: unknown[]) => { lines.push(a.join(" ")); });
    const warned = vi.spyOn(console, "warn").mockImplementation((...a: unknown[]) => { lines.push(a.join(" ")); });
    try {
      const res = await installAgentsDefs(profile("claude-code"), { localDefs: false, dryRun: true });
      expect(res.kept).toHaveLength(1);
    } finally { spy.mockRestore(); warned.mockRestore(); }
    const out = lines.join("\n");
    expect(out).toContain("1 kept");
    expect(out).toMatch(/code-validator-agent\.md.*99\.10\.0/);
    expect(out).toContain("--replace-newer");
    expect(await readdir(join(dir, "agents"))).toEqual(["code-validator-agent.md"]);
  });
});

describe("what a run says about the files it replaces (consumer-validate run #41)", () => {
  const rel = "agents/code-validator-agent.md";

  async function printed(run: () => Promise<unknown>): Promise<string> {
    const lines: string[] = [];
    const log = vi.spyOn(console, "log").mockImplementation((...a: unknown[]) => { lines.push(a.join(" ")); });
    const warned = vi.spyOn(console, "warn").mockImplementation((...a: unknown[]) => { lines.push(a.join(" ")); });
    try { await run(); } finally { log.mockRestore(); warned.mockRestore(); }
    return lines.join("\n");
  }

  it("names a same-version file rendered from an older language: it may hold an edit", async () => {
    await plant("claude-code", rel, null, "0.0.1");
    const res = await installAgents(profile("claude-code"), false, false);
    expect(await installed(rel)).toBe(await asset("claude-code", rel));
    expect(res.replacedSameVersion).toEqual(["code-validator-agent.md"]);
  });

  it.each([[true, "Would overwrite"], [false, "Overwrote"]])(
    "--replace-newer names each newer file with both versions (dryRun %s)", async (dryRun, verb) => {
      await plant("claude-code", rel, "99.10.0");
      const out = await printed(() =>
        installAgentsDefs(profile("claude-code"), { localDefs: false, dryRun, replaceNewer: true }));
      expect(out).toContain(`${verb} 1 agent(s) newer than the ones bundled here`);
      expect(out).toMatch(/code-validator-agent\.md: installed 99\.10\.0, bundled \d/);
    });

  it("the no-terminal refusal does not count files that would be kept or are identical", async () => {
    await plant("claude-code", rel, "99.10.0");
    await writeFile(join(dir, "agents/docs-validator-agent.md"), await asset("claude-code", "agents/docs-validator-agent.md"));
    await expect(checkConflicts(profile("claude-code"), false)).resolves.toBeUndefined();

    await plant("claude-code", "agents/code-auditor-agent.md", null);
    let message = "";
    await printed(() => checkConflicts(profile("claude-code"), false).catch((e: Error) => { message = e.message; }));
    expect(message).toContain("1 existing file(s) would be overwritten");
    await printed(() => checkConflicts(profile("claude-code"), false, true).catch((e: Error) => { message = e.message; }));
    expect(message).toContain("2 existing file(s) would be overwritten");
  });
});

describe("a file under a bundled name that is not that definition (tracker 166b45d8)", () => {
  const agent = "agents/code-auditor-agent.md";
  const name = "code-auditor-agent.md";
  const own = "---\nname: code-auditor\n---\nmy own agent\n";
  const write = async (rel: string, text: string) => {
    await mkdir(dirname(join(dir, rel)), { recursive: true });
    await writeFile(join(dir, rel), text);
  };
  const run = (prev?: string[], replaceNewer = false, hashes?: Record<string, string>) =>
    installAgents(profile("claude-code"), false, false, prev, replaceNewer, hashes);

  it.each([
    ["no version line", own],
    ["another definition's version line", `${own}*Generated from ADL v1.0.0 | Agent: mine v0.0.1*\n`],
  ])("keeps it, reports it, and does not record it (%s)", async (_n, text) => {
    await write(agent, text);
    const res = await run();
    expect(await installed(agent)).toBe(text);
    expect(res.kept).toEqual([expect.objectContaining({ file: name, installed: null })]);
    expect(res.files).not.toContain(name);
  });

  it("keeps a command the same way", async () => {
    const rel = "commands/agents/open-analyst.md";
    await write(rel, own);
    const res = await installCommands(profile("claude-code"), false, false);
    expect(await installed(rel)).toBe(own);
    expect(res.kept.map((k) => k.file)).toEqual(["agents/open-analyst.md"]);
  });

  it("keeps it where setup's own copy was replaced by the user's", async () => {
    await write(agent, own);
    const res = await run([name], false, { [`agents/${name}`]: fileHash("what setup wrote") });
    expect(await installed(agent)).toBe(own);
    expect(res.files).toContain(name);
  });

  it("updates a file setup itself wrote without a version line, and does not name it", async () => {
    await write(agent, own);
    const res = await run([name], false, { [`agents/${name}`]: fileHash(own) });
    expect(await installed(agent)).toBe(await asset("claude-code", agent));
    expect(res.kept).toEqual([]);
    expect(res.replacedNewer).toEqual([]);
  });

  it("a manifest without hashes cannot tell: replaces it and names it", async () => {
    await write(agent, own);
    const res = await run([name]);
    expect(await installed(agent)).toBe(await asset("claude-code", agent));
    expect(res.replacedNewer.map((k) => k.file)).toEqual([name]);
  });

  it("--replace-newer overwrites it and names it; an empty file is repaired", async () => {
    await write(agent, own);
    await write("agents/code-validator-agent.md", "");
    const res = await run(undefined, true);
    expect(await installed(agent)).toBe(await asset("claude-code", agent));
    expect(res.replacedNewer.map((k) => k.file)).toEqual([name]);
    expect(await installed("agents/code-validator-agent.md")).toBe(await asset("claude-code", "agents/code-validator-agent.md"));
  });
});

describe("definition stamps", () => {
  const stamp = (v: string, name = "x", lv = "1.0.0") => readStamp(`*Generated from ADL v${lv} | Agent: ${name} v${v}*`);

  it("compares numerically, not as text", () => {
    expect(compareStamps(stamp("1.10.0")!, stamp("1.9.0")!)).toBeGreaterThan(0);
    expect(compareStamps(stamp("1.0.0", "x", "1.21.0")!, stamp("1.0.0", "x", "1.9.0")!)).toBeGreaterThan(0);
  });

  it("does not compare different definitions, and reads the footer rather than a quoted one", () => {
    expect(compareStamps(stamp("2.0.0", "a")!, stamp("1.0.0", "b")!)).toBeNull();
    const quoted = "*Generated from ADL v1.0.0 | Agent: other v9.9.9*\ntext\n*Generated from ADL v1.0.0 | Agent: x v1.2.3*\n";
    expect(readStamp(quoted)?.version).toBe("1.2.3");
    expect(readStamp("no footer")).toBeNull();
  });

  it("every shipped agent and command carries a readable stamp", async () => {
    let n = 0;
    for (const h of ["claude-code", "gemini-cli", "opencode", "codex"]) {
      for (const e of await readdir(join(ASSETS_DIR, h), { recursive: true, withFileTypes: true })) {
        const p = join(e.parentPath, e.name);
        if (!e.isFile() || p.includes("/skills/")) continue;
        n++;
        expect(readStamp(await readFile(p, "utf-8")), p).not.toBeNull();
      }
    }
    expect(n).toBeGreaterThan(100);
  });
});
