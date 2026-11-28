import type { User } from "../types";

// Pure-JS SHA-256 fallback for environments where Web Crypto subtle is unavailable
function sha256Fallback(ascii: string): string {
  const rightRotate = (value: number, amount: number) => (value >>> amount) | (value << (32 - amount));
  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  let result = "";
  const words: number[] = [];
  const asciiBitLength = ascii.length * 8;
  const hash: number[] = [];
  const k: number[] = [];
  let primeCounter = 0;

  const isComposite: Record<number, boolean> = {};
  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) {
        isComposite[i] = true;
      }
      hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
    }
  }

  let input = ascii + "\x80";
  while ((input.length % 64) - 56) input += "\x00";
  for (let i = 0; i < input.length; i++) {
    const j = input.charCodeAt(i);
    if (j >> 8) {
      // Encode UTF-8
      const utf8 = unescape(encodeURIComponent(ascii));
      if (utf8 !== ascii) return sha256Fallback(utf8);
    }
    words[i >> 2] |= j << (((3 - i) % 4) * 8);
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength;

  for (let j = 0; j < words.length; ) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash.slice(0);

    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15];
      const w2 = w[i - 2];
      const a = hash[0];
      const e = hash[4];
      const temp1 =
        hash[7] +
        (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
        ((e & hash[5]) ^ (~e & hash[6])) +
        k[i] +
        (w[i] =
          i < 16
            ? w[i]
            : (w[i - 16] +
                (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                w[i - 7] +
                (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
              0);
      const temp2 =
        (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
        ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));

      hash[7] = hash[6];
      hash[6] = hash[5];
      hash[5] = hash[4];
      hash[4] = (hash[3] + temp1) | 0;
      hash[3] = hash[2];
      hash[2] = hash[1];
      hash[1] = hash[0];
      hash[0] = (temp1 + temp2) | 0;
    }

    for (let i = 0; i < 8; i++) {
      hash[i] = (hash[i] + oldHash[i]) | 0;
    }
  }

  for (let i = 0; i < 8; i++) {
    for (let j = 3; j + 1; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? "0" : "") + b.toString(16);
    }
  }
  return result;
}

async function computeSha256Hex(input: string): Promise<string> {
  try {
    if (globalThis.crypto && globalThis.crypto.subtle) {
      const encoded = new TextEncoder().encode(input);
      const digest = await globalThis.crypto.subtle.digest("SHA-256", encoded);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
    }
  } catch {
    // Fallback below
  }
  const utf8Str = unescape(encodeURIComponent(input));
  return sha256Fallback(utf8Str);
}

function generateSaltHex(bytes = 16): string {
  const arr = new Uint8Array(bytes);
  if (globalThis.crypto && globalThis.crypto.getRandomValues) {
    globalThis.crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < bytes; i++) {
      arr[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(arr)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function hashPassword(plainPassword: string): Promise<string> {
  const clean = plainPassword.trim();
  const salt = generateSaltHex(16);
  const digest = await computeSha256Hex(`${salt}:${clean}`);
  return `sha256$${salt}$${digest}`;
}

export async function verifyPassword(
  candidate: string,
  storedPassword?: string,
  storedHash?: string
): Promise<boolean> {
  const raw = String(candidate ?? "");
  const clean = raw.trim();
  if (!clean) return false;

  const hashValue =
    (storedHash && storedHash.startsWith("sha256$") ? storedHash : "") ||
    (storedPassword && storedPassword.startsWith("sha256$") ? storedPassword : "");

  if (hashValue) {
    const parts = hashValue.split("$");
    if (parts.length !== 3) return false;
    const [, salt, expectedDigest] = parts;
    const actualRaw = await computeSha256Hex(`${salt}:${raw}`);
    if (constantTimeEquals(actualRaw, expectedDigest)) return true;
    const actualClean = await computeSha256Hex(`${salt}:${clean}`);
    return constantTimeEquals(actualClean, expectedDigest);
  }

  // Legacy plaintext stored on pre-existing user record (strict match, NO wildcards!)
  if (storedPassword && storedPassword.trim().length > 0) {
    return raw === storedPassword || clean === storedPassword.trim();
  }

  return false;
}

export function stripSensitiveUserFields(user: User): Omit<User, "password" | "passwordHash"> {
  const { password: _p, passwordHash: _ph, ...safe } = user;
  return safe;
}
