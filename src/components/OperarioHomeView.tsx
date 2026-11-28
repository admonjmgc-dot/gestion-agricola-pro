import React, { useState, useEffect } from "react";
import { Clock, ClipboardPlus, ClipboardList, BarChart3, ArrowRight, MapPin } from "lucide-react";
import type { User, Fichaje, ParteTrabajo } from "../types";

interface OperarioHomeViewProps {
  currentUser: User;
  fichajes: Fichaje[];
  partes: ParteTrabajo[];
  onGoToFichaje: () => void;
  onGoToNuevoParte: () => void;
  onGoToMisPartes: () => void;
  onGoToMiResumen: () => void;
}

export const OperarioHomeView: React.FC<OperarioHomeViewProps> = ({
  currentUser,
  fichajes,
  partes,
  onGoToFichaje,
  onGoToNuevoParte,
  onGoToMisPartes,
  onGoToMiResumen
}) => {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 15000);
    return () => window.clearInterval(timer);
  }, []);

  const myFichajes = fichajes.filter((f) => f.operarioId === currentUser.id);
  const openShift = myFichajes.find((f) => f.estado === "abierto");
  const myPartes = partes.filter((p) => p.operarioId === currentUser.id);
  const todayStr = now.toISOString().split("T")[0];
  const partesHoy = myPartes.filter((p) => p.fecha === todayStr).length;

  const formattedDate = now.toLocaleDateString("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric"
  });
  const formattedTime = now.toLocaleTimeString("es-ES", {
    hour: "2-digit",
    minute: "2-digit"
  });

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-10">
      {/* Greeting & Live Shift Summary */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-slate-500 capitalize">
              {formattedDate}
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight mt-1">
              Hola, {currentUser.name}
            </h1>
            <p className="text-sm text-slate-600 mt-2">
              {openShift ? (
                <span className="text-emerald-700 font-semibold">
                  Jornada en curso · Entrada fichada a las {openShift.horaEntrada || "--:--"} ({openShift.fecha})
                </span>
              ) : (
                <span>
                  Elige qué deseas hacer ahora: fichar tu jornada o registrar un parte de trabajo.
                </span>
              )}
            </p>
          </div>

          <div className="sm:text-right shrink-0">
            <span className="text-xs text-slate-500 block">Hora actual</span>
            <span className="text-3xl font-bold font-mono tabular-nums text-slate-900">
              {formattedTime}
            </span>
          </div>
        </div>
      </div>

      {/* Two Primary Action Buttons (Touch-Friendly & Desktop Responsive) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <button
          type="button"
          onClick={onGoToFichaje}
          className="group text-left bg-white hover:bg-slate-50 border border-slate-200 hover:border-emerald-600 rounded-2xl p-6 sm:p-8 shadow-xs transition-all cursor-pointer flex flex-col justify-between min-h-[188px] active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-emerald-600"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="h-14 w-14 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shadow-sm shrink-0">
              <Clock className="w-7 h-7" />
            </div>
            <span className="text-xs font-semibold text-emerald-700 flex items-center gap-1 whitespace-nowrap">
              <MapPin className="w-3.5 h-3.5" />
              Con GPS
            </span>
          </div>

          <div className="mt-6">
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 group-hover:text-emerald-800 transition-colors">
              Fichar Jornada
            </h2>
            <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
              {openShift
                ? `Tienes entrada abierta desde las ${openShift.horaEntrada}. Pulsa aquí para fichar tu salida.`
                : "Registrar entrada o salida con confirmación y ubicación GPS."}
            </p>
          </div>

          <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between text-sm font-bold text-emerald-700">
            <span>Ir al Fichaje</span>
            <ArrowRight className="w-5 h-5 group-hover:translate-x-1 transition-transform" />
          </div>
        </button>

        <button
          type="button"
          onClick={onGoToNuevoParte}
          className="group text-left bg-slate-900 hover:bg-slate-800 border border-slate-900 rounded-2xl p-6 sm:p-8 text-white shadow-xs transition-all cursor-pointer flex flex-col justify-between min-h-[188px] active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-emerald-500"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="h-14 w-14 rounded-2xl bg-emerald-500 text-slate-950 flex items-center justify-center shadow-sm shrink-0">
              <ClipboardPlus className="w-7 h-7" />
            </div>
            <span className="text-xs font-medium text-slate-300 tabular-nums whitespace-nowrap">
              Hoy: {partesHoy} {partesHoy === 1 ? "parte" : "partes"}
            </span>
          </div>

          <div className="mt-6">
            <h2 className="text-xl sm:text-2xl font-bold text-white">
              Crear Parte de Trabajo
            </h2>
            <p className="text-sm text-slate-300 mt-1.5 leading-relaxed">
              Rellenar finca, cliente, labor realizada, horas, maquinaria o incidencias.
            </p>
          </div>

          <div className="mt-5 pt-4 border-t border-slate-800 flex items-center justify-between text-sm font-bold text-emerald-400">
            <span>Crear Parte Diario</span>
            <ArrowRight className="w-5 h-5 group-hover:translate-x-1 transition-transform" />
          </div>
        </button>
      </div>

      {/* Quick Secondary Navigation */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <button
          type="button"
          onClick={onGoToMisPartes}
          className="bg-white hover:bg-slate-50 border border-slate-200 rounded-xl p-4 flex items-center justify-between transition-colors cursor-pointer min-h-[56px]"
        >
          <div className="flex items-center gap-3">
            <ClipboardList className="w-5 h-5 text-slate-600 shrink-0" />
            <div className="text-left">
              <span className="text-sm font-semibold text-slate-900 block">Mis Partes Enviados</span>
              <span className="text-xs text-slate-500 tabular-nums">{myPartes.length} partes registrados</span>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-400" />
        </button>

        <button
          type="button"
          onClick={onGoToMiResumen}
          className="bg-white hover:bg-slate-50 border border-slate-200 rounded-xl p-4 flex items-center justify-between transition-colors cursor-pointer min-h-[56px]"
        >
          <div className="flex items-center gap-3">
            <BarChart3 className="w-5 h-5 text-slate-600 shrink-0" />
            <div className="text-left">
              <span className="text-sm font-semibold text-slate-900 block">Mi Resumen Semanal</span>
              <span className="text-xs text-slate-500 tabular-nums">{myFichajes.length} fichajes en historial</span>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-400" />
        </button>
      </div>
    </div>
  );
};
