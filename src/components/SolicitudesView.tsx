import React, { useMemo, useState } from "react";
import { MessageSquareWarning, CheckCircle2, XCircle, Clock, Send, AlertCircle } from "lucide-react";
import type { User, ParteTrabajo } from "../types";
import type { SolicitudCorreccion } from "../../server-lib/corrections";

interface Props {
  currentUser: User;
  partes: ParteTrabajo[];
  solicitudes: SolicitudCorreccion[];
  onCreate: (parteId: string, motivo: string) => Promise<void>;
  onResolve: (id: string, decision: "aceptada" | "rechazada", respuesta: string) => Promise<void>;
  onGoToPartes?: () => void;
}

const fmt = (iso?: string) => {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleString("es-ES", { timeZone: "Europe/Madrid", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
};

const ESTADO: Record<string, { text: string; cls: string }> = {
  pendiente: { text: "Pendiente", cls: "bg-amber-100 text-amber-800" },
  aceptada: { text: "Aceptada", cls: "bg-emerald-100 text-emerald-800" },
  rechazada: { text: "Rechazada", cls: "bg-red-100 text-red-800" }
};

export const SolicitudesView: React.FC<Props> = ({ currentUser, partes, solicitudes, onCreate, onResolve, onGoToPartes }) => {
  const isAdmin = currentUser.role === "admin";
  const [parteId, setParteId] = useState("");
  const [motivo, setMotivo] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [respuestas, setRespuestas] = useState<Record<string, string>>({});
  const [filtro, setFiltro] = useState<"pendiente" | "todas">("pendiente");

  const misPartes = useMemo(
    () => partes.filter((p) => p.operarioId === currentUser.id).sort((a, b) => (b.fecha || "").localeCompare(a.fecha || "")).slice(0, 60),
    [partes, currentUser.id]
  );
  const lista = useMemo(
    () => (isAdmin && filtro === "pendiente" ? solicitudes.filter((s) => s.estado === "pendiente") : solicitudes),
    [solicitudes, isAdmin, filtro]
  );

  const flash = (type: "success" | "error", message: string) => {
    setFeedback({ type, message });
    setTimeout(() => setFeedback(null), 4500);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!parteId) return flash("error", "Elija el parte que quiere corregir.");
    setBusy(true);
    try {
      await onCreate(parteId, motivo);
      setParteId("");
      setMotivo("");
      flash("success", "Solicitud enviada al administrador.");
    } catch (err: any) {
      flash("error", err?.message || "No se pudo enviar la solicitud.");
    } finally {
      setBusy(false);
    }
  };

  const resolve = async (id: string, decision: "aceptada" | "rechazada") => {
    setBusy(true);
    try {
      await onResolve(id, decision, respuestas[id] || "");
      flash("success", decision === "aceptada" ? "Solicitud aceptada. Corrija ahora el parte en «Partes de Trabajo»." : "Solicitud rechazada.");
    } catch (err: any) {
      flash("error", err?.message || "No se pudo resolver la solicitud.");
    } finally {
      setBusy(false);
    }
  };

  const parteDe = (id: string) => partes.find((p) => p.id === id);

  return (
    <div className="space-y-5 pb-10">
      <div className="bg-white p-5 rounded-2xl border border-slate-200">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
            <MessageSquareWarning className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">{isAdmin ? "Solicitudes de corrección de partes" : "Pedir una corrección"}</h2>
            <p className="text-xs text-slate-500">
              {isAdmin
                ? "Los trabajadores no pueden editar un parte guardado: lo piden aquí y usted decide."
                : "Un parte guardado no se puede modificar. Si se ha equivocado, avise al administrador desde aquí."}
            </p>
          </div>
        </div>
      </div>

      {feedback && (
        <div className={`p-3 rounded-xl text-xs font-semibold flex items-center gap-2 ${feedback.type === "success" ? "bg-emerald-50 text-emerald-800 border border-emerald-200" : "bg-red-50 text-red-800 border border-red-200"}`}>
          {feedback.type === "success" ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
          {feedback.message}
        </div>
      )}

      {!isAdmin && (
        <form onSubmit={submit} className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3">
          <label className="block text-xs font-semibold text-slate-700">Parte a corregir</label>
          <select value={parteId} onChange={(e) => setParteId(e.target.value)} className="w-full px-3 py-3 rounded-xl border border-slate-300 text-sm bg-white">
            <option value="">— Elija uno de sus partes —</option>
            {misPartes.map((p) => (
              <option key={p.id} value={p.id}>
                {p.fecha} · {p.laborNombre} · {p.fincaNombre || "sin finca"} ({p.numeroParte})
              </option>
            ))}
          </select>
          <label className="block text-xs font-semibold text-slate-700">¿Qué hay que corregir?</label>
          <textarea
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            rows={3}
            maxLength={1000}
            placeholder="Ejemplo: las horas eran 6 y puse 8."
            className="w-full px-3 py-3 rounded-xl border border-slate-300 text-sm"
          />
          <button disabled={busy} className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-bold">
            <Send className="w-4 h-4" /> Enviar solicitud
          </button>
        </form>
      )}

      {isAdmin && (
        <div className="flex gap-2">
          {(["pendiente", "todas"] as const).map((f) => (
            <button key={f} onClick={() => setFiltro(f)} className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${filtro === f ? "bg-slate-900 text-white" : "bg-white border border-slate-300 text-slate-600"}`}>
              {f === "pendiente" ? `Pendientes (${solicitudes.filter((s) => s.estado === "pendiente").length})` : "Todas"}
            </button>
          ))}
        </div>
      )}

      <div className="space-y-3">
        {lista.length === 0 && (
          <div className="bg-white p-6 rounded-2xl border border-slate-200 text-center text-sm text-slate-500">
            {isAdmin ? "No hay solicitudes pendientes." : "Todavía no ha enviado ninguna solicitud."}
          </div>
        )}
        {lista.map((s) => {
          const parte = parteDe(s.parteId);
          const est = ESTADO[s.estado] || ESTADO.pendiente;
          return (
            <div key={s.id} className="bg-white p-4 rounded-2xl border border-slate-200 space-y-2">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    Parte {s.parteNumero || s.parteId}
                    {isAdmin ? ` · ${s.operarioNombre}` : ""}
                  </p>
                  <p className="text-[11px] text-slate-500 flex items-center gap-1"><Clock className="w-3 h-3" /> {fmt(s.fecha)}</p>
                </div>
                <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${est.cls}`}>{est.text}</span>
              </div>
              {parte && (
                <p className="text-xs text-slate-600 bg-slate-50 rounded-lg p-2">
                  {parte.fecha} · {parte.laborNombre} · {parte.fincaNombre} · {parte.horasTrabajadas} h
                </p>
              )}
              <p className="text-sm text-slate-800"><span className="font-semibold">Motivo:</span> {s.motivo}</p>
              {s.respuesta && (
                <p className="text-sm text-slate-800 bg-slate-50 rounded-lg p-2">
                  <span className="font-semibold">Respuesta{s.resueltaPorNombre ? ` de ${s.resueltaPorNombre}` : ""}:</span> {s.respuesta}
                </p>
              )}
              {isAdmin && s.estado === "pendiente" && (
                <div className="space-y-2 pt-1">
                  <input
                    value={respuestas[s.id] || ""}
                    onChange={(e) => setRespuestas((r) => ({ ...r, [s.id]: e.target.value }))}
                    placeholder="Respuesta para el trabajador (opcional)"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button disabled={busy} onClick={() => resolve(s.id, "aceptada")} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 text-white text-xs font-bold disabled:opacity-60">
                      <CheckCircle2 className="w-4 h-4" /> Aceptar
                    </button>
                    <button disabled={busy} onClick={() => resolve(s.id, "rechazada")} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-red-600 text-white text-xs font-bold disabled:opacity-60">
                      <XCircle className="w-4 h-4" /> Rechazar
                    </button>
                    {onGoToPartes && (
                      <button onClick={onGoToPartes} className="px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700">
                        Ir a Partes de Trabajo
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
