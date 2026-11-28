import crypto from "node:crypto";

// ---------------------------------------------------------------------------
// Sesiones: token firmado (HMAC-SHA256). No se puede falsificar sin el secreto del servidor.
// ---------------------------------------------------------------------------
export interface SessionPayload {
  uid: string;
  role: string;
  exp: number; // segundos desde epoch
}

export function signToken(
  payload: { uid: string; role: string },
  secret: string,
  ttlSeconds: number,
  nowMs: number = Date.now()
): string {
  const body = Buffer.from(JSON.stringify({ ...payload, exp: Math.floor(nowMs / 1000) + ttlSeconds })).toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(body).digest("base64url");
  return `v1.${body}.${sig}`;
}

export function verifyToken(token: string, secret: string, nowMs: number = Date.now()): SessionPayload | null {
  if (typeof token !== "string" || !secret) return null;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return null;
  const expected = crypto.createHmac("sha256", secret).update(parts[1]).digest();
  let given: Buffer;
  try {
    given = Buffer.from(parts[2], "base64url");
  } catch {
    return null;
  }
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf-8"));
    if (!payload || typeof payload.uid !== "string" || typeof payload.role !== "string") return null;
    if (typeof payload.exp !== "number" || payload.exp * 1000 <= nowMs) return null;
    return payload as SessionPayload;
  } catch {
    return null;
  }
}

export function extractBearer(header: string | undefined): string | null {
  if (!header) return null;
  const m = /^Bearer\s+(.+)$/i.exec(header.trim());
  return m ? m[1].trim() : null;
}

// ---------------------------------------------------------------------------
// Contraseñas: scrypt (nuevo). Se siguen aceptando los formatos antiguos y se actualizan al entrar.
// ---------------------------------------------------------------------------
const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 32;

function scryptAsync(password: string, salt: Buffer, n: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, SCRYPT_KEYLEN, { N: n, r: SCRYPT_R, p: SCRYPT_P }, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
}

export async function hashPasswordSecure(plain: string): Promise<string> {
  const clean = String(plain).trim();
  const salt = crypto.randomBytes(16);
  const key = await scryptAsync(clean, salt, SCRYPT_N);
  return `scrypt$${SCRYPT_N}$${salt.toString("hex")}$${key.toString("hex")}`;
}

function safeEqualStr(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

export interface PasswordCheck {
  ok: boolean;
  needsUpgrade: boolean; // true si coincide pero el formato guardado es antiguo
}

export async function checkPassword(candidate: string, storedPlain?: string, storedHash?: string): Promise<PasswordCheck> {
  const raw = String(candidate ?? "");
  const clean = raw.trim();
  if (!clean) return { ok: false, needsUpgrade: false };

  if (storedHash) {
    const parts = storedHash.split("$");
    if (parts[0] === "scrypt" && parts.length === 4) {
      const n = parseInt(parts[1], 10);
      if (!Number.isFinite(n) || n < 1024 || n > 1 << 20) return { ok: false, needsUpgrade: false };
      const expected = Buffer.from(parts[3], "hex");
      const actual = await scryptAsync(clean, Buffer.from(parts[2], "hex"), n);
      const ok = actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
      return { ok, needsUpgrade: ok && n < SCRYPT_N };
    }
    if (parts[0] === "sha256" && parts.length === 3) {
      const [, salt, digest] = parts;
      const okRaw = safeEqualStr(crypto.createHash("sha256").update(`${salt}:${raw}`).digest("hex"), digest);
      const okClean = safeEqualStr(crypto.createHash("sha256").update(`${salt}:${clean}`).digest("hex"), digest);
      const ok = okRaw || okClean;
      return { ok, needsUpgrade: ok };
    }
    return { ok: false, needsUpgrade: false };
  }

  if (storedPlain && storedPlain.trim().length > 0) {
    const ok = safeEqualStr(raw, storedPlain) || safeEqualStr(clean, storedPlain.trim());
    return { ok, needsUpgrade: ok };
  }
  return { ok: false, needsUpgrade: false };
}

// ---------------------------------------------------------------------------
// Límite de intentos de acceso (anti fuerza bruta). En memoria: suficiente para este uso.
// ---------------------------------------------------------------------------
export function createLoginLimiter(opts: { maxFailures: number; windowMs: number }) {
  const failures = new Map<string, { count: number; first: number }>();
  const alive = (key: string, now: number) => {
    const f = failures.get(key);
    if (f && now - f.first > opts.windowMs) {
      failures.delete(key);
      return undefined;
    }
    return f;
  };
  return {
    isBlocked(key: string, now: number = Date.now()): boolean {
      const f = alive(key, now);
      return !!f && f.count >= opts.maxFailures;
    },
    retryAfterMs(key: string, now: number = Date.now()): number {
      const f = alive(key, now);
      return f && f.count >= opts.maxFailures ? Math.max(0, f.first + opts.windowMs - now) : 0;
    },
    fail(key: string, now: number = Date.now()): void {
      const f = alive(key, now);
      if (f) f.count += 1;
      else failures.set(key, { count: 1, first: now });
    },
    reset(key: string): void {
      failures.delete(key);
    }
  };
}

// ---------------------------------------------------------------------------
// Verificación del ID token de Firebase (inicio de sesión con Google). Sin librerías externas.
// ---------------------------------------------------------------------------
export interface VerifiedGoogleUser {
  email: string;
  name?: string;
}

export async function verifyFirebaseIdToken(
  idToken: string,
  opts: { projectId: string; getCerts: () => Promise<Record<string, string>>; nowMs?: number }
): Promise<VerifiedGoogleUser | null> {
  try {
    const parts = String(idToken || "").split(".");
    if (parts.length !== 3) return null;
    const header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf-8"));
    const claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf-8"));
    if (header.alg !== "RS256" || !header.kid) return null;

    const certs = await opts.getCerts();
    const cert = certs[header.kid];
    if (!cert) return null;

    const verifier = crypto.createVerify("RSA-SHA256");
    verifier.update(`${parts[0]}.${parts[1]}`);
    verifier.end();
    if (!verifier.verify(crypto.createPublicKey(cert), Buffer.from(parts[2], "base64url"))) return null;

    const now = Math.floor((opts.nowMs ?? Date.now()) / 1000);
    if (claims.aud !== opts.projectId) return null;
    if (claims.iss !== `https://securetoken.google.com/${opts.projectId}`) return null;
    if (typeof claims.exp !== "number" || claims.exp <= now) return null;
    if (typeof claims.iat !== "number" || claims.iat > now + 300) return null;
    if (typeof claims.sub !== "string" || !claims.sub) return null;
    if (typeof claims.email !== "string" || !claims.email || claims.email_verified !== true) return null;
    return { email: claims.email.toLowerCase(), name: typeof claims.name === "string" ? claims.name : undefined };
  } catch {
    return null;
  }
}
