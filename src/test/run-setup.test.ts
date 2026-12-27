import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mkdtemp, mkdir, writeFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

/**
 * Integration harness for runSetup — the step-injection rig the tracker's
 * deferred catch-branch issue asked for. Every helper step is mocked so the
 * orchestration itself (lock lifecycle, per-harness failure isolation,
 * once-per-run gating, manifest aggregation, exit ordering) is the thing
 * under test, with no filesystem or network side effects.
 */
vi.mock("./../commands/helpers.js");
vi.mock("./../lib/install-lock.js");
vi.mock("./../lib/manifest.js");
vi.mock("./../steps/username.js");
vi.mock("./../lib/display.js", () => ({
  ok: vi.fn(),
  warn: vi.fn(),
  fail: vi.fn(),
  info: vi.fn(),
  blank: vi.fn(),
  printSetupBanner: vi.fn(),
  printHarnessHeader: vi.fn(),
  printSetupSummary: vi.fn(),
  maskKey: vi.fn((k: string) => k),
  printAgentList: vi.fn(),
}));

import { runSetup } from "../commands/setup.js";
import * as helpers from "../commands/helpers.js";
import { acquireInstallLock } from "../lib/install-lock.js";
import { loadManifest, saveManifest } from "../lib/manifest.js";
import { maybeSetUsername } from "../steps/username.js";
import { printSetupSummary, warn, info } from "../lib/display.js";
import { setProjectRoot } from "../lib/paths.js";
import type { Manifest } from "../lib/manifest.js";
import { getProfile } from "../harnesses/index.js";

const h = vi.mocked(helpers);
const mockAcquireLock = vi.mocked(acquireInstallLock);
const mockLoadManifest = vi.mocked(loadManifest);
const mockSaveManifest = vi.mocked(saveManifest);
const mockMaybeSetUsername = vi.mocked(maybeSetUsername);
const mockSummary = vi.mocked(printSetupSummary);

/** Event journal — the ordering assertions read from this. */
let events: string[];

const baseOpts = {
  signup: false,
  scope: "global" as const,
  localDefs: false,
  shell: false,
  skipValidation: true,
  dryRun: false,
  yes: true, // skips conflict prompts — conflict path has its own test below
  harnesses: ["claude-code"],
};

function stubHappyPath(): void {
  h.initContext.mockResolvedValue({
    env: { shellProfile: null } as never,
    apiKey: "ulr_test",
  });
  h.checkConflicts.mockResolvedValue(undefined);
  h.configureMcpStep.mockResolvedValue({
    configPath: "/fake/claude.json",
    scope: "global",
    packageWarnings: [], keptKeys: [], replacedKeys: [],
  });
  h.installAgentsDefs.mockResolvedValue({
    copied: 1,
    skipped: 0,
    removed: 0,
    files: ["a.md"],
    failures: [],
  } as never);
  h.installCommandsDefs.mockResolvedValue({
    copied: 0,
    skipped: 0,
    removed: 0,
    files: [],
    failures: [],
  } as never);
  h.installSkillsDefs.mockResolvedValue({
    copied: 0,
    skipped: 0,
    removed: 0,
    files: [],
    failures: [],
  } as never);
  h.configureMetricsStep.mockResolvedValue({
    toolFilesCopied: 0,
    hookConfigured: false,
    hooksInstalledVersion: null,
  } as never);
  h.configureCliStep.mockResolvedValue(null);
  h.configureAgentMetricsCliStep.mockResolvedValue(null as never);
  h.runHealthCheck.mockResolvedValue(undefined);
  h.configureShell.mockResolvedValue(false);
  mockMaybeSetUsername.mockResolvedValue(undefined as never);
  mockLoadManifest.mockResolvedValue(null);
  mockSaveManifest.mockResolvedValue(undefined as never);
  mockAcquireLock.mockResolvedValue({
    release: vi.fn(async () => {
      events.push("lock:release");
    }),
  } as never);
}

beforeEach(() => {
  vi.clearAllMocks();
  events = [];
  stubHappyPath();
});

describe("runSetup exit/lock ordering", () => {
  it("on operational failure, releases the install lock BEFORE process.exit(1)", async () => {
    h.configureMcpStep.mockRejectedValue(new Error("EACCES: config"));
    const exitSpy = vi
      .spyOn(process, "exit")
      .mockImplementation(((code?: number) => {
        events.push(`exit:${code}`);
        return undefined as never;
      }) as never);

    await runSetup(baseOpts);

    // The regression this pins: process.exit used to fire inside the try,
    // skipping the finally that releases the lock.
    expect(events).toEqual(["lock:release", "exit:1"]);
    exitSpy.mockRestore();
  });

  it("on success, releases the lock and does NOT call process.exit", async () => {
    const exitSpy = vi
      .spyOn(process, "exit")
      .mockImplementation((() => undefined as never) as never);

    await runSetup(baseOpts);

    expect(events).toEqual(["lock:release"]);
    expect(exitSpy).not.toHaveBeenCalled();
    exitSpy.mockRestore();
  });

  it("releases the lock even when a post-MCP step throws (partial path)", async () => {
    h.installAgentsDefs.mockRejectedValue(new Error("mkdir EACCES"));
    const exitSpy = vi
      .spyOn(process, "exit")
      .mockImplementation(((code?: number) => {
        events.push(`exit:${code}`);
        return undefined as never;
      }) as never);

    await runSetup(baseOpts);

    expect(events).toEqual(["lock:release", "exit:1"]);
    exitSpy.mockRestore();
  });
});

describe("runSetup per-harness failure isolation", () => {
  it("one harness's MCP failure does not abort the sibling", async () => {
    h.configureMcpStep
      .mockRejectedValueOnce(new Error("EACCES on first harness"))
      .mockResolvedValueOnce({
        configPath: "/fake/second.json",
        scope: "global",
        packageWarnings: [], keptKeys: [], replacedKeys: [],
      });
    const exitSpy = vi
      .spyOn(process, "exit")
      .mockImplementation((() => undefined as never) as never);

    await runSetup({ ...baseOpts, harnesses: ["claude-code", "opencode"] });

    // Summary receives BOTH results: first failed, second ok.
    const results = mockSummary.mock.calls[0]![0].results;
    expect(results).toHaveLength(2);
    expect(results[0]!.status).toBe("failed");
    expect(results[1]!.status).toBe("ok");
    // Manifest aggregates only the harness with MCP success.
    const saved = mockSaveManifest.mock.calls[0]![0] as Manifest;
    expect(Object.keys(saved.harnesses)).toEqual(["opencode"]);
    // Operational failure still exits 1 after both harnesses ran.
    expect(exitSpy).toHaveBeenCalledWith(1);
    exitSpy.mockRestore();
  });

  it("a post-MCP step failure records a partial entry naming the failed step", async () => {
    h.installCommandsDefs.mockRejectedValue(new Error("disk full"));
    const exitSpy = vi
      .spyOn(process, "exit")
      .mockImplementation((() => undefined as never) as never);

    await runSetup(baseOpts);

    const saved = mockSaveManifest.mock.calls[0]![0] as Manifest;
    const entry = saved.harnesses["claude-code"]!;
    // MCP succeeded → entry exists; commands threw with agents complete →
    // partial names the step that failed, and the agents list is honest.
    expect(entry.partial).toBe("commands");
    expect(entry.agents).toEqual(["a.md"]);
    exitSpy.mockRestore();
  });
});

describe("runSetup once-per-run aggregation", () => {
  it("prompts for the agent-metrics CLI only when at least one harness configured the hook", async () => {
    await runSetup(baseOpts); // hookConfigured: false everywhere
    expect(h.configureAgentMetricsCliStep).not.toHaveBeenCalled();

    vi.clearAllMocks();
    events = [];
    stubHappyPath();
    h.configureMetricsStep.mockResolvedValue({
      toolFilesCopied: 3,
      hookConfigured: true,
      hooksInstalledVersion: "0.8.0",
    } as never);
    await runSetup(baseOpts);
    expect(h.configureAgentMetricsCliStep).toHaveBeenCalledTimes(1);
  });

  it("a supplied API key does not make the CLI-install prompts non-interactive", async () => {
    // --api-key / ULUOPS_API_KEY only supply the key (lib/interactive.ts):
    // the CLI steps get the yes flag, never the key, so they cannot treat it
    // as a reason to skip the prompt.
    h.configureMetricsStep.mockResolvedValue({
      toolFilesCopied: 3,
      hookConfigured: true,
      hooksInstalledVersion: "0.8.0",
    } as never);
    await runSetup({ ...baseOpts, apiKey: "ulr_supplied", yes: false });
    for (const step of [h.configureCliStep, h.configureAgentMetricsCliStep]) {
      expect(step).toHaveBeenCalledTimes(1);
      const arg = step.mock.calls[0]![0] as Record<string, unknown>;
      expect(arg).not.toHaveProperty("apiKey");
      expect(arg["yes"]).toBe(false);
    }
  });

  it("runs the CLI-install step exactly once across a multi-harness run", async () => {
    await runSetup({ ...baseOpts, harnesses: ["claude-code", "opencode"] });
    expect(h.configureCliStep).toHaveBeenCalledTimes(1);
    expect(h.initContext).toHaveBeenCalledTimes(1);
  });

  it("does not save a manifest when no harness reached MCP success", async () => {
    h.configureMcpStep.mockRejectedValue(new Error("down"));
    const exitSpy = vi
      .spyOn(process, "exit")
      .mockImplementation((() => undefined as never) as never);
    await runSetup(baseOpts);
    expect(mockSaveManifest).not.toHaveBeenCalled();
    exitSpy.mockRestore();
  });
});

describe("runSetup partial-state preservation over a prior install", () => {
  // The defect that survived three audit rounds because the only partial
  // test ran on a FRESH install: a step that throws during a RE-run must
  // not replace the populated prior entry with empty lists — uninstall
  // trusts those lists, and [] orphans every previously-installed file.
  const priorManifest = {
    version: "0.10.0",
    installedAt: "2026-08-01T00:00:00.000Z",
    shellModified: false,
    harnesses: {
      "claude-code": {
        installedAt: "2026-08-01T00:00:00.000Z",
        setupVersion: "0.10.0",
        mcpScope: "global" as const,
        mcpConfigPath: "/fake/claude.json",
        defsScope: "global" as const,
        // The real profile home: since 0.19.0 file lists are inherited only
        // for the same tree (scope AND path), so a placeholder path here
        // would read as a moved install and test nothing.
        defsPath: getProfile("claude-code").paths.home,
        agents: ["prev-a.md", "prev-b.md"],
        commands: ["agents/prev.md"],
        skills: ["skill/prev.md"],
        hooksInstalled: true,
        hooksInstalledVersion: "0.8.0",
        partial: null,
      },
    },
  };

  it("keeps the prior agents/commands/skills/hook record when a step throws mid-re-run", async () => {
    mockLoadManifest.mockResolvedValue(structuredClone(priorManifest));
    h.installAgentsDefs.mockRejectedValue(new Error("EACCES on assets"));
    const exitSpy = vi
      .spyOn(process, "exit")
      .mockImplementation((() => undefined as never) as never);

    await runSetup(baseOpts);

    const saved = mockSaveManifest.mock.calls[0]![0] as Manifest;
    const entry = saved.harnesses["claude-code"]!;
    expect(entry.partial).toBe("agents");
    // Preservation is the assertion — [] here means orphaned files.
    expect(entry.agents).toEqual(["prev-a.md", "prev-b.md"]);
    expect(entry.commands).toEqual(["agents/prev.md"]);
    expect(entry.skills).toEqual(["skill/prev.md"]);
    expect(entry.hooksInstalled).toBe(true);
    expect(entry.hooksInstalledVersion).toBe("0.8.0");
    exitSpy.mockRestore();
  });

  it("a completed step's fresh result still wins over the prior record", async () => {
    mockLoadManifest.mockResolvedValue(structuredClone(priorManifest));
    // agents completes with a NEW list; commands throws after it.
    h.installCommandsDefs.mockRejectedValue(new Error("disk full"));
    const exitSpy = vi
      .spyOn(process, "exit")
      .mockImplementation((() => undefined as never) as never);

    await runSetup(baseOpts);

    const saved = mockSaveManifest.mock.calls[0]![0] as Manifest;
    const entry = saved.harnesses["claude-code"]!;
    expect(entry.partial).toBe("commands");
    expect(entry.agents).toEqual(["a.md"]); // fresh result from stubHappyPath
    expect(entry.commands).toEqual(["agents/prev.md"]); // preserved
    exitSpy.mockRestore();
  });
});

describe("runSetup gate-split and isolation regressions (audit pass 6)", () => {
  it("scope flip preserves hook fields (settings-scoped) while NOT inheriting file lists (defs-scoped)", async () => {
    mockLoadManifest.mockResolvedValue({
      version: "0.10.0",
      installedAt: "2026-08-01T00:00:00.000Z",
      shellModified: false,
      harnesses: {
        "claude-code": {
          installedAt: "2026-08-01T00:00:00.000Z",
          setupVersion: "0.10.0",
          mcpScope: "global" as const,
          mcpConfigPath: "/fake/claude.json",
          defsScope: "global" as const,
          defsPath: "/fake/home",
          agents: ["global-a.md"],
          commands: [],
          skills: [],
          hooksInstalled: true,
          hooksInstalledVersion: "0.8.0",
          partial: null,
        },
      },
    });
    // --local-defs (scope flip) + metrics skipped (never observed)
    h.configureMetricsStep.mockResolvedValue({
      toolFilesCopied: 0,
      hookConfigured: false,
      hooksInstalledVersion: null,
      skippedReason: "no-metrics-flag",
    } as never);
    // agents step throws so the list fallback is exercised on the flip
    h.installAgentsDefs.mockRejectedValue(new Error("EACCES"));
    const exitSpy = vi
      .spyOn(process, "exit")
      .mockImplementation((() => undefined as never) as never);

    await runSetup({ ...baseOpts, localDefs: true, noMetrics: true });

    const saved = mockSaveManifest.mock.calls[0]![0] as Manifest;
    const entry = saved.harnesses["claude-code"]!;
    // Hook fields survive the flip: settings.json is scope-independent.
    expect(entry.hooksInstalled).toBe(true);
    expect(entry.hooksInstalledVersion).toBe("0.8.0");
    // File lists do NOT inherit across the flip (wrong tree).
    expect(entry.agents).toEqual([]);
    expect(entry.defsScope).toBe("local");
    exitSpy.mockRestore();
  });

  it("an operational conflict-check failure is isolated per-harness and the sibling's manifest is written", async () => {
    h.checkConflicts
      .mockRejectedValueOnce(new Error("Cannot verify conflicts in /x — EACCES"))
      .mockResolvedValueOnce(undefined);
    const exitSpy = vi
      .spyOn(process, "exit")
      .mockImplementation(((code?: number) => {
        events.push(`exit:${code}`);
        return undefined as never;
      }) as never);

    await runSetup({
      ...baseOpts,
      yes: false, // conflict check only runs without --yes
      harnesses: ["claude-code", "opencode"],
    });

    const results = mockSummary.mock.calls[0]![0].results;
    expect(results).toHaveLength(2);
    expect(results[0]!.status).toBe("failed"); // operational, NOT declined
    expect(results[1]!.status).toBe("ok");
    // The sibling's record is written — the failure never escaped the loop.
    const saved = mockSaveManifest.mock.calls[0]![0] as Manifest;
    expect(Object.keys(saved.harnesses)).toEqual(["opencode"]);
    // Operational failure → exit 1 (after lock release).
    expect(events).toContain("exit:1");
    exitSpy.mockRestore();
  });
});

describe("hook-state-unknown never overwrites the record (audit pass 7/8)", () => {
  const priorHooked = {
    version: "0.10.0",
    installedAt: "2026-08-01T00:00:00.000Z",
    shellModified: false,
    harnesses: {
      "claude-code": {
        installedAt: "2026-08-01T00:00:00.000Z",
        setupVersion: "0.10.0",
        mcpScope: "global" as const,
        mcpConfigPath: "/fake/claude.json",
        defsScope: "global" as const,
        defsPath: "/fake/home",
        agents: [],
        commands: [],
        skills: [],
        hooksInstalled: true,
        hooksInstalledVersion: "0.8.0",
        partial: null,
      },
    },
  };

  it("skippedReason 'hook-state-unknown' preserves the prior hook record", async () => {
    // The AF-002 branch that took seven audit passes to find: an unreadable
    // settings file must yield an UNOBSERVED result, never an observed
    // false that uninstall then trusts to skip hook removal.
    mockLoadManifest.mockResolvedValue(structuredClone(priorHooked));
    h.configureMetricsStep.mockResolvedValue({
      toolFilesCopied: 16,
      hookConfigured: false,
      hooksInstalledVersion: "0.9.0",
      skippedReason: "hook-state-unknown",
    } as never);

    await runSetup(baseOpts);

    const entry = (mockSaveManifest.mock.calls[0]![0] as Manifest).harnesses[
      "claude-code"
    ]!;
    expect(entry.hooksInstalled).toBe(true);
    expect(entry.hooksInstalledVersion).toBe("0.8.0");
  });

  it("a genuinely OBSERVING false still overrides the prior true (negative control)", async () => {
    // Without this, "unknown preserves" could regress into "everything
    // preserves" and a real hook removal would never be recordable.
    mockLoadManifest.mockResolvedValue(structuredClone(priorHooked));
    h.configureMetricsStep.mockResolvedValue({
      toolFilesCopied: 0,
      hookConfigured: false,
      hooksInstalledVersion: null,
    } as never);

    await runSetup(baseOpts);

    const entry = (mockSaveManifest.mock.calls[0]![0] as Manifest).harnesses[
      "claude-code"
    ]!;
    expect(entry.hooksInstalled).toBe(false);
    expect(entry.hooksInstalledVersion).toBeNull();
  });
});

describe("--local-defs moves to a per-harness folder (0.19.0)", () => {
  // Real files on disk: the cleanup calls the real uninstall helpers, and
  // the assertion is what is left in the old shared tree.
  let root: string;

  function localEntry(defsPath: string, agents: string[]) {
    return {
      installedAt: "2026-08-01T00:00:00.000Z",
      setupVersion: "0.18.0",
      mcpScope: "global" as const,
      mcpConfigPath: "/fake/claude.json",
      defsScope: "local" as const,
      defsPath,
      agents,
      commands: [],
      skills: [],
      hooksInstalled: false,
      hooksInstalledVersion: null,
      partial: null,
    };
  }

  async function seedSharedTree(files: string[]): Promise<string> {
    const shared = join(root, "uluops");
    await mkdir(join(shared, "agents"), { recursive: true });
    for (const f of files) await writeFile(join(shared, "agents", f), "old");
    return shared;
  }

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "uluops-migrate-"));
    setProjectRoot(root);
    stubHappyPath();
  });

  afterEach(() => {
    setProjectRoot(null);
  });

  it("records the per-harness path and cleans the vacated shared tree", async () => {
    const shared = await seedSharedTree(["a.md", "b.md"]);
    mockLoadManifest.mockResolvedValue({
      version: "0.18.0",
      installedAt: "2026-08-01T00:00:00.000Z",
      shellModified: false,
      harnesses: { "claude-code": localEntry(shared, ["a.md", "b.md"]) },
    });

    await runSetup({ ...baseOpts, localDefs: true });

    const entry = (mockSaveManifest.mock.calls[0]![0] as Manifest).harnesses["claude-code"]!;
    expect(entry.defsPath).toBe(join(root, "uluops", "claude-code"));
    // The emptied agents/ directory goes too; uluops/ itself stays (it now
    // holds the per-harness folders).
    expect(await readdir(shared)).not.toContain("agents");
  });

  it("leaves the shared tree alone while another harness still records it", async () => {
    const shared = await seedSharedTree(["a.md"]);
    mockLoadManifest.mockResolvedValue({
      version: "0.18.0",
      installedAt: "2026-08-01T00:00:00.000Z",
      shellModified: false,
      harnesses: {
        "claude-code": localEntry(shared, ["a.md"]),
        "gemini-cli": localEntry(shared, ["a.md"]),
      },
    });

    await runSetup({ ...baseOpts, localDefs: true }); // claude-code only

    expect(await readdir(join(shared, "agents"))).toEqual(["a.md"]);
    const saved = mockSaveManifest.mock.calls[0]![0] as Manifest;
    expect(saved.harnesses["gemini-cli"]!.defsPath).toBe(shared);
    const warned = vi.mocked(warn).mock.calls.map((c) => String(c[0]));
    expect(warned.some((w) => w.includes("gemini-cli still use it"))).toBe(true);
  });

  it("never deletes a tree it cannot identify as the retired layout (another project)", async () => {
    const otherProject = await mkdtemp(join(tmpdir(), "uluops-other-"));
    await mkdir(join(otherProject, "uluops", "claude-code", "agents"), { recursive: true });
    await writeFile(join(otherProject, "uluops", "claude-code", "agents", "a.md"), "theirs");
    mockLoadManifest.mockResolvedValue({
      version: "0.18.0",
      installedAt: "2026-08-01T00:00:00.000Z",
      shellModified: false,
      harnesses: {
        "claude-code": localEntry(join(otherProject, "uluops", "claude-code"), ["a.md"]),
      },
    });

    await runSetup({ ...baseOpts, localDefs: true });

    expect(await readdir(join(otherProject, "uluops", "claude-code", "agents"))).toEqual(["a.md"]);
    const entry = (mockSaveManifest.mock.calls[0]![0] as Manifest).harnesses["claude-code"]!;
    // The old list is not inherited onto the new tree.
    expect(entry.defsPath).toBe(join(root, "uluops", "claude-code"));
    const warned = vi.mocked(warn).mock.calls.map((c) => String(c[0]));
    expect(warned.some((w) => w.includes("definitions location changed"))).toBe(true);
  });
});

describe("a flagless re-run inherits each harness's recorded scope", () => {
  const { scope: _s, localDefs: _l, ...flagless } = baseOpts;

  function recorded(mcpScope: "global" | "local", defsScope: "global" | "local", defsPath: string) {
    return {
      installedAt: "2026-08-01T00:00:00.000Z",
      setupVersion: "0.22.0",
      mcpScope,
      mcpConfigPath: mcpScope === "local" ? "/proj/.mcp.json" : "/fake/claude.json",
      defsScope,
      defsPath,
      agents: ["a.md"],
      commands: [],
      skills: [],
      hooksInstalled: false,
      hooksInstalledVersion: null,
      partial: null,
    };
  }
  const priorLocal = (): Manifest => ({
    version: "0.22.0",
    installedAt: "2026-08-01T00:00:00.000Z",
    shellModified: false,
    harnesses: { "claude-code": recorded("local", "local", "/proj/uluops/claude-code") },
  });

  let root: string;
  beforeEach(async () => {
    root = "/proj"; // matches the recorded defsPath above
    setProjectRoot(root);
  });
  afterEach(() => {
    setProjectRoot(null);
  });

  it("a local-scope install re-run with no flags stays local", async () => {
    mockLoadManifest.mockResolvedValue(priorLocal());

    await runSetup(flagless);

    expect(h.configureMcpStep.mock.calls[0]![2]).toMatchObject({ scope: "local" });
    expect(h.installAgentsDefs.mock.calls[0]![1]).toMatchObject({ localDefs: true });
    const entry = (mockSaveManifest.mock.calls[0]![0] as Manifest).harnesses["claude-code"]!;
    expect(entry.mcpScope).toBe("local");
    expect(entry.defsScope).toBe("local");
    expect(entry.defsPath).toBe("/proj/uluops/claude-code");
    // The recorded file list is inherited because the tree did not move.
    const summaryArg = mockSummary.mock.calls[0]![0];
    expect(summaryArg.scopes?.["claude-code"]).toEqual({
      mcpScope: "local",
      defsScope: "local",
      inherited: true,
    });
  });

  it("an explicit --scope global still moves the MCP config", async () => {
    mockLoadManifest.mockResolvedValue(priorLocal());

    await runSetup({ ...flagless, scope: "global" });

    expect(h.configureMcpStep.mock.calls[0]![2]).toMatchObject({ scope: "global" });
    const entry = (mockSaveManifest.mock.calls[0]![0] as Manifest).harnesses["claude-code"]!;
    expect(entry.mcpScope).toBe("global");
    expect(entry.defsScope).toBe("local"); // only the flag that was passed moved
  });

  it("a harness with no manifest entry gets today's defaults (global)", async () => {
    mockLoadManifest.mockResolvedValue(priorLocal());

    await runSetup({ ...flagless, harnesses: ["opencode"] });

    expect(h.configureMcpStep.mock.calls[0]![2]).toMatchObject({ scope: "global" });
    expect(h.installAgentsDefs.mock.calls[0]![1]).toMatchObject({ localDefs: false });
    const entry = (mockSaveManifest.mock.calls[0]![0] as Manifest).harnesses["opencode"]!;
    expect(entry.mcpScope).toBe("global");
    expect(entry.defsScope).toBe("global");
  });

  it("each harness in one run keeps its own recorded scope", async () => {
    const m = priorLocal();
    m.harnesses["opencode"] = recorded("global", "global", "/fake/home");
    mockLoadManifest.mockResolvedValue(m);

    await runSetup({ ...flagless, harnesses: ["claude-code", "opencode"] });

    expect(h.configureMcpStep.mock.calls.map((c) => (c[2] as { scope: string }).scope)).toEqual([
      "local",
      "global",
    ]);
  });
});

describe("manifest times and the recorded version (F-11)", () => {
  const prior = (): Manifest => ({
    version: "0.21.0",
    installedAt: "2026-11-02T10:00:00.000Z",
    updatedAt: "2026-11-20T10:00:00.000Z",
    shellModified: false,
    harnesses: {
      "claude-code": {
        installedAt: "2026-11-20T10:00:00.000Z",
        setupVersion: "0.21.0",
        mcpScope: "global",
        mcpConfigPath: "/fake/claude.json",
        defsScope: "global",
        defsPath: "/fake/home",
        agents: [],
        commands: [],
        skills: [],
        hooksInstalled: false,
        hooksInstalledVersion: null,
        partial: null,
      },
    },
  });

  it("keeps the FIRST install time and records this run as updatedAt", async () => {
    mockLoadManifest.mockResolvedValue(prior());
    await runSetup(baseOpts);
    const saved = mockSaveManifest.mock.calls[0]![0] as Manifest;
    expect(saved.installedAt).toBe("2026-11-02T10:00:00.000Z");
    expect(saved.updatedAt).not.toBe("2026-11-20T10:00:00.000Z");
    expect(Date.now() - new Date(saved.updatedAt!).getTime()).toBeLessThan(60_000);
    // the per-harness entry is still 'last written' (verify's readiness compares against it)
    expect(saved.harnesses["claude-code"]!.installedAt).toBe(saved.updatedAt);
  });

  it("a first install sets both to the same instant", async () => {
    await runSetup(baseOpts);
    const saved = mockSaveManifest.mock.calls[0]![0] as Manifest;
    expect(saved.installedAt).toBe(saved.updatedAt);
  });

  it("'Already installed at' prints the RECORDED version, not the version being installed", async () => {
    mockLoadManifest.mockResolvedValue(prior());
    await runSetup(baseOpts);
    const lines = vi.mocked(info).mock.calls.map((c) => String(c[0]));
    expect(lines.some((l) => l.includes("Updating") && l.includes("0.21.0"))).toBe(true);
    const already = lines.find((l) => l.includes("Already installed at"))!;
    expect(already).toContain("v0.21.0");
    expect(already).not.toContain("0.23.0");
  });
});
