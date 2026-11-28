import type { Fichaje } from "../src/types";

// Todas las fechas y horas las pone el SERVIDOR en zona Europe/Madrid. El reloj del móvil no cuenta.
export const TIMEZONE = "Europe/Madrid";
export const STALE_OPEN_HOURS = 16; // una entrada abierta más tiempo se considera olvido de salida
const DUPLICATE_GUARD_MS = 10_000;

export type Result<T> = { ok: true; value: T } | { ok: false; status: number; error: string };

export interface WorkerRef {
  id: string;
  name: string;
  dni?: string;
}

export interface GpsInput {
  lat?: number | null;
  lng?: number | null;
  precisionM?: number | null;
  estado?: string;
}

const dtf = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23"
});

export function madridParts(date: Date): { fecha: string; hora: string } {
  const p: Record<string, string> = {};
  for (const part of dtf.formatToParts(date)) p[part.type] = part.value;
  return { fecha: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}` };
}

// "2026-03-29" + "03:30" (hora de Madrid) -> instante real. null si la hora no existe (cambio de hora).
export function madridLocalToDate(fecha: string, hora: string): Date | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(fecha || ""));
  const t = /^(\d{2}):(\d{2})$/.exec(String(hora || ""));
  if (!d || !t) return null;
  const [Y, M, D, h, mi] = [+d[1], +d[2], +d[3], +t[1], +t[2]];
  if (M < 1 || M > 12 || D < 1 || D > 31 || h > 23 || mi > 59) return null;
  const target = Date.UTC(Y, M - 1, D, h, mi);
  let guess = target;
  for (let i = 0; i < 4; i++) {
    const p = madridParts(new Date(guess));
    const asUtc = Date.UTC(+p.fecha.slice(0, 4), +p.fecha.slice(5, 7) - 1, +p.fecha.slice(8, 10), +p.hora.slice(0, 2), +p.hora.slice(3, 5));
    const diff = target - asUtc;
    if (diff === 0) break;
    guess += diff;
  }
  const back = madridParts(new Date(guess));
  return back.fecha === fecha && back.hora === hora ? new Date(guess) : null;
}

export function minutesBetween(startIso: string, endIso: string): number {
  return Math.max(0, Math.floor((new Date(endIso).getTime() - new Date(startIso).getTime()) / 60000));
}

const hoursFromMinutes = (min: number) => Math.round((min / 60) * 100) / 100;

function gpsFields(prefix: "entrada" | "salida", gps?: GpsInput): Partial<Fichaje> {
  const num = (v: any) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const lat = num(gps?.lat);
  const lng = num(gps?.lng);
  const estado = lat !== null && lng !== null ? "ok" : typeof gps?.estado === "string" && gps.estado ? gps.estado.slice(0, 30) : "sin_gps";
  return {
    [`${prefix}Lat`]: lat,
    [`${prefix}Lng`]: lng,
    [`${prefix}PrecisionM`]: num(gps?.precisionM),
    [`${prefix}GpsEstado`]: estado
  } as Partial<Fichaje>;
}

function findOpen(existing: Fichaje[], workerId: string): Fichaje | undefined {
  return existing
    .filter((f) => f.operarioId === workerId && f.estado === "abierto" && !f.salidaTimestamp && f.entradaTimestamp)
    .sort((a, b) => String(b.entradaTimestamp).localeCompare(String(a.entradaTimestamp)))[0];
}

export function registrarEntrada(
  existing: Fichaje[],
  worker: WorkerRef,
  now: Date,
  gps: GpsInput | undefined,
  newId: string
): Result<{ fichaje: Fichaje; marcadoRevision?: Fichaje }> {
  const open = findOpen(existing, worker.id);
  let marcadoRevision: Fichaje | undefined;
  const iso = now.toISOString();

  if (open) {
    const ageH = (now.getTime() - new Date(open.entradaTimestamp as string).getTime()) / 3600000;
    if (ageH < STALE_OPEN_HOURS) {
      return {
        ok: false,
        status: 409,
        error: `Ya tiene una entrada registrada hoy a las ${open.horaEntrada}. Fiche la salida antes de una nueva entrada.`
      };
    }
    // Olvidó fichar la salida: se marca para que el administrador la revise y se permite fichar de nuevo
    marcadoRevision = {
      ...open,
      estado: "pendiente_revision",
      observaciones: [open.observaciones, "Salida no fichada: pendiente de revisión por el administrador."].filter(Boolean).join(" "),
      updatedAt: iso
    };
  }

  const lastClosed = existing
    .filter((f) => f.operarioId === worker.id && f.salidaTimestamp)
    .sort((a, b) => String(b.salidaTimestamp).localeCompare(String(a.salidaTimestamp)))[0];
  if (lastClosed && now.getTime() - new Date(lastClosed.salidaTimestamp as string).getTime() < DUPLICATE_GUARD_MS) {
    return { ok: false, status: 429, error: "Acaba de fichar la salida. Espere unos segundos." };
  }

  const m = madridParts(now);
  const fichaje: Fichaje = {
    id: newId,
    operarioId: worker.id,
    operarioNombre: worker.name,
    operarioDni: worker.dni,
    fecha: m.fecha,
    fechaSalida: null,
    horaEntrada: m.hora,
    entradaTimestamp: iso,
    ...(gpsFields("entrada", gps) as object),
    horaSalida: null,
    salidaTimestamp: null,
    minutosTrabajados: 0,
    horasCalculadas: 0,
    estado: "abierto",
    editadoPorAdmin: false,
    createdAt: iso,
    updatedAt: iso
  } as Fichaje;
  return { ok: true, value: { fichaje, marcadoRevision } };
}

export function registrarSalida(existing: Fichaje[], worker: WorkerRef, now: Date, gps?: GpsInput): Result<Fichaje> {
  const open = findOpen(existing, worker.id);
  if (!open) {
    return { ok: false, status: 409, error: "No tiene ninguna entrada abierta. Fiche primero la entrada." };
  }
  if (now.getTime() - new Date(open.entradaTimestamp as string).getTime() < DUPLICATE_GUARD_MS) {
    return { ok: false, status: 429, error: "Acaba de fichar la entrada. Espere unos segundos." };
  }
  const iso = now.toISOString();
  const m = madridParts(now);
  const minutos = minutesBetween(open.entradaTimestamp as string, iso);
  return {
    ok: true,
    value: {
      ...open,
      fechaSalida: m.fecha,
      horaSalida: m.hora,
      salidaTimestamp: iso,
      ...(gpsFields("salida", gps) as object),
      minutosTrabajados: minutos,
      horasCalculadas: hoursFromMinutes(minutos),
      estado: "cerrado",
      updatedAt: iso
    } as Fichaje
  };
}

export interface AdminFichajeInput {
  fecha?: string;
  horaEntrada?: string;
  fechaSalida?: string | null;
  horaSalida?: string | null;
  observaciones?: string;
}

// Corrección o alta manual por el administrador. Las horas se interpretan como hora de Madrid.
export function aplicarEdicionAdmin(base: Fichaje, input: AdminFichajeInput, now: Date): Result<Fichaje> {
  const fecha = input.fecha ?? base.fecha;
  const horaEntrada = input.horaEntrada ?? base.horaEntrada ?? "";
  const horaSalida = input.horaSalida === undefined ? base.horaSalida ?? "" : input.horaSalida ?? "";
  const fechaSalida = (input.fechaSalida === undefined ? base.fechaSalida : input.fechaSalida) || fecha;

  const entrada = madridLocalToDate(fecha, horaEntrada);
  if (!entrada) return { ok: false, status: 400, error: "Fecha u hora de entrada no válidas." };

  const iso = now.toISOString();
  const out: Fichaje = {
    ...base,
    fecha,
    horaEntrada,
    entradaTimestamp: entrada.toISOString(),
    observaciones: input.observaciones !== undefined ? String(input.observaciones).slice(0, 500) : base.observaciones,
    editadoPorAdmin: true,
    updatedAt: iso
  };

  if (horaSalida) {
    const salida = madridLocalToDate(fechaSalida as string, horaSalida);
    if (!salida) return { ok: false, status: 400, error: "Fecha u hora de salida no válidas." };
    if (salida.getTime() <= entrada.getTime()) return { ok: false, status: 400, error: "La salida debe ser posterior a la entrada." };
    if (salida.getTime() - entrada.getTime() > 24 * 3600000) return { ok: false, status: 400, error: "Una jornada no puede superar las 24 horas." };
    const minutos = minutesBetween(entrada.toISOString(), salida.toISOString());
    out.fechaSalida = fechaSalida;
    out.horaSalida = horaSalida;
    out.salidaTimestamp = salida.toISOString();
    out.minutosTrabajados = minutos;
    out.horasCalculadas = hoursFromMinutes(minutos);
    out.estado = "corregido";
  } else {
    out.fechaSalida = null;
    out.horaSalida = null;
    out.salidaTimestamp = null;
    out.minutosTrabajados = 0;
    out.horasCalculadas = 0;
    out.estado = "abierto";
  }
  return { ok: true, value: out };
}

export function nuevoFichajeManual(worker: WorkerRef, input: AdminFichajeInput, now: Date, newId: string): Result<Fichaje> {
  const iso = now.toISOString();
  const base = {
    id: newId,
    operarioId: worker.id,
    operarioNombre: worker.name,
    operarioDni: worker.dni,
    fecha: "",
    minutosTrabajados: 0,
    horasCalculadas: 0,
    estado: "abierto",
    createdAt: iso,
    updatedAt: iso
  } as Fichaje;
  return aplicarEdicionAdmin(base, input, now);
}
