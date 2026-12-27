/**
 * What a user changed survives setup: settings added to the UluOps MCP entries survive a
 * re-run, and a definition file changed since install survives --uninstall
 * (consumer-validate run #41).
 */
import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { mergeUluopsMcp } from "../lib/config-merger.js";
import { getProfile } from "../harnesses/index.js";
import { planServerKeys } from "../lib/server-keys.js";
import { OPS_MCP_SPEC } from "../lib/mcp-packages.js";

const pkgRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const DESTRUCTIVE = { ULUOPS_ALLOW_DESTRUCTIVE: "false" };

describe("a re-run keeps settings added to the UluOps MCP entries", () => {
  it("Claude Code and Gemini CLI: env and other keys stay, key and pin are updated", () => {
    const old = { mcpServers: { "uluops-tracker": {
      command: "npx", args: ["-y", "@uluops/ops-mcp@0.1.0"], timeout: 9000, trust: false,
      env: { ULUOPS_API_KEY: "ulr_old", ...DESTRUCTIVE },
    } } };
    const t = mergeUluopsMcp(old as never, "ulr_new", true).mcpServers!["uluops-tracker"]!;
    expect(t).toEqual({
      command: "npx", args: ["-y", OPS_MCP_SPEC], timeout: 9000, trust: false,
      env: { ULUOPS_API_KEY: "ulr_new", ...DESTRUCTIVE },
    });
  });

  it("drops the backend URLs an old setup stamped, but keeps one the user chose", () => {
    const run = (url: string) => mergeUluopsMcp({ mcpServers: { "uluops-tracker": {
      command: "npx", args: [], env: { ULUOPS_BASE_URL: url },
    } } } as never, "k").mcpServers!["uluops-tracker"]!.env;
    expect(run("https://api.uluops.ai/api/v1")).toEqual({ ULUOPS_API_KEY: "k" });
    expect(run("http://localhost:3000")).toEqual({ ULUOPS_API_KEY: "k", ULUOPS_BASE_URL: "http://localhost:3000" });
  });

  it("replaces a remote (url) entry whole: its keys do not fit a command entry", () => {
    const t = mergeUluopsMcp({ mcpServers: { "uluops-tracker": { type: "http", url: "https://x" } } } as never, "k");
    expect(t.mcpServers!["uluops-tracker"]).toEqual({ command: "npx", args: ["-y", OPS_MCP_SPEC], env: { ULUOPS_API_KEY: "k" } });
  });

  it("OpenCode: environment, enabled and timeout stay", () => {
    const out = getProfile("opencode").mcpConfig.merge({ mcp: { "uluops-tracker": {
      type: "local", command: ["npx", "old"], enabled: false, timeout: 5,
      environment: { ULUOPS_API_KEY: "ulr_old", ...DESTRUCTIVE },
    } } }, "ulr_new") as { mcp: Record<string, unknown> };
    expect(out.mcp["uluops-tracker"]).toEqual({
      type: "local", command: ["npx", "-y", OPS_MCP_SPEC], enabled: false, timeout: 5,
      environment: { ULUOPS_API_KEY: "ulr_new", ...DESTRUCTIVE },
    });
  });

  it.each([
    ["env table", `[mcp_servers.uluops-tracker.env]\nULUOPS_API_KEY = "ulr_old"\nULUOPS_ALLOW_DESTRUCTIVE = "false"`, ""],
    ["inline env", "", `env = { ULUOPS_API_KEY = "ulr_old", ULUOPS_ALLOW_DESTRUCTIVE = "false" }\n`],
  ])("Codex (%s): extra keys stay once, however often setup runs", (_n, table, inline) => {
    const raw = `[mcp_servers.uluops-tracker]\ncommand = "npx"\nargs = [\n  "-y",\n  "@uluops/ops-mcp@0.1.0",\n]\n` +
      `startup_timeout_sec = 40\n${inline}\n${table}\n\n[mcp_servers.mine]\ncommand = "x"\n`;
    const cfg = getProfile("codex").mcpConfig;
    const merge = (r: string) => (cfg.merge({ __rawToml: r }, "ulr_new") as { __rawToml: string }).__rawToml;
    const once = merge(raw);
    expect(once).toContain(`args = ["-y", "${OPS_MCP_SPEC}"]\nstartup_timeout_sec = 40\n`);
    expect(once).toContain(`[mcp_servers.uluops-tracker.env]\nULUOPS_API_KEY = "ulr_new"\nULUOPS_ALLOW_DESTRUCTIVE = "false"\n`);
    expect(once).toContain(`[mcp_servers.mine]\ncommand = "x"`);
    expect(once).not.toMatch(/ulr_old|0\.1\.0/);
    // The second run moves the seeded tool blocks above the server tables; from there it is stable.
    const twice = merge(once);
    expect(merge(twice)).toBe(twice);
    for (const kept of ["ULUOPS_ALLOW_DESTRUCTIVE", "startup_timeout_sec"]) expect(twice.split(kept)).toHaveLength(2);
  });
});

async function inHome(run: (home: string, setup: (...a: string[]) => string) => Promise<void>): Promise<void> {
    const home = await mkdtemp(join(tmpdir(), "uluops-keep-"));
    const setup = (...args: string[]) => {
      const r = spawnSync(process.execPath, ["--import", "tsx", "src/cli.ts", ...args], {
        cwd: pkgRoot, encoding: "utf-8", timeout: 60_000, env: { PATH: process.env["PATH"], HOME: home },
      });
      expect(r.status, r.stdout + r.stderr).toBe(0);
      return r.stdout + r.stderr;
    };
    try { await run(home, setup); } finally { await rm(home, { recursive: true, force: true }); }
  }
const INSTALL = ["--harness", "claude-code", "--api-key", "ulr_x", "--skip-validation", "-y", "--no-cli", "--no-agent-metrics-cli", "--no-metrics"];
describe("--uninstall leaves files changed since install", () => {
  const bump = (s: string) => s.replace(/(\*Generated from .* v)\d+\.\d+\.\d+\*/, "$199.0.0*");

  it("removes its own files, and leaves and names an edited agent and a newer command", async () => {
    await inHome(async (home, setup) => {
      setup(...INSTALL);
      const agents = join(home, ".claude", "agents");
      const commands = join(home, ".claude", "commands", "agents");
      const edited = join(agents, "code-validator-agent.md");
      const newer = join(commands, "audit.md");
      await writeFile(edited, (await readFile(edited, "utf-8")) + "\nmy edit\n");
      await writeFile(newer, bump(await readFile(newer, "utf-8")));
      const dry = setup("--uninstall", "--dry-run");
      const out = setup("--uninstall");
      expect(await readdir(agents)).toEqual(["code-validator-agent.md"]);
      expect(await readdir(commands)).toEqual(["audit.md"]);
      for (const text of [dry, out]) {
        expect(text).toContain("agents/code-validator-agent.md");
        expect(text).toContain("commands/agents/audit.md");
      }
    });
  }, 120_000);

  it("a file kept by a re-run stays, and a manifest without hashes still protects newer files", async () => {
    await inHome(async (home, setup) => {
      setup(...INSTALL);
      const agents = join(home, ".claude", "agents");
      const f = join(agents, "code-validator-agent.md");
      await writeFile(f, bump(await readFile(f, "utf-8")));
      setup(...INSTALL);
      const mPath = join(home, ".uluops", "manifest.json");
      const m = JSON.parse(await readFile(mPath, "utf-8"));
      expect(m.harnesses["claude-code"].agents).toContain("code-validator-agent.md");
      expect(Object.keys(m.harnesses["claude-code"].fileHashes).length).toBeGreaterThan(40);
      delete m.harnesses["claude-code"].fileHashes; // as setup 0.25.0 wrote it
      delete m.contentHash;
      await writeFile(mPath, JSON.stringify(m));
      setup("--uninstall");
      expect(await readdir(agents)).toEqual(["code-validator-agent.md"]);
    });
  }, 120_000);
});

describe("two MCP entries with different API keys (tracker 0170a241)", () => {
  const shapes = {
    "claude-code": (t: string, r: string) => ({ mcpServers: {
      "uluops-tracker": { command: "npx", args: [], env: { ULUOPS_API_KEY: t } },
      "uluops-registry": { command: "npx", args: [], env: { ULUOPS_API_KEY: r } } } }),
    "gemini-cli": (t: string, r: string) => shapes["claude-code"]!(t, r),
    opencode: (t: string, r: string) => ({ mcp: {
      "uluops-tracker": { type: "local", command: [], environment: { ULUOPS_API_KEY: t } },
      "uluops-registry": { type: "local", command: [], environment: { ULUOPS_API_KEY: r } } } }),
    codex: (t: string, r: string) => ({ __rawToml:
      `[mcp_servers.uluops-tracker]\ncommand = "npx"\n\n[mcp_servers.uluops-tracker.env]\nULUOPS_API_KEY = "${t}"\n\n` +
      `[mcp_servers.uluops-registry]\ncommand = "npx"\nenv = { ULUOPS_API_KEY = '${r}' }\n` }),
  } as Record<string, (t: string, r: string) => Record<string, unknown>>;

  it.each(Object.keys(shapes))("%s: each entry's key is read, and a key each is written back", (harness) => {
    const cfg = getProfile(harness).mcpConfig;
    const before = shapes[harness]!("ulr_t", "ulr_r");
    const keys = { "uluops-tracker": "ulr_t", "uluops-registry": "ulr_r" };
    expect(cfg.keys(before)).toEqual(keys);
    expect(cfg.keys(cfg.merge(before, keys))).toEqual(keys);
    expect(cfg.keys(cfg.merge({}, "ulr_one"))).toEqual({ "uluops-tracker": "ulr_one", "uluops-registry": "ulr_one" });
  });

  const plan = (t: string | undefined, r: string | undefined, force = false) => {
    const p = planServerKeys({ "uluops-tracker": t, "uluops-registry": r }, "new", force);
    return [p.keys["uluops-tracker"], p.keys["uluops-registry"], p.kept.length, p.replaced.length];
  };
  it.each([
    ["different, one is this run's", plan("new", "r"), ["new", "r", 1, 0]],
    ["different, neither is this run's", plan("t", "r"), ["t", "r", 2, 0]],
    ["different, --replace-keys", plan("t", "r", true), ["new", "new", 0, 2]],
    ["the same old key: a rotation", plan("t", "t"), ["new", "new", 0, 2]],
    ["only one entry", plan(undefined, "r"), ["new", "new", 0, 1]],
    ["none", plan(undefined, undefined), ["new", "new", 0, 0]],
  ])("%s", (_n, got, want) => { expect(got).toEqual(want); });

  it("through the CLI: kept and named without printing a key; --replace-keys writes both", async () => {
    await inHome(async (home, setup) => {
      const path = join(home, ".claude.json");
      await writeFile(path, JSON.stringify(shapes["claude-code"]!("ulr_x", "ulr_publisher")));
      const read = async () => getProfile("claude-code").mcpConfig.keys(JSON.parse(await readFile(path, "utf-8")));
      const out = setup(...INSTALL);
      expect(await read()).toEqual({ "uluops-tracker": "ulr_x", "uluops-registry": "ulr_publisher" });
      expect(out).toMatch(/Not this run's key: uluops-registry \(--replace-keys/);
      const forced = setup(...INSTALL, "--replace-keys");
      expect(await read()).toEqual({ "uluops-tracker": "ulr_x", "uluops-registry": "ulr_x" });
      expect(forced).toMatch(/Replaced a different API key in: uluops-registry/);
      expect(out + forced).not.toContain("ulr_publisher");
    });
  }, 120_000);
});
