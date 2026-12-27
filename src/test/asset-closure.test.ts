import { describe, it, expect } from "vitest";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { ASSETS_DIR } from "../lib/paths.js";

/**
 * Every agent a shipped command launches, and every command it tells the
 * reader to run, must ship too. Before 0.26.0 the LEGACY workflows launched
 * agents and named successor pipelines that setup did not install, so the
 * command failed on the user's machine and nothing here noticed.
 */
const ROOT = join(ASSETS_DIR, "claude-code");
const COMMANDS = join(ROOT, "commands");
const KINDS = ["agents", "workflows", "pipelines"] as const;

const files = KINDS.flatMap((kind) =>
  readdirSync(join(COMMANDS, kind))
    .filter((f) => f.endsWith(".md"))
    .map((f) => ({ id: `${kind}/${f}`, text: readFileSync(join(COMMANDS, kind, f), "utf8") })),
);

/** The forms the renderer uses to say which agent a command launches. */
function launchedAgents(text: string): string[] {
  const found = new Set<string>();
  const forms = [
    /^- `([a-z0-9-]+)`.*\[stage role: /gm, // pipelines
    /\bagent: ([a-z0-9-]+)@/g, // workflow tables
    /^\*\*Agent:\*\* ([a-z0-9-]+)-agent\.md/gm, // agent commands
  ];
  for (const form of forms) for (const m of text.matchAll(form)) found.add(m[1]!);
  for (const line of text.split("\n").filter((l) => l.startsWith("**Stage roles**"))) {
    for (const m of line.matchAll(/`([a-z0-9-]+)` (?:review|support|execute)\b/g)) found.add(m[1]!);
  }
  return [...found];
}

/** Commands named by path (`/agents:x`) or by bare name in a workflow's phase table (`| 1 | x@latest |`). */
function namedCommands(text: string): string[] {
  const byPath = [...text.matchAll(/\/(agents|workflows|pipelines):([a-z0-9][a-z0-9-]*)/g)].map((m) => `${m[1]}/${m[2]}.md`);
  return [...new Set([...byPath, ...phaseCommands(text)])];
}

function phaseCommands(text: string): string[] {
  return [...text.matchAll(/^\| \d+ \| ([a-z0-9-]+)@/gm)].map((m) => `agents/${m[1]}.md`);
}

describe("bundled commands only use what is bundled", () => {
  it("finds what every command launches", () => {
    // Guards the parser: a changed render would otherwise pass by finding nothing.
    expect(files.length).toBeGreaterThan(0);
    const silent = files.filter((f) => launchedAgents(f.text).length + phaseCommands(f.text).length === 0);
    expect(silent.map((f) => f.id)).toEqual([]);
  });

  it("ships every agent a command launches, for every harness", () => {
    const wanted = new Set(files.flatMap((f) => launchedAgents(f.text)));
    const missing: string[] = [];
    for (const harness of readdirSync(ASSETS_DIR)) {
      const dir = join(ASSETS_DIR, harness, "agents");
      if (!existsSync(dir)) continue;
      const shipped = new Set(readdirSync(dir).map((f) => basename(f).replace(/-agent\.(md|toml)$/, "")));
      for (const agent of wanted) if (!shipped.has(agent)) missing.push(`${harness}: ${agent}`);
    }
    expect(missing).toEqual([]);
  });

  it("ships every command another command names", () => {
    const missing = files.flatMap((f) =>
      namedCommands(f.text)
        .filter((c) => !existsSync(join(COMMANDS, c)))
        .map((c) => `${f.id} -> ${c}`),
    );
    expect(missing).toEqual([]);
  });
});
