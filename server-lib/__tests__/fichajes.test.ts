import test from "node:test";
import assert from "node:assert/strict";
import {
  madridParts, madridLocalToDate, registrarEntrada, registrarSalida, aplicarEdicionAdmin, nuevoFichajeManual, STALE_OPEN_HOURS
} from "../fichajes.ts";

const W = { id: "u1", name: "Juan Pérez", dni: "12345678Z" };
const T = (s: string) => new Date(s);

test("hora de Madrid en verano, invierno y cambios de hora", () => {
  assert.deepEqual(madridParts(T("2026-07-01T06:00:00Z")), { fecha: "2026-07-01", hora: "08:00" });
  assert.deepEqual(madridParts(T("2026-01-15T07:00:00Z")), { fecha: "2026-01-15", hora: "08:00" });
  assert.deepEqual(madridParts(T("2026-07-01T22:30:00Z")), { fecha: "2026-07-02", hora: "00:30" }, "pasada la medianoche cambia el día");
  assert.equal(madridLocalToDate("2026-07-01", "08:00")?.toISOString(), "2026-07-01T06:00:00.000Z");
  assert.equal(madridLocalToDate("2026-01-15", "08:00")?.toISOString(), "2026-01-15T07:00:00.000Z");
  assert.equal(madridLocalToDate("2026-03-29", "02:30"), null, "hora inexistente (cambio a verano)");
  assert.equal(madridLocalToDate("2026-02-30", "08:00"), null);
  assert.equal(madridLocalToDate("2026-07-01", "25:00"), null);
});

test("jornada normal: entrada y salida con hora del servidor", () => {
  const e = registrarEntrada([], W, T("2026-07-01T06:00:00Z"), { lat: 37.1, lng: -5.5, precisionM: 12 }, "fic-1");
  assert.equal(e.ok, true);
  if (!e.ok) return;
  const f = e.value.fichaje;
  assert.equal(f.estado, "abierto");
  assert.equal(f.horaEntrada, "08:00");
  assert.equal(f.entradaGpsEstado, "ok");
  assert.equal(f.operarioId, "u1");

  const s = registrarSalida([f], W, T("2026-07-01T13:30:00Z"));
  assert.equal(s.ok, true);
  if (!s.ok) return;
  assert.equal(s.value.estado, "cerrado");
  assert.equal(s.value.horaSalida, "15:30");
  assert.equal(s.value.minutosTrabajados, 450);
  assert.equal(s.value.horasCalculadas, 7.5);
});

test("no se permiten dos entradas seguidas ni salida sin entrada", () => {
  const e = registrarEntrada([], W, T("2026-07-01T06:00:00Z"), undefined, "fic-1");
  assert.equal(e.ok, true);
  if (!e.ok) return;
  const dup = registrarEntrada([e.value.fichaje], W, T("2026-07-01T09:00:00Z"), undefined, "fic-2");
  assert.equal(dup.ok, false);
  if (!dup.ok) assert.equal(dup.status, 409);

  const sinEntrada = registrarSalida([], W, T("2026-07-01T09:00:00Z"));
  assert.equal(sinEntrada.ok, false);
  if (!sinEntrada.ok) assert.equal(sinEntrada.status, 409);

  const s = registrarSalida([e.value.fichaje], W, T("2026-07-01T10:00:00Z"));
  assert.equal(s.ok, true);
  if (!s.ok) return;
  const dosSalidas = registrarSalida([s.value], W, T("2026-07-01T10:05:00Z"));
  assert.equal(dosSalidas.ok, false, "segunda salida seguida");
});

test("un trabajador no puede cerrar el fichaje abierto de otro", () => {
  const e = registrarEntrada([], W, T("2026-07-01T06:00:00Z"), undefined, "fic-1");
  assert.equal(e.ok, true);
  if (!e.ok) return;
  const otro = registrarSalida([e.value.fichaje], { id: "u2", name: "Otro" }, T("2026-07-01T14:00:00Z"));
  assert.equal(otro.ok, false);
});

test("doble toque accidental: se ignora", () => {
  const e = registrarEntrada([], W, T("2026-07-01T06:00:00Z"), undefined, "fic-1");
  if (!e.ok) throw new Error("x");
  const s = registrarSalida([e.value.fichaje], W, T("2026-07-01T06:00:03Z"));
  assert.equal(s.ok, false);
  if (!s.ok) assert.equal(s.status, 429);
});

test("olvidó la salida: pasadas 16 h se marca para revisión y puede fichar de nuevo", () => {
  const e = registrarEntrada([], W, T("2026-07-01T06:00:00Z"), undefined, "fic-1");
  if (!e.ok) throw new Error("x");
  const justBefore = registrarEntrada([e.value.fichaje], W, new Date(T("2026-07-01T06:00:00Z").getTime() + (STALE_OPEN_HOURS * 3600 - 60) * 1000), undefined, "fic-2");
  assert.equal(justBefore.ok, false);
  const after = registrarEntrada([e.value.fichaje], W, T("2026-07-02T08:00:00Z"), undefined, "fic-2");
  assert.equal(after.ok, true);
  if (!after.ok) return;
  assert.equal(after.value.marcadoRevision?.estado, "pendiente_revision");
  assert.equal(after.value.marcadoRevision?.id, "fic-1");
  assert.equal(after.value.fichaje.estado, "abierto");
});

test("sin GPS se guarda el estado, no se rechaza", () => {
  const e = registrarEntrada([], W, T("2026-07-01T06:00:00Z"), { estado: "denegado" }, "fic-1");
  if (!e.ok) throw new Error("x");
  assert.equal(e.value.fichaje.entradaGpsEstado, "denegado");
  assert.equal(e.value.fichaje.entradaLat, null);
  const e2 = registrarEntrada([], { id: "u9", name: "Z" }, T("2026-07-01T06:00:00Z"), { lat: "abc" as any, lng: NaN }, "fic-9");
  if (!e2.ok) throw new Error("x");
  assert.equal(e2.value.fichaje.entradaGpsEstado, "sin_gps");
});

test("corrección del administrador: recalcula y marca como corregido", () => {
  const e = registrarEntrada([], W, T("2026-07-01T06:00:00Z"), undefined, "fic-1");
  if (!e.ok) throw new Error("x");
  const s = registrarSalida([e.value.fichaje], W, T("2026-07-01T13:30:00Z"));
  if (!s.ok) throw new Error("x");
  const ed = aplicarEdicionAdmin(s.value, { horaEntrada: "07:00", horaSalida: "15:00" }, T("2026-07-02T09:00:00Z"));
  assert.equal(ed.ok, true);
  if (!ed.ok) return;
  assert.equal(ed.value.estado, "corregido");
  assert.equal(ed.value.editadoPorAdmin, true);
  assert.equal(ed.value.minutosTrabajados, 480);
  assert.equal(ed.value.horasCalculadas, 8);
  assert.equal(ed.value.entradaTimestamp, "2026-07-01T05:00:00.000Z");

  assert.equal(aplicarEdicionAdmin(s.value, { horaSalida: "06:00" }, T("2026-07-02T09:00:00Z")).ok, false, "salida antes de la entrada");
  assert.equal(aplicarEdicionAdmin(s.value, { horaEntrada: "zz" }, T("2026-07-02T09:00:00Z")).ok, false);
  const noche = aplicarEdicionAdmin(s.value, { horaEntrada: "22:00", fechaSalida: "2026-07-02", horaSalida: "06:00" }, T("2026-07-02T09:00:00Z"));
  assert.equal(noche.ok, true);
  if (noche.ok) assert.equal(noche.value.horasCalculadas, 8, "turno de noche que cruza medianoche");
  const abre = aplicarEdicionAdmin(s.value, { horaSalida: "" }, T("2026-07-02T09:00:00Z"));
  assert.equal(abre.ok && abre.value.estado, "abierto");
});

test("alta manual de un fichaje olvidado", () => {
  const f = nuevoFichajeManual(W, { fecha: "2026-06-30", horaEntrada: "08:00", horaSalida: "14:00" }, T("2026-07-01T09:00:00Z"), "fic-m1");
  assert.equal(f.ok, true);
  if (!f.ok) return;
  assert.equal(f.value.horasCalculadas, 6);
  assert.equal(f.value.operarioId, "u1");
  assert.equal(nuevoFichajeManual(W, { horaEntrada: "08:00" }, T("2026-07-01T09:00:00Z"), "x").ok, false, "falta la fecha");
});
