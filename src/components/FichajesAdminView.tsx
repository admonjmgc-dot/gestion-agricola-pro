import React, { useState, useMemo } from "react";
import {
  Clock,
  Download,
  FileText,
  Edit3,
  Trash2,
  Plus,
  Search,
  MapPin,
  CheckCircle2,
  AlertCircle,
  X
} from "lucide-react";
import type { Fichaje, User } from "../types";
import { exportFichajesToExcel, exportFichajesToPDF } from "../lib/exportUtils";

interface FichajesAdminViewProps {
  fichajes: Fichaje[];
  users: User[];
  onSaveFichaje: (fichaje: Fichaje, motivo: string) => Promise<void>;
  onDeleteFichaje: (id: string, motivo: string) => Promise<void>;
}

function formatDurationMinutes(totalMins: number): string {
  const safe = Math.max(0, Math.round(totalMins || 0));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${h}h ${String(m).padStart(2, "0")}m`;
}

function computeDiffMinutes(
  fechaIn: string,
  horaIn: string,
  fechaOut: string,
  horaOut: string
): number | null {
  if (!fechaIn || !horaIn || !fechaOut || !horaOut) return null;
  const start = new Date(`${fechaIn}T${horaIn}:00`);
  const end = new Date(`${fechaOut}T${horaOut}:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
  const diff = Math.round((end.getTime() - start.getTime()) / 60000);
  return diff >= 0 ? diff : 0;
}

export const FichajesAdminView: React.FC<FichajesAdminViewProps> = ({
  fichajes,
  users,
  onSaveFichaje,
  onDeleteFichaje
}) => {
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [selectedOperarioId, setSelectedOperarioId] = useState<string>("");
  const [fechaDesde, setFechaDesde] = useState<string>("");
  const [fechaHasta, setFechaHasta] = useState<string>("");
  const [estadoFiltro, setEstadoFiltro] = useState<string>("todos");

  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);

  // Edit / Manual Create Modal State
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [editingFichaje, setEditingFichaje] = useState<Fichaje | null>(null);
  const [formOperarioId, setFormOperarioId] = useState<string>("");
  const [formFecha, setFormFecha] = useState<string>("");
  const [formHoraEntrada, setFormHoraEntrada] = useState<string>("");
  const [formFechaSalida, setFormFechaSalida] = useState<string>("");
  const [formHoraSalida, setFormHoraSalida] = useState<string>("");
  const [formHorasManual, setFormHorasManual] = useState<string>("");
  const [formHorasTouched, setFormHorasTouched] = useState<boolean>(false);
  const [formEstado, setFormEstado] = useState<Fichaje["estado"]>("corregido");
  const [formObservaciones, setFormObservaciones] = useState<string>("");
  const [savingModal, setSavingModal] = useState<boolean>(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<Fichaje | null>(null);
  const [deleting, setDeleting] = useState<boolean>(false);

  const operarios = useMemo(
    () => users.filter((u) => u.role !== "admin" || fichajes.some((f) => f.operarioId === u.id)),
    [users, fichajes]
  );

  const filteredFichajes = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return [...fichajes]
      .filter((f) => {
        if (selectedOperarioId && f.operarioId !== selectedOperarioId) return false;
        if (fechaDesde && (f.fecha || "") < fechaDesde) return false;
        if (fechaHasta && (f.fecha || "") > fechaHasta) return false;
        if (estadoFiltro !== "todos" && f.estado !== estadoFiltro) return false;
        if (q) {
          const matchName = (f.operarioNombre || "").toLowerCase().includes(q);
          const matchDni = (f.operarioDni || "").toLowerCase().includes(q);
          const matchObs = (f.observaciones || "").toLowerCase().includes(q);
          if (!matchName && !matchDni && !matchObs) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const c = (b.fecha || "").localeCompare(a.fecha || "");
        if (c !== 0) return c;
        return (b.horaEntrada || b.horaSalida || "").localeCompare(a.horaEntrada || a.horaSalida || "");
      });
  }, [fichajes, selectedOperarioId, fechaDesde, fechaHasta, estadoFiltro, searchTerm]);

  const totalHoras = useMemo(
    () => filteredFichajes.reduce((acc, f) => acc + (Number(f.horasCalculadas) || 0), 0),
    [filteredFichajes]
  );
  const totalMinutos = useMemo(
    () => filteredFichajes.reduce((acc, f) => acc + (Number(f.minutosTrabajados) || 0), 0),
    [filteredFichajes]
  );
  const abiertosCount = useMemo(
    () => filteredFichajes.filter((f) => f.estado === "abierto").length,
    [filteredFichajes]
  );
  const corregidosOPdtesCount = useMemo(
    () => filteredFichajes.filter((f) => f.editadoPorAdmin || f.estado === "pendiente_revision").length,
    [filteredFichajes]
  );

  const openNewModal = () => {
    const today = new Date().toISOString().split("T")[0];
    setEditingFichaje(null);
    setFormOperarioId(operarios[0]?.id || "");
    setFormFecha(today);
    setFormHoraEntrada("08:00");
    setFormFechaSalida(today);
    setFormHoraSalida("16:00");
    setFormHorasManual("8.00");
    setFormHorasTouched(false);
    setFormEstado("corregido");
    setFormObservaciones("");
    setModalError(null);
    setIsModalOpen(true);
  };

  const openEditModal = (f: Fichaje) => {
    setEditingFichaje(f);
    setFormOperarioId(f.operarioId);
    setFormFecha(f.fecha || "");
    setFormHoraEntrada(f.horaEntrada || "");
    setFormFechaSalida(f.fechaSalida || f.fecha || "");
    setFormHoraSalida(f.horaSalida || "");
    setFormHorasManual(String(Number(f.horasCalculadas || 0).toFixed(2)));
    setFormHorasTouched(false);
    setFormEstado(f.horaSalida ? "corregido" : f.estado);
    setFormObservaciones(f.observaciones || "");
    setModalError(null);
    setIsModalOpen(true);
  };

  const recalcFromTimes = (
    nextFecha: string,
    nextIn: string,
    nextFechaOut: string,
    nextOut: string
  ) => {
    if (formHorasTouched) return;
    const mins = computeDiffMinutes(nextFecha, nextIn, nextFechaOut || nextFecha, nextOut);
    if (mins !== null) {
      setFormHorasManual((mins / 60).toFixed(2));
    }
  };

  const handleSaveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);

    const worker = users.find((u) => u.id === formOperarioId);
    if (!formOperarioId || (!worker && !editingFichaje)) {
      setModalError("Selecciona un trabajador válido.");
      return;
    }
    if (!formFecha) {
      setModalError("La fecha de entrada es obligatoria.");
      return;
    }

    const effectiveFechaSalida = formHoraSalida ? (formFechaSalida || formFecha) : null;
    const autoMins =
      formHoraEntrada && formHoraSalida
        ? computeDiffMinutes(formFecha, formHoraEntrada, effectiveFechaSalida || formFecha, formHoraSalida)
        : null;

    const parsedManualHours = Math.max(0, Number(String(formHorasManual).replace(",", ".")) || 0);
    const finalHoras = formHorasTouched
      ? Number(parsedManualHours.toFixed(2))
      : autoMins !== null
      ? Number((autoMins / 60).toFixed(2))
      : parsedManualHours;
    const finalMinutos = formHorasTouched
      ? Math.round(finalHoras * 60)
      : autoMins !== null
      ? autoMins
      : Math.round(finalHoras * 60);

    const nowIso = new Date().toISOString();
    const nextEstado: Fichaje["estado"] = !formHoraSalida
      ? "abierto"
      : !formHoraEntrada
      ? "pendiente_revision"
      : formEstado === "abierto"
      ? "corregido"
      : formEstado;

    const entryTs = formHoraEntrada ? `${formFecha}T${formHoraEntrada}:00` : null;
    const exitTs = formHoraSalida && effectiveFechaSalida ? `${effectiveFechaSalida}T${formHoraSalida}:00` : null;

    const payload: Fichaje = {
      id: editingFichaje ? editingFichaje.id : `fic-${Date.now()}`,
      operarioId: formOperarioId,
      operarioNombre: worker?.name || editingFichaje?.operarioNombre || "Operario",
      operarioDni: worker?.dni || worker?.username || editingFichaje?.operarioDni || "",
      fecha: formFecha,
      fechaSalida: effectiveFechaSalida,
      horaEntrada: formHoraEntrada || null,
      entradaTimestamp: entryTs,
      entradaLat: editingFichaje?.entradaLat ?? null,
      entradaLng: editingFichaje?.entradaLng ?? null,
      entradaPrecisionM: editingFichaje?.entradaPrecisionM ?? null,
      entradaGpsEstado: editingFichaje?.entradaGpsEstado || (editingFichaje ? "" : "manual_admin"),
      horaSalida: formHoraSalida || null,
      salidaTimestamp: exitTs,
      salidaLat: editingFichaje?.salidaLat ?? null,
      salidaLng: editingFichaje?.salidaLng ?? null,
      salidaPrecisionM: editingFichaje?.salidaPrecisionM ?? null,
      salidaGpsEstado: editingFichaje?.salidaGpsEstado || (editingFichaje ? "" : "manual_admin"),
      minutosTrabajados: finalMinutos,
      horasCalculadas: finalHoras,
      estado: nextEstado,
      editadoPorAdmin: true,
      observaciones: formObservaciones.trim(),
      createdAt: editingFichaje?.createdAt || nowIso,
      updatedAt: nowIso
    };

    const motivo = (window.prompt(
      editingFichaje
        ? "Motivo de la corrección (queda registrado en el historial de auditoría):"
        : "Motivo del alta manual (queda registrado en el historial de auditoría):",
      ""
    ) || "").trim();
    if (!motivo) {
      setModalError("Es obligatorio indicar el motivo para guardar el cambio.");
      return;
    }

    setSavingModal(true);
    try {
      await onSaveFichaje(payload, motivo);
      setIsModalOpen(false);
      setFeedback({
        type: "success",
        message: editingFichaje
          ? `Fichaje de ${payload.operarioNombre} corregido y guardado en la nube.`
          : `Fichaje manual de ${payload.operarioNombre} añadido en la nube.`
      });
      setTimeout(() => setFeedback(null), 4000);
    } catch (err: any) {
      setModalError(err?.message || "No se pudo guardar el fichaje en la nube.");
    } finally {
      setSavingModal(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const motivo = (window.prompt("Motivo de la eliminación (queda registrado en el historial de auditoría):", "") || "").trim();
    if (!motivo) {
      setFeedback({ type: "error", message: "Es obligatorio indicar el motivo para eliminar un fichaje." });
      return;
    }
    setDeleting(true);
    try {
      await onDeleteFichaje(deleteTarget.id, motivo);
      setDeleteTarget(null);
      setFeedback({
        type: "success",
        message: "Registro de fichaje eliminado correctamente de la nube."
      });
      setTimeout(() => setFeedback(null), 3500);
    } catch (err: any) {
      setFeedback({
        type: "error",
        message: err?.message || "Error al eliminar el fichaje."
      });
    } finally {
      setDeleting(false);
    }
  };

  const buildFilterSummaryText = () => {
    const parts: string[] = [];
    if (selectedOperarioId) {
      const op = users.find((u) => u.id === selectedOperarioId);
      if (op) parts.push(`Operario: ${op.name}`);
    }
    if (fechaDesde) parts.push(`Desde: ${fechaDesde}`);
    if (fechaHasta) parts.push(`Hasta: ${fechaHasta}`);
    if (estadoFiltro !== "todos") parts.push(`Estado: ${estadoFiltro}`);
    return parts.length > 0 ? parts.join(" · ") : "Período completo";
  };

  const renderGpsLink = (lat?: number | null, lng?: number | null, acc?: number | null, gpsEstado?: string) => {
    if (lat != null && lng != null) {
      return (
        <a
          href={`https://maps.google.com/?q=${lat},${lng}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-[11px] text-emerald-700 hover:underline font-mono tabular-nums"
          title="Ver ubicación en Google Maps"
        >
          <MapPin className="w-3 h-3 shrink-0" />
          <span>
            {lat.toFixed(4)}, {lng.toFixed(4)}
            {acc ? ` (±${acc}m)` : ""}
          </span>
        </a>
      );
    }
    if (gpsEstado === "denegado") {
      return <span className="text-[11px] text-amber-700">GPS denegado</span>;
    }
    if (gpsEstado === "manual_admin") {
      return <span className="text-[11px] text-slate-400">Manual admin</span>;
    }
    return <span className="text-[11px] text-slate-400">Sin GPS</span>;
  };

  const getEstadoLabel = (f: Fichaje) => {
    if (f.estado === "abierto") return { text: "En curso", cls: "text-emerald-700" };
    if (f.estado === "pendiente_revision") return { text: "Pendiente entrada", cls: "text-amber-700" };
    if (f.editadoPorAdmin || f.estado === "corregido") return { text: "Corregido Admin", cls: "text-sky-700" };
    return { text: "Completado", cls: "text-slate-700" };
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2.5">
            <Clock className="w-6 h-6 text-emerald-600 shrink-0" />
            <span>Control Horario y Fichajes de Personal</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Revisa entradas, salidas, ubicaciones GPS, corrige horas manualmente y exporta informes horarios oficiales
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openNewModal}
            className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold shadow-xs flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Añadir Fichaje Manual</span>
          </button>

          <button
            type="button"
            onClick={() => exportFichajesToExcel(filteredFichajes, users, buildFilterSummaryText())}
            className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>Exportar Excel Horario</span>
          </button>

          <button
            type="button"
            onClick={() => exportFichajesToPDF(filteredFichajes, users, buildFilterSummaryText())}
            className="px-4 py-2.5 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 rounded-xl text-xs font-bold shadow-xs flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
          >
            <FileText className="w-4 h-4 text-red-600" />
            <span>Exportar PDF Horario</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`p-4 rounded-xl border flex items-center justify-between gap-3 text-xs sm:text-sm font-semibold ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-800"
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === "success" ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-5 h-5 text-red-600 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <span className="text-xs text-slate-500 block">Registros filtrados</span>
          <span className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1 block">
            {filteredFichajes.length}
          </span>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <span className="text-xs text-slate-500 block">Total horas trabajadas</span>
          <span className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1 block">
            {formatDurationMinutes(totalMinutos)}
          </span>
          <span className="text-[11px] font-mono tabular-nums text-slate-400">
            {totalHoras.toFixed(2)} h decimales
          </span>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <span className="text-xs text-slate-500 block">Jornadas abiertas ahora</span>
          <span className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1 block">
            {abiertosCount}
          </span>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <span className="text-xs text-slate-500 block">Corregidos / Pendientes</span>
          <span className="text-2xl font-bold font-mono tabular-nums text-sky-700 mt-1 block">
            {corregidosOPdtesCount}
          </span>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar nombre o DNI..."
            className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-300 text-xs sm:text-sm"
          />
        </div>

        <select
          value={selectedOperarioId}
          onChange={(e) => setSelectedOperarioId(e.target.value)}
          className="h-10 px-3 rounded-xl border border-slate-300 text-xs sm:text-sm bg-white"
        >
          <option value="">Todos los trabajadores</option>
          {operarios.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name} {u.dni ? `(${u.dni})` : ""}
            </option>
          ))}
        </select>

        <input
          type="date"
          value={fechaDesde}
          onChange={(e) => setFechaDesde(e.target.value)}
          title="Fecha desde"
          className="h-10 px-3 rounded-xl border border-slate-300 text-xs sm:text-sm"
        />

        <input
          type="date"
          value={fechaHasta}
          onChange={(e) => setFechaHasta(e.target.value)}
          title="Fecha hasta"
          className="h-10 px-3 rounded-xl border border-slate-300 text-xs sm:text-sm"
        />

        <select
          value={estadoFiltro}
          onChange={(e) => setEstadoFiltro(e.target.value)}
          className="h-10 px-3 rounded-xl border border-slate-300 text-xs sm:text-sm bg-white"
        >
          <option value="todos">Todos los estados</option>
          <option value="abierto">En curso (Abierto)</option>
          <option value="cerrado">Completado</option>
          <option value="corregido">Corregido por Admin</option>
          <option value="pendiente_revision">Pendiente revisión</option>
        </select>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-xs font-semibold">
              <tr>
                <th className="py-3 px-4">Trabajador / DNI</th>
                <th className="py-3 px-4">Fecha</th>
                <th className="py-3 px-4">Entrada y GPS</th>
                <th className="py-3 px-4">Salida y GPS</th>
                <th className="py-3 px-4 text-right">Horas</th>
                <th className="py-3 px-4">Estado</th>
                <th className="py-3 px-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredFichajes.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500 text-sm">
                    No hay fichajes que coincidan con los filtros actuales.
                  </td>
                </tr>
              ) : (
                filteredFichajes.map((f) => {
                  const st = getEstadoLabel(f);
                  return (
                    <tr key={f.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{f.operarioNombre}</div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {f.operarioDni || "Sin DNI"}
                        </div>
                        {f.observaciones && (
                          <div className="text-[11px] text-slate-500 italic mt-0.5 max-w-[220px] truncate" title={f.observaciones}>
                            {f.observaciones}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        <div>{f.fecha}</div>
                        {f.fechaSalida && f.fechaSalida !== f.fecha && (
                          <div className="text-[11px] text-slate-400">Sal: {f.fechaSalida}</div>
                        )}
                      </td>

                      <td className="py-3 px-4">
                        <div className="font-mono tabular-nums font-bold text-slate-900">
                          {f.horaEntrada || "--:--"}
                        </div>
                        {renderGpsLink(f.entradaLat, f.entradaLng, f.entradaPrecisionM, f.entradaGpsEstado)}
                      </td>

                      <td className="py-3 px-4">
                        <div className="font-mono tabular-nums font-bold text-slate-900">
                          {f.horaSalida || "En curso"}
                        </div>
                        {f.horaSalida && renderGpsLink(f.salidaLat, f.salidaLng, f.salidaPrecisionM, f.salidaGpsEstado)}
                      </td>

                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        <div className="font-bold text-slate-900">
                          {f.estado === "abierto" ? "-" : formatDurationMinutes(f.minutosTrabajados)}
                        </div>
                        {f.estado !== "abierto" && (
                          <div className="text-[11px] text-slate-500">
                            {(Number(f.horasCalculadas) || 0).toFixed(2)} h
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4">
                        <span className={`text-xs font-semibold ${st.cls}`}>{st.text}</span>
                      </td>

                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(f)}
                            className="p-2 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg cursor-pointer transition-colors"
                            title="Corregir horas / editar fichaje"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(f)}
                            className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg cursor-pointer transition-colors"
                            title="Eliminar fichaje"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit / Add Fichaje Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">
                {editingFichaje ? "Revisar y Corregir Horas Fichadas" : "Añadir Fichaje Manual"}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {modalError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800 font-semibold">
                {modalError}
              </div>
            )}

            <form onSubmit={handleSaveModal} className="space-y-3.5 text-xs sm:text-sm">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Trabajador *</label>
                <select
                  value={formOperarioId}
                  onChange={(e) => setFormOperarioId(e.target.value)}
                  disabled={!!editingFichaje}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white disabled:bg-slate-100"
                >
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} {u.dni ? `(${u.dni})` : `(${u.username})`}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Fecha Entrada *</label>
                  <input
                    type="date"
                    required
                    value={formFecha}
                    onChange={(e) => {
                      const next = e.target.value;
                      setFormFecha(next);
                      recalcFromTimes(next, formHoraEntrada, formFechaSalida || next, formHoraSalida);
                    }}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Hora Entrada</label>
                  <input
                    type="time"
                    value={formHoraEntrada}
                    onChange={(e) => {
                      const next = e.target.value;
                      setFormHoraEntrada(next);
                      recalcFromTimes(formFecha, next, formFechaSalida || formFecha, formHoraSalida);
                    }}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Fecha Salida</label>
                  <input
                    type="date"
                    value={formFechaSalida}
                    onChange={(e) => {
                      const next = e.target.value;
                      setFormFechaSalida(next);
                      recalcFromTimes(formFecha, formHoraEntrada, next, formHoraSalida);
                    }}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Hora Salida</label>
                  <input
                    type="time"
                    value={formHoraSalida}
                    onChange={(e) => {
                      const next = e.target.value;
                      setFormHoraSalida(next);
                      recalcFromTimes(formFecha, formHoraEntrada, formFechaSalida || formFecha, next);
                    }}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Horas Computadas (decimal)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={formHorasManual}
                    onChange={(e) => {
                      setFormHorasTouched(true);
                      setFormHorasManual(e.target.value);
                    }}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Estado</label>
                  <select
                    value={formEstado}
                    onChange={(e) => setFormEstado(e.target.value as Fichaje["estado"])}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white"
                  >
                    <option value="corregido">Corregido por Admin</option>
                    <option value="cerrado">Completado</option>
                    <option value="abierto">Abierto (En curso)</option>
                    <option value="pendiente_revision">Pendiente revisión</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Observaciones / Motivo de corrección
                </label>
                <input
                  type="text"
                  value={formObservaciones}
                  onChange={(e) => setFormObservaciones(e.target.value)}
                  placeholder="Ej. Olvido al fichar salida, ajustado a jornada real"
                  className="w-full h-10 px-3 rounded-xl border border-slate-300"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  disabled={savingModal}
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingModal}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50"
                >
                  {savingModal ? "Guardando..." : "Guardar Cambios en la Nube"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              ¿Eliminar fichaje de {deleteTarget.operarioNombre}?
            </h3>
            <p className="text-xs sm:text-sm text-slate-600">
              Se eliminará permanentemente el registro del día <strong className="font-mono">{deleteTarget.fecha}</strong> ({deleteTarget.horaEntrada || "--:--"} - {deleteTarget.horaSalida || "--:--"}).
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {deleting ? "Eliminando..." : "Sí, Eliminar Fichaje"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
