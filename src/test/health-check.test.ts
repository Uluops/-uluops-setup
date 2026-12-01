import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { runHealthCheck } from "../commands/helpers.js";

// The live API, as observed 2026-12-01: only these two answer 200; the routes
// setup used to ping (/api/v1/health, /api/v1/registry/health) answer 404.
const SERVED = new Set([
  "https://api.uluops.ai/ready",
  "https://api.uluops.ai/api/v1/registry/languages",
]);

let lines: string[];
beforeEach(() => {
  lines = [];
  vi.spyOn(console, "log").mockImplementation((m?: unknown) => {
    // eslint-disable-next-line no-control-regex
    lines.push(String(m).replace(/\u001b\[[0-9;]*m/g, ""));
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const run = () => runHealthCheck({ skipValidation: false, dryRun: false });

describe("runHealthCheck", () => {
  it("passes against the routes the API actually serves", async () => {
    const seen: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        seen.push(String(url));
        return new Response("{}", { status: SERVED.has(String(url)) ? 200 : 404 });
      }),
    );
    await run();
    expect(seen.sort()).toEqual([...SERVED].sort());
    expect(lines.join("\n")).toContain("Health check passed");
    expect(lines.join("\n")).not.toContain("unreachable");
  });

  it("a 404 reads as 'route not found — report it', never as an outage", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        new Response("{}", { status: String(url).endsWith("/ready") ? 200 : 404 }),
      ),
    );
    await run();
    const out = lines.join("\n");
    expect(out).toContain("Registry health route not found (HTTP 404");
    expect(out).toContain("please report it");
    expect(out).not.toContain("unreachable");
  });

  it("a network failure reads as unreachable, with the cause", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    await run();
    const out = lines.join("\n");
    expect(out).toContain("Tracker and Registry API unreachable (fetch failed; fetch failed)");
    expect(out).not.toContain("route not found");
  });

  it("a 503 reads as unreachable, not as a missing route", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 503 })));
    await run();
    const out = lines.join("\n");
    expect(out).toContain("unreachable (HTTP 503; HTTP 503)");
    expect(out).not.toContain("route not found");
  });

  it("is skipped under --dry-run and --skip-validation (no request)", async () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    await runHealthCheck({ skipValidation: false, dryRun: true });
    await runHealthCheck({ skipValidation: true, dryRun: false });
    expect(f).not.toHaveBeenCalled();
  });
});
