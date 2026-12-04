// Creator code: unlocks every level, unlimited boosters and coins, and every dragon look.
// Only a salted PBKDF2 hash is stored here, never the code itself.
const CREATOR = { salt: "S14QqqAnqpDJwWW+1FyoEA==", hash: "ZIu5v4S7mhDIqEz5uG8d/2rLTZwzLfHqb3+MRMnL8C4=" };

const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

/** Resolves to true when the code is right. Spaces, $ signs and other symbols are ignored. */
export async function checkCreatorCode(code) {
  if (!window.crypto?.subtle) throw new Error("no-crypto");
  // Urdu, Arabic and full-width digits count as 0-9; everything that is not a letter or digit is ignored
  const clean = String(code)
    .replace(/[٠-٩۰-۹０-９]/g,(d) => String((d.charCodeAt(0) & 0xf) % 10))
    .replace(/[^0-9A-Za-z]/g, "");
  if (!clean) return false;
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(clean), "PBKDF2", false, ["deriveBits"]);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", salt: bytes(CREATOR.salt), iterations: 120000, hash: "SHA-256" }, base, 256));
  const want = bytes(CREATOR.hash);
  let diff = bits.length ^ want.length;
  for (let i = 0; i < want.length; i++) diff |= bits[i] ^ want[i];
  return diff === 0;
}
