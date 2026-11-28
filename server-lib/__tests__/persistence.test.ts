import test from "node:test";
import assert from "node:assert/strict";
import { computeOps, markCommitted, stableStringify } from "../persistence.ts";

test("stableStringify no depende del orden de las claves ni de undefined", () => {
  assert.equal(stableStringify({ b: 1, a: [1, { y: 2, x: 1 }], z: undefined }), stableStringify({ a: [1, { x: 1, y: 2 }], b: 1 }));
  assert.notEqual(stableStringify({ a: 1 }), stableStringify({ a: 2 }));
});

test("computeOps: solo escribe lo que cambia y borra lo que desaparece", () => {
  const db: Record<string, any[]> = { users: [{ id: "u1", n: 1 }], partes: [{ id: "p1" }, { id: "p2" }] };
  const persisted: Record<string, Map<string, string>> = {};
  const cols = ["users", "partes"];

  let ops = computeOps((c) => db[c], persisted, cols);
  assert.equal(ops.length, 3);
  markCommitted(ops, persisted);

  assert.equal(computeOps((c) => db[c], persisted, cols).length, 0, "sin cambios no hay escrituras");

  db.users[0].n = 2;
  ops = computeOps((c) => db[c], persisted, cols);
  assert.deepEqual(ops.map((o) => `${o.type}:${o.coll}/${o.id}`), ["set:users/u1"]);
  markCommitted(ops, persisted);

  db.partes = db.partes.filter((p) => p.id !== "p1");
  ops = computeOps((c) => db[c], persisted, cols);
  assert.deepEqual(ops.map((o) => `${o.type}:${o.coll}/${o.id}`), ["delete:partes/p1"]);
  markCommitted(ops, persisted);
  assert.equal(persisted.partes.has("p1"), false);

  db.partes.push({ nombre: "sin id" } as any);
  ops = computeOps((c) => db[c], persisted, cols);
  assert.equal(ops.length, 1);
  assert.ok(db.partes[1].id, "se le asigna un id");
});

test("computeOps: si el guardado falla (no se marca), se reintenta con lo mismo", () => {
  const db: Record<string, any[]> = { users: [{ id: "u1" }] };
  const persisted: Record<string, Map<string, string>> = {};
  const first = computeOps((c) => db[c], persisted, ["users"]);
  const retry = computeOps((c) => db[c], persisted, ["users"]);
  assert.equal(first.length, 1);
  assert.equal(retry.length, 1);
});
