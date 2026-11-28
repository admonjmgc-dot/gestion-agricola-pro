import React, { useMemo, useState } from "react";
import { CheckCircle2, AlertCircle, Send } from "lucide-react";
import type { ParteTrabajo, TrabajoAgricola, User } from "../types";

interface Props {
  currentUser: User;
  labores: TrabajoAgricola[];
  onParteCreated: (parte: ParteTrabajo) => Promise<void> | void;
}

const hoy = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

// Parte sencillo del operario: fecha, labor (de la lista del administrador) y observaciones.
// Una vez guardado queda bloqueado: para corregirlo hay que pedirlo al administrador.
export const ParteSencilloForm: React.FC<Props> = ({ currentUser, labores, onParteCreated }) => {
  const [fecha, setFecha] = useState(hoy());
  const [laborId, setLaborId] = useState("");
  const [observaciones, setObservaciones] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  const activas = useMemo(
    () => labores.filter((l) => l.activo !== false).sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
    [labores]
  );

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const labor = activas.find((l) => l.id === laborId);
    if (!fecha) return setMsg({ type: "error", text: "Indique la fecha." });
    if (!labor) return setMsg({ type: "error", text: "Elija una labor de la lista." });
    setBusy(true);
    try {
      const now = new Date().toISOString();
      await onParteCreated({
        id: `pt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        numeroParte: "",
        fecha,
        operarioId: currentUser.id,
        operarioNombre: currentUser.name,
        clienteId: "",
        clienteNombre: "",
        fincaId: "",
        fincaNombre: "",
        laborId: labor.id,
        laborNombre: labor.nombre,
        horasTrabajadas: 0,
        hectareasTrabajadas: 0,
        maquinariaIds: [],
        maquinariaNombres: [],
        descripcion: observaciones.trim(),
        facturado: false,
        estado: "completado",
        createdAt: now,
        updatedAt: now
      } as ParteTrabajo);
      setMsg({ type: "ok", text: "Parte guardado. Ya no se puede modificar; si hay un error, pida una corrección." });
      setLaborId("");
      setObservaciones("");
    } catch (err: any) {
      setMsg({ type: "error", text: err?.message || "No se pudo guardar el parte. Inténtelo de nuevo." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="max-w-xl mx-auto bg-white p-5 rounded-2xl border border-slate-200 space-y-4">
      <div>
        <h2 className="text-lg font-bold text-slate-900">Parte de trabajo</h2>
        <p className="text-xs text-slate-500">Rellene la fecha, la labor y, si quiere, una observación.</p>
      </div>

      {msg && (
        <div className={`p-3 rounded-xl text-xs font-semibold flex items-center gap-2 ${msg.type === "ok" ? "bg-emerald-50 text-emerald-800 border border-emerald-200" : "bg-red-50 text-red-800 border border-red-200"}`}>
          {msg.type === "ok" ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
          {msg.text}
        </div>
      )}

      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">Fecha</label>
        <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} className="w-full px-3 py-3 rounded-xl border border-slate-300 text-base" />
      </div>
      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">Labor</label>
        <select value={laborId} onChange={(e) => setLaborId(e.target.value)} className="w-full px-3 py-3 rounded-xl border border-slate-300 text-base bg-white">
          <option value="">— Elija la labor —</option>
          {activas.map((l) => (
            <option key={l.id} value={l.id}>{l.nombre}</option>
          ))}
        </select>
      </div>
      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">Observaciones (opcional)</label>
        <textarea value={observaciones} onChange={(e) => setObservaciones(e.target.value)} rows={4} maxLength={2000} className="w-full px-3 py-3 rounded-xl border border-slate-300 text-base" />
      </div>
      <button disabled={busy} className="w-full inline-flex items-center justify-center gap-2 py-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-base font-bold">
        <Send className="w-5 h-5" /> {busy ? "Guardando…" : "Guardar parte"}
      </button>
    </form>
  );
};
