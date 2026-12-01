import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

const prompts = vi.hoisted(() => ({
  confirm: vi.fn(),
  input: vi.fn(async () => "someone@example.com"),
  password: vi.fn(async () => "Passw0rd!x"),
}));
vi.mock("@inquirer/prompts", () => prompts);

import { initContext, configureMetricsStep } from "../commands/helpers.js";
import { installMetrics } from "../steps/metrics.js";
import { getProfile } from "../harnesses/index.js";
import type { HarnessProfile } from "../harnesses/index.js";

function tty(v: boolean): void {
  Object.defineProperty(process.stdin, "isTTY", { value: v, configurable: true });
}
const realTty = process.stdin.isTTY;
let lines: string[];
beforeEach(() => {
  lines = [];
  vi.stubEnv("ULUOPS_API_KEY", "");
  prompts.input.mockClear();
  prompts.password.mockClear();
  vi.spyOn(console, "log").mockImplementation((m?: unknown) => {
    // eslint-disable-next-line no-control-regex
    lines.push(String(m).replace(/\u001b\[[0-9;]*m/g, ""));
  });
});
afterEach(() => {
  Object.defineProperty(process.stdin, "isTTY", { value: realTty, configurable: true });
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("--dry-run with signup creates nothing", () => {
  it("makes no /auth/register or /auth/keys call and asks for no email or password", async () => {
    tty(true);
    const f = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", f);

    const ctx = await initContext({ signup: true, skipValidation: false, yes: false, dryRun: true });

    expect(f).not.toHaveBeenCalled();
    expect(prompts.input).not.toHaveBeenCalled();
    expect(prompts.password).not.toHaveBeenCalled();
    expect(ctx.apiKey).toMatch(/^ulr_dry-run/);
    const out = lines.join("\n");
    expect(out).toContain("Would create your UluOps account");
    expect(out).toContain("no account or key was created");
    expect(out).not.toContain("Account created");
  });

  it("works non-interactively too (a dry run never prompts, so signup needs no terminal)", async () => {
    tty(false);
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    const ctx = await initContext({ signup: true, skipValidation: false, yes: true, dryRun: true });
    expect(f).not.toHaveBeenCalled();
    expect(ctx.apiKey).toMatch(/^ulr_dry-run/);
  });

  it("negative control: without --dry-run the same call does register", async () => {
    tty(true);
    const f = vi.fn(async (url: string) =>
      String(url).endsWith("/auth/register")
        ? new Response(JSON.stringify({ data: { sessionToken: "s", user: { id: "1", email: "someone@example.com" } } }), { status: 200 })
        : new Response(JSON.stringify({ data: { key: "ulr_real", apiKey: { id: "k", name: null } } }), { status: 200 }),
    );
    vi.stubGlobal("fetch", f);
    vi.stubEnv("HOME", await mkdtemp(join(tmpdir(), "uluops-dry-")));
    try {
      const ctx = await initContext({ signup: true, skipValidation: false, yes: false, dryRun: false });
      expect(f).toHaveBeenCalledTimes(2);
      expect(ctx.apiKey).toBe("ulr_real");
    } finally {
      await rm(process.env["HOME"]!, { recursive: true, force: true });
    }
  });
});

describe("--dry-run reports the hook a real run would configure", () => {
  it("installMetrics: a fresh machine (no hook.js yet) reports hookConfigured true, writes nothing", async () => {
    const dir = await mkdtemp(join(tmpdir(), "uluops-dry-metrics-"));
    try {
      const toolDir = join(dir, "tools", "agent-metrics");
      const profile = {
        displayName: "Claude Code",
        hooks: {
          install: async () => {
            throw new Error("must not install in a dry run");
          },
          check: async () => false,
          remove: async () => {},
        },
        paths: { toolsDir: toolDir, settingsPath: join(dir, "settings.json") },
      } as unknown as HarnessProfile;
      const res = await installMetrics(profile, true);
      expect(res.hookConfigured).toBe(true);
      expect(res.toolFilesCopied).toBeGreaterThan(0);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("configureMetricsStep prints 'Would configure', not 'not configured (tool files not found)'", async () => {
    const dir = await mkdtemp(join(tmpdir(), "uluops-dry-metrics-"));
    try {
      const real = getProfile("claude-code");
      const profile = {
        ...real,
        paths: { ...real.paths, toolsDir: join(dir, "tools"), settingsPath: join(dir, "settings.json") },
      } as HarnessProfile;
      await configureMetricsStep(profile, { dryRun: true });
      const out = lines.join("\n");
      expect(out).toContain("Would configure agent metrics");
      expect(out).not.toContain("not configured");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
