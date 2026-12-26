import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const pkgRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

/** Run --uninstall against a throwaway HOME holding a one-harness manifest. */
async function uninstall(...flags: string[]): Promise<string> {
  const home = await mkdtemp(join(tmpdir(), "uluops-uninstall-"));
  try {
    await mkdir(join(home, ".uluops"));
    await writeFile(join(home, ".uluops", "credentials.json"), "{}");
    await writeFile(join(home, ".uluops", "manifest.json"), JSON.stringify({
      version: "0.26.0", installedAt: "2026-12-26T00:00:00.000Z", shellModified: false,
      harnesses: { opencode: {
        installedAt: "2026-12-26T00:00:00.000Z", setupVersion: "0.26.0",
        mcpScope: "global", mcpConfigPath: join(home, "opencode.json"),
        defsScope: "global", defsPath: join(home, "defs"),
        agents: [], commands: [], hooksInstalled: false,
      } },
    }));
    const r = spawnSync(process.execPath, ["--import", "tsx", "src/cli.ts", "--uninstall", ...flags], {
      cwd: pkgRoot, encoding: "utf-8", timeout: 30_000,
      env: { PATH: process.env["PATH"], HOME: home },
    });
    expect(r.status, r.stderr).toBe(0);
    return r.stdout;
  } finally {
    await rm(home, { recursive: true, force: true });
  }
}

describe("--uninstall closing message", () => {
  it("a dry run says nothing was removed", async () => {
    const out = await uninstall("--dry-run");
    expect(out).toContain("Dry run complete — nothing was removed.");
    expect(out).not.toContain("UluOps has been removed");
  });

  it("a full uninstall names the API key file it leaves", async () => {
    const out = await uninstall();
    expect(out).toContain("UluOps has been removed");
    expect(out).toContain("Your API key is still in ~/.uluops/credentials.json");
  });
});
