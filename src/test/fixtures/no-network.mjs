// Preloaded (`node --import`) into spawned CLI runs so they never touch the
// network: every fetch fails the way an unplugged machine's would.
globalThis.fetch = async () => {
  throw new TypeError("fetch failed (network disabled by test fixture)");
};
