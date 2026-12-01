import { describe, it, expect } from "vitest";
import { resolveHarnessScope } from "../lib/scope.js";

const localPrev = { mcpScope: "local" as const, defsScope: "local" as const };

describe("resolveHarnessScope: --local-defs is three-state (0.23.0)", () => {
  it("--no-local-defs moves a harness recorded as local back to global, and is not 'inherited'", () => {
    const r = resolveHarnessScope(localPrev, { localDefs: false });
    expect(r.defsScope).toBe("global");
    // the MCP scope is still inherited (no --scope passed)
    expect(r.mcpScope).toBe("local");
    expect(r.inherited).toBe(true);
    const both = resolveHarnessScope(localPrev, { localDefs: false, scope: "global" });
    expect(both).toEqual({ mcpScope: "global", defsScope: "global", inherited: false });
  });

  it("control: with neither flag the recorded local location is kept", () => {
    expect(resolveHarnessScope(localPrev, {}).defsScope).toBe("local");
  });

  it("control: --local-defs still wins, and a harness with no record defaults to global", () => {
    expect(resolveHarnessScope(undefined, { localDefs: true }).defsScope).toBe("local");
    expect(resolveHarnessScope(undefined, {}).defsScope).toBe("global");
    expect(resolveHarnessScope(undefined, { localDefs: false }).defsScope).toBe("global");
  });
});
