/**
 * The one definition of "non-interactive".
 *
 * A run is non-interactive when `--yes` was passed OR stdin is not a TTY.
 * Nothing else changes it: `--api-key` and `ULUOPS_API_KEY` only supply the
 * key (a run with a key on a terminal still asks which harnesses to install
 * into, whether to install the CLIs, and so on).
 *
 * Until 0.23.0 four sites each decided for themselves — harness selection
 * also counted the key and the env var, the CLI install prompts counted the
 * flag but not the env var, the username prompt and the shell-write confirm
 * counted neither — so the same command line prompted at some steps and not
 * at others (consumer-validate run #39, wittgenstein F-3). Every prompt
 * site goes through here; do not re-derive the rule inline.
 */
export function isNonInteractive(opts: { yes?: boolean } = {}): boolean {
  return Boolean(opts.yes) || !process.stdin.isTTY;
}

/** The negation of {@link isNonInteractive}: a prompt may be shown. */
export function isInteractive(opts: { yes?: boolean } = {}): boolean {
  return !isNonInteractive(opts);
}
