// Deterministic dice derived from a secret seed using the Web Crypto API.
// This module runs unchanged in modern browsers, Node.js, and Cloudflare Workers.

const encoder = new TextEncoder();

async function sha256Bytes(value) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(String(value))));
}

const hex = (bytes) => [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');

export async function seedCommitment(seed) {
  return hex(await sha256Bytes(seed));
}

async function fairDie(seed, index, dieIndex) {
  for (let attempt = 0; attempt < 256; attempt += 1) {
    const [byte] = await sha256Bytes(`${seed}:${index}:${dieIndex}:${attempt}`);
    // Reject the four values above 251 so every face has the same number of preimages.
    if (byte < 252) return (byte % 6) + 1;
  }
  throw new Error('dice stream exhausted');
}

/** Returns the [die, die] pair for the n-th roll of this seed. */
export async function rollDice(seed, index) {
  return Promise.all([fairDie(seed, index, 0), fairDie(seed, index, 1)]);
}
