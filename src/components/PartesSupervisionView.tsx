import React, { useState } from "react";
import { 
  Search, 
  Filter, 
  Calendar, 
  Download, 
  Trash2, 
  Eye, 
  FileSpreadsheet, 
  FileText, 
  Tractor, 
  Clock, 
  Maximize2,
  X,
  AlertTriangle,
  CheckCircle2,
  Plus,
  Fuel,
  Layers,
  Check,
  Receipt,
  Pencil,
  Save,
  CheckSquare,
  Square,
  Users,
  Smartphone
} from "lucide-react";
import type { ParteTrabajo, Cliente, User, Finca, Maquinaria, Apero, Cultivo, TrabajoAgricola } from "../types";
import { exportPartesToExcel, exportPartesToPDF } from "../lib/exportUtils";

interface PartesSupervisionViewProps {
  partes: ParteTrabajo[];
  clientes: Cliente[];
  fincas?: Finca[];
  maquinaria?: Maquinaria[];
  aperos?: Apero[];
  cultivos?: Cultivo[];
  labores?: TrabajoAgricola[];
  users: User[];
  onParteDeleted: (id: string) => Promise<void> | void;
  onParteUpdated?: (parte: ParteTrabajo) => Promise<void> | void;
  onNavigateToNuevoParte: () => void;
  currentUser: User;
  onSolicitarCorreccion?: () => void;
  onOpenShareWorkers?: () => void;
}

export const PartesSupervisionView: React.FC<PartesSupervisionViewProps> = ({
  partes,
  clientes,
  fincas = [],
  maquinaria = [],
  aperos = [],
  cultivos = [],
  labores = [],
  users,
  onParteDeleted,
  onParteUpdated,
  onNavigateToNuevoParte,
  currentUser,
  onSolicitarCorreccion,
  onOpenShareWorkers
}) => {
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [selectedClienteId, setSelectedClienteId] = useState<string>("");
  const [selectedOperarioId, setSelectedOperarioId] = useState<string>("");
  const [fechaDesde, setFechaDesde] = useState<string>("");
  const [fechaHasta, setFechaHasta] = useState<string>("");
  const [facturacionFilter, setFacturacionFilter] = useState<"todos" | "pendientes" | "facturados">("todos");
  const [togglingFacturadoId, setTogglingFacturadoId] = useState<string | null>(null);
  const [facturadoNotice, setFacturadoNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Modal view details
  const [viewParte, setViewParte] = useState<ParteTrabajo | null>(null);

  // Safety confirmation modal for deletion
  const [parteToDelete, setParteToDelete] = useState<ParteTrabajo | null>(null);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);

  // Modal and form states for modifying a parte (Administrators only)
  const [editingParte, setEditingParte] = useState<ParteTrabajo | null>(null);
  const [editFecha, setEditFecha] = useState<string>("");
  const [editOperarioId, setEditOperarioId] = useState<string>("");
  const [editClienteId, setEditClienteId] = useState<string>("");
  const [editFincaId, setEditFincaId] = useState<string>("");
  const [editFincaNombre, setEditFincaNombre] = useState<string>("");
  const [editCultivoId, setEditCultivoId] = useState<string>("");
  const [editCultivoNombre, setEditCultivoNombre] = useState<string>("");
  const [editLaborId, setEditLaborId] = useState<string>("");
  const [editLaborNombre, setEditLaborNombre] = useState<string>("");
  const [editHoras, setEditHoras] = useState<string>("");
  const [editHa, setEditHa] = useState<string>("");
  const [editJornadas, setEditJornadas] = useState<string>("");
  const [editGasoil, setEditGasoil] = useState<string>("");
  const [editMaquinariaIds, setEditMaquinariaIds] = useState<string[]>([]);
  const [editAperosIds, setEditAperosIds] = useState<string[]>([]);
  const [editDescripcion, setEditDescripcion] = useState<string>("");
  const [editFacturado, setEditFacturado] = useState<boolean>(false);
  const [isSavingEdit, setIsSavingEdit] = useState<boolean>(false);
  const [editError, setEditError] = useState<string | null>(null);

  const isAdmin = currentUser.role === "admin";

  // Filter logic
  const filteredPartes = partes.filter((p) => {
    // If worker, only show their own parts if in worker mode
    if (!isAdmin && p.operarioId !== currentUser.id) {
      return false;
    }

    if (selectedClienteId && p.clienteId !== selectedClienteId) return false;
    if (selectedOperarioId && p.operarioId !== selectedOperarioId) return false;
    if (fechaDesde && p.fecha < fechaDesde) return false;
    if (fechaHasta && p.fecha > fechaHasta) return false;

    // Filter by external billing status
    if (facturacionFilter === "pendientes" && p.facturado) return false;
    if (facturacionFilter === "facturados" && !p.facturado) return false;

    if (searchTerm) {
      const q = searchTerm.toLowerCase();
      const match =
        (p.numeroParte || "").toLowerCase().includes(q) ||
        (p.laborNombre || "").toLowerCase().includes(q) ||
        (p.operarioNombre || "").toLowerCase().includes(q) ||
        (p.fincaNombre || "").toLowerCase().includes(q) ||
        (p.clienteNombre || "").toLowerCase().includes(q) ||
        (p.descripcion || "").toLowerCase().includes(q) ||
        (Array.isArray(p.maquinariaNombres) && p.maquinariaNombres.some((m) => m.toLowerCase().includes(q))) ||
        (Array.isArray(p.aperosNombres) && p.aperosNombres.some((a) => a.toLowerCase().includes(q)));
      if (!match) return false;
    }

    return true;
  });

  const totalHoras = filteredPartes.reduce((acc, p) => acc + (p.horasTrabajadas || 0), 0);
  const totalHa = filteredPartes.reduce((acc, p) => acc + (p.hectareasTrabajadas || 0), 0);
  const totalJornadas = filteredPartes.reduce((acc, p) => acc + (p.jornadasPersonal || 0), 0);
  const totalGasoil = filteredPartes.reduce((acc, p) => acc + (p.litrosGasoil || 0), 0);

  const totalPartesCount = partes.length;
  const facturadosCount = partes.filter((p) => p.facturado).length;
  const pendientesCount = totalPartesCount - facturadosCount;

  const handleToggleFacturado = async (parte: ParteTrabajo, e?: React.MouseEvent) => {
    if (!isAdmin) return;
    if (e) e.stopPropagation();
    setTogglingFacturadoId(parte.id);
    setActionError(null);
    const nextFacturado = !parte.facturado;
    const now = new Date().toISOString();
    const updated: ParteTrabajo = {
      id: parte.id,
      numeroParte: parte.numeroParte || "",
      fecha: parte.fecha,
      operarioId: parte.operarioId,
      operarioNombre: parte.operarioNombre || "",
      clienteId: parte.clienteId || "",
      clienteNombre: parte.clienteNombre || "",
      fincaId: parte.fincaId || "",
      fincaNombre: parte.fincaNombre || "",
      cultivoId: parte.cultivoId || "",
      cultivoNombre: parte.cultivoNombre || "",
      laborId: parte.laborId || "",
      laborNombre: parte.laborNombre || "",
      horasTrabajadas: Number(parte.horasTrabajadas) || 0,
      hectareasTrabajadas: Number(parte.hectareasTrabajadas) || 0,
      jornadasPersonal: parte.jornadasPersonal ?? null,
      litrosGasoil: parte.litrosGasoil ?? null,
      maquinariaIds: Array.isArray(parte.maquinariaIds) ? parte.maquinariaIds : [],
      maquinariaNombres: Array.isArray(parte.maquinariaNombres) ? parte.maquinariaNombres : [],
      aperosIds: Array.isArray(parte.aperosIds) ? parte.aperosIds : [],
      aperosNombres: Array.isArray(parte.aperosNombres) ? parte.aperosNombres : [],
      descripcion: parte.descripcion || "",
      facturado: nextFacturado,
      fechaFacturacion: nextFacturado ? now : null,
      estado: parte.estado || "completado",
      createdAt: parte.createdAt || now,
      updatedAt: now
    };
    try {
      if (onParteUpdated) {
        await onParteUpdated(updated);
      } else {
        throw new Error("No se puede guardar: falta el gestor de partes.");
      }

      if (viewParte && viewParte.id === parte.id) {
        setViewParte(updated);
      }
      setFacturadoNotice(
        nextFacturado
          ? `Parte ${parte.numeroParte} marcado como facturado en la nube.`
          : `Parte ${parte.numeroParte} desmarcado (pendiente de facturación).`
      );
      setTimeout(() => setFacturadoNotice(null), 3500);
    } catch (err: any) {
      console.error("Error al actualizar estado de facturación:", err);
      setActionError(err?.message || "No se pudo actualizar el estado de facturación en la nube.");
      setTimeout(() => setActionError(null), 5000);
    } finally {
      setTogglingFacturadoId(null);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!parteToDelete) return;
    const targetId = parteToDelete.id;
    setIsDeleting(true);
    try {
      await onParteDeleted(targetId);
      setParteToDelete(null);
    } catch (e) {
      console.error("Error al eliminar el parte de trabajo:", e);
      setParteToDelete(null);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleExportExcel = () => {
    const cliente = clientes.find((c) => c.id === selectedClienteId);
    exportPartesToExcel(filteredPartes, cliente);
  };

  const handleExportPDF = () => {
    const cliente = clientes.find((c) => c.id === selectedClienteId);
    exportPartesToPDF(filteredPartes, cliente);
  };

  const handleStartEdit = (p: ParteTrabajo, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setEditingParte(p);
    setEditFecha(p.fecha || new Date().toISOString().split("T")[0]);
    setEditOperarioId(p.operarioId || "");
    setEditClienteId(p.clienteId || "");
    setEditFincaId(p.fincaId || "");
    setEditFincaNombre(p.fincaNombre || "");
    setEditCultivoId(p.cultivoId || "");
    setEditCultivoNombre(p.cultivoNombre || "");
    setEditLaborId(p.laborId || "");
    setEditLaborNombre(p.laborNombre || "");
    setEditHoras(p.horasTrabajadas !== undefined ? String(p.horasTrabajadas) : "");
    setEditHa(p.hectareasTrabajadas !== undefined ? String(p.hectareasTrabajadas) : "");
    setEditJornadas(p.jornadasPersonal !== null && p.jornadasPersonal !== undefined ? String(p.jornadasPersonal) : "");
    setEditGasoil(p.litrosGasoil !== null && p.litrosGasoil !== undefined ? String(p.litrosGasoil) : "");
    setEditMaquinariaIds(Array.isArray(p.maquinariaIds) ? [...p.maquinariaIds] : []);
    setEditAperosIds(Array.isArray(p.aperosIds) ? [...p.aperosIds] : []);
    setEditDescripcion(p.descripcion || "");
    setEditFacturado(Boolean(p.facturado));
    setEditError(null);
  };

  const toggleEditMaquinaria = (maqId: string) => {
    setEditMaquinariaIds((prev) =>
      prev.includes(maqId) ? prev.filter((id) => id !== maqId) : [...prev, maqId]
    );
  };

  const toggleEditApero = (apeId: string) => {
    setEditAperosIds((prev) =>
      prev.includes(apeId) ? prev.filter((id) => id !== apeId) : [...prev, apeId]
    );
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingParte) return;

    if (!editFecha) {
      setEditError("La fecha de labor es obligatoria.");
      return;
    }

    const cleanEditFincaName = editFincaNombre.trim();
    const cleanEditCultivoName = editCultivoNombre.trim();
    const cleanEditLaborName = editLaborNombre.trim();

    const resolvedOperario = users.find((u) => u.id === editOperarioId);
    const resolvedCliente = clientes.find((c) => c.id === editClienteId);
    const resolvedFinca =
      fincas.find((f) => f.id === editFincaId) ||
      (cleanEditFincaName
        ? fincas.find((f) => f.nombre.trim().toLowerCase() === cleanEditFincaName.toLowerCase())
        : undefined);
    const resolvedCultivo =
      cultivos.find((c) => c.id === editCultivoId) ||
      (cleanEditCultivoName
        ? cultivos.find((c) => {
            const fullLabel = c.variedad ? `${c.nombre} (${c.variedad})` : c.nombre;
            return (
              c.nombre.trim().toLowerCase() === cleanEditCultivoName.toLowerCase() ||
              fullLabel.trim().toLowerCase() === cleanEditCultivoName.toLowerCase()
            );
          })
        : undefined);
    const resolvedLabor =
      labores.find((l) => l.id === editLaborId) ||
      (cleanEditLaborName
        ? labores.find((l) => l.nombre.trim().toLowerCase() === cleanEditLaborName.toLowerCase())
        : undefined);

    const finalFincaId = resolvedFinca ? resolvedFinca.id : editFincaId || "";
    const finalFincaNombre = cleanEditFincaName || (resolvedFinca ? resolvedFinca.nombre : "");
    const finalCultivoId = resolvedCultivo ? resolvedCultivo.id : editCultivoId || "";
    const finalCultivoNombre = cleanEditCultivoName || (resolvedCultivo ? resolvedCultivo.nombre : "");
    const finalLaborId = resolvedLabor ? resolvedLabor.id : editLaborId || "";
    const finalLaborNombre = cleanEditLaborName || (resolvedLabor ? resolvedLabor.nombre : "");

    const maqNombres = editMaquinariaIds.map((mid) => {
      const m = maquinaria.find((x) => x.id === mid);
      return m ? m.nombre : mid;
    });

    const apeNombres = editAperosIds.map((aid) => {
      const a = aperos.find((x) => x.id === aid);
      return a ? a.nombre : aid;
    });

    const updatedParte: ParteTrabajo = {
      id: editingParte.id,
      numeroParte: editingParte.numeroParte || "",
      fecha: editFecha,
      operarioId: editOperarioId || editingParte.operarioId,
      operarioNombre: resolvedOperario ? resolvedOperario.name : editingParte.operarioNombre,
      clienteId: editClienteId || "",
      clienteNombre: resolvedCliente ? resolvedCliente.nombre : "",
      fincaId: finalFincaId,
      fincaNombre: finalFincaNombre,
      cultivoId: finalCultivoId,
      cultivoNombre: finalCultivoNombre,
      laborId: finalLaborId,
      laborNombre: finalLaborNombre,
      horasTrabajadas: Number(editHoras) || 0,
      hectareasTrabajadas: Number(editHa) || 0,
      jornadasPersonal: editJornadas.trim() ? Math.max(0, Number(editJornadas)) : null,
      litrosGasoil: editGasoil.trim() ? Math.max(0, Number(editGasoil)) : null,
      maquinariaIds: editMaquinariaIds,
      maquinariaNombres: maqNombres,
      aperosIds: editAperosIds,
      aperosNombres: apeNombres,
      descripcion: editDescripcion.trim(),
      facturado: editFacturado,
      fechaFacturacion: editFacturado ? (editingParte.fechaFacturacion || new Date().toISOString()) : null,
      estado: editingParte.estado || "completado",
      createdAt: editingParte.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    setIsSavingEdit(true);
    setEditError(null);
    setActionError(null);

    try {
      // Persist directly to Firestore FIRST and await cloud confirmation
      if (onParteUpdated) {
        await onParteUpdated(updatedParte);
      } else {
        throw new Error("No se puede guardar: falta el gestor de partes.");
      }

      if (viewParte && viewParte.id === editingParte.id) {
        setViewParte(updatedParte);
      }

      setFacturadoNotice(`¡Parte ${updatedParte.numeroParte} modificado y guardado en la nube correctamente!`);
      setTimeout(() => setFacturadoNotice(null), 4000);
      setEditingParte(null);
    } catch (err: any) {
      setEditError(err?.message || "No se pudieron guardar los cambios en la nube. Revise su conexión e inténtelo de nuevo.");
    } finally {
      setIsSavingEdit(false);
    }
  };

  return (
    <div className="space-y-5 pb-12">
      {/* Facturado / Update Notification Banner */}
      {facturadoNotice && (
        <div className="bg-emerald-50 border border-emerald-300 text-emerald-800 px-4 py-3 rounded-2xl text-xs sm:text-sm font-medium flex items-center justify-between shadow-xs animate-fade-in">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{facturadoNotice}</span>
          </div>
          <button
            onClick={() => setFacturadoNotice(null)}
            className="text-emerald-700 hover:text-emerald-900 cursor-pointer p-1 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {actionError && (
        <div className="bg-red-50 border border-red-300 text-red-800 px-4 py-3 rounded-2xl text-xs sm:text-sm font-medium flex items-center justify-between shadow-xs animate-fade-in">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{actionError}</span>
          </div>
          <button
            onClick={() => setActionError(null)}
            className="text-red-700 hover:text-red-900 cursor-pointer p-1 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            {isAdmin ? "Supervisión de Partes de Trabajo" : "Mis Partes Enviados"}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Registro centralizado y auditable de jornadas y maquinaria agrícola
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleExportExcel}
            className="px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs sm:text-sm font-semibold shadow-xs flex items-center gap-2 cursor-pointer transition-colors"
            title="Exportar a Microsoft Excel (.xlsx)"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Excel
          </button>
          <button
            onClick={handleExportPDF}
            className="px-3.5 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs sm:text-sm font-semibold shadow-xs flex items-center gap-2 cursor-pointer transition-colors"
            title="Generar e imprimir PDF oficial"
          >
            <FileText className="w-4 h-4" />
            PDF
          </button>
          {onOpenShareWorkers && (
            <button
              onClick={onOpenShareWorkers}
              className="px-3.5 py-2 bg-amber-400 hover:bg-amber-300 text-slate-950 rounded-xl text-xs sm:text-sm font-bold shadow-xs flex items-center gap-1.5 cursor-pointer transition-colors border border-amber-300"
              title="Compartir enlace para que los operarios introduzcan partes desde su teléfono"
            >
              <Smartphone className="w-4 h-4 text-slate-900" />
              <span className="hidden sm:inline">Enlace Operarios</span>
              <span className="sm:hidden">Enlace</span>
            </button>
          )}
          <button
            onClick={onNavigateToNuevoParte}
            className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs sm:text-sm font-semibold shadow-xs flex items-center gap-2 cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4" />
            Nuevo Parte
          </button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          {/* Search box */}
          <div className="lg:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Buscar por labor, finca, operario, maquinaria..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-300 bg-slate-50 text-xs sm:text-sm focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>

          {/* Filter Cliente */}
          {isAdmin && (
            <div>
              <select
                value={selectedClienteId}
                onChange={(e) => setSelectedClienteId(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-slate-50 text-xs sm:text-sm focus:bg-white focus:border-emerald-600"
              >
                <option value="">Todos los Clientes</option>
                {clientes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Filter Operario */}
          {isAdmin && (
            <div>
              <select
                value={selectedOperarioId}
                onChange={(e) => setSelectedOperarioId(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-slate-50 text-xs sm:text-sm focus:bg-white focus:border-emerald-600"
              >
                <option value="">Todos los Operarios</option>
                {users.filter(u => u.role !== "admin").map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Filter Estado Facturación Externa */}
          <div>
            <select
              value={facturacionFilter}
              onChange={(e) => setFacturacionFilter(e.target.value as any)}
              className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-slate-50 text-xs sm:text-sm focus:bg-white focus:border-emerald-600 font-medium"
              title="Filtrar por estado de facturación externa"
            >
              <option value="todos">Facturación: Todos ({totalPartesCount})</option>
              <option value="pendientes">Pendientes Facturar ({pendientesCount})</option>
              <option value="facturados">Facturados en Prog. Ext. ({facturadosCount})</option>
            </select>
          </div>

          {/* Date Range */}
          <div className="flex items-center gap-2">
            <input
              type="date"
              value={fechaDesde}
              onChange={(e) => setFechaDesde(e.target.value)}
              className="w-1/2 h-10 px-2.5 rounded-xl border border-slate-300 bg-slate-50 text-xs focus:bg-white focus:border-emerald-600"
              title="Fecha desde"
            />
            <span className="text-slate-400 text-xs">-</span>
            <input
              type="date"
              value={fechaHasta}
              onChange={(e) => setFechaHasta(e.target.value)}
              className="w-1/2 h-10 px-2.5 rounded-xl border border-slate-300 bg-slate-50 text-xs focus:bg-white focus:border-emerald-600"
              title="Fecha hasta"
            />
          </div>
        </div>

        {/* Totals Banner */}
        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-y-2 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>
              Mostrando <b>{filteredPartes.length}</b> de <b>{partes.length}</b> partes
            </span>
            <span>•</span>
            <span>
              Total Horas: <b className="text-emerald-700">{totalHoras.toFixed(1)} h</b>
            </span>
            <span>•</span>
            <span>
              Total Superficie: <b className="text-sky-700">{totalHa.toFixed(1)} Ha</b>
            </span>
            {totalJornadas > 0 && (
              <>
                <span>•</span>
                <span>
                  Total Jornadas: <b className="text-purple-700">{totalJornadas} jorn.</b>
                </span>
              </>
            )}
            {totalGasoil > 0 && (
              <>
                <span>•</span>
                <span>
                  Total Gasoil: <b className="text-amber-700">{totalGasoil.toLocaleString("es-ES")} L</b>
                </span>
              </>
            )}
            <span>•</span>
            <span className="inline-flex items-center gap-1.5">
              Facturación externa:
              <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[11px]">
                {facturadosCount} Facturados
              </span>
              <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold text-[11px]">
                {pendientesCount} Pendientes
              </span>
            </span>
          </div>

          {(searchTerm || selectedClienteId || selectedOperarioId || fechaDesde || fechaHasta || facturacionFilter !== "todos") && (
            <button
              onClick={() => {
                setSearchTerm("");
                setSelectedClienteId("");
                setSelectedOperarioId("");
                setFechaDesde("");
                setFechaHasta("");
                setFacturacionFilter("todos");
              }}
              className="text-xs text-red-600 hover:text-red-700 font-medium cursor-pointer"
            >
              Limpiar filtros
            </button>
          )}
        </div>
      </div>

      {/* Partes List Table / Responsive Cards */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 uppercase text-[11px] font-bold tracking-wider">
              <tr>
                <th className="py-3.5 px-4">Parte / Fecha</th>
                <th className="py-3.5 px-4">Finca / Cliente</th>
                <th className="py-3.5 px-4">Labor Realizada</th>
                <th className="py-3.5 px-4">Operario</th>
                <th className="py-3.5 px-4 text-right">Rendimiento</th>
                <th className="py-3.5 px-4">Maquinaria y Aperos</th>
                <th className="py-3.5 px-4 text-center min-w-[200px]">Acciones / Facturado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {filteredPartes.length > 0 ? (
                filteredPartes.map((p) => (
                  <tr key={p.id} className={`transition-colors ${p.facturado ? "bg-emerald-50/20 hover:bg-emerald-50/40" : "hover:bg-slate-50/80"}`}>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-slate-900">{p.numeroParte}</span>
                        {p.facturado ? (
                          <span
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200"
                            title={p.fechaFacturacion ? `Facturado el ${new Date(p.fechaFacturacion).toLocaleDateString("es-ES")}` : "Facturado externamente"}
                          >
                            <Check className="w-3 h-3 stroke-[3]" />
                            Facturado
                          </span>
                        ) : (
                          <span
                            className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200"
                            title="Pendiente de facturar en software externo"
                          >
                            Pdte. Facturar
                          </span>
                        )}
                      </div>
                      <span className="text-xs text-slate-500 block mt-0.5">{p.fecha}</span>
                    </td>
                    <td className="py-3.5 px-4">
                      {p.fincaNombre ? (
                        <span className="font-semibold text-slate-800 block">{p.fincaNombre}</span>
                      ) : (
                        <span className="text-xs font-semibold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200 inline-block mb-0.5">
                          Finca pendiente
                        </span>
                      )}
                      {p.clienteNombre ? (
                        <span className="text-xs text-emerald-700 font-medium block">{p.clienteNombre}</span>
                      ) : (
                        <span className="text-[11px] text-slate-400 italic block">Sin cliente asignado</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      {p.laborNombre ? (
                        <span className="font-bold text-slate-900 block">{p.laborNombre}</span>
                      ) : (
                        <span className="text-xs font-semibold text-amber-700 italic block">Labor sin especificar</span>
                      )}
                      {p.cultivoNombre && (
                        <span className="text-[11px] text-slate-500">Cultivo: {p.cultivoNombre}</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 font-medium text-slate-800">
                      {p.operarioNombre}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="inline-flex flex-col items-end gap-0.5">
                        {p.horasTrabajadas > 0 && <span className="font-bold text-emerald-700">{p.horasTrabajadas} h</span>}
                        {p.hectareasTrabajadas > 0 && <span className="text-xs text-sky-700 font-medium">{p.hectareasTrabajadas} Ha</span>}
                        {p.jornadasPersonal !== null && p.jornadasPersonal !== undefined && p.jornadasPersonal > 0 && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-purple-700 bg-purple-50 px-1.5 py-0.5 rounded border border-purple-200">
                            {p.jornadasPersonal} jorn.
                          </span>
                        )}
                        {p.litrosGasoil !== null && p.litrosGasoil !== undefined && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded">
                            <Fuel className="w-3 h-3 text-amber-600" />
                            {p.litrosGasoil} L
                          </span>
                        )}
                        {(!p.horasTrabajadas || p.horasTrabajadas === 0) && (!p.hectareasTrabajadas || p.hectareasTrabajadas === 0) && (!p.jornadasPersonal || p.jornadasPersonal === 0) && (
                          <span className="text-xs text-slate-400 italic">-</span>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 max-w-[220px]">
                      <div className="space-y-1">
                        {p.maquinariaNombres && p.maquinariaNombres.length > 0 && (
                          <div className="text-xs text-slate-800 font-medium flex items-center gap-1 truncate" title={`Maquinaria: ${p.maquinariaNombres.join(", ")}`}>
                            <Tractor className="w-3 h-3 text-emerald-600 shrink-0" />
                            <span className="truncate">{p.maquinariaNombres.join(", ")}</span>
                          </div>
                        )}
                        {p.aperosNombres && p.aperosNombres.length > 0 && (
                          <div className="text-xs text-sky-800 font-medium flex items-center gap-1 truncate" title={`Aperos: ${p.aperosNombres.join(", ")}`}>
                            <Layers className="w-3 h-3 text-sky-600 shrink-0" />
                            <span className="truncate">{p.aperosNombres.join(", ")}</span>
                          </div>
                        )}
                        {(!p.maquinariaNombres || p.maquinariaNombres.length === 0) && (!p.aperosNombres || p.aperosNombres.length === 0) && (
                          <span className="text-xs text-slate-400 italic">Labor manual</span>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <div className="flex items-center justify-center gap-2">
                        {/* Check para marcar / desmarcar facturado en programa externo */}
                        <button
                          type="button"
                          onClick={(e) => handleToggleFacturado(p, e)}
                          disabled={togglingFacturadoId === p.id}
                          className={`${!isAdmin ? "hidden " : ""}inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer shadow-2xs ${
                            p.facturado
                              ? "bg-emerald-600 hover:bg-emerald-700 text-white border border-emerald-600 shadow-xs"
                              : "bg-white hover:bg-emerald-50 hover:border-emerald-500 text-slate-700 hover:text-emerald-800 border border-slate-300"
                          } ${togglingFacturadoId === p.id ? "opacity-60 cursor-wait" : ""}`}
                          title={
                            p.facturado
                              ? "Marcado como facturado en programa externo. Haga clic para desmarcar."
                              : "Marcar como facturado en programa externo"
                          }
                        >
                          <div
                            className={`w-4 h-4 rounded flex items-center justify-center transition-colors ${
                              p.facturado
                                ? "bg-white text-emerald-700"
                                : "border border-slate-400 bg-slate-50"
                            }`}
                          >
                            {p.facturado && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                          </div>
                          <span className="whitespace-nowrap font-bold">
                            {p.facturado ? "Facturado" : "Facturar"}
                          </span>
                        </button>

                        <button
                          onClick={() => setViewParte(p)}
                          className="p-1.5 rounded-lg text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 transition-colors cursor-pointer"
                          title="Ver detalle del parte"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {isAdmin && (
                          <button
                            onClick={(e) => handleStartEdit(p, e)}
                            className="p-1.5 rounded-lg text-amber-600 hover:text-amber-800 hover:bg-amber-50 transition-colors cursor-pointer"
                            title="Modificar o corregir errores en este parte"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                        )}
                        {isAdmin && (
                          <button
                            onClick={() => setParteToDelete(p)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                            title="Eliminar con confirmación de seguridad"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    No se encontraron partes de trabajo que coincidan con los criterios de búsqueda.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal View Details */}
      {viewParte && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div>
                <span className="text-xs font-mono font-bold text-emerald-700">{viewParte.numeroParte}</span>
                <h3 className="text-lg font-bold text-slate-900">Detalle de Jornada Agrícola</h3>
              </div>
              <button
                onClick={() => setViewParte(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="py-4 space-y-3.5 text-xs sm:text-sm">
              {/* Tarjeta de Control de Facturación Externa */}
              <div
                className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  viewParte.facturado
                    ? "bg-emerald-50/80 border-emerald-300"
                    : "bg-slate-50 border-slate-200"
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      viewParte.facturado
                        ? "bg-emerald-600 text-white"
                        : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    <Receipt className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                      Facturación en Programa Externo
                    </span>
                    <span
                      className={`text-xs font-bold ${
                        viewParte.facturado ? "text-emerald-900" : "text-slate-700"
                      }`}
                    >
                      {viewParte.facturado
                        ? `Facturado externamente${
                            viewParte.fechaFacturacion
                              ? ` (${new Date(viewParte.fechaFacturacion).toLocaleDateString("es-ES")})`
                              : ""
                          }`
                        : "Pendiente de facturar en programa externo"}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleToggleFacturado(viewParte)}
                  disabled={togglingFacturadoId === viewParte.id}
                  className={`${!isAdmin ? "hidden " : ""}px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-xs flex items-center justify-center gap-1.5 ${
                    viewParte.facturado
                      ? "bg-white text-emerald-800 border border-emerald-300 hover:bg-emerald-100"
                      : "bg-emerald-700 text-white hover:bg-emerald-800"
                  }`}
                >
                  <Check className="w-3.5 h-3.5 stroke-[3]" />
                  <span>
                    {viewParte.facturado ? "Desmarcar Facturado" : "Marcar Facturado"}
                  </span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3 bg-slate-50 p-3 rounded-xl">
                <div>
                  <span className="text-slate-400 block text-[11px]">Fecha de labor</span>
                  <span className="font-bold text-slate-800">{viewParte.fecha}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Operario responsable</span>
                  <span className="font-bold text-slate-800">{viewParte.operarioNombre}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Cliente</span>
                  <span className="font-bold text-slate-800">{viewParte.clienteNombre || "Sin cliente"}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Finca / Explotación</span>
                  <span className="font-bold text-slate-800">{viewParte.fincaNombre || "Sin finca"}</span>
                </div>
              </div>

              <div>
                <span className="text-slate-400 block text-[11px] mb-0.5">Labor realizada</span>
                <p className="font-bold text-base text-emerald-800">{viewParte.laborNombre || "Labor sin especificar"}</p>
                {viewParte.cultivoNombre && (
                  <p className="text-xs text-slate-500">Cultivo: {viewParte.cultivoNombre}</p>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                  <span className="text-emerald-700 text-xs font-semibold block">Horas dedicadas</span>
                  <span className="text-lg font-bold text-emerald-900">{viewParte.horasTrabajadas || 0} h</span>
                </div>
                <div className="p-3 rounded-xl bg-sky-50 border border-sky-200">
                  <span className="text-sky-700 text-xs font-semibold block">Superficie cubierta</span>
                  <span className="text-lg font-bold text-sky-900">{viewParte.hectareasTrabajadas || 0} Ha</span>
                </div>
                <div className="p-3 rounded-xl bg-purple-50 border border-purple-200">
                  <span className="text-purple-700 text-xs font-semibold block">Jornadas Personal</span>
                  <span className="text-lg font-bold text-purple-900">
                    {viewParte.jornadasPersonal !== null && viewParte.jornadasPersonal !== undefined ? `${viewParte.jornadasPersonal} jorn.` : "-"}
                  </span>
                </div>
                {viewParte.litrosGasoil !== null && viewParte.litrosGasoil !== undefined ? (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
                    <span className="text-amber-700 text-xs font-semibold block flex items-center gap-1">
                      <Fuel className="w-3.5 h-3.5" />
                      Gasoil Consumido
                    </span>
                    <span className="text-lg font-bold text-amber-900">{viewParte.litrosGasoil} L</span>
                  </div>
                ) : (
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <span className="text-slate-500 text-xs font-semibold block">Combustible</span>
                    <span className="text-lg font-bold text-slate-400">Sin consumo</span>
                  </div>
                )}
              </div>

              <div>
                <span className="text-slate-400 block text-[11px] mb-1">Maquinaria (Tractores / Vehículos)</span>
                {viewParte.maquinariaNombres && viewParte.maquinariaNombres.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {viewParte.maquinariaNombres.map((m, idx) => (
                      <span key={idx} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-900 border border-emerald-200 text-xs font-medium">
                        <Tractor className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        {m}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 italic">Sin maquinaria tractorada asignada.</p>
                )}
              </div>

              <div>
                <span className="text-slate-400 block text-[11px] mb-1">Aperos de Trabajo</span>
                {viewParte.aperosNombres && viewParte.aperosNombres.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {viewParte.aperosNombres.map((a, idx) => (
                      <span key={idx} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-50 text-sky-900 border border-sky-200 text-xs font-medium">
                        <Layers className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                        {a}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 italic">Sin aperos complementarios asignados.</p>
                )}
              </div>

              <div>
                <span className="text-slate-400 block text-[11px] mb-1">Observaciones / Incidencias de campo</span>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 text-xs leading-relaxed">
                  {viewParte.descripcion || "Sin observaciones específicas registradas."}
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 flex justify-between items-center">
              {isAdmin ? (
                <button
                  type="button"
                  onClick={() => {
                    const target = viewParte;
                    setViewParte(null);
                    handleStartEdit(target);
                  }}
                  className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold cursor-pointer flex items-center gap-1.5 shadow-xs transition-colors"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Modificar este Parte</span>
                </button>
              ) : onSolicitarCorreccion ? (
                <button
                  type="button"
                  onClick={() => { setViewParte(null); onSolicitarCorreccion(); }}
                  className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold cursor-pointer"
                >
                  Pedir una corrección
                </button>
              ) : <div />}
              <button
                onClick={() => setViewParte(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Modificación de Parte (Exclusivo Administrador) */}
      {editingParte && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-5 sm:p-6 shadow-2xl border border-amber-200 max-h-[92vh] overflow-y-auto my-auto animate-fade-in">
            {/* Header */}
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-200">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                  <Pencil className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base sm:text-lg font-bold text-slate-900">Modificar Parte de Trabajo</h3>
                    <span className="text-xs font-mono font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                      {editingParte.numeroParte}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500">
                    Edita y corrige los datos de la jornada antes de su facturación o reporte
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingParte(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Error notice */}
            {editError && (
              <div className="mt-3 p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-800 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                <span>{editError}</span>
              </div>
            )}

            <form onSubmit={handleSaveEdit} className="py-4 space-y-4 text-xs sm:text-sm">
              {/* Row 1: Fecha & Operario */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                    Fecha de la Labor *
                  </label>
                  <input
                    type="date"
                    required
                    value={editFecha}
                    onChange={(e) => setEditFecha(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-slate-50 text-slate-900 font-medium text-xs sm:text-sm focus:bg-white focus:border-amber-600 focus:ring-2 focus:ring-amber-500/20"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                    Operario Responsable *
                  </label>
                  <select
                    value={editOperarioId}
                    onChange={(e) => setEditOperarioId(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-slate-50 text-slate-900 font-medium text-xs sm:text-sm focus:bg-white focus:border-amber-600 focus:ring-2 focus:ring-amber-500/20"
                  >
                    {users.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} {u.role === "admin" ? "(Administrador)" : u.role === "operario_maquinaria" ? "(Operario maquinaria)" : "(Operario)"}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Row 2: Cliente & Finca */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                    Cliente / Titular
                  </label>
                  <select
                    value={editClienteId}
                    onChange={(e) => {
                      const nextCid = e.target.value;
                      setEditClienteId(nextCid);
                      // Only suggest a finca if none has been picked/typed yet
                      if (nextCid && fincas.length > 0 && !editFincaId && !editFincaNombre.trim()) {
                        const targetClient = clientes.find((c) => c.id === nextCid);
                        const clientFincas = fincas.filter(
                          (f) =>
                            f.clienteId === nextCid ||
                            (Array.isArray(f.clientesIds) && f.clientesIds.includes(nextCid)) ||
                            (Array.isArray(targetClient?.fincasIds) && targetClient.fincasIds.includes(f.id))
                        );
                        if (clientFincas.length === 1) {
                          setEditFincaId(clientFincas[0].id);
                          setEditFincaNombre(clientFincas[0].nombre);
                        }
                      }
                    }}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-slate-50 text-slate-900 font-medium text-xs sm:text-sm focus:bg-white focus:border-amber-600 focus:ring-2 focus:ring-amber-500/20"
                  >
                    <option value="">-- Sin cliente asignado --</option>
                    {clientes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nombre}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                    Finca / Parcela
                  </label>
                  {fincas.length > 0 ? (
                    <div className="space-y-1.5">
                      <select
                        value={editFincaId}
                        onChange={(e) => {
                          const fid = e.target.value;
                          setEditFincaId(fid);
                          const fObj = fincas.find((f) => f.id === fid);
                          if (fObj) {
                            setEditFincaNombre(fObj.nombre);
                            if (fObj.clienteId && !editClienteId) {
                              setEditClienteId(fObj.clienteId);
                            }
                            if (fObj.cultivoPrincipalNombre && !editCultivoNombre) {
                              setEditCultivoNombre(fObj.cultivoPrincipalNombre);
                            }
                          }
                        }}
                        className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-slate-50 text-slate-900 font-medium text-xs sm:text-sm focus:bg-white focus:border-amber-600 focus:ring-2 focus:ring-amber-500/20"
                      >
                        <option value="">-- Seleccionar finca o escribir abajo --</option>
                        {(() => {
                          const targetClient = clientes.find((c) => c.id === editClienteId);
                          const clientFincaIds = targetClient?.fincasIds || [];
                          const isLinkedToClient = (f: Finca) =>
                            Boolean(editClienteId) &&
                            (f.clienteId === editClienteId ||
                              (Array.isArray(f.clientesIds) && f.clientesIds.includes(editClienteId)) ||
                              clientFincaIds.includes(f.id));
                          const linked = editClienteId ? fincas.filter(isLinkedToClient) : [];
                          const others = editClienteId ? fincas.filter((f) => !isLinkedToClient(f)) : fincas;
                          if (!editClienteId) {
                            return fincas.map((f) => (
                              <option key={f.id} value={f.id}>
                                {f.nombre} {f.clienteNombre && f.clienteNombre !== "Sin cliente" ? `(${f.clienteNombre})` : ""}
                              </option>
                            ));
                          }
                          return (
                            <>
                              {linked.length > 0 && (
                                <optgroup label="Fincas ya asignadas a este cliente">
                                  {linked.map((f) => (
                                    <option key={f.id} value={f.id}>
                                      {f.nombre} {f.clienteNombre && f.clienteNombre !== "Sin cliente" ? `(${f.clienteNombre})` : ""}
                                    </option>
                                  ))}
                                </optgroup>
                              )}
                              {others.length > 0 && (
                                <optgroup label="Otras fincas del catálogo (se vincularán al guardar)">
                                  {others.map((f) => (
                                    <option key={f.id} value={f.id}>
                                      {f.nombre} {f.clienteNombre && f.clienteNombre !== "Sin cliente" ? `(${f.clienteNombre})` : ""}
                                    </option>
                                  ))}
                                </optgroup>
                              )}
                            </>
                          );
                        })()}
                      </select>
                      <input
                        type="text"
                        placeholder="O nombre manual de la finca (se creará y vinculará al cliente)"
                        value={editFincaNombre}
                        onChange={(e) => {
                          setEditFincaNombre(e.target.value);
                          setEditFincaId("");
                        }}
                        className="w-full h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-700 placeholder:text-slate-400"
                      />
                    </div>
                  ) : (
                    <input
                      type="text"
                      placeholder="Nombre de la finca o parcela"
                      value={editFincaNombre}
                      onChange={(e) => {
                        setEditFincaNombre(e.target.value);
                        setEditFincaId("");
                      }}
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-slate-50 text-slate-900 font-medium text-xs sm:text-sm"
                    />
                  )}
                </div>
              </div>

              {/* Row 3: Cultivo & Labor */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                    Cultivo
                  </label>
                  {cultivos.length > 0 ? (
                    <div className="space-y-1.5">
                      <select
                        value={editCultivoId}
                        onChange={(e) => {
                          const cid = e.target.value;
                          setEditCultivoId(cid);
                          const cObj = cultivos.find((c) => c.id === cid);
                          if (cObj) setEditCultivoNombre(cObj.nombre);
                        }}
                        className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-slate-50 text-slate-900 font-medium text-xs sm:text-sm focus:bg-white focus:border-amber-600 focus:ring-2 focus:ring-amber-500/20"
                      >
                        <option value="">-- Seleccionar cultivo o escribir abajo --</option>
                        {cultivos.map((cu) => (
                          <option key={cu.id} value={cu.id}>
                            {cu.nombre} {cu.variedad ? `(${cu.variedad})` : ""}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        placeholder="O variedad/cultivo manual (ej. Olivar Tradicional)"
                        value={editCultivoNombre}
                        onChange={(e) => setEditCultivoNombre(e.target.value)}
                        className="w-full h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-700 placeholder:text-slate-400"
                      />
                    </div>
                  ) : (
                    <input
                      type="text"
                      placeholder="Ej. Olivo (Picual)"
                      value={editCultivoNombre}
                      onChange={(e) => setEditCultivoNombre(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-slate-50 text-slate-900 font-medium text-xs sm:text-sm"
                    />
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                    Labor Agrícola Realizada *
                  </label>
                  {labores.length > 0 ? (
                    <div className="space-y-1.5">
                      <select
                        value={editLaborId}
                        onChange={(e) => {
                          const lid = e.target.value;
                          setEditLaborId(lid);
                          const lObj = labores.find((l) => l.id === lid);
                          if (lObj) setEditLaborNombre(lObj.nombre);
                        }}
                        className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-slate-50 text-slate-900 font-medium text-xs sm:text-sm focus:bg-white focus:border-amber-600 focus:ring-2 focus:ring-amber-500/20"
                      >
                        <option value="">-- Seleccionar labor o escribir abajo --</option>
                        {labores.map((la) => (
                          <option key={la.id} value={la.id}>
                            {la.nombre} ({la.categoria})
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        placeholder="Nombre exacto de la labor realizada"
                        value={editLaborNombre}
                        onChange={(e) => {
                          setEditLaborNombre(e.target.value);
                          setEditLaborId("");
                        }}
                        className="w-full h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-700 placeholder:text-slate-400"
                      />
                    </div>
                  ) : (
                    <input
                      type="text"
                      placeholder="Ej. Tratamiento fitosanitario, Poda, Desbroce..."
                      value={editLaborNombre}
                      onChange={(e) => {
                        setEditLaborNombre(e.target.value);
                        setEditLaborId("");
                      }}
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-slate-50 text-slate-900 font-medium text-xs sm:text-sm"
                    />
                  )}
                </div>
              </div>

              {/* Row 4: Horas, Ha, Jornadas Personal & Gasoil */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                    Horas Trabajadas
                  </label>
                  <input
                    type="number"
                    step="0.25"
                    min="0"
                    placeholder="Ej: 8"
                    value={editHoras}
                    onChange={(e) => setEditHoras(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-slate-900 font-bold text-xs sm:text-sm focus:border-amber-600 focus:ring-2 focus:ring-amber-500/20"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                    Hectáreas Cubiertas
                  </label>
                  <input
                    type="number"
                    step="0.05"
                    min="0"
                    placeholder="Ej: 4.5"
                    value={editHa}
                    onChange={(e) => setEditHa(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-slate-900 font-bold text-xs sm:text-sm focus:border-amber-600 focus:ring-2 focus:ring-amber-500/20"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1 flex items-center gap-1">
                    <Users className="w-3.5 h-3.5 text-purple-600" />
                    Jornadas Personal
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    placeholder="Ej: 1, 2..."
                    value={editJornadas}
                    onChange={(e) => setEditJornadas(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-slate-900 font-bold text-xs sm:text-sm focus:border-amber-600 focus:ring-2 focus:ring-amber-500/20"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1 flex items-center gap-1">
                    <Fuel className="w-3.5 h-3.5 text-amber-600" />
                    Gasoil (Litros)
                  </label>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    placeholder="Opcional"
                    value={editGasoil}
                    onChange={(e) => setEditGasoil(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-slate-900 font-bold text-xs sm:text-sm focus:border-amber-600 focus:ring-2 focus:ring-amber-500/20"
                  />
                </div>
              </div>

              {/* Row 5: Maquinaria */}
              {maquinaria.length > 0 && (
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                    Maquinaria Tractorada Asignada
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {maquinaria.map((m) => {
                      const isSelected = editMaquinariaIds.includes(m.id);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => toggleEditMaquinaria(m.id)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition-all cursor-pointer ${
                            isSelected
                              ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                              : "bg-white hover:bg-slate-50 text-slate-700 border-slate-300"
                          }`}
                        >
                          <Tractor className="w-3.5 h-3.5" />
                          <span>{m.nombre}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Row 6: Aperos */}
              {aperos.length > 0 && (
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                    Aperos de Trabajo Asignados
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {aperos.map((a) => {
                      const isSelected = editAperosIds.includes(a.id);
                      return (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => toggleEditApero(a.id)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition-all cursor-pointer ${
                            isSelected
                              ? "bg-sky-600 text-white border-sky-600 shadow-xs"
                              : "bg-white hover:bg-slate-50 text-slate-700 border-slate-300"
                          }`}
                        >
                          <Layers className="w-3.5 h-3.5" />
                          <span>{a.nombre}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Row 7: Observaciones */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                  Observaciones / Notas del Parte
                </label>
                <textarea
                  rows={2}
                  value={editDescripcion}
                  onChange={(e) => setEditDescripcion(e.target.value)}
                  placeholder="Detalles de la labor, dosis, condiciones o aclaración del administrador..."
                  className="w-full p-3 rounded-xl border border-slate-300 bg-slate-50 text-slate-900 text-xs sm:text-sm focus:bg-white focus:border-amber-600 focus:ring-2 focus:ring-amber-500/20"
                />
              </div>

              {/* Row 8: Facturado Check */}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-emerald-700" />
                  <div>
                    <span className="text-xs font-bold text-slate-800 block">Facturación Externa</span>
                    <span className="text-[11px] text-slate-500">¿Se ha facturado ya este parte en el software externo?</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setEditFacturado(!editFacturado)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer flex items-center gap-1.5 ${
                    editFacturado
                      ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                      : "bg-white text-slate-700 border-slate-300 hover:bg-slate-100"
                  }`}
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{editFacturado ? "Facturado" : "Pendiente de Facturar"}</span>
                </button>
              </div>

              {/* Form Buttons */}
              <div className="pt-4 border-t border-slate-200 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setEditingParte(null)}
                  disabled={isSavingEdit}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingEdit}
                  className="px-5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold cursor-pointer shadow-md shadow-amber-600/20 flex items-center gap-2 transition-all disabled:opacity-50"
                >
                  {isSavingEdit ? (
                    <>
                      <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span>Guardando...</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-3.5 h-3.5" />
                      <span>Guardar Cambios en el Parte</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Safety Deletion Confirmation Modal (Anti-accidental deletion) */}
      {parteToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-red-200">
            <div className="flex items-center gap-3 text-red-600 mb-3">
              <div className="h-10 w-10 rounded-full bg-red-100 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">¿Eliminar parte de trabajo?</h3>
                <span className="text-xs text-red-600 font-mono font-semibold">{parteToDelete.numeroParte}</span>
              </div>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed mb-4">
              Esta acción eliminará el registro de <b>{parteToDelete.laborNombre}</b> realizado por <b>{parteToDelete.operarioNombre}</b> el <b>{parteToDelete.fecha}</b>. Se recalcularán las estadísticas y los informes oficiales del cliente.
            </p>

            <div className="flex justify-end gap-2.5">
              <button
                onClick={() => setParteToDelete(null)}
                disabled={isDeleting}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={handleDeleteConfirm}
                disabled={isDeleting}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50"
              >
                {isDeleting ? "Eliminando..." : "Sí, eliminar con seguridad"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
