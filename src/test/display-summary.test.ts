import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { printAgentList, printSetupSummary } from "../lib/display.js";
import type { PerHarnessResult } from "../commands/per-harness.js";
import type { HarnessProfile } from "../harnesses/index.js";

/**
 * Capture console.log into a buffer and strip ANSI color codes so
 * assertions can match plain substrings. printSetupSummary is the
 * primary user-facing rendering surface for multi-harness runs; every
 * status icon, every re-run hint, and the header line are all
 * regression-sensitive.
 */
const ANSI = /\x1B\[[0-9;]*m/g;
let captured: string[] = [];
let originalLog: typeof console.log;

beforeEach(() => {
  captured = [];
  originalLog = console.log;
  console.log = (...args: unknown[]) => {
    captured.push(args.map((a) => String(a).replace(ANSI, "")).join(" "));
  };
});

afterEach(() => {
  console.log = originalLog;
  vi.restoreAllMocks();
});

function output(): string {
  return captured.join("\n");
}

function profile(name: string, displayName: string, hooks = false): HarnessProfile {
  return { name, displayName, hooks } as unknown as HarnessProfile;
}

function okResult(
  name: string,
  displayName: string,
  counts: { agents?: number; commands?: number; skills?: number; metrics?: boolean } = {},
): PerHarnessResult {
  return {
    harnessName: name,
    profile: profile(name, displayName, !!counts.metrics),
    status: "ok",
    agentsResult: counts.agents !== undefined
      ? ({ files: Array.from({ length: counts.agents }, (_, i) => `x${i}`) } as unknown as PerHarnessResult["agentsResult"])
      : undefined,
    commandsResult: counts.commands !== undefined
      ? ({ files: Array.from({ length: counts.commands }, (_, i) => `x${i}`) } as unknown as PerHarnessResult["commandsResult"])
      : undefined,
    skillsResult: counts.skills !== undefined
      ? ({ files: Array.from({ length: counts.skills }, (_, i) => `x${i}`) } as unknown as PerHarnessResult["skillsResult"])
      : undefined,
    metricsResult: counts.metrics
      ? ({ hookConfigured: true } as unknown as PerHarnessResult["metricsResult"])
      : undefined,
  };
}

function failedResult(
  name: string,
  displayName: string,
  error: string,
  partial?: PerHarnessResult["partial"],
): PerHarnessResult {
  return {
    harnessName: name,
    profile: profile(name, displayName),
    status: "failed",
    error,
    partial,
  };
}

function declinedResult(name: string, displayName: string): PerHarnessResult {
  return {
    harnessName: name,
    profile: profile(name, displayName),
    status: "declined",
    error: "user declined",
  };
}

describe("printSetupSummary — empty input", () => {
  it("no-ops when results is empty (runSetup short-circuits before calling)", async () => {
    await printSetupSummary({ results: [] });
    expect(captured).toEqual([]);
  });
});

describe("printSetupSummary — single-harness ok (regression baseline)", () => {
  it("prints today's 'Setup complete!' banner shape for a single ok harness", async () => {
    // Single-harness single-result must NOT use the multi-harness section
    // block; today's UX is the regression baseline for 99% of users.
    // Skip the claude-code branch so we don't trigger the agent-catalog
    // I/O (printAgentList reads the asset directory).
    await printSetupSummary({
      results: [okResult("opencode", "OpenCode", { agents: 23 })],
    });
    const out = output();
    expect(out).toContain("Setup complete!");
    expect(out).toContain("(OpenCode)");
    expect(out).toContain("23 agents");
    // Single-harness should NOT emit per-harness section labels like "[OpenCode] installed"
    expect(out).not.toMatch(/\[OpenCode\] installed/);
    // Key guidance: where the key lives, not a masked export to copy.
    expect(out).toContain("~/.uluops/credentials.json");
    expect(out).not.toMatch(/export ULUOPS_API_KEY/);
    expect(out).not.toMatch(/\*{4,}/);
    // Restart instruction
    expect(out).toMatch(/Restart OpenCode/);
  });
});

describe("printSetupSummary — kept files", () => {
  it("counts a kept file once, whether or not the manifest records it", async () => {
    const r = okResult("opencode", "OpenCode");
    r.agentsResult = {
      files: ["a.md", "recorded.md"],
      kept: [{ file: "recorded.md" }, { file: "yours.md" }],
    } as unknown as PerHarnessResult["agentsResult"];
    await printSetupSummary({ results: [r] });
    expect(output()).toContain("3 agents");
  });
});

describe("printAgentList", () => {
  it("lists the installed pipelines and shows each LEGACY workflow's successor in full", async () => {
    await printAgentList();
    const out = output();
    expect(out).toContain("/pipelines:ship");
    expect(out).toContain("/pipelines:aristotle ");
    for (const n of ["post-implementation", "pre-implementation", "prompt-audit"]) {
      expect(out).toMatch(new RegExp(`/workflows:${n} .*/pipelines:${n}\\)`));
    }
  });

  it("keeps a space after every command name, and the MODEL column under its heading", async () => {
    await printAgentList();
    const lines = output().split("\n");
    const rows = lines.filter((l) => l.includes("/agents:"));
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.filter((l) => !/\/agents:[a-z0-9-]+ /.test(l))).toEqual([]);
    const model = lines.find((l) => l.includes("MODEL"))!.indexOf("MODEL");
    expect(rows.filter((l) => !/^ \S/.test(l.slice(model - 1)))).toEqual([]);
  });
});

describe("printSetupSummary — single-harness declined", () => {
  it("prints 'Setup skipped' header, no restart line", async () => {
    await printSetupSummary({
      results: [declinedResult("opencode", "OpenCode")],
    });
    const out = output();
    expect(out).toContain("Setup skipped");
    expect(out).toContain("(OpenCode)");
    expect(out).toContain("declined the conflict prompt");
    // Nothing installed → no restart instruction
    expect(out).not.toMatch(/Restart/);
  });
});

describe("printSetupSummary — single-harness failed", () => {
  it("prints 'Setup failed' header with error message", async () => {
    await printSetupSummary({
      results: [failedResult("opencode", "OpenCode", "EACCES on opencode.json")],
    });
    const out = output();
    expect(out).toContain("Setup failed");
    expect(out).toContain("(OpenCode)");
    expect(out).toContain("EACCES on opencode.json");
    expect(out).not.toMatch(/Restart/);
  });
});

describe("printSetupSummary — multi-harness all ok", () => {
  it("prints aggregate header + per-harness ok lines + combined restart instruction", async () => {
    await printSetupSummary({
      results: [
        okResult("opencode", "OpenCode", { agents: 23 }),
        okResult("codex", "Codex", { agents: 23, skills: 1 }),
      ],
    });
    const out = output();
    expect(out).toContain("Setup complete:");
    expect(out).toContain("2 installed");
    expect(out).toContain("of 2 harnesses");
    expect(out).toMatch(/\[OpenCode\] installed/);
    expect(out).toMatch(/\[Codex\] installed/);
    expect(out).toContain("23 agents");
    expect(out).toContain("1 skills");
    // Restart line lists BOTH
    expect(out).toMatch(/Restart each of OpenCode, Codex to load agents/);
  });
});

describe("printSetupSummary — multi-harness mixed (ok + failed + declined)", () => {
  it("prints 'Setup finished:' header (not 'complete') with per-status counts", async () => {
    await printSetupSummary({
      results: [
        okResult("claude-code", "Claude Code", { agents: 23, commands: 28, metrics: true }),
        failedResult("opencode", "OpenCode", "EACCES", undefined),
        declinedResult("codex", "Codex"),
      ],
    });
    const out = output();
    expect(out).toContain("Setup finished:");
    expect(out).toContain("1 installed");
    expect(out).toContain("1 failed");
    expect(out).toContain("1 declined");
    expect(out).toContain("of 3 harnesses");
    // Per-harness lines
    expect(out).toMatch(/\[Claude Code\] installed/);
    expect(out).toMatch(/\[OpenCode\] failed — EACCES/);
    expect(out).toMatch(/\[Codex\] skipped — user declined conflict prompt/);
    // Re-run hints attach to failed entries
    expect(out).toMatch(/Re-run: npx @uluops\/setup --harness opencode/);
    // Restart instruction lists only the ok harness
    expect(out).toMatch(/Restart Claude Code/);
    expect(out).not.toMatch(/Restart .*OpenCode/);
  });
});

describe("printSetupSummary — multi-harness with partial entry", () => {
  it("renders partial with 'failed at \"<step>\"' wording + re-run hint", async () => {
    await printSetupSummary({
      results: [
        okResult("claude-code", "Claude Code", { agents: 23 }),
        failedResult("opencode", "OpenCode", "mkdir: EACCES", "agents"),
      ],
    });
    const out = output();
    expect(out).toMatch(/\[OpenCode\] partial — failed at "agents": mkdir: EACCES/);
    expect(out).toMatch(/Re-run: npx @uluops\/setup --harness opencode/);
  });
});

describe("printSetupSummary — multi-harness all declined", () => {
  it("'0 installed, 2 declined of 2' header, no restart line at all", async () => {
    await printSetupSummary({
      results: [
        declinedResult("claude-code", "Claude Code"),
        declinedResult("codex", "Codex"),
      ],
    });
    const out = output();
    expect(out).toContain("Setup finished:");
    expect(out).toContain("0 installed");
    expect(out).toContain("2 declined");
    expect(out).not.toMatch(/Restart/);
  });
});

describe("printSetupSummary — re-run hints keep this run's scope", () => {
  it("a failed harness's hint and the update line carry --scope local --local-defs", async () => {
    await printSetupSummary({
      results: [
        okResult("claude-code", "Claude Code", { agents: 23 }),
        failedResult("opencode", "OpenCode", "EACCES", undefined),
      ],
      scope: { mcpScope: "local", defsScope: "local" },
    });
    const out = output();
    expect(out).toContain("Re-run: npx @uluops/setup --harness opencode --scope local --local-defs");
    expect(out).toContain(
      "Run again to update: npx @uluops/setup@latest --harness claude-code,opencode --scope local --local-defs",
    );
  });
});

describe("printSetupSummary — per-harness scopes", () => {
  it("harnesses installed with different scopes get one update command each", async () => {
    await printSetupSummary({
      results: [
        okResult("claude-code", "Claude Code", { agents: 23 }),
        okResult("opencode", "OpenCode", { agents: 23 }),
      ],
      scopes: {
        "claude-code": { mcpScope: "local", defsScope: "local" },
        opencode: { mcpScope: "global", defsScope: "global" },
      },
    });
    const out = output();
    expect(out).toContain("npx @uluops/setup@latest --harness claude-code --scope local --local-defs");
    expect(out).toContain("npx @uluops/setup@latest --harness opencode");
    expect(out).not.toContain("--harness claude-code,opencode");
  });
});

describe("printSetupSummary — key guidance and failure", () => {
  it("a failed run prints no key guidance (nothing was installed)", async () => {
    await printSetupSummary({
      results: [failedResult("claude-code", "Claude Code", "Could not read /home/x/.claude.json", undefined)],
    });
    const out = output();
    expect(out).toContain("Setup failed");
    expect(out).not.toContain("For SDK/CLI usage");
    expect(out).not.toContain("credentials.json");
    expect(out).not.toMatch(/export ULUOPS_API_KEY/);
    expect(out).not.toMatch(/Restart/);
  });

  it("says --shell wrote the export when it did, instead of telling the user to add it", async () => {
    await printSetupSummary({
      results: [okResult("opencode", "OpenCode", { agents: 23 })],
      shellModified: true,
    });
    const out = output();
    expect(out).toContain("ULUOPS_API_KEY was added to your shell profile");
    expect(out).not.toMatch(/add to your shell profile/);
  });
});

describe("printSetupSummary — dry run", () => {
  it("says it was a dry run: no 'Setup complete', no restart, no key guidance", async () => {
    await printSetupSummary({
      results: [okResult("opencode", "OpenCode", { agents: 23 })],
      dryRun: true,
    });
    const out = output();
    expect(out).toContain("Dry run complete");
    expect(out).toContain("nothing was changed");
    expect(out).not.toContain("Setup complete!");
    expect(out).not.toMatch(/Restart/);
    expect(out).not.toContain("credentials.json");
    expect(out).toContain("without --dry-run");
  });

  it("multi-harness dry run says 'would install'", async () => {
    await printSetupSummary({
      results: [okResult("opencode", "OpenCode", { agents: 23 }), okResult("codex", "Codex", { agents: 23 })],
      dryRun: true,
    });
    const out = output();
    expect(out).toContain("2 would install");
    expect(out).toContain("[OpenCode] would install");
    expect(out).not.toMatch(/\] installed/);
  });
});

describe("printSetupSummary — restart line with --local-defs (F-8)", () => {
  it("does not promise agents load when the definitions are in the project folder", async () => {
    await printSetupSummary({
      results: [okResult("opencode", "OpenCode", { agents: 23 })],
      scopes: { opencode: { mcpScope: "global", defsScope: "local" } },
    });
    const out = output();
    expect(out).toContain("Restart OpenCode to load the MCP servers.");
    expect(out).not.toContain("to load agents");
    expect(out).toMatch(/definitions were copied to .*\/uluops\/opencode\/, which setup does not point OpenCode at/);
  });

  it("a global-defs install still says 'to load agents' (control)", async () => {
    await printSetupSummary({
      results: [okResult("opencode", "OpenCode", { agents: 23 })],
      scopes: { opencode: { mcpScope: "global", defsScope: "global" } },
    });
    expect(output()).toContain("Restart OpenCode to load agents.");
  });
});
