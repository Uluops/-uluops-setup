import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { writeFile, mkdir, mkdtemp } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

// verify() uses loadManifest and getProfile (which returns real profiles).
// We mock loadManifest to control the manifest shape, but let profiles
// use their real McpConfigStrategy implementations.
vi.mock("../lib/manifest.js");

// verify() reads ~/.uluops/credentials.json when ULUOPS_API_KEY is unset.
// Every test gets a throwaway home so none reads the developer's real file.
// vi.hoisted: the mock factory runs before module-level `let`s initialise
// (profiles call homedir() at import).
const home = vi.hoisted(() => ({ dir: null as string | null }));
vi.mock("node:os", async (importOriginal) => {
  const original = await importOriginal<typeof import("node:os")>();
  return {
    ...original,
    homedir: () => home.dir ?? original.homedir(),
  };
});

import { verify } from "../steps/verify.js";
import { loadManifest } from "../lib/manifest.js";
import type { Manifest } from "../lib/manifest.js";

const mockLoadManifest = vi.mocked(loadManifest);

let tmpDir: string;

function makeManifest(
  defsPath: string,
  mcpConfigPath: string,
  overrides?: Partial<Manifest["harnesses"]["claude-code"]>,
): Manifest {
  return {
    version: "0.3.0",
    installedAt: "2026-05-01T00:00:00Z",
    shellModified: false,
    harnesses: {
      "claude-code": {
        installedAt: "2026-05-01T00:00:00Z",
        setupVersion: "0.3.0",
        mcpScope: "global",
        mcpConfigPath,
        defsScope: "global",
        defsPath,
        agents: [],
        commands: [],
        hooksInstalled: false,
        ...overrides,
      },
    },
  };
}

const originalFetch = globalThis.fetch;

beforeEach(async () => {
  vi.clearAllMocks();
  vi.stubEnv("ULUOPS_API_KEY", "");
  tmpDir = await mkdtemp(join(tmpdir(), "uluops-verify-"));
  home.dir = join(tmpDir, "home");
  // verify() now probes npm resolvability (and may hit auth/health
  // endpoints): stub fetch so NO test in this file depends on live network,
  // and reset the availability cache so per-test stubs actually apply.
  // Pattern mirrors config-merger.test.ts.
  globalThis.fetch = vi.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({ data: { email: "verify@test" } }),
  } as unknown as Response);
  const { __resetAvailabilityCacheForTesting } = await import(
    "../lib/config-merger.js"
  );
  __resetAvailabilityCacheForTesting();
});

afterEach(async () => {
  globalThis.fetch = originalFetch;
  vi.unstubAllEnvs();
  home.dir = null;
  const { __resetAvailabilityCacheForTesting } = await import(
    "../lib/config-merger.js"
  );
  __resetAvailabilityCacheForTesting();
});

describe("verify", () => {
  it("returns failed check when no manifest exists", async () => {
    mockLoadManifest.mockResolvedValue(null);

    const result = await verify();

    expect(result.ok).toBe(false);
    expect(result.checks).toHaveLength(1);
    expect(result.checks[0]!.label).toBe("Manifest found");
    expect(result.checks[0]!.passed).toBe(false);
  });

  it("checks MCP config for both servers", async () => {
    const defsPath = join(tmpDir, "defs");
    const agentsDir = join(defsPath, "agents");
    await mkdir(agentsDir, { recursive: true });

    // Write a real Claude Code config with both servers
    const configPath = join(tmpDir, "claude.json");
    await writeFile(
      configPath,
      JSON.stringify({
        mcpServers: {
          "uluops-tracker": { command: "npx", args: [], env: {} },
          "uluops-registry": { command: "npx", args: [], env: {} },
        },
      }),
    );
    await writeFile(join(agentsDir, "agent1.md"), "content");

    mockLoadManifest.mockResolvedValue(
      makeManifest(defsPath, configPath, { agents: ["agent1.md"] }),
    );

    const result = await verify();

    const mcpCheck = result.checks.find((c) =>
      c.label.includes("MCP config"),
    );
    expect(mcpCheck).toBeDefined();
    expect(mcpCheck!.passed).toBe(true);
  });

  it("reports missing MCP servers", async () => {
    const defsPath = join(tmpDir, "defs");
    await mkdir(join(defsPath, "agents"), { recursive: true });

    const configPath = join(tmpDir, "claude.json");
    await writeFile(
      configPath,
      JSON.stringify({
        mcpServers: {
          "uluops-registry": { command: "npx", args: [], env: {} },
        },
      }),
    );

    mockLoadManifest.mockResolvedValue(makeManifest(defsPath, configPath));

    const result = await verify();

    expect(result.ok).toBe(false);
    const mcpCheck = result.checks.find(
      (c) => c.label.includes("MCP config") && !c.passed,
    );
    expect(mcpCheck).toBeDefined();
  });

  it("reports missing agent files", async () => {
    const defsPath = join(tmpDir, "defs");
    await mkdir(join(defsPath, "agents"), { recursive: true });
    await writeFile(join(defsPath, "agents", "agent1.md"), "content");

    const configPath = join(tmpDir, "claude.json");
    await writeFile(configPath, JSON.stringify({ mcpServers: { "uluops-tracker": {}, "uluops-registry": {} } }));

    mockLoadManifest.mockResolvedValue(
      makeManifest(defsPath, configPath, {
        agents: ["agent1.md", "agent2.md"],
      }),
    );

    const result = await verify();

    expect(result.ok).toBe(false);
    const agentCheck = result.checks.find((c) => c.label.includes("agents"));
    expect(agentCheck).toBeDefined();
    expect(agentCheck!.passed).toBe(false);
    expect(agentCheck!.detail).toContain("Missing 1");
  });

  it("emits partial-install warning when manifest entry has partial set", async () => {
    // Partial install means a per-harness step threw mid-pipeline after
    // MCP succeeded. The recorded file lists are still honest (post-Phase
    // 0.5 contract), so the per-file checks should still pass, but the
    // run must flip to ok=false so the user knows to re-run.
    const defsPath = join(tmpDir, "defs");
    await mkdir(join(defsPath, "agents"), { recursive: true });
    await writeFile(join(defsPath, "agents", "a.md"), "content");

    const configPath = join(tmpDir, "claude.json");
    await writeFile(
      configPath,
      JSON.stringify({
        mcpServers: {
          "uluops-tracker": { command: "npx", args: [], env: {} },
          "uluops-registry": { command: "npx", args: [], env: {} },
        },
      }),
    );

    mockLoadManifest.mockResolvedValue(
      makeManifest(defsPath, configPath, {
        agents: ["a.md"],
        partial: "commands", // step that threw — commands never attempted
      }),
    );

    const result = await verify();

    expect(result.ok).toBe(false);
    const partialCheck = result.checks.find((c) =>
      c.label.includes("partial install"),
    );
    expect(partialCheck).toBeDefined();
    expect(partialCheck!.passed).toBe(false);
    expect(partialCheck!.label).toContain('failed at "commands"');
    expect(partialCheck!.detail).toContain("Re-run: npx @uluops/setup --harness claude-code");

    // The per-file MCP + agents checks should still have run and passed
    // (recorded lists are honest — partial is about which step DIDN'T run,
    // not corruption of what did).
    const mcpCheck = result.checks.find((c) => c.label.includes("MCP config"));
    expect(mcpCheck?.passed).toBe(true);
    const agentsCheck = result.checks.find((c) => c.label.includes("agents in"));
    expect(agentsCheck?.passed).toBe(true);
  });

  it("partial: null on the manifest entry does NOT emit the partial-install check", async () => {
    // Regression guard: pre-Phase-1 manifests have no `partial` field at
    // all; Phase 1+ writes `partial: null` for fully-installed harnesses.
    // Neither case should produce a partial-install warning row.
    const defsPath = join(tmpDir, "defs");
    await mkdir(join(defsPath, "agents"), { recursive: true });
    await writeFile(join(defsPath, "agents", "a.md"), "content");

    const configPath = join(tmpDir, "claude.json");
    await writeFile(
      configPath,
      JSON.stringify({
        mcpServers: {
          "uluops-tracker": { command: "npx", args: [], env: {} },
          "uluops-registry": { command: "npx", args: [], env: {} },
        },
      }),
    );

    mockLoadManifest.mockResolvedValue(
      makeManifest(defsPath, configPath, {
        agents: ["a.md"],
        partial: null,
      }),
    );

    const result = await verify();
    const partialCheck = result.checks.find((c) =>
      c.label.includes("partial install"),
    );
    expect(partialCheck).toBeUndefined();
  });

  it("passes when all manifest entries match filesystem", async () => {
    const defsPath = join(tmpDir, "defs");
    await mkdir(join(defsPath, "agents"), { recursive: true });
    await writeFile(join(defsPath, "agents", "a.md"), "content");

    const configPath = join(tmpDir, "claude.json");
    await writeFile(
      configPath,
      JSON.stringify({
        mcpServers: {
          "uluops-tracker": { command: "npx", args: [], env: { ULUOPS_API_KEY: "ulr_test" } },
          "uluops-registry": { command: "npx", args: [], env: { ULUOPS_API_KEY: "ulr_test" } },
        },
      }),
    );

    mockLoadManifest.mockResolvedValue(
      makeManifest(defsPath, configPath, { agents: ["a.md"] }),
    );

    const result = await verify();

    const failedChecks = result.checks.filter((c) => !c.passed);
    expect(failedChecks).toHaveLength(0);
    expect(result.ok).toBe(true);
  });
});

describe("MCP package resolvability check", () => {
  // Helper: a fully-healthy on-disk state so the ONLY variable is the
  // npm probe. Mirrors the "passes when all manifest entries match" setup.
  async function healthySetup(): Promise<void> {
    const defsPath = join(tmpDir, "defs");
    await mkdir(join(defsPath, "agents"), { recursive: true });
    const configPath = join(tmpDir, "claude.json");
    await writeFile(
      configPath,
      JSON.stringify({
        mcpServers: {
          "uluops-tracker": { command: "npx", args: [], env: {} },
          "uluops-registry": { command: "npx", args: [], env: {} },
        },
      }),
    );
    mockLoadManifest.mockResolvedValue(makeManifest(defsPath, configPath));
  }

  it("passes and appears in checks when every package resolves", async () => {
    await healthySetup();
    const result = await verify();
    const check = result.checks.find(
      (c) => c.label === "MCP packages resolvable on npm",
    );
    expect(check).toBeDefined();
    expect(check!.passed).toBe(true);
  });

  it("fails the run and names the packages when the registry 404s them", async () => {
    await healthySetup();
    globalThis.fetch = vi.fn().mockImplementation((url: string | URL) => {
      const u = String(url);
      if (u.includes("registry.npmjs.org")) {
        return Promise.resolve({ ok: false, status: 404 } as Response);
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({ data: { email: "verify@test" } }),
      } as unknown as Response);
    });
    const result = await verify();
    const check = result.checks.find(
      (c) => c.label === "MCP packages resolvable on npm",
    );
    expect(check).toBeDefined();
    expect(check!.passed).toBe(false);
    expect(check!.detail).toContain("not published on npm (HTTP 404)");
    expect(check!.detail).toContain("MCP servers will fail to start");
    expect(result.ok).toBe(false);
  });

  it("reports an unreachable npm as a network failure, skipped, without failing the run", async () => {
    await healthySetup();
    globalThis.fetch = vi.fn().mockImplementation((url: string | URL) => {
      const u = String(url);
      if (u.includes("registry.npmjs.org")) {
        return Promise.reject(
          Object.assign(new Error("getaddrinfo ENOTFOUND"), {
            code: "ENOTFOUND",
          }),
        );
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({ data: { email: "verify@test" } }),
      } as unknown as Response);
    });
    const result = await verify();
    // The probe's rows: never "not found", never a failed row.
    const rows = result.checks.filter((c) => c.label.startsWith("MCP packages resolvable on npm"));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.skipped).toBe(true);
    expect(rows[0]!.passed).toBe(true);
    expect(rows[0]!.detail).toContain("could not reach registry.npmjs.org");
    expect(rows[0]!.detail).not.toMatch(/not found|not published|will fail to start/);
    expect(result.checks.filter((c) => !c.passed)).toHaveLength(0);
    expect(result.ok).toBe(true);
  });
});

describe("API key check", () => {
  // A healthy install, so the API key row is the only variable.
  async function healthySetup(): Promise<void> {
    const defsPath = join(tmpDir, "defs");
    await mkdir(join(defsPath, "agents"), { recursive: true });
    const configPath = join(tmpDir, "claude.json");
    await writeFile(
      configPath,
      JSON.stringify({
        mcpServers: {
          "uluops-tracker": { command: "npx", args: [], env: {} },
          "uluops-registry": { command: "npx", args: [], env: {} },
        },
      }),
    );
    mockLoadManifest.mockResolvedValue(makeManifest(defsPath, configPath));
  }

  async function writeCredentials(contents: string): Promise<void> {
    await mkdir(join(home.dir!, ".uluops"), { recursive: true });
    await writeFile(join(home.dir!, ".uluops", "credentials.json"), contents);
  }

  // Answers the self-identity endpoint per `identity`, answers the npm
  // registry 200, and answers registry-api /users/me 400 the way production
  // does (its /users/:id route validates the id as a UUID before any auth).
  function routeFetch(identity: { status: number; body?: unknown }) {
    const fetchMock = vi.fn().mockImplementation((url: string | URL) => {
      const u = String(url);
      if (u.includes("/api/v1/auth/me")) {
        return Promise.resolve({
          ok: identity.status >= 200 && identity.status < 300,
          status: identity.status,
          json: async () => identity.body,
        } as unknown as Response);
      }
      if (u.includes("/registry/users/")) {
        return Promise.resolve({
          ok: false,
          status: 400,
          json: async () => ({ error: { id: ["Invalid uuid"] } }),
        } as unknown as Response);
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({}),
      } as unknown as Response);
    });
    globalThis.fetch = fetchMock;
    return fetchMock;
  }

  function apiRow(result: Awaited<ReturnType<typeof verify>>) {
    return result.checks.find((c) => c.label.startsWith("API key"));
  }

  it("validates an exported key against /api/v1/auth/me, not registry /users/me", async () => {
    await healthySetup();
    vi.stubEnv("ULUOPS_API_KEY", "ulr_env");
    const fetchMock = routeFetch({ status: 200, body: { data: { email: "env@test" } } });

    const result = await verify();

    const row = apiRow(result);
    expect(row).toBeDefined();
    expect(row!.passed).toBe(true);
    expect(row!.label).toBe("API key valid (user: env@test)");
    expect(row!.detail).toBe("key from ULUOPS_API_KEY");
    expect(result.ok).toBe(true);
    const urls = fetchMock.mock.calls.map((c) => String(c[0]));
    expect(urls.length).toBeGreaterThan(0);
    expect(urls.some((u) => u.includes("/registry/users/"))).toBe(false);
  });

  it("falls back to the credentials file when ULUOPS_API_KEY is unset", async () => {
    await healthySetup();
    await writeCredentials(JSON.stringify({ default: { apiKey: "ulr_file" } }));
    const fetchMock = routeFetch({ status: 200, body: { data: { email: "file@test" } } });

    const result = await verify();

    const row = apiRow(result);
    expect(row).toBeDefined();
    expect(row!.passed).toBe(true);
    expect(row!.detail).toBe("key from ~/.uluops/credentials.json");
    const identityCall = fetchMock.mock.calls.find((c) =>
      String(c[0]).includes("/api/v1/auth/me"),
    );
    expect(identityCall).toBeDefined();
    const init = identityCall![1] as RequestInit;
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer ulr_file");
  });

  it("reports a skipped row, not a silent pass, when no key exists anywhere", async () => {
    await healthySetup();
    routeFetch({ status: 200, body: { data: { email: "unused@test" } } });

    const result = await verify();

    const row = apiRow(result);
    expect(row).toBeDefined();
    expect(row!.skipped).toBe(true);
    expect(row!.passed).toBe(true);
    expect(row!.detail).toBe("no key in ULUOPS_API_KEY or ~/.uluops/credentials.json");
    expect(result.ok).toBe(true);
  });

  it("gives the install-time remedy on a 401", async () => {
    await healthySetup();
    vi.stubEnv("ULUOPS_API_KEY", "ulr_revoked");
    routeFetch({ status: 401 });

    const result = await verify();

    const row = apiRow(result);
    expect(row).toBeDefined();
    expect(row!.passed).toBe(false);
    expect(row!.detail).toBe(
      "Invalid API key — generate a new one at app.uluops.ai/settings/api-keys (key from ULUOPS_API_KEY)",
    );
    expect(result.ok).toBe(false);
  });

  it("fails on an unreadable credentials file rather than reporting no key", async () => {
    await healthySetup();
    await writeCredentials("{ not json");
    routeFetch({ status: 200, body: { data: { email: "unused@test" } } });

    const result = await verify();

    const row = apiRow(result);
    expect(row).toBeDefined();
    expect(row!.passed).toBe(false);
    expect(row!.detail).toMatch(/^Malformed credentials file at /);
    expect(result.ok).toBe(false);
  });
});

describe("re-run hints keep the recorded scope", () => {
  it("a partial local install's hint and the fix command carry --scope local --local-defs", async () => {
    const defsPath = join(tmpDir, "defs");
    await mkdir(join(defsPath, "agents"), { recursive: true });
    const configPath = join(tmpDir, "mcp.json");
    await writeFile(configPath, JSON.stringify({ mcpServers: {} }));
    mockLoadManifest.mockResolvedValue(
      makeManifest(defsPath, configPath, {
        mcpScope: "local",
        defsScope: "local",
        partial: "agents",
      }),
    );

    const result = await verify();

    const partial = result.checks.find((c) => c.label.includes("partial install"));
    expect(partial).toBeDefined();
    expect(partial!.detail).toBe(
      "Re-run: npx @uluops/setup --harness claude-code --scope local --local-defs",
    );
    expect(result.fixCommands).toEqual([
      "npx @uluops/setup --harness claude-code --scope local --local-defs",
    ]);
  });
});


describe("config-since-install row and derived ok (F-5, F-17)", () => {
  async function healthy(installedAt: string): Promise<void> {
    const defsPath = join(tmpDir, "defs");
    await mkdir(join(defsPath, "agents"), { recursive: true });
    const configPath = join(tmpDir, "claude.json");
    await writeFile(
      configPath,
      JSON.stringify({
        mcpServers: {
          "uluops-tracker": { command: "npx", args: [], env: {} },
          "uluops-registry": { command: "npx", args: [], env: {} },
        },
      }),
    );
    const m = makeManifest(defsPath, configPath);
    m.harnesses["claude-code"]!.installedAt = installedAt;
    mockLoadManifest.mockResolvedValue(m);
  }
  const rowFor = (r: Awaited<ReturnType<typeof verify>>) =>
    r.checks.find((c) => c.label.startsWith("[Claude Code] Config since install"))!;

  it("never claims the harness 'loaded' anything: an mtime measurement, informational", async () => {
    await healthy("2026-05-01T00:00:00Z"); // config written long after install
    const row = rowFor(await verify());
    expect(row.info).toBe(true);
    expect(row.passed).toBe(true);
    expect(row.detail).toContain("config file changed since install");
    expect(row.detail).not.toMatch(/loaded|Active/);
  });

  it("says so when the config is unchanged since install, still informational", async () => {
    await healthy(new Date(Date.now() + 60_000).toISOString());
    const row = rowFor(await verify());
    expect(row.info).toBe(true);
    expect(row.passed).toBe(true);
    expect(row.detail).toContain("unchanged since install");
    expect(row.detail).not.toMatch(/Waiting/);
  });

  it("ok is derived: it is true exactly when every row passed (no ✗ above 'All checks passed')", async () => {
    await healthy("2026-05-01T00:00:00Z");
    const good = await verify();
    expect(good.checks.every((c) => c.passed)).toBe(true);
    expect(good.ok).toBe(true);

    // Break one thing: a manifest agent that is not on disk.
    const defsPath = join(tmpDir, "defs");
    const broken = makeManifest(defsPath, join(tmpDir, "claude.json"), { agents: ["gone.md"] });
    mockLoadManifest.mockResolvedValue(broken);
    const bad = await verify();
    expect(bad.checks.some((c) => !c.passed)).toBe(true);
    expect(bad.ok).toBe(false);
  });

  it("an unreachable npm adds a skipped row, not a failed one, and the run stays ok", async () => {
    await healthy("2026-05-01T00:00:00Z");
    globalThis.fetch = vi.fn().mockImplementation((url: string | URL) =>
      String(url).includes("registry.npmjs.org")
        ? Promise.reject(new TypeError("fetch failed"))
        : Promise.resolve({ ok: true, status: 200, json: async () => ({ data: { email: "v@t" } }) } as unknown as Response),
    );
    const r = await verify();
    expect(r.checks.filter((c) => !c.passed)).toHaveLength(0);
    expect(r.ok).toBe(true);
  });
});

describe("manifest row says which date it is (F-11)", () => {
  async function setup(extra: Partial<Manifest>): Promise<void> {
    const defsPath = join(tmpDir, "defs");
    await mkdir(join(defsPath, "agents"), { recursive: true });
    const configPath = join(tmpDir, "claude.json");
    await writeFile(configPath, JSON.stringify({ mcpServers: { "uluops-tracker": {}, "uluops-registry": {} } }));
    mockLoadManifest.mockResolvedValue({ ...makeManifest(defsPath, configPath), ...extra });
  }

  it("with updatedAt: first install and last run", async () => {
    await setup({ installedAt: "2026-11-02T10:00:00Z", updatedAt: "2026-12-01T09:00:00Z" });
    const r = await verify();
    expect(r.checks[0]!.label).toBe("Manifest found (v0.3.0, first installed 2026-11-02, last run 2026-12-01)");
  });

  it("same day: just 'installed'", async () => {
    await setup({ installedAt: "2026-12-01T08:00:00Z", updatedAt: "2026-12-01T09:00:00Z" });
    expect((await verify()).checks[0]!.label).toBe("Manifest found (v0.3.0, installed 2026-12-01)");
  });

  it("a manifest from before 0.23.0 (no updatedAt): its date is the last run, and it says so", async () => {
    await setup({ installedAt: "2026-11-02T10:00:00Z" });
    expect((await verify()).checks[0]!.label).toBe("Manifest found (v0.3.0, last run 2026-11-02)");
  });
});
