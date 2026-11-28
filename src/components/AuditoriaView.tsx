import React, { useCallback, useEffect, useState } from "react";
import { ShieldCheck, RefreshCw, AlertCircle } from "lucide-react";
import type { AuditEntry } from "../../server-lib/audit";

const fmt = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleString("es-ES", { timeZone: "Europe/Madrid", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
};

const ENTIDADES = [
  { v: "", t: "Todo" },
  { v: "fichaje", t: "Fichajes" },
  { v: "parte", t: "Partes" },
  { v: "usuario", t: "Usuarios" },
  { v: "solicitud", t: "Correcciones" }
];

export const AuditoriaView: React.FC = () => {
  const [items, setItems] = useState<AuditEntry[]>([]);
  const [entidad, setEntidad] = useState("");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (entidad) qs.set("entidad", entidad);
      if (desde) qs.set("desde", desde);
      if (hasta) qs.set("hasta", hasta);
      const res = await fetch(`/api/auditoria?${qs.toString()}`);
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "No se pudo cargar el historial.");
      setItems(await res.json());
    } catch (e: any) {
      setError(e?.message || "No se pudo cargar el historial.");
    } finally {
      setLoading(false);
    }
  }, [entidad, desde, hasta]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-5 pb-10">
      <div className="bg-white p-5 rounded-2xl border border-slate-200 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">Historial de auditoría</h2>
            <p className="text-xs text-slate-500">Quién cambió qué, cuándo y por qué. No se puede modificar ni borrar.</p>
          </div>
        </div>
        <button onClick={load} className="p-2 rounded-lg border border-slate-300 text-slate-600" title="Actualizar">
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>

      <div className="bg-white p-4 rounded-2xl border border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <select value={entidad} onChange={(e) => setEntidad(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white">
          {ENTIDADES.map((o) => <option key={o.v} value={o.v}>{o.t}</option>)}
        </select>
        <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 text-sm" />
        <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 text-sm" />
      </div>

      {error && (
        <div className="p-3 rounded-xl text-xs font-semibold bg-red-50 text-red-800 border border-red-200 flex items-center gap-2">
          <AlertCircle className="w-4 h-4" /> {error}
        </div>
      )}

      <div className="space-y-2">
        {items.length === 0 && !loading && (
          <div className="bg-white p-6 rounded-2xl border border-slate-200 text-center text-sm text-slate-500">No hay registros con estos filtros.</div>
        )}
        {items.map((a) => (
          <div key={a.id} className="bg-white p-3 rounded-xl border border-slate-200">
            <button className="w-full text-left" onClick={() => setOpen(open === a.id ? null : a.id)}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-bold text-slate-900">
                  {a.accion.toUpperCase()} · {a.entidad} <span className="font-mono text-[11px] text-slate-500">{a.registroId}</span>
                </p>
                <span className="text-[11px] text-slate-500">{fmt(a.fecha)}</span>
              </div>
              <p className="text-xs text-slate-600">Por {a.usuarioNombre} ({a.usuarioRol}){a.motivo ? ` · Motivo: ${a.motivo}` : ""}</p>
            </button>
            {open === a.id && (
              <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-mono">
                <div className="bg-red-50 rounded-lg p-2 overflow-x-auto"><p className="font-sans font-bold text-red-800 mb-1">Antes</p><pre className="whitespace-pre-wrap break-words">{a.antes !== undefined ? JSON.stringify(a.antes, null, 1) : "—"}</pre></div>
                <div className="bg-emerald-50 rounded-lg p-2 overflow-x-auto"><p className="font-sans font-bold text-emerald-800 mb-1">Después</p><pre className="whitespace-pre-wrap break-words">{a.despues !== undefined ? JSON.stringify(a.despues, null, 1) : "—"}</pre></div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
