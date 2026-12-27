/**
 * Process-level mutex for uluops-setup install/uninstall operations.
 *
 * Solves the TOCTOU race surfaced by ship-pipeline code-auditor (AF-006):
 * two concurrent `npx @uluops/setup` invocations both read shared state,
 * each merges and writes its own version, second write clobbers first.
 *
 * Uses `mkdir` atomicity (POSIX + NTFS, ~50 years stable) instead of a
 * dependency. Meta file inside the lock dir carries PID + hostname +
 * start timestamp so stale locks can be reclaimed automatically.
 *
 * Scope is intentionally narrow: this protects setup-vs-setup races only.
 * Setup-vs-harness races (the harness CLI writing to its own settings file
 * concurrently) require a separate compare-and-swap design.
 */

import {
  mkdir,
  readFile,
  rm,
  unlink,
  writeFile,
} from "node:fs/promises";
import { rmSync } from "node:fs";
import { hostname } from "node:os";
import { dirname, join } from "node:path";
import { getInstallLockDir } from "./paths.js";

const META_FILENAME = "meta.json";
const DEFAULT_MAX_AGE_MS = 30 * 60 * 1000; // 30 min
const DEFAULT_WAIT_MS = 0;
const POLL_INTERVAL_MS = 500;
const META_GRACE_MS = 250;

export interface LockHandle {
  release(): Promise<void>;
}

export interface AcquireOptions {
  /** Max time a held lock is considered valid before being reclaimed (default 30 min). */
  maxAgeMs?: number;
  /** How long to wait for a held lock before failing (default 0). */
  waitMs?: number;
  /** Override the lock directory (test seam). */
  lockDir?: string;
}

interface LockMeta {
  pid: number;
  hostname: string;
  startedAt: number;
}

/**
 * Thrown when another process holds the lock and waiting has exhausted.
 *
 * Three cases, told apart by `holder.pid` because they recover differently:
 *  - live (`pid > 0`): a verified holder inside the max age. Wait for it. If
 *    it crashed, the next run reclaims the lock by itself once the PID is gone
 *    (same machine) or the lock is older than the max age.
 *  - unverifiable (`pid === -1`, a reason in `hostname`): the lock exists but
 *    its owner could not be read. Never reclaimed automatically — stealing a
 *    possibly-live lock would disarm the mutual exclusion — so the recovery is
 *    manual: remove the directory.
 *  - contended (`pid === -1`, `hostname === "unknown"`): the lock changed
 *    hands between our checks. Just run again.
 */
export class InstallLockHeldError extends Error {
  constructor(
    public readonly holder: {
      pid: number;
      hostname: string;
      ageMs: number;
    },
    /** The lock directory, so the recovery hint can name the real path. */
    public readonly lockDir: string = getInstallLockDir(),
    private readonly maxAgeMs: number = DEFAULT_MAX_AGE_MS,
  ) {
    super(
      holder.pid > 0
        ? `Another uluops-setup process is already running (PID ${holder.pid} on ${holder.hostname}, started ${Math.round(holder.ageMs / 1000)}s ago).`
        : holder.hostname === "unknown"
          ? `The uluops-setup install lock changed hands while it was being checked.`
          : `Another uluops-setup process appears to be running but its lock could not be verified (${holder.hostname}).`,
    );
    this.name = "InstallLockHeldError";
  }

  /** What to do next, matching the case (see the class comment). */
  recoveryHint(): string {
    if (this.holder.pid > 0) {
      return (
        "Wait for the other process to finish. If it crashed, the lock is reclaimed automatically once that\n" +
        `process is no longer running (same machine) or after ${Math.round(this.maxAgeMs / 60_000)} minutes — just run again then.`
      );
    }
    if (this.holder.hostname === "unknown") {
      return "Run it again.";
    }
    return (
      "This lock is never reclaimed automatically, because its owner could not be verified.\n" +
      `If no other setup is running, remove it and run again:  rm -r ${this.lockDir}`
    );
  }
}

/**
 * Acquire the install lock. Resolves with a handle whose `release()` must be
 * called in a `finally` block. Throws `InstallLockHeldError` if the lock is
 * held by a live process and waiting (if any) has exhausted.
 */
export async function acquireInstallLock(
  opts: AcquireOptions = {},
): Promise<LockHandle> {
  const lockDir = opts.lockDir ?? getInstallLockDir();
  const maxAgeMs = opts.maxAgeMs ?? DEFAULT_MAX_AGE_MS;
  const waitMs = opts.waitMs ?? DEFAULT_WAIT_MS;

  const deadline = Date.now() + waitMs;

  // Ensure the parent directory exists before the atomic lock mkdir below.
  // The lock dir itself is created with `recursive: false` to preserve
  // mkdir-atomicity as the lock primitive (two racing processes can't both
  // win the mkdir). But if the user has never run setup before, ~/.uluops/
  // doesn't exist yet — and `recursive: false` mkdir surfaces ENOENT on
  // the missing parent rather than EEXIST on the lock itself, so the loop
  // below would treat that as an unrecoverable error. Pre-creating the
  // parent with `recursive: true` is safe (it's idempotent and not part of
  // the atomicity contract — only the lock dir mkdir is).
  await mkdir(dirname(lockDir), { recursive: true });

  // First try (and one retry after stale-lock reclaim).
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await mkdir(lockDir, { recursive: false });
      // Won the race. Write metadata, register handlers, return handle.
      const meta: LockMeta = {
        pid: process.pid,
        hostname: hostname(),
        startedAt: Date.now(),
      };
      await writeFile(join(lockDir, META_FILENAME), JSON.stringify(meta), {
        mode: 0o600,
      });
      return registerHandle(lockDir);
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code !== "EEXIST") throw err;
    }

    // Lock exists. Inspect it.
    const verdict = await inspectHeldLock(lockDir, maxAgeMs);
    if (verdict.kind === "stale") {
      // Reclaim and retry once.
      await rm(lockDir, { recursive: true, force: true });
      continue;
    }

    // Live holder. Optionally wait.
    if (Date.now() < deadline) {
      while (Date.now() < deadline) {
        await sleep(POLL_INTERVAL_MS);
        const recheck = await inspectHeldLock(lockDir, maxAgeMs);
        if (recheck.kind === "stale") {
          // Holder released or died during wait.
          break;
        }
      }
      // Retry once after wait.
      continue;
    }

    if (verdict.kind === "live") {
      throw new InstallLockHeldError(
        {
          pid: verdict.meta.pid,
          hostname: verdict.meta.hostname,
          ageMs: Date.now() - verdict.meta.startedAt,
        },
        lockDir,
        maxAgeMs,
      );
    }
    // "held" — present but unverifiable (unreadable meta). Never reclaim:
    // stealing a possibly-live lock disarms the mutual exclusion.
    throw new InstallLockHeldError(
      { pid: -1, hostname: verdict.reason, ageMs: 0 },
      lockDir,
      maxAgeMs,
    );
  }

  // Both attempts exhausted without acquiring.
  throw new InstallLockHeldError(
    { pid: -1, hostname: "unknown", ageMs: 0 },
    lockDir,
    maxAgeMs,
  );
}

type Verdict =
  | { kind: "live"; meta: LockMeta }
  | { kind: "held"; reason: string } // present but unverifiable — never reclaim
  | { kind: "stale"; reason: string };

async function inspectHeldLock(
  lockDir: string,
  maxAgeMs: number,
): Promise<Verdict> {
  const metaPath = join(lockDir, META_FILENAME);
  let raw: string | null;
  try {
    raw = await readFile(metaPath, "utf-8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code !== "ENOENT") {
      // Unreadable-but-present meta is UNVERIFIABLE, not stale: classifying
      // it stale lets a second process rm -rf a live holder's lock and
      // disarms the mutual exclusion entirely.
      return {
        kind: "held",
        reason: `meta.json unreadable (${err instanceof Error ? err.message : String(err)})`,
      };
    }
    raw = null;
  }

  let meta = parseMeta(raw);
  if (meta === null) {
    // Missing, empty or half-written meta: usually a crashed holder, but also
    // the window between the winner's mkdir and the end of its meta write
    // (writeFile creates the file empty, then fills it). Grace-recheck: a race
    // resolves in milliseconds, a crash leaves it that way forever. Calling
    // an empty file stale at once let a second run take a live lock.
    await sleep(META_GRACE_MS);
    try {
      raw = await readFile(metaPath, "utf-8");
    } catch {
      return { kind: "stale", reason: "missing-meta" };
    }
    meta = parseMeta(raw);
    if (meta === null) return { kind: "stale", reason: "malformed-meta" };
  }

  if (Date.now() - meta.startedAt > maxAgeMs) {
    return { kind: "stale", reason: "timeout" };
  }

  // Same host: probe the PID. Different host: trust the meta until timeout.
  if (meta.hostname === hostname()) {
    if (!isPidAlive(meta.pid)) {
      return { kind: "stale", reason: "dead-pid" };
    }
  }

  return { kind: "live", meta };
}

function parseMeta(raw: string | null): LockMeta | null {
  if (raw === null) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    return isLockMeta(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function isLockMeta(value: unknown): value is LockMeta {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v["pid"] === "number" &&
    typeof v["hostname"] === "string" &&
    typeof v["startedAt"] === "number"
  );
}

function isPidAlive(pid: number): boolean {
  if (pid <= 0 || !Number.isInteger(pid)) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ESRCH") return false;
    if (code === "EPERM") return true; // exists but we lack permission
    return false;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ─── Signal handler registry ─────────────────────────────────────────────────
//
// All active lock dirs are tracked at module scope so signal handlers can
// release every held lock synchronously before re-raising the signal.

const heldLockDirs = new Set<string>();
let signalHandlersInstalled = false;
let installedSigintHandler: ((signal: NodeJS.Signals) => void) | null = null;
let installedSigtermHandler: ((signal: NodeJS.Signals) => void) | null = null;
let installedUncaughtHandler: ((err: Error) => void) | null = null;

function registerHandle(lockDir: string): LockHandle {
  heldLockDirs.add(lockDir);
  ensureSignalHandlers();

  let released = false;
  return {
    async release(): Promise<void> {
      if (released) return;
      released = true;
      try {
        await unlink(join(lockDir, META_FILENAME));
      } catch {
        // Already gone or unreadable; proceed to rmdir.
      }
      try {
        await rm(lockDir, { recursive: true, force: true });
      } catch (err) {
        // force:true tolerates ENOENT, so this is a REAL failure
        // (EACCES/EBUSY). Best-effort — never throw from release() — but
        // say so; a surviving lock blocks the next run until staleness.
        console.warn(
          `  ⚠ Could not remove install lock at ${lockDir}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
      // Deregister only AFTER the dir is actually gone: a signal landing
      // mid-release must still find the dir in the set so the sync handler
      // can clean it (deleting first opened a leak window).
      heldLockDirs.delete(lockDir);
    },
  };
}

function ensureSignalHandlers(): void {
  if (signalHandlersInstalled) return;
  signalHandlersInstalled = true;

  const cleanup = (signal: NodeJS.Signals): void => {
    for (const dir of heldLockDirs) {
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch {
        // Best-effort.
      }
    }
    heldLockDirs.clear();
    // Re-raise the signal so default Node behavior runs (exit with the
    // conventional 128 + signum code). Listeners were already triggered.
    process.removeListener(signal, cleanup);
    process.kill(process.pid, signal);
  };

  const uncaught = (err: Error): void => {
    for (const dir of heldLockDirs) {
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch {
        // Best-effort.
      }
    }
    heldLockDirs.clear();
    // Restore default behavior: print stack and exit 1.
    console.error(err);
    process.exit(1);
  };

  installedSigintHandler = cleanup;
  installedSigtermHandler = cleanup;
  installedUncaughtHandler = uncaught;

  process.on("SIGINT", cleanup);
  process.on("SIGTERM", cleanup);
  process.on("uncaughtException", uncaught);
}

// ─── Test seams ──────────────────────────────────────────────────────────────

/** Test-only: detach handlers and clear lock-dir tracking so tests can rebind. */
export function __resetSignalHandlersForTesting(): void {
  if (installedSigintHandler) {
    process.removeListener("SIGINT", installedSigintHandler);
    installedSigintHandler = null;
  }
  if (installedSigtermHandler) {
    process.removeListener("SIGTERM", installedSigtermHandler);
    installedSigtermHandler = null;
  }
  if (installedUncaughtHandler) {
    process.removeListener("uncaughtException", installedUncaughtHandler);
    installedUncaughtHandler = null;
  }
  signalHandlersInstalled = false;
  heldLockDirs.clear();
}
