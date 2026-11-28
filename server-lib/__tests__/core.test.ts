import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import {
  signToken, verifyToken, extractBearer, hashPasswordSecure, checkPassword, createLoginLimiter, verifyFirebaseIdToken
} from "../security.ts";
import { authorizeRequest } from "../permissions.ts";
import { changedFields, sanitizeForAudit, buildAuditEntry } from "../audit.ts";
import { crearSolicitud, resolverSolicitud } from "../corrections.ts";

const SECRET = "secreto-de-prueba-largo-1234567890";

test("token: válido, caducado, manipulado y con otro secreto", () => {
  const now = Date.UTC(2026, 10, 27, 10, 0, 0);
  const t = signToken({ uid: "u1", role: "operario" }, SECRET, 3600, now);
  assert.equal(verifyToken(t, SECRET, now + 1000)?.uid, "u1");
  assert.equal(verifyToken(t, SECRET, now + 3601 * 1000), null, "caducado");
  assert.equal(verifyToken(t, "otro-secreto", now + 1000), null, "otro secreto");
  const [v, body, sig] = t.split(".");
  const forged = Buffer.from(JSON.stringify({ uid: "usr-admin", role: "admin", exp: 9999999999 })).toString("base64url");
  assert.equal(verifyToken(`${v}.${forged}.${sig}`, SECRET, now), null, "payload cambiado a admin");
  assert.equal(verifyToken("mock-token-usr-admin-123", SECRET, now), null, "token antiguo falsificable");
  assert.equal(verifyToken("", SECRET, now), null);
});

test("extractBearer", () => {
  assert.equal(extractBearer("Bearer abc.def"), "abc.def");
  assert.equal(extractBearer("bearer   x"), "x");
  assert.equal(extractBearer(undefined), null);
  assert.equal(extractBearer("Basic zzz"), null);
});

test("contraseñas: scrypt, formato antiguo sha256 y texto plano antiguo", async () => {
  const h = await hashPasswordSecure("Clave-123");
  assert.match(h, /^scrypt\$16384\$[0-9a-f]{32}\$[0-9a-f]{64}$/);
  assert.deepEqual(await checkPassword("Clave-123", undefined, h), { ok: true, needsUpgrade: false });
  assert.equal((await checkPassword("clave-123", undefined, h)).ok, false);
  assert.equal((await checkPassword("", undefined, h)).ok, false);

  const salt = "ab12cd34ab12cd34ab12cd34ab12cd34";
  const legacy = `sha256$${salt}$${crypto.createHash("sha256").update(`${salt}:Vieja-1`).digest("hex")}`;
  assert.deepEqual(await checkPassword("Vieja-1", undefined, legacy), { ok: true, needsUpgrade: true });
  assert.equal((await checkPassword("Otra", undefined, legacy)).ok, false);

  assert.deepEqual(await checkPassword("admin123", "admin123", undefined), { ok: true, needsUpgrade: true });
  assert.equal((await checkPassword("1234", "admin123", undefined)).ok, false, "sin contraseñas comodín");
  assert.equal((await checkPassword("x", undefined, undefined)).ok, false, "sin contraseña guardada no entra nadie");
});

test("limitador de intentos", () => {
  const l = createLoginLimiter({ maxFailures: 3, windowMs: 60_000 });
  const t0 = 1_000_000;
  assert.equal(l.isBlocked("a", t0), false);
  l.fail("a", t0); l.fail("a", t0 + 1); 
  assert.equal(l.isBlocked("a", t0 + 2), false);
  l.fail("a", t0 + 3);
  assert.equal(l.isBlocked("a", t0 + 4), true);
  assert.ok(l.retryAfterMs("a", t0 + 4) > 0);
  assert.equal(l.isBlocked("b", t0 + 4), false, "otra clave no afectada");
  assert.equal(l.isBlocked("a", t0 + 61_000), false, "se libera pasado el tiempo");
  l.fail("c", t0); l.reset("c");
  assert.equal(l.isBlocked("c", t0), false);
});

test("permisos: público, sin sesión, operario y administrador", () => {
  assert.equal(authorizeRequest("POST", "/auth/login", undefined).isPublic, true);
  assert.equal(authorizeRequest("GET", "/users", undefined).status, 401);
  assert.equal(authorizeRequest("GET", "/partes", undefined).status, 401);

  for (const role of ["operario", "operario_maquinaria"]) {
    // permitido
    for (const [m, p] of [["GET", "/auth/me"], ["GET", "/clientes"], ["GET", "/fincas"], ["GET", "/maquinaria"], ["GET", "/aperos"],
      ["GET", "/cultivos"], ["GET", "/labores"], ["GET", "/partes"], ["POST", "/partes"], ["GET", "/fichajes"],
      ["POST", "/fichajes/entrada"], ["POST", "/fichajes/salida"], ["GET", "/solicitudes"], ["POST", "/solicitudes"]]) {
      assert.equal(authorizeRequest(m, p, role).allow, true, `${role} debería poder ${m} ${p}`);
    }
    // prohibido
    for (const [m, p] of [["GET", "/users"], ["PUT", "/users/usr-1"], ["POST", "/users"], ["PUT", "/partes/p1"], ["DELETE", "/partes/p1"],
      ["PATCH", "/partes/p1/facturado"], ["POST", "/partes/sync-all"], ["PUT", "/fichajes/f1"], ["DELETE", "/fichajes/f1"],
      ["POST", "/fichajes"], ["PUT", "/solicitudes/s1"], ["GET", "/auditoria"], ["POST", "/clientes"], ["PUT", "/fincas/x"],
      ["DELETE", "/labores/x"], ["GET", "/backups/export"], ["POST", "/backups/import"], ["POST", "/import/clientes"],
      ["POST", "/bulk-delete/partes"], ["GET", "/stats"], ["POST", "/emails/send"], ["GET", "/loquesea"]]) {
      const d = authorizeRequest(m, p, role);
      assert.equal(d.allow, false, `${role} NO debería poder ${m} ${p}`);
      assert.equal(d.status, 403);
    }
  }
  for (const [m, p] of [["GET", "/users"], ["PUT", "/partes/p1"], ["DELETE", "/fichajes/f1"], ["GET", "/auditoria"], ["POST", "/backups/import"]]) {
    assert.equal(authorizeRequest(m, p, "admin").allow, true);
  }
  assert.equal(authorizeRequest("GET", "/users", "hacker").allow, false, "rol desconocido");
  assert.equal(authorizeRequest("get", "/PARTES/", "operario").allow, true, "mayúsculas y barra final");
});

test("auditoría: cambios, secretos fuera y recorte", () => {
  const { antes, despues, changed } = changedFields(
    { a: 1, b: "x", passwordHash: "h", updatedAt: "1" },
    { a: 1, b: "y", passwordHash: "h2", updatedAt: "2", c: 3 }
  );
  assert.deepEqual(antes, { b: "x", c: undefined === undefined ? null : null });
  assert.deepEqual(despues, { b: "y", c: 3 });
  assert.equal(changed, true);
  assert.equal(changedFields({ a: 1 }, { a: 1 }).changed, false);
  const s = sanitizeForAudit({ password: "x", passwordHash: "y", nota: "z".repeat(900), ok: 1 });
  assert.equal(s.password, undefined);
  assert.equal(s.passwordHash, undefined);
  assert.ok(s.nota.length < 530 && s.nota.endsWith("[truncado]"));
  const e = buildAuditEntry({ user: { id: "a", name: "Admin", role: "admin" }, accion: "modificar", entidad: "parte", registroId: "p1", motivo: "  error de fecha " }, new Date("2026-11-27T10:00:00Z"), "aud-1");
  assert.equal(e.motivo, "error de fecha");
  assert.equal(e.fecha, "2026-11-27T10:00:00.000Z");
});

test("solicitudes de corrección", () => {
  const partes = [{ id: "p1", operarioId: "u1", numeroParte: "P-1" }, { id: "p2", operarioId: "u2" }];
  const w = { id: "u1", name: "Juan" };
  const now = new Date("2026-11-27T08:00:00Z");
  const ok = crearSolicitud(partes, [], w, { parteId: "p1", motivo: "Puse mal la finca" }, now, "sol-1");
  assert.equal(ok.ok, true);
  if (!ok.ok) return;
  assert.equal(ok.value.estado, "pendiente");
  assert.equal(ok.value.historial.length, 1);

  const ajeno = crearSolicitud(partes, [], w, { parteId: "p2", motivo: "Puse mal la finca" }, now, "sol-2");
  assert.equal(ajeno.ok, false);
  if (!ajeno.ok) assert.equal(ajeno.status, 404);
  assert.equal(crearSolicitud(partes, [], w, { parteId: "p1", motivo: "x" }, now, "s").ok, false, "motivo corto");
  const dup = crearSolicitud(partes, [ok.value], w, { parteId: "p1", motivo: "Otra vez mal" }, now, "sol-3");
  assert.equal(dup.ok, false);
  if (!dup.ok) assert.equal(dup.status, 409);

  const bad = resolverSolicitud(ok.value, { id: "adm", name: "Admin" }, { decision: "quizas" }, now);
  assert.equal(bad.ok, false);
  const res = resolverSolicitud(ok.value, { id: "adm", name: "Admin" }, { decision: "aceptada", respuesta: "Corregido" }, now);
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.value.estado, "aceptada");
  assert.equal(res.value.historial.length, 2);
  const twice = resolverSolicitud(res.value, { id: "adm", name: "Admin" }, { decision: "rechazada" }, now);
  assert.equal(twice.ok, false);
});

test("Google: solo vale un ID token real, firmado y del proyecto correcto", async () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const other = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const pem = publicKey.export({ type: "spki", format: "pem" }) as string;
  const getCerts = async () => ({ kid1: pem });
  const nowMs = Date.UTC(2026, 10, 27, 10, 0, 0);
  const now = Math.floor(nowMs / 1000);
  const mk = (claims: any, key = privateKey, header: any = { alg: "RS256", kid: "kid1" }) => {
    const h = Buffer.from(JSON.stringify(header)).toString("base64url");
    const b = Buffer.from(JSON.stringify(claims)).toString("base64url");
    const sig = crypto.sign("RSA-SHA256", Buffer.from(`${h}.${b}`), key).toString("base64url");
    return `${h}.${b}.${sig}`;
  };
  const good = { aud: "mi-proyecto", iss: "https://securetoken.google.com/mi-proyecto", sub: "abc", iat: now - 10, exp: now + 3000, email: "Admin@Ejemplo.com", email_verified: true, name: "Admin" };
  const opts = { projectId: "mi-proyecto", getCerts, nowMs };

  assert.deepEqual(await verifyFirebaseIdToken(mk(good), opts), { email: "admin@ejemplo.com", name: "Admin" });
  assert.equal(await verifyFirebaseIdToken(mk(good, other.privateKey), opts), null, "firma de otra clave");
  assert.equal(await verifyFirebaseIdToken(mk({ ...good, aud: "otro" }), opts), null, "otro proyecto");
  assert.equal(await verifyFirebaseIdToken(mk({ ...good, exp: now - 5 }), opts), null, "caducado");
  assert.equal(await verifyFirebaseIdToken(mk({ ...good, email_verified: false }), opts), null, "correo sin verificar");
  assert.equal(await verifyFirebaseIdToken(mk(good, privateKey, { alg: "none", kid: "kid1" }), opts), null, "alg none");
  assert.equal(await verifyFirebaseIdToken(mk(good, privateKey, { alg: "RS256", kid: "desconocido" }), opts), null, "kid desconocido");
  assert.equal(await verifyFirebaseIdToken("a.b.c", opts), null);
  assert.equal(await verifyFirebaseIdToken("admin@ejemplo.com", opts), null, "un simple correo no vale");
});
