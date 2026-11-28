// Solicitudes de corrección de partes: el trabajador pide, el administrador decide.
export interface HistorialItem {
  fecha: string;
  usuarioId: string;
  usuarioNombre: string;
  accion: "solicitada" | "aceptada" | "rechazada";
  texto?: string;
}

export interface SolicitudCorreccion {
  id: string;
  parteId: string;
  parteNumero?: string;
  operarioId: string;
  operarioNombre: string;
  motivo: string;
  fecha: string; // ISO servidor
  estado: "pendiente" | "aceptada" | "rechazada";
  respuesta?: string;
  resueltaPorId?: string;
  resueltaPorNombre?: string;
  fechaResolucion?: string;
  historial: HistorialItem[];
}

export type Result<T> = { ok: true; value: T } | { ok: false; status: number; error: string };

export function crearSolicitud(
  partes: Array<{ id: string; operarioId: string; numeroParte?: string }>,
  solicitudes: SolicitudCorreccion[],
  worker: { id: string; name: string },
  input: { parteId?: string; motivo?: string },
  now: Date,
  newId: string
): Result<SolicitudCorreccion> {
  const motivo = String(input.motivo || "").trim();
  if (!input.parteId) return { ok: false, status: 400, error: "Indique el parte que desea corregir." };
  if (motivo.length < 5) return { ok: false, status: 400, error: "Explique brevemente el motivo de la corrección (mínimo 5 letras)." };
  if (motivo.length > 1000) return { ok: false, status: 400, error: "El motivo es demasiado largo (máximo 1000 caracteres)." };

  const parte = partes.find((p) => p.id === input.parteId);
  // No se distingue "no existe" de "es de otro" para no revelar partes ajenos
  if (!parte || parte.operarioId !== worker.id) {
    return { ok: false, status: 404, error: "Parte no encontrado." };
  }
  if (solicitudes.some((s) => s.parteId === parte.id && s.estado === "pendiente")) {
    return { ok: false, status: 409, error: "Ya hay una solicitud de corrección pendiente para este parte." };
  }
  const iso = now.toISOString();
  return {
    ok: true,
    value: {
      id: newId,
      parteId: parte.id,
      parteNumero: parte.numeroParte,
      operarioId: worker.id,
      operarioNombre: worker.name,
      motivo,
      fecha: iso,
      estado: "pendiente",
      historial: [{ fecha: iso, usuarioId: worker.id, usuarioNombre: worker.name, accion: "solicitada", texto: motivo }]
    }
  };
}

export function resolverSolicitud(
  sol: SolicitudCorreccion,
  admin: { id: string; name: string },
  input: { decision?: string; respuesta?: string },
  now: Date
): Result<SolicitudCorreccion> {
  if (input.decision !== "aceptada" && input.decision !== "rechazada") {
    return { ok: false, status: 400, error: "La decisión debe ser 'aceptada' o 'rechazada'." };
  }
  if (sol.estado !== "pendiente") {
    return { ok: false, status: 409, error: "Esta solicitud ya fue resuelta." };
  }
  const respuesta = String(input.respuesta || "").trim().slice(0, 1000);
  const iso = now.toISOString();
  return {
    ok: true,
    value: {
      ...sol,
      estado: input.decision,
      respuesta,
      resueltaPorId: admin.id,
      resueltaPorNombre: admin.name,
      fechaResolucion: iso,
      historial: [
        ...sol.historial,
        { fecha: iso, usuarioId: admin.id, usuarioNombre: admin.name, accion: input.decision, texto: respuesta }
      ]
    }
  };
}
