import type { HarnessManifest } from "./manifest.js";
import type { RerunScope } from "./rerun.js";

/** The scope flags as the user gave them. `undefined` = not passed. */
export interface ScopeFlags {
  /** `--scope`; undefined when only the commander default fired. */
  scope?: "global" | "local";
  /** `--local-defs` (true) or `--no-local-defs` (false); undefined when neither was passed. */
  localDefs?: boolean;
}

/**
 * Where one harness's MCP config and definitions go this run.
 *
 * Precedence, per harness: an explicit flag; else the scope the manifest
 * recorded for that harness; else `global`. A bare `npx @uluops/setup` re-run
 * therefore repairs an install where it is instead of writing a second,
 * global one beside a local one and leaving the local tree untracked (the
 * footgun every free-text "re-run setup" hint used to carry — consumer-validate
 * run #39, wittgenstein F-4/PP-1).
 *
 * `--no-local-defs` is the explicit way back to the harness home for a harness
 * recorded as local (added in 0.23.0 with the inheritance, so the inherited
 * location always has a flag that overrides it); `--scope global` does the
 * same for the MCP config.
 */
export function resolveHarnessScope(
  prev: Pick<HarnessManifest, "mcpScope" | "defsScope"> | undefined,
  flags: ScopeFlags,
): RerunScope & { inherited: boolean } {
  const mcpScope = flags.scope ?? prev?.mcpScope ?? "global";
  const defsScope =
    flags.localDefs === true ? "local" : flags.localDefs === false ? "global" : (prev?.defsScope ?? "global");
  const inherited =
    (flags.scope === undefined && prev !== undefined && prev.mcpScope !== "global") ||
    (flags.localDefs === undefined && prev !== undefined && prev.defsScope !== "global");
  return { mcpScope, defsScope, inherited };
}
