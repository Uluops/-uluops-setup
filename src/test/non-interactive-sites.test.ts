import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { mkdtemp, mkdir, writeFile, realpath, readFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

const prompts = vi.hoisted(() => ({ confirm: vi.fn(), input: vi.fn() }));
vi.mock("@inquirer/prompts", () => prompts);
const rl = vi.hoisted(() => ({ question: vi.fn(async () => "n"), close: vi.fn() }));
vi.mock("node:readline/promises", () => ({ createInterface: vi.fn(() => rl) }));
const signupMock = vi.hoisted(() => vi.fn());
vi.mock("../steps/signup.js", () => ({ signup: signupMock }));
vi.mock("../steps/shell.js", () => ({ writeShellExport: vi.fn(async () => undefined) }));

import { configureShell, checkConflicts, initContext } from "../commands/helpers.js";
import { setProjectRoot } from "../lib/paths.js";
import { getProfile } from "../harnesses/index.js";

function tty(value: boolean): void {
  Object.defineProperty(process.stdin, "isTTY", { value, configurable: true });
}
const realTty = process.stdin.isTTY;

beforeEach(() => {
  vi.stubEnv("ULUOPS_API_KEY", "");
  prompts.confirm.mockReset();
  rl.question.mockClear();
  signupMock.mockReset();
  vi.spyOn(console, "log").mockImplementation(() => undefined);
});
afterEach(() => {
  Object.defineProperty(process.stdin, "isTTY", { value: realTty, configurable: true });
  setProjectRoot(null);
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("shell-profile write confirm follows the one definition", () => {
  const env = { shellProfile: "/tmp/uluops-test-profile" };

  it("stdin not a TTY (no --yes): no prompt fires; --shell itself is the consent", async () => {
    tty(false);
    const modified = await configureShell(env, "ulr_k", { shell: true, yes: false, dryRun: false });
    expect(rl.question).not.toHaveBeenCalled();
    expect(modified).toBe(true);
  });

  it("a dry run does not say the key was added or stored", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const warned = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await configureShell(env, "ulr_k", { shell: true, yes: true, dryRun: true });
    const out = [...log.mock.calls, ...warned.mock.calls].map((c) => String(c[0])).join("\n");
    expect(out).toContain("Would add ULUOPS_API_KEY to");
    expect(out).toContain("would be stored in plaintext");
    expect(out).not.toMatch(/ULUOPS_API_KEY added|key stored/);
  });

  it("--yes on a TTY: no prompt fires", async () => {
    tty(true);
    await configureShell(env, "ulr_k", { shell: true, yes: true, dryRun: false });
    expect(rl.question).not.toHaveBeenCalled();
  });

  it("a TTY without --yes: the prompt fires, and 'n' declines", async () => {
    tty(true);
    const modified = await configureShell(env, "ulr_k", { shell: true, yes: false, dryRun: false });
    expect(rl.question).toHaveBeenCalledTimes(1);
    expect(modified).toBe(false);
  });
});

describe("conflict prompt follows the one definition", () => {
  let tmp: string;
  beforeEach(async () => {
    tmp = await realpath(await mkdtemp(join(tmpdir(), "uluops-noninteractive-")));
    vi.stubEnv("ULUOPS_PROJECT_ROOT", "");
    setProjectRoot(tmp);
    const { ASSETS_DIR } = await import("../lib/paths.js");
    const { readdir } = await import("node:fs/promises");
    const name = (await readdir(join(ASSETS_DIR, "claude-code", "commands", "agents")))[0]!;
    const dest = join(tmp, "uluops", "claude-code", "commands", "agents");
    await mkdir(dest, { recursive: true });
    // An edit of the bundled version: a file that is not the definition at all is kept, so never asked about.
    await writeFile(join(dest, name), (await readFile(join(ASSETS_DIR, "claude-code", "commands", "agents", name), "utf-8")) + "\nmy edit\n");
  });

  it("stdin not a TTY: refuses (exit-1 error) instead of prompting or overwriting", async () => {
    tty(false);
    await expect(checkConflicts(getProfile("claude-code"), true)).rejects.toThrow(
      /no TTY to ask.*--yes/s,
    );
    expect(prompts.confirm).not.toHaveBeenCalled();
  });

  it("a TTY: prompts", async () => {
    tty(true);
    prompts.confirm.mockResolvedValue(true);
    await checkConflicts(getProfile("claude-code"), true);
    expect(prompts.confirm).toHaveBeenCalledTimes(1);
  });
});

describe("signup follows the one definition", () => {
  const opts = { signup: true, skipValidation: false, yes: false, dryRun: false };

  it("--yes: signup cannot prompt for email/password, so it fails instead of prompting", async () => {
    tty(true);
    const exit = vi.spyOn(process, "exit").mockImplementation((() => {
      throw new Error("exit");
    }) as never);
    await expect(initContext({ ...opts, yes: true })).rejects.toThrow("exit");
    expect(signupMock).not.toHaveBeenCalled();
    expect(exit).toHaveBeenCalledWith(1);
  });

  it("stdin not a TTY: same", async () => {
    tty(false);
    vi.spyOn(process, "exit").mockImplementation((() => {
      throw new Error("exit");
    }) as never);
    await expect(initContext(opts)).rejects.toThrow("exit");
    expect(signupMock).not.toHaveBeenCalled();
  });
});

describe("--skip-validation is visible in the credentials line (dx #4)", () => {
  it("says the saved key was not verified", async () => {
    tty(false);
    vi.doMock("../steps/auth.js", async (orig) => ({
      ...(await orig<typeof import("../steps/auth.js")>()),
      resolveApiKey: async () => ({ apiKey: "ulr_k", email: null }),
      hasCredentialsFile: async () => false,
      writeCredentialsFile: async () => undefined,
    }));
    vi.resetModules();
    const { initContext: freshInit } = await import("../commands/helpers.js");
    await freshInit({ signup: false, skipValidation: true, yes: true, apiKey: "ulr_k", dryRun: false });
    const out = (console.log as unknown as { mock: { calls: unknown[][] } }).mock.calls
      // eslint-disable-next-line no-control-regex
      .map((c) => String(c[0]).replace(/\u001b\[[0-9;]*m/g, ""))
      .join("\n");
    expect(out).toContain("Credentials saved → ~/.uluops/credentials.json (key not verified)");
    vi.doUnmock("../steps/auth.js");
  });
});
