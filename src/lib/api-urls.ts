/**
 * The UluOps API addresses setup talks to, in one place. Setup used to spell
 * the origin out in five files, which is how the health check came to ping
 * two routes the API does not serve (consumer-validate run #39, dx-validator
 * #1): nothing tied them to what the server answers.
 */
export const API_ORIGIN = "https://api.uluops.ai";

/** Versioned API base: auth, profile, registry. */
export const API_BASE = `${API_ORIGIN}/api/v1`;

/**
 * Tracker/platform health probe. `/ready` is the API's readiness route:
 * unauthenticated, answers 200 `{"status":"ready"}` (verified 2026-12-01).
 * It sits at the origin root, NOT under /api/v1 — `/api/v1/health` answers 404.
 */
export const TRACKER_HEALTH_URL = `${API_ORIGIN}/ready`;

/**
 * Registry reachability probe. The registry has no health route
 * (`/api/v1/registry/health` answers 404), so this is the cheapest
 * unauthenticated read it does serve: the language list (200, small, no side
 * effects, public). If it ever moves, the check reports "route not found —
 * report it" instead of an outage (see runHealthCheck).
 */
export const REGISTRY_HEALTH_URL = `${API_BASE}/registry/languages`;
