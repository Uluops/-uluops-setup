import { describe, it, expect } from "vitest";
import { rm, access } from "node:fs/promises";
import { join } from "node:path";
import { makeSandbox, runCliPiped } from "./helpers/cli-run.js";

const common = [
  "--harness", "claude-code", "--api-key", "ulr_test_key", "--skip-validation",
  "--no-cli", "--no-agent-metrics-cli", "--no-metrics",
];

describe("CLI: a flagless re-run keeps a local install local (real process, throwaway HOME)", () => {
  it("--scope local install, then the same command without the flag", async () => {
    const sb = await makeSandbox([".claude"]);
    try {
      const first = runCliPiped(sb, [...common, "--scope", "local"]);
      expect(first.status).toBe(0);
      expect(first.out).toContain(".mcp.json");
      // The first run wrote the project config, not the user config.
      await expect(access(join(sb.home, ".claude.json"))).rejects.toThrow();

      const second = runCliPiped(sb, common); // no --scope
      expect(second.status).toBe(0);
      expect(second.out).toContain("Keeping the recorded install location");
      expect(second.out).toContain(".mcp.json");
      await expect(access(join(sb.home, ".claude.json"))).rejects.toThrow();

      // An explicit flag still wins and moves it.
      const third = runCliPiped(sb, [...common, "--scope", "global"]);
      expect(third.status).toBe(0);
      await expect(access(join(sb.home, ".claude.json"))).resolves.toBeUndefined();
    } finally {
      await rm(sb.home, { recursive: true, force: true });
    }
  }, 120_000);
});
