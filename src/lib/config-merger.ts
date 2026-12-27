import { readFile } from "node:fs/promises";
import { atomicWrite } from "./atomic-write.js";
import { stripDangerousKeys } from "./json-guards.js";
import { isEnoent } from "./file-ops.js";
import {
  MCP_PROBE_TARGETS,
  OPS_MCP_SPEC,
  REGISTRY_MCP_SPEC,
} from "./mcp-packages.js";
import { envKey, keyFor, type ServerKeys, type ServerName } from "./server-keys.js";

interface McpServerConfig {
  command: string;
  args: string[];
  env: Record<string, string>;
  trust?: boolean;
  [key: string]: unknown;
}

/** Backend URLs setup stamped into every entry before 0.6.5. Dropped on a re-run so the server resolves them. */
const OLD_STAMPED_ENV: Record<string, string> = {
  ULUOPS_BASE_URL: "https://api.uluops.ai/api/v1",
  ULUOPS_REGISTRY_URL: "https://api.uluops.ai/api/v1/registry",
};

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** An env block for a UluOps entry: what the user added, and the current key. */
export function mergeServerEnv(previous: unknown, apiKey: string): Record<string, string> {
  const kept = isRecord(previous)
    ? Object.entries(previous).filter(([k, v]) => OLD_STAMPED_ENV[k] !== v)
    : [];
  return { ...(Object.fromEntries(kept) as Record<string, string>), ULUOPS_API_KEY: apiKey };
}

/** The user's existing entry, or {} when there is none or it is a remote (`url`) one, whose keys do not fit a command entry. */
export function reusableEntry(entry: unknown): Record<string, unknown> {
  return isRecord(entry) && !("url" in entry) && !("httpUrl" in entry) ? entry : {};
}

/** The API key each UluOps entry holds, read from its `env` (or OpenCode's `environment`) block. */
export function readMcpServerKeys(servers: unknown, envField: string): Partial<ServerKeys> {
  if (!isRecord(servers)) return {};
  return {
    "uluops-tracker": envKey(reusableEntry(servers["uluops-tracker"])[envField]),
    "uluops-registry": envKey(reusableEntry(servers["uluops-registry"])[envField]),
  };
}

export interface ClaudeConfig {
  mcpServers?: Record<string, McpServerConfig>;
  [key: string]: unknown;
}

/**
 * Outcome of the npm pin probe. The three lists are disjoint and mean
 * different things — do not merge them back into one "missing":
 *  - `available`   — npm answered 2xx for the pinned version.
 *  - `missing`     — npm answered 404/410: the pin is NOT PUBLISHED. The
 *                    harness's `npx -y <spec>` will fail; this is a fact.
 *  - `unreachable` — no usable answer (network failure, timeout, 5xx, 429):
 *                    we do not know. This is not evidence about the pin.
 * Until 0.23.0 the last two shared one list, so an offline run reported every
 * pin as "not found" (consumer-validate run #39, wittgenstein F-6).
 */
interface AvailabilityResult {
  available: string[];
  missing: string[];
  unreachable: string[];
}

/**
 * In-process memoization for the npm availability probe.
 *
 * Setup runs once per process; with multi-harness installs (or any future
 * code path that calls installMcp more than once), the probe was firing
 * redundantly against the npm registry. We cache the in-flight promise so
 * concurrent callers share a single round-trip and subsequent callers get
 * the resolved value instantly. Cache lifetime is the process — setup is
 * one-shot, so a TTL adds state without buying anything.
 *
 * `__resetAvailabilityCacheForTesting` exists ONLY for tests that stub
 * `fetch` per-case. Without a reset, the first test in a file would lock
 * the cached result for every subsequent test in the same process.
 */
let _availabilityCache: Promise<AvailabilityResult> | null = null;

/** Test-only: drop the memoized availability promise so the next call re-probes. */
export function __resetAvailabilityCacheForTesting(): void {
  _availabilityCache = null;
}

/** Probe npm (registry.npmjs.org) for the pinned MCP package versions. See {@link AvailabilityResult} for what each list means. */
export function checkMcpPackageAvailability(): Promise<AvailabilityResult> {
  if (_availabilityCache) return _availabilityCache;
  _availabilityCache = probeAvailability().catch((err) => {
    // If the probe itself throws unexpectedly (not an individual fetch — those
    // are caught by Promise.allSettled), drop the cache so retries don't
    // permanently inherit a poisoned promise.
    _availabilityCache = null;
    throw err;
  });
  return _availabilityCache;
}

async function probeAvailability(): Promise<AvailabilityResult> {
  const available: string[] = [];
  const missing: string[] = [];
  const unreachable: string[] = [];

  // Probe the PINNED version endpoints — the harness runs `npx -y <spec>`,
  // so pin resolvability is the question, not name existence.
  const results = await Promise.allSettled(
    MCP_PROBE_TARGETS.map(({ pkg, version }) =>
      fetch(`https://registry.npmjs.org/${pkg}/${version}`, {
        method: "HEAD",
        signal: AbortSignal.timeout(5000),
        redirect: "follow",
      }).then((res) => ({ pkg, ok: res.ok, status: res.status }))
    ),
  );

  // Per-index correspondence: results[i] corresponds to MCP_PROBE_TARGETS[i] by
  // Promise.allSettled's stable ordering. The previous `?? "unknown"` fallback
  // could emit a literal "unknown" string into `missing`, hiding the real
  // failure reason (DNS error, timeout, 404) under an undiagnosable label.
  for (let i = 0; i < results.length; i++) {
    const result = results[i]!;
    const target = MCP_PROBE_TARGETS[i]!;
    const pkg = `${target.pkg}@${target.version}`;
    if (result.status === "fulfilled") {
      if (result.value.ok) {
        available.push(pkg);
      } else if (result.value.status === 404 || result.value.status === 410) {
        // npm answered, and the answer is "no such version": not published.
        missing.push(pkg);
      } else {
        // npm answered with something that says nothing about the pin
        // (429, 5xx, a proxy's 403): unknown, not "missing".
        unreachable.push(`${pkg} (HTTP ${String(result.value.status)})`);
      }
    } else {
      // Network failure: AbortError (timeout), DNS, TLS, EAI_AGAIN, etc.
      const reason =
        result.reason instanceof Error
          ? result.reason.message
          : String(result.reason);
      unreachable.push(`${pkg} (network: ${reason})`);
    }
  }

  return { available, missing, unreachable };
}

/**
 * Read an existing config file, or return empty object if it doesn't exist.
 * Throws on malformed JSON to prevent silent data loss during merge+write.
 */
export async function readConfig(path: string): Promise<ClaudeConfig> {
  let raw: string;
  try {
    raw = await readFile(path, "utf-8");
  } catch (err) {
    if (isEnoent(err)) return {}; // File doesn't exist — fresh config
    // Unreadable-but-PRESENT (EACCES/EISDIR/EIO) must never read as fresh:
    // the {} would be merged and renamed over the file we couldn't read.
    throw new Error(
      `Could not read config at ${path} (${err instanceof Error ? err.message : String(err)}) — refusing to continue rather than overwrite a file that exists but could not be read. Nothing was modified.`,
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    // The read happens BEFORE any write — say so, or a pre-existing broken
    // file reads as UluOps-caused corruption.
    throw new Error(
      `Failed to parse config at ${path} — file contains invalid JSON. ` +
        `(Detected before any UluOps change; nothing was modified. Fix or remove the file and re-run.)`,
    );
  }
  // Same rationale as the JSON throw: valid JSON that isn't an object cannot
  // be merged into — spreading it would corrupt the file we then write back.
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error(
      `Failed to parse config at ${path} — expected a JSON object at the top level`,
    );
  }
  return stripDangerousKeys(parsed) as ClaudeConfig;
}

/**
 * Merge UluOps MCP server entries into a config, preserving all other keys. Inside the two
 * entries setup owns the command, the pinned args and the API key; anything else there is
 * the user's and stays, `ULUOPS_ALLOW_DESTRUCTIVE` above all.
 */
export function mergeUluopsMcp(
  config: ClaudeConfig,
  apiKey: string | ServerKeys,
  trust = false,
): ClaudeConfig {
  const existing = config.mcpServers ?? {};
  const entry = (name: ServerName, spec: string): McpServerConfig => {
    const old = reusableEntry(existing[name]);
    return {
      ...(trust ? { trust: true } : {}),
      ...old,
      command: "npx",
      args: ["-y", spec],
      env: mergeServerEnv(old["env"], keyFor(name, apiKey)),
    };
  };

  // Backend URLs are resolved by the respective MCP servers (@uluops/ops-mcp
  // and @uluops/registry-mcp) against their bundled SDKs. Stamping
  // ULUOPS_BASE_URL / ULUOPS_REGISTRY_URL here would override that resolution
  // with a value that could go stale if production endpoints ever shift.
  return {
    ...config,
    mcpServers: {
      ...existing,
      "uluops-tracker": entry("uluops-tracker", OPS_MCP_SPEC),
      "uluops-registry": entry("uluops-registry", REGISTRY_MCP_SPEC),
    },
  };
}

/**
 * Remove UluOps MCP server entries from a config.
 */
export function removeUluopsMcp(config: ClaudeConfig): ClaudeConfig {
  const servers = { ...config.mcpServers };
  delete servers["uluops-tracker"];
  delete servers["uluops-registry"];

  const result = { ...config };
  if (Object.keys(servers).length === 0) {
    delete result.mcpServers;
  } else {
    result.mcpServers = servers;
  }
  return result;
}

/**
 * Write config back to file, preserving formatting.
 */
export async function writeConfig(
  path: string,
  config: ClaudeConfig,
): Promise<void> {
  await atomicWrite(path, JSON.stringify(config, null, 2) + "\n", {
    mode: 0o600,
  });
}
