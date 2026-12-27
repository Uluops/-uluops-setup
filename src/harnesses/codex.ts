/**
 * Codex Harness Profile
 *
 * Codex uses TOML config with `mcp_servers` nested tables.
 * Agent definitions are TOML, not markdown.
 * Skills live under ~/.codex/skills and are the preferred Codex-native
 * surface for UluOps operator workflows.
 */

import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  ULUOPS_SERVERS,
  type HarnessProfile,
  type McpConfigStrategy,
} from "./types.js";
import { atomicWrite } from "../lib/atomic-write.js";
import { isEnoent } from "../lib/file-ops.js";
import { OPS_MCP_SPEC, REGISTRY_MCP_SPEC } from "../lib/mcp-packages.js";
import { keyFor, type ServerKeys } from "../lib/server-keys.js";

const RAW_TOML = "__rawToml";

/**
 * Tools to seed with `approval_mode = "approve"` (Codex's auto-allow opt-in).
 *
 * Seeded ONLY when the user has no prior `[mcp_servers.NAME.tools.*]` blocks
 * for the server — a re-install over a hand-tuned config preserves the user's
 * choices verbatim (the merge bails on its own seeds the moment it sees user
 * intent).
 *
 * Only read-side tools are seeded. Writes still prompt — the user retains a
 * choice point on every state-changing operation. Lists mirror the
 * `sideEffects: 'read'` declarations in the respective server's tool-registry
 * (sources of truth: the tool-registry.ts of whichever copy OPS_MCP_SPEC /
 * REGISTRY_MCP_SPEC actually pin — `@uluops/ops-mcp` is published from
 * packages/-uluops-ops-mcp, NOT from ops-uluops-mcp, which is the live
 * tracker registration's copy; the two are twins but not the same tree).
 * If a new read tool ships there, add it here in the same PR — Codex users
 * will silently get a prompt on first use otherwise.
 *
 * This list is hand-maintained and nothing checks it against the pinned
 * package: `preview_update_run` (a read tool since ops-mcp 0.14, 2026-08-21)
 * was absent here until the 0.17.2 pin bump on 2026-09-11 — three setup
 * releases stamped a seed missing one read tool. The package's exports map
 * exposes only its server entry, so a derived test needs ops-mcp to export
 * its registry first; tracked separately.
 */
const TRACKER_READ_TOOLS: readonly string[] = [
  "diff_runs",
  "get_agent_lifecycle",
  "get_agent_matrix",
  "get_agent_reliability",
  "get_agent_runs_analysis",
  "get_analytics",
  "get_burndown",
  "get_discovery",
  "get_full_taxonomy_analytics",
  "get_issue_by_fingerprint",
  "get_issue_details",
  "get_issue_history",
  "get_latest_run",
  "get_log_stat",
  "get_org_audit_feed",
  "get_project",
  "get_project_analysis",
  "get_project_log",
  "get_project_summary",
  "get_project_trends",
  "get_run",
  "get_run_analysis",
  "get_run_details",
  "get_taxonomy",
  "get_velocity",
  "list_agents",
  "list_projects",
  "list_runs",
  "preview_update_run",
  "query_analysis_records",
  "query_issues",
  "search_issues",
  "validate_run",
];

const REGISTRY_READ_TOOLS: readonly string[] = [
  "batch_users",
  "compare_effectiveness",
  "diff_versions",
  "get_definition",
  "get_dependencies",
  "get_dependents",
  "get_diff_impact",
  "get_ecosystem_overview",
  "get_effectiveness",
  "get_evolution",
  "get_execution_stats",
  "get_fork_lineage",
  "get_health",
  "get_language",
  "get_lineage",
  "get_model",
  "get_translation_analytics",
  "get_translator_version",
  "get_user",
  "is_forkable",
  "list_aliases",
  "list_definitions",
  "list_forks",
  "list_languages",
  "list_models",
  "list_providers",
  "list_versions",
  "render_definition",
  "resolve_alias",
  "search_definitions",
  "set_default_type",
  "validate_definition",
];

function tomlString(value: string): string {
  return JSON.stringify(value);
}

function toolBlock(serverName: string, toolName: string): string {
  return [
    `[mcp_servers.${serverName}.tools.${toolName}]`,
    `approval_mode = "approve"`,
  ].join("\n");
}

function serverBlock(
  name: string,
  pkg: string,
  apiKey: string,
  seedTools: readonly string[],
  extras: ServerExtras,
): string {
  const lines: string[] = [
    `[mcp_servers.${name}]`,
    `command = "npx"`,
    `args = ["-y", ${tomlString(pkg)}]`,
    ...extras.main,
    ``,
    `[mcp_servers.${name}.env]`,
    `ULUOPS_API_KEY = ${tomlString(apiKey)}`,
    ...extras.env,
  ];
  for (const tool of seedTools) {
    lines.push(``, toolBlock(name, tool));
  }
  return lines.join("\n");
}

/** Lines a user added to a server's main and env tables, carried over a re-run. */
interface ServerExtras {
  main: string[];
  env: string[];
  /** The entry's key: not an extra, so never replayed from here. */
  apiKey?: string;
}

/** A one-line TOML string's value, or undefined for anything else. */
function tomlStringValue(text: string): string | undefined {
  const m = text.trim().match(/^(?:"((?:[^"\\]|\\.)*)"|'([^']*)')/);
  if (!m) return undefined;
  if (m[2] !== undefined) return m[2] || undefined;
  try {
    return (JSON.parse(`"${m[1]!}"`) as string) || undefined;
  } catch {
    return undefined; // a TOML-only escape: treated as no key, so it is rewritten
  }
}

/** Collect them: every assignment except the ones setup writes. A value may span lines (an array). */
function readServerExtras(raw: string, name: string): ServerExtras {
  const extras: ServerExtras = { main: [], env: [] };
  let table: "main" | "env" | null = null;
  let remote = false;
  let depth = 0;
  let target: string[] | null = null;
  const bare = (s: string) => s.replace(/"(?:[^"\\]|\\.)*"|'[^']*'/g, "").replace(/#.*/, "");
  const nesting = (s: string) => (s.match(/[[{]/g)?.length ?? 0) - (s.match(/[\]}]/g)?.length ?? 0);
  const addEnv = (key: string, line: string) => {
    if (key !== "ULUOPS_API_KEY") extras.env.push(line);
    else extras.apiKey = tomlStringValue(line.slice(line.indexOf("=") + 1));
  };

  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (depth > 0) {
      target?.push(line);
      depth += nesting(bare(line));
      continue;
    }
    if (trimmed.startsWith("[")) {
      const header = trimmed.match(/^\[([^\]]+)\]$/)?.[1] ?? "";
      table = isServerTableFor(name, header) ? "main" : isServerEnvTableFor(name, header) ? "env" : null;
      continue;
    }
    if (table === null || trimmed === "") continue;
    const key = trimmed.match(/^([\w.-]+|"[^"]+")\s*=/)?.[1]?.replace(/"/g, "");
    target = null;
    if (key === undefined) {
      extras[table].push(line); // a comment
    } else if (table === "env") {
      addEnv(key, line);
    } else if (key === "env") {
      for (const m of trimmed.slice(trimmed.indexOf("{")).matchAll(/([\w-]+)\s*=\s*("(?:[^"\\]|\\.)*"|'[^']*')/g)) {
        addEnv(m[1]!, `${m[1]!} = ${m[2]!}`);
      }
    } else if (key.startsWith("env.")) {
      addEnv(key.slice(4), trimmed.slice(4));
    } else if (key === "url") {
      remote = true;
    } else if (key !== "command" && key !== "args") {
      target = extras.main;
      target.push(line);
    }
    depth = nesting(bare(trimmed));
  }
  // A remote entry's keys do not fit a command entry: replace it whole.
  return remote ? { main: [], env: [] } : extras;
}

function isServerTableFor(name: string, table: string): boolean {
  return table === `mcp_servers.${name}` || table === `mcp_servers."${name}"`;
}

function isServerEnvTableFor(name: string, table: string): boolean {
  return (
    table === `mcp_servers.${name}.env` ||
    table === `mcp_servers."${name}".env`
  );
}

function isServerSubtableFor(name: string, table: string): boolean {
  const unquotedPrefix = `mcp_servers.${name}.`;
  const quotedPrefix = `mcp_servers."${name}".`;
  return table.startsWith(unquotedPrefix) || table.startsWith(quotedPrefix);
}

function isServerToolTableFor(name: string, table: string): boolean {
  const unquotedPrefix = `mcp_servers.${name}.tools.`;
  const quotedPrefix = `mcp_servers."${name}".tools.`;
  return table.startsWith(unquotedPrefix) || table.startsWith(quotedPrefix);
}

/**
 * Strip the main `[mcp_servers.NAME]` and `[mcp_servers.NAME.env]` blocks
 * but preserve `[mcp_servers.NAME.tools.*]` blocks. Tool overrides may be
 * user customizations — destroying them on every re-install would punish
 * anyone who hand-edited their Codex config to deny a specific tool or to
 * approve one we don't seed.
 */
function removeServerConfigBlocks(raw: string, name: string): string {
  const lines = raw.split("\n");
  const kept: string[] = [];
  let skipping = false;

  for (const line of lines) {
    const trimmed = line.trim();
    const table = trimmed.match(/^\[([^\]]+)\]$/)?.[1];
    if (table) {
      skipping = isServerTableFor(name, table) || isServerEnvTableFor(name, table);
    } else if (trimmed.startsWith("[")) {
      // Any header the regex can't parse (array-of-tables [[x]], quoted ']')
      // still STARTS a new table — the skip must end, or the user's next
      // block is dropped along with ours.
      skipping = false;
    }
    if (!skipping) kept.push(line);
  }

  return kept.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd();
}

function removeServerSubtree(raw: string, name: string): string {
  const lines = raw.split("\n");
  const kept: string[] = [];
  let skipping = false;

  for (const line of lines) {
    const trimmed = line.trim();
    const table = trimmed.match(/^\[([^\]]+)\]$/)?.[1];
    if (table) {
      skipping = isServerTableFor(name, table) || isServerSubtableFor(name, table);
    } else if (trimmed.startsWith("[")) {
      // See removeServerConfigBlocks: an unparseable header still ends the skip.
      skipping = false;
    }
    if (!skipping) kept.push(line);
  }

  return kept.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd();
}

function hasUserToolEntries(raw: string, name: string): boolean {
  for (const line of raw.split("\n")) {
    const table = line.trim().match(/^\[([^\]]+)\]$/)?.[1];
    if (table && isServerToolTableFor(name, table)) return true;
  }
  return false;
}

class CodexMcpConfig implements McpConfigStrategy {
  async read(path: string): Promise<Record<string, unknown>> {
    try {
      return { [RAW_TOML]: await readFile(path, "utf-8") };
    } catch (err) {
      if (isEnoent(err)) return { [RAW_TOML]: "" };
      // Unreadable-but-PRESENT must never read as fresh: write() replaces
      // the whole file, so an EACCES here would erase the user's config.
      throw new Error(
        `Could not read Codex config at ${path} (${err instanceof Error ? err.message : String(err)}) — refusing to continue rather than overwrite a file that exists but could not be read. Nothing was modified.`,
      );
    }
  }

  keys(config: Record<string, unknown>): Partial<ServerKeys> {
    const raw = typeof config[RAW_TOML] === "string" ? config[RAW_TOML] : "";
    return {
      "uluops-tracker": readServerExtras(raw, "uluops-tracker").apiKey,
      "uluops-registry": readServerExtras(raw, "uluops-registry").apiKey,
    };
  }

  merge(
    config: Record<string, unknown>,
    apiKey: string | ServerKeys,
  ): Record<string, unknown> {
    let raw = typeof config[RAW_TOML] === "string" ? config[RAW_TOML] : "";

    // Detect prior user customization BEFORE we strip anything. A hand-tuned
    // config (any `[mcp_servers.NAME.tools.*]` block present) signals user
    // intent — we replay only main + env, leaving the user's per-tool
    // approval choices untouched, with any other setting they added to those two. A fresh config gets the seeded read-tool
    // approvals so first-launch UX skips the prompt cascade.
    const trackerHasUserTools = hasUserToolEntries(raw, "uluops-tracker");
    const registryHasUserTools = hasUserToolEntries(raw, "uluops-registry");

    const trackerExtras = readServerExtras(raw, "uluops-tracker");
    const registryExtras = readServerExtras(raw, "uluops-registry");

    raw = removeServerConfigBlocks(
      removeServerConfigBlocks(raw, "uluops-tracker"),
      "uluops-registry",
    );

    const blocks = [
      serverBlock(
        "uluops-tracker",
        OPS_MCP_SPEC,
        keyFor("uluops-tracker", apiKey),
        trackerHasUserTools ? [] : TRACKER_READ_TOOLS,
        trackerExtras,
      ),
      serverBlock(
        "uluops-registry",
        REGISTRY_MCP_SPEC,
        keyFor("uluops-registry", apiKey),
        registryHasUserTools ? [] : REGISTRY_READ_TOOLS,
        registryExtras,
      ),
    ].join("\n\n");
    return { [RAW_TOML]: [raw.trimEnd(), blocks].filter(Boolean).join("\n\n") + "\n" };
  }

  remove(config: Record<string, unknown>): Record<string, unknown> {
    let raw = typeof config[RAW_TOML] === "string" ? config[RAW_TOML] : "";
    for (const name of ULUOPS_SERVERS) {
      raw = removeServerSubtree(raw, name);
    }
    return { [RAW_TOML]: raw.trimEnd() ? `${raw.trimEnd()}\n` : "" };
  }

  async write(path: string, config: Record<string, unknown>): Promise<void> {
    const raw = typeof config[RAW_TOML] === "string" ? config[RAW_TOML] : "";
    await atomicWrite(path, raw, { mode: 0o600 });
  }

  check(config: Record<string, unknown>): boolean {
    const raw = typeof config[RAW_TOML] === "string" ? config[RAW_TOML] : "";
    return ULUOPS_SERVERS.every((name) => {
      const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return new RegExp(String.raw`\[mcp_servers\.(?:"${escaped}"|${escaped})\]`).test(raw);
    });
  }
}

const home = join(homedir(), ".codex");

export const codexProfile: HarnessProfile = {
  name: "codex",
  displayName: "Codex",
  status: "stable",
  homeDir: home,
  agentFormat: "toml",
  factoryTarget: "codex",
  agentExtension: ".toml",
  paths: {
    home,
    globalMcpConfig: join(home, "config.toml"),
    localMcpConfig: ".codex/config.toml",
    agentsDir: join(home, "agents"),
    commandsDir: join(home, "commands"),
    skillsDir: join(home, "skills"),
    settingsPath: null,
    toolsDir: null,
  },
  mcpConfig: new CodexMcpConfig(),
  hooks: null,
};
