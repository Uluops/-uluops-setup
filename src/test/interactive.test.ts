import { describe, it, expect, afterEach } from "vitest";
import { rm } from "node:fs/promises";
import { makeSandbox, runCliPiped, runCliTty, hasPty } from "./helpers/cli-run.js";

const PROMPT = "Which would you like to install into";
const base = ["--dry-run", "--skip-validation", "--no-cli", "--no-agent-metrics-cli", "--no-metrics"];
const homes: string[] = [];
afterEach(async () => {
  for (const h of homes.splice(0)) await rm(h, { recursive: true, force: true });
});

describe("one definition of non-interactive (--yes OR stdin not a TTY)", () => {
  it.skipIf(!hasPty())("with a key supplied on a TTY, harness selection prompts", async () => {
    const sb = await makeSandbox([".claude", ".codex"]);
    homes.push(sb.home);
    const out = runCliTty(sb, [...base, "--api-key", "ulr_test_key"]);
    expect(out).toContain(PROMPT);
  }, 120_000);

  it.skipIf(!hasPty())("with a key supplied via ULUOPS_API_KEY on a TTY, harness selection prompts", async () => {
    const sb = await makeSandbox([".claude", ".codex"], { ULUOPS_API_KEY: "ulr_test_key" });
    homes.push(sb.home);
    const out = runCliTty(sb, base);
    expect(out).toContain(PROMPT);
  }, 120_000);

  it.skipIf(!hasPty())("with --yes on a TTY, no prompt fires and every detected harness installs", async () => {
    const sb = await makeSandbox([".claude", ".codex"]);
    homes.push(sb.home);
    const out = runCliTty(sb, [...base, "--api-key", "ulr_test_key", "--yes"]);
    expect(out).not.toContain(PROMPT);
    expect(out).toContain("2 harnesses (Claude Code, Codex)");
  }, 120_000);

  it("with stdin not a TTY, no prompt fires (even with a key and no --yes)", async () => {
    const sb = await makeSandbox([".claude", ".codex"]);
    homes.push(sb.home);
    const r = runCliPiped(sb, [...base, "--api-key", "ulr_test_key"]);
    expect(r.out).not.toContain(PROMPT);
    expect(r.out).toContain("Setup v");
  }, 120_000);
});

describe("non-interactive default harness set", () => {
  it("installs into every detected stable harness, not just the first", async () => {
    const sb = await makeSandbox([".claude", ".codex", ".gemini"]);
    homes.push(sb.home);
    const r = runCliPiped(sb, [...base, "--api-key", "ulr_test_key"]);
    expect(r.out).toContain("3 harnesses (Claude Code, Gemini CLI, Codex)");
    expect(r.out).toContain("installing into all");
  }, 120_000);
});
