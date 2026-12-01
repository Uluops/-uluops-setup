import { describe, it, expect, afterEach } from "vitest";
import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { makeSandbox, runCliPiped } from "./helpers/cli-run.js";

const common = [
  "--harness", "claude-code", "--api-key", "ulr_test_key", "--skip-validation",
  "--no-cli", "--no-agent-metrics-cli",
];
const homes: string[] = [];
afterEach(async () => {
  for (const h of homes.splice(0)) await rm(h, { recursive: true, force: true });
});

describe("CLI outcomes (real process, throwaway HOME)", () => {
  it("a failed install exits 1 and prints no key-export trailer", async () => {
    const sb = await makeSandbox([".claude"]);
    homes.push(sb.home);
    await writeFile(join(sb.home, ".claude.json"), "not json{{{"); // unreadable config
    const r = runCliPiped(sb, common);
    expect(r.status).toBe(1);
    expect(r.out).toContain("Setup failed");
    expect(r.out).not.toContain("For SDK/CLI usage");
    expect(r.out).not.toMatch(/export ULUOPS_API_KEY/);
    expect(r.out).not.toMatch(/Restart/);
  }, 120_000);

  it("a dry run says it was a dry run: would-configure, no 'Setup complete', no restart", async () => {
    const sb = await makeSandbox([".claude"]);
    homes.push(sb.home);
    const r = runCliPiped(sb, [...common, "--dry-run"]);
    expect(r.status).toBe(0);
    expect(r.out).toContain("Would configure agent metrics");
    expect(r.out).not.toContain("not configured (tool files not found)");
    expect(r.out).toContain("Dry run complete");
    expect(r.out).not.toContain("Setup complete!");
    expect(r.out).not.toMatch(/Restart/);
  }, 120_000);

  it("--uninstall --harness claude (an alias) removes the claude-code install", async () => {
    const sb = await makeSandbox([".claude"]);
    homes.push(sb.home);
    const installed = runCliPiped(sb, [...common, "--no-metrics"]);
    expect(installed.status).toBe(0);
    const r = runCliPiped(sb, ["--uninstall", "--harness", "claude"]);
    expect(r.out).not.toContain("Unknown harness in --harness filter");
    expect(r.out).toContain("Removed MCP servers");
  }, 120_000);
});
