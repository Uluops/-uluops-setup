import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { ASSETS_DIR } from "./paths.js";

export interface CommandEntry {
  name: string;
  description: string;
  model: string;
}

/**
 * Canonical command-catalog source. `assets/claude-code/commands/` is the
 * reference set of markdown command definitions; other harnesses (codex,
 * gemini-cli, opencode) are rendered from this source at install time and
 * do not ship parallel command-markdown trees. `printAgentList` therefore
 * reads from here regardless of which harness the user has installed —
 * the listing is the catalog, not a per-harness manifest.
 */
const CATALOG_COMMANDS_DIR = join(ASSETS_DIR, "claude-code", "commands");

/**
 * Parse YAML-like frontmatter from a markdown file.
 * Returns key-value pairs between the opening and closing `---`.
 */
function parseFrontmatter(content: string): Record<string, string> {
  const lines = content.split("\n");
  if (lines[0]?.trim() !== "---") return {};
  const result: Record<string, string> = {};
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i]!;
    if (line.trim() === "---") break;
    const colonIdx = line.indexOf(":");
    if (colonIdx > 0) {
      const key = line.slice(0, colonIdx).trim();
      const value = line.slice(colonIdx + 1).trim();
      result[key] = value;
    }
  }
  return result;
}

/** Scan a commands subdirectory and return sorted entries with frontmatter metadata. */
async function scanCommandDir(dir: string): Promise<CommandEntry[]> {
  let files: string[];
  try {
    files = await readdir(dir);
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code !== "ENOENT") {
      // Unreadable bundled dir is a broken build, not "ships no commands".
      console.warn(
        `  ⚠ Could not read bundled commands dir ${dir}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    return [];
  }

  const entries: CommandEntry[] = [];
  for (const file of files.filter((f) => f.endsWith(".md"))) {
    let content: string;
    try {
      content = await readFile(join(dir, file), "utf-8");
    } catch (err) {
      // Display/catalog path: an unreadable bundled file (truncated npx
      // cache) must not throw out of the summary — name it and move on.
      console.warn(
        `  ⚠ Could not read bundled ${file}: ${err instanceof Error ? err.message : String(err)}`,
      );
      continue;
    }
    const fm = parseFrontmatter(content);
    if (fm["name"]) {
      entries.push({
        // What a user types: Claude Code names a command by its file, not its frontmatter.
        name: file.slice(0, -".md".length),
        description: fm["description"] ?? "",
        model: fm["model"] ?? "sonnet",
      });
    }
  }
  return entries.sort((a, b) => a.name.localeCompare(b.name));
}

/** Get all agent command entries from the canonical catalog. */
export async function getAgentCommands(): Promise<CommandEntry[]> {
  return scanCommandDir(join(CATALOG_COMMANDS_DIR, "agents"));
}

/** Get all workflow command entries from the canonical catalog. */
export async function getWorkflowCommands(): Promise<CommandEntry[]> {
  return scanCommandDir(join(CATALOG_COMMANDS_DIR, "workflows"));
}

/** Get all pipeline command entries from the canonical catalog. */
export async function getPipelineCommands(): Promise<CommandEntry[]> {
  return scanCommandDir(join(CATALOG_COMMANDS_DIR, "pipelines"));
}
