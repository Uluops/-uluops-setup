import { readFile, access, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { homedir } from "node:os";
import { extractEmail } from "../lib/json-guards.js";
import { atomicWrite } from "../lib/atomic-write.js";
import { isEnoent } from "../lib/file-ops.js";
import { API_BASE } from "../lib/api-urls.js";

export interface AuthResult {
  apiKey: string;
  email: string | null;
}

/**
 * Expected API-key prefix, overridable via ULUOPS_KEY_PREFIX for dev/test
 * environments whose local API mints differently-prefixed keys.
 *
 * INTERNAL: ULUOPS_KEY_PREFIX is a development override and is deliberately
 * not documented in the README's environment-variable table.
 *
 * ADVISORY ONLY — deliberate divergence from @uluops/sdk-core, which
 * hardcodes "ulr_". The prefix here gates nothing: a mismatched key gets a
 * hint in the prompt and a proceed-anyway warning, and server validation
 * remains the sole authority. Keep it that way: making this blocking would
 * turn the env override into a footgun (keys accepted here, rejected by
 * every sdk-core consumer).
 */
function getKeyPrefix(): string {
  return process.env["ULUOPS_KEY_PREFIX"] ?? "ulr_";
}

function credentialsPath(): string {
  return join(homedir(), ".uluops", "credentials.json");
}

/**
 * Returns true if a credentials file exists at the default path.
 * Used by the setup flow to skip the "new account?" prompt for returning users.
 * Existence-only — does not validate the file's shape or contents.
 */
export async function hasCredentialsFile(): Promise<boolean> {
  try {
    await access(credentialsPath());
    return true;
  } catch (err) {
    // Unreadable-but-present counts as PRESENT: answering "absent" steers a
    // returning user into the new-account branch and a duplicate signup.
    return !isEnoent(err);
  }
}

/**
 * Persist an API key to ~/.uluops/credentials.json so @uluops/cli and the SDK
 * can resolve it from disk without ULUOPS_API_KEY in the shell environment.
 *
 * Merges into the existing file when present: only the `default` profile is
 * replaced; any other named profiles are preserved. Creates ~/.uluops/ with
 * mode 0o700 if missing. Writes the file at 0o600 via atomicWrite.
 */
export async function writeCredentialsFile(
  apiKey: string,
  opts?: { email?: string | null; source?: "signup" | "flag" | "prompt"; dryRun?: boolean },
): Promise<void> {
  if (opts?.dryRun) return;

  const credsPath = credentialsPath();
  await mkdir(dirname(credsPath), { recursive: true, mode: 0o700 });

  // Merge: preserve any non-default profiles already on disk. The preserve
  // promise means we may only start fresh when the file is genuinely ABSENT
  // — an unreadable or unparseable file may hold profiles (e.g. @uluops/cli's
  // `work` profile) that a fresh write would destroy.
  let existing: Record<string, unknown> = {};
  let raw: string | null = null;
  try {
    raw = await readFile(credsPath, "utf-8");
  } catch (err) {
    if (!isEnoent(err)) {
      throw new Error(
        `Could not read ${credsPath} (${err instanceof Error ? err.message : String(err)}) — refusing to write credentials over a file that exists but could not be read. Nothing was modified.`,
      );
    }
    // Absent — fresh file.
  }
  if (raw !== null) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error(
        `Existing credentials file at ${credsPath} contains invalid JSON — it may hold other profiles, so it will not be overwritten. Fix or remove it and re-run. Nothing was modified.`,
      );
    }
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
      existing = parsed as Record<string, unknown>;
    }
  }

  const merged = {
    ...existing,
    default: {
      // type discriminant must match the shape @uluops/cli writes via
      // saveCredentials and the shape @uluops/sdk-core's StoredProfile expects.
      // Without it, `ulu auth logout` reads creds.type !== 'api_key' and
      // dispatches the revocation call with no bearer header — the server-side
      // key survives a "successful" logout.
      type: "api_key" as const,
      apiKey,
      email: opts?.email ?? null,
      createdAt: new Date().toISOString(),
      source: opts?.source ?? "flag",
    },
  };

  await atomicWrite(credsPath, JSON.stringify(merged, null, 2) + "\n", {
    mode: 0o600,
  });
}

/**
 * Resolve API key from flags, env, credentials file, or interactive prompt.
 */
export async function resolveApiKey(options: {
  apiKeyFlag?: string;
  skipValidation?: boolean;
  interactive?: boolean;
}): Promise<AuthResult> {
  let apiKey = options.apiKeyFlag;

  // 1. Flag
  if (!apiKey) {
    // 2. Env var
    apiKey = process.env["ULUOPS_API_KEY"];
  }

  if (!apiKey) {
    // 3. Credentials file
    apiKey = await readCredentialsFile();
  }

  if (!apiKey) {
    // 4. Interactive prompt
    if (!options.interactive) {
      throw new Error(
        "No API key found. Pass --api-key or set ULUOPS_API_KEY. Get one at app.uluops.ai/settings/api-keys",
      );
    }

    const prefix = getKeyPrefix();
    const { input } = await import("@inquirer/prompts");
    apiKey = await input({
      message: "Enter your UluOps API key",
      validate: (val) => {
        if (!val.trim()) return "Get a key at app.uluops.ai/settings/api-keys";
        if (!val.startsWith(prefix))
          return `API keys typically start with ${prefix} — if your key has a different format, just paste it and server validation will check it`;
        return true;
      },
    });
  }

  const prefix = getKeyPrefix();
  if (!apiKey.startsWith(prefix) && !options.skipValidation) {
    process.stderr.write(`  ⚠ Key does not start with expected prefix "${prefix}" — proceeding with server validation\n`);
  }

  // Validate against server
  if (!options.skipValidation) {
    const result = await validateKey(apiKey);
    return { apiKey, email: result.email };
  }

  return { apiKey, email: null };
}

/**
 * The `default` profile's API key from ~/.uluops/credentials.json, or
 * undefined when the file is absent or holds no string key. Throws when the
 * file exists but cannot be read or parsed — a present-but-broken file is a
 * finding, not an absence. Shared with `--verify`, which resolves the key in
 * the same order as install (env, then this file).
 */
export async function readCredentialsFile(): Promise<string | undefined> {
  const credsPath = credentialsPath();
  let raw: string;
  try {
    raw = await readFile(credsPath, "utf-8");
  } catch (err) {
    if (isEnoent(err)) return undefined; // File doesn't exist
    throw new Error(
      `Could not read credentials file at ${credsPath}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  let creds: unknown;
  try {
    creds = JSON.parse(raw);
  } catch (err) {
    throw new Error(
      `Malformed credentials file at ${credsPath}: ${err instanceof Error ? err.message : "invalid JSON"}`,
    );
  }

  if (typeof creds !== "object" || creds === null) return undefined;
  const profiles = creds as Record<string, unknown>;
  const defaultProfile = profiles["default"];
  if (typeof defaultProfile !== "object" || defaultProfile === null) {
    return undefined;
  }
  const p = defaultProfile as { apiKey?: unknown; api_key?: unknown };
  // Only ever return a string — a malformed file (apiKey: 42, apiKey: {...})
  // must read as "no stored key", not flow a non-string into Bearer headers.
  const candidate = p.apiKey ?? p.api_key;
  return typeof candidate === "string" && candidate ? candidate : undefined;
}

/**
 * The endpoint that answers "whose key is this?". Self-identity lives in
 * ops-uluops-api (`/api/v1/auth/me`), not the registry-api users namespace:
 * registry-api's `/users/:id` is a public lookup that Zod-validates the id as
 * a UUID, so `/registry/users/me` answers 400 for EVERY key, valid or not.
 * b177631 moved validateKey off that route and missed the copy in
 * `--verify`, which then failed every exported key with "Server returned
 * 400" until 0.19.0. Both callers now read this one constant.
 */
export const SELF_IDENTITY_URL = `${API_BASE}/auth/me`;

/** What a 401 from SELF_IDENTITY_URL tells the user, at install and at verify. */
export const INVALID_KEY_MESSAGE =
  "Invalid API key — generate a new one at app.uluops.ai/settings/api-keys";

async function validateKey(
  apiKey: string,
): Promise<{ email: string | null }> {
  try {
    const res = await fetch(SELF_IDENTITY_URL, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(15000),
    });

    if (res.status === 401) {
      throw new Error(INVALID_KEY_MESSAGE);
    }

    if (!res.ok) {
      throw new Error(`API returned ${res.status}. Try --skip-validation to continue offline.`);
    }

    // ops-uluops-api wraps user payloads as { data: { email, ... } }.
    // Guard against malformed responses (HTML error pages, proxy interception,
    // schema drift) — bare `as` would let `data` be a string, number, or null
    // and produce a silent `email: null` result that looks like a normal
    // logged-in user with no email on record.
    let body: unknown;
    try {
      body = await res.json();
    } catch {
      throw new Error(
        "API returned a non-JSON response. The endpoint may be down or behind a captive portal — try --skip-validation to continue offline.",
      );
    }
    return { email: extractEmail(body) };
  } catch (err) {
    // fetch() throws TypeError for network failures (ENOTFOUND, ECONNREFUSED);
    // AbortSignal.timeout rejects with a DOMException named "TimeoutError" —
    // the slow-network case this friendly message was written for.
    // Re-thrown errors from the res.status checks above are plain Error instances.
    if (err instanceof TypeError || (err as Error)?.name === "TimeoutError") {
      throw new Error(
        "Can't reach api.uluops.ai — check your connection. Use --skip-validation to continue offline.",
      );
    }
    throw err;
  }
}
