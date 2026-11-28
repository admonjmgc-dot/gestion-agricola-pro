import React, { useState, useEffect, useMemo } from "react";
import {
  ArrowLeft,
  Clock,
  LogIn,
  LogOut,
  MapPin,
  CheckCircle2,
  AlertCircle,
  X
} from "lucide-react";
import type { User, Fichaje } from "../types";

interface FichajeViewProps {
  currentUser: User;
  fichajes: Fichaje[];
  onFichar: (
    accion: "entrada" | "salida",
    payload: { lat: number | null; lng: number | null; precisionM: number | null; estado: string; observaciones?: string }
  ) => Promise<Fichaje>;
  onBackHome?: () => void;
}

interface GpsSnapshot {
  lat: number | null;
  lng: number | null;
  accuracy: number | null;
  status: "ok" | "denegado" | "no_disponible";
}

function captureCurrentGps(): Promise<GpsSnapshot> {
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      resolve({ lat: null, lng: null, accuracy: null, status: "no_disponible" });
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          accuracy: Math.round(pos.coords.accuracy || 0),
          status: "ok"
        });
      },
      (err) => {
        resolve({
          lat: null,
          lng: null,
          accuracy: null,
          status: err.code === 1 ? "denegado" : "no_disponible"
        });
      },
      {
        enableHighAccuracy: true,
        timeout: 8000,
        maximumAge: 15000
      }
    );
  });
}

function formatDurationMinutes(totalMins: number): string {
  const safe = Math.max(0, Math.round(totalMins));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${h}h ${String(m).padStart(2, "0")}m`;
}

function toLocalDateStr(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function toLocalTimeStr(d: Date): string {
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

export const FichajeView: React.FC<FichajeViewProps> = ({
  currentUser,
  fichajes,
  onFichar,
  onBackHome
}) => {
  const [now, setNow] = useState<Date>(() => new Date());
  const [confirmAction, setConfirmAction] = useState<"entrada" | "salida" | null>(null);
  const [observacion, setObservacion] = useState<string>("");
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const myFichajes = useMemo(() => {
    return [...fichajes]
      .filter((f) => f.operarioId === currentUser.id)
      .sort((a, b) => {
        const cmpDate = (b.fecha || "").localeCompare(a.fecha || "");
        if (cmpDate !== 0) return cmpDate;
        return (b.createdAt || "").localeCompare(a.createdAt || "");
      });
  }, [fichajes, currentUser.id]);

  const openShift = useMemo(
    () => myFichajes.find((f) => f.estado === "abierto") || null,
    [myFichajes]
  );

  const elapsedMinutes = useMemo(() => {
    if (!openShift?.entradaTimestamp) return 0;
    const startMs = new Date(openShift.entradaTimestamp).getTime();
    if (Number.isNaN(startMs)) return 0;
    return Math.max(0, Math.round((now.getTime() - startMs) / 60000));
  }, [openShift, now]);

  const handleOpenConfirm = (type: "entrada" | "salida") => {
    setFeedback(null);
    setObservacion("");
    setConfirmAction(type);
  };

  const handleConfirmFichaje = async () => {
    if (!confirmAction) return;
    setSubmitting(true);
    setFeedback(null);

    try {
      const gps = await captureCurrentGps();
      // La fecha y la hora las pone el servidor (Europe/Madrid): cambiar la hora del móvil no sirve de nada
      const saved = await onFichar(confirmAction, {
        lat: gps.lat,
        lng: gps.lng,
        precisionM: gps.accuracy,
        estado: gps.status,
        observaciones: observacion.trim()
      });
      setConfirmAction(null);
      const hora = confirmAction === "entrada" ? saved.horaEntrada : saved.horaSalida;
      const gpsTxt = gps.status === "ok" ? " con ubicación GPS guardada" : " (GPS no disponible o sin permiso en este dispositivo)";
      setFeedback({
        type: "success",
        message:
          confirmAction === "entrada"
            ? `Entrada registrada a las ${hora}${gpsTxt}.`
            : `Salida registrada a las ${hora} (${formatDurationMinutes(saved.minutosTrabajados || 0)})${gpsTxt}.`
      });
    } catch (err: any) {
      setConfirmAction(null);
      setFeedback({
        type: "error",
        message: err?.message || "No se pudo registrar el fichaje. Inténtelo de nuevo."
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-12">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {onBackHome ? (
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs sm:text-sm font-semibold shadow-xs cursor-pointer transition-colors min-h-[44px]"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Volver al Inicio</span>
          </button>
        ) : (
          <div />
        )}

        <div className="text-xs text-slate-500 font-medium">
          {currentUser.name} {currentUser.dni ? `· DNI ${currentUser.dni}` : ""}
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`p-4 rounded-xl border flex items-center gap-3 text-xs sm:text-sm font-semibold ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-800"
          }`}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-5 h-5 text-red-600 shrink-0" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Clock & Current Shift Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 shadow-xs space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-slate-100">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2.5">
              <Clock className="w-6 h-6 text-emerald-600 shrink-0" />
              <span>Control de Fichaje y Ubicación GPS</span>
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-1 capitalize">
              {now.toLocaleDateString("es-ES", {
                weekday: "long",
                day: "numeric",
                month: "long",
                year: "numeric"
              })}
            </p>
          </div>

          <div className="sm:text-right">
            <span className="text-3xl sm:text-4xl font-bold font-mono tabular-nums text-slate-900 tracking-tight">
              {now.toLocaleTimeString("es-ES", {
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit"
              })}
            </span>
          </div>
        </div>

        {/* Active Shift Status */}
        <div
          className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 ${
            openShift
              ? "bg-emerald-50/70 border-emerald-200 text-emerald-950"
              : "bg-slate-50 border-slate-200 text-slate-700"
          }`}
        >
          <div className="text-sm">
            {openShift ? (
              <>
                <span className="font-bold block">Jornada activa ahora</span>
                <span className="text-xs text-emerald-800">
                  Entrada registrada el {openShift.fecha} a las{" "}
                  <strong className="font-mono">{openShift.horaEntrada}</strong>
                </span>
              </>
            ) : (
              <>
                <span className="font-bold block">Sin jornada abierta</span>
                <span className="text-xs text-slate-500">
                  Pulsa &quot;Fichar Entrada&quot; cuando comiences tu trabajo.
                </span>
              </>
            )}
          </div>

          {openShift && (
            <div className="text-left sm:text-right">
              <span className="text-[11px] text-emerald-700 block">Tiempo transcurrido</span>
              <span className="text-lg font-bold font-mono tabular-nums text-emerald-900">
                {formatDurationMinutes(elapsedMinutes)}
              </span>
            </div>
          )}
        </div>

        {/* Two Main Clock Buttons: Entrada & Salida */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <button
            type="button"
            disabled={submitting}
            onClick={() => handleOpenConfirm("entrada")}
            className="min-h-[84px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-base sm:text-lg shadow-sm flex items-center justify-center gap-3 transition-all cursor-pointer active:scale-[0.99] disabled:opacity-50"
          >
            <LogIn className="w-6 h-6 shrink-0" />
            <span>Fichar Entrada</span>
          </button>

          <button
            type="button"
            disabled={submitting}
            onClick={() => handleOpenConfirm("salida")}
            className="min-h-[84px] rounded-2xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-base sm:text-lg shadow-sm flex items-center justify-center gap-3 transition-all cursor-pointer active:scale-[0.99] disabled:opacity-50"
          >
            <LogOut className="w-6 h-6 shrink-0" />
            <span>Fichar Salida</span>
          </button>
        </div>

        <p className="text-xs text-slate-500 flex items-center gap-1.5">
          <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <span>
            Al confirmar tu entrada o salida se solicitará tu ubicación GPS para adjuntarla al registro horario.
          </span>
        </p>
      </div>

      {/* Recent Worker History */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between">
          <h2 className="text-sm sm:text-base font-bold text-slate-900">
            Mis Últimos Fichajes ({myFichajes.length})
          </h2>
        </div>

        {myFichajes.length === 0 ? (
          <div className="p-8 text-center text-xs sm:text-sm text-slate-500">
            Todavía no tienes fichajes registrados.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {myFichajes.slice(0, 15).map((f) => (
              <div
                key={f.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs sm:text-sm"
              >
                <div className="space-y-0.5">
                  <div className="font-semibold text-slate-900 flex items-center gap-2 flex-wrap">
                    <span className="font-mono tabular-nums">{f.fecha}</span>
                    <span className="text-slate-300">·</span>
                    <span className="font-mono tabular-nums text-emerald-700">
                      Entrada: {f.horaEntrada || "--:--"}
                    </span>
                    <span className="text-slate-300">·</span>
                    <span className="font-mono tabular-nums text-amber-700">
                      Salida: {f.horaSalida || "En curso"}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 flex items-center gap-2 flex-wrap">
                    <span>
                      {f.entradaLat != null && f.entradaLng != null
                        ? `GPS entrada: ${f.entradaLat.toFixed(4)}, ${f.entradaLng.toFixed(4)}`
                        : f.entradaGpsEstado === "denegado"
                        ? "GPS entrada denegado"
                        : f.horaEntrada
                        ? "Sin GPS entrada"
                        : "Sin hora de entrada"}
                    </span>
                    {f.editadoPorAdmin && (
                      <>
                        <span>·</span>
                        <span className="text-sky-700 font-medium">Revisado/corregido por administración</span>
                      </>
                    )}
                    {f.observaciones && (
                      <>
                        <span>·</span>
                        <span className="italic text-slate-600">{f.observaciones}</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="text-left sm:text-right font-mono tabular-nums font-bold text-slate-900 shrink-0">
                  {f.estado === "abierto" ? (
                    <span className="text-emerald-700 text-xs">En curso</span>
                  ) : f.estado === "pendiente_revision" ? (
                    <span className="text-amber-700 text-xs">Pendiente revisión</span>
                  ) : (
                    <span>{formatDurationMinutes(f.minutosTrabajados)} ({f.horasCalculadas.toFixed(2)} h)</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Confirmation Modal */}
      {confirmAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className={`p-3 rounded-xl shrink-0 ${
                    confirmAction === "entrada"
                      ? "bg-emerald-100 text-emerald-700"
                      : "bg-amber-100 text-amber-700"
                  }`}
                >
                  {confirmAction === "entrada" ? (
                    <LogIn className="w-6 h-6" />
                  ) : (
                    <LogOut className="w-6 h-6" />
                  )}
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    {confirmAction === "entrada"
                      ? "¿Estás seguro de que quieres fichar entrada?"
                      : "¿Estás seguro de que quieres fichar salida?"}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                    Hora actual: {toLocalTimeStr(now)} · {toLocalDateStr(now)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmAction(null)}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {confirmAction === "entrada" && openShift && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900">
                Ya tienes una jornada abierta desde las <b>{openShift.horaEntrada}</b> ({openShift.fecha}). Si confirmas, se creará un nuevo fichaje de entrada.
              </div>
            )}

            {confirmAction === "salida" && openShift && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 space-y-0.5">
                <p>
                  Entrada abierta: <b>{openShift.fecha}</b> a las <b className="font-mono">{openShift.horaEntrada}</b>
                </p>
                <p>
                  Duración acumulada: <b className="font-mono">{formatDurationMinutes(elapsedMinutes)}</b>
                </p>
              </div>
            )}

            {confirmAction === "salida" && !openShift && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900">
                No tienes una entrada abierta previa. Si confirmas la salida, el registro quedará guardado para que el administrador revise la hora de entrada.
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Observación (opcional)
              </label>
              <input
                type="text"
                value={observacion}
                onChange={(e) => setObservacion(e.target.value)}
                placeholder="Ej. Inicio en finca Norte, descanso, etc."
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs sm:text-sm"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmAction(null)}
                className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs sm:text-sm font-bold cursor-pointer disabled:opacity-50 min-h-[44px]"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmFichaje}
                className={`px-5 py-2.5 rounded-xl text-white text-xs sm:text-sm font-bold shadow-xs cursor-pointer flex items-center gap-2 disabled:opacity-50 min-h-[44px] ${
                  confirmAction === "entrada"
                    ? "bg-emerald-600 hover:bg-emerald-700"
                    : "bg-amber-600 hover:bg-amber-700"
                }`}
              >
                {submitting ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Capturando GPS y guardando...</span>
                  </>
                ) : (
                  <span>
                    {confirmAction === "entrada" ? "Sí, fichar entrada" : "Sí, fichar salida"}
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
