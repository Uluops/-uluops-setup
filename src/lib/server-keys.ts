import type { ULUOPS_SERVERS } from "../harnesses/types.js";

export type ServerName = (typeof ULUOPS_SERVERS)[number];
/** The API key for each UluOps MCP entry. */
export type ServerKeys = Record<ServerName, string>;

export interface KeyPlan {
  keys: ServerKeys;
  /** Entries that keep a key other than this run's. */
  kept: ServerName[];
  /** Entries whose different key this run overwrites. */
  replaced: ServerName[];
}

/**
 * Which key each entry gets. Setup only ever writes one key to both, so two different keys
 * mean the user set them apart (a publishing account on the registry, say), and a run that
 * knows one key cannot tell which of them it renews: both stay (tracker 0170a241). Equal
 * keys, or a lone one, are a rotation and are replaced.
 */
export function planServerKeys(
  existing: Partial<ServerKeys>,
  apiKey: string,
  replaceKeys: boolean,
): KeyPlan {
  const tracker = existing["uluops-tracker"];
  const registry = existing["uluops-registry"];
  const others = (["uluops-tracker", "uluops-registry"] as const).filter(
    (n) => existing[n] && existing[n] !== apiKey,
  );
  if (tracker && registry && tracker !== registry && !replaceKeys) {
    return { keys: { "uluops-tracker": tracker, "uluops-registry": registry }, kept: others, replaced: [] };
  }
  return { keys: { "uluops-tracker": apiKey, "uluops-registry": apiKey }, kept: [], replaced: others };
}

/** The key for one entry, from one key for both or a key each. */
export function keyFor(name: ServerName, keys: string | ServerKeys): string {
  return typeof keys === "string" ? keys : keys[name];
}

/** The key in an entry's env block, if it holds one. */
export function envKey(env: unknown): string | undefined {
  if (typeof env !== "object" || env === null) return undefined;
  const key = (env as Record<string, unknown>)["ULUOPS_API_KEY"];
  return typeof key === "string" && key ? key : undefined;
}
