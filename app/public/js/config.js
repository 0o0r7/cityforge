// The Pages build replaces this value from FORGE_API_BASE. The fallback is useful for
// same-origin local testing; never put a secret in this public configuration.
export const API_BASE = (globalThis.FORGE_FAIR_API_BASE || window.location.origin).replace(/\/+$/, '');
