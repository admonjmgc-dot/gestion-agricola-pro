import React, { useState } from "react";
import { 
  BarChart, Bar, AreaChart, Area, XAxis, YAxis, CartesianGrid, 
  Tooltip, ResponsiveContainer, Legend, PieChart, Pie, Cell 
} from "recharts";
import { 
  Clock, 
  Maximize2, 
  CheckCircle2, 
  Users, 
  TrendingUp, 
  Calendar, 
  Tractor,
  Award,
  ChevronRight,
  Filter
} from "lucide-react";
import type { DashboardStats, ParteTrabajo, User } from "../types";

interface DashboardViewProps {
  stats: DashboardStats | null;
  partes: ParteTrabajo[];
  users: User[];
  onNavigateToPartes: () => void;
  onNavigateToNuevoParte: () => void;
}

const COLORS = ["#059669", "#0284c7", "#d97706", "#7c3aed", "#e11d48", "#10b981"];

export const DashboardView: React.FC<DashboardViewProps> = ({
  stats: _serverStats,
  partes = [],
  users = [],
  onNavigateToPartes,
  onNavigateToNuevoParte
}) => {
  const [selectedWorkerId, setSelectedWorkerId] = useState<string>("todos");
  const [chartMetric, setChartMetric] = useState<"horas" | "hectareas">("horas");

  // Dynamic real-time calculations directly from the live 'partes' collection
  const currentYear = new Date().getFullYear();
  const currentMonth = new Date().getMonth();
  const todayStr = new Date().toISOString().split("T")[0];

  const partesMes = partes.filter(p => {
    if (!p.fecha) return false;
    const d = new Date(p.fecha);
    return !isNaN(d.getTime()) && d.getFullYear() === currentYear && d.getMonth() === currentMonth;
  });

  const totalHorasMes = Number(partesMes.reduce((acc, p) => acc + (p.horasTrabajadas || 0), 0).toFixed(1));
  const totalHaMes = Number(partesMes.reduce((acc, p) => acc + (p.hectareasTrabajadas || 0), 0).toFixed(1));
  const totalPartesMes = partesMes.length;
  const partesHoy = partes.filter(p => p.fecha === todayStr).length;
  const operariosActivos = users.filter(u => u.role !== "admin" && u.active).length;

  // Real-time worker performance computed from actual live partes
  const activeWorkers = users.filter(u => u.role !== "admin");
  const workerMap: Record<string, { operarioId: string; nombre: string; totalHoras: number; totalHa: number; partesCount: number }> = {};

  activeWorkers.forEach(w => {
    workerMap[w.id] = {
      operarioId: w.id,
      nombre: w.name,
      totalHoras: 0,
      totalHa: 0,
      partesCount: 0
    };
  });

  partes.forEach(p => {
    if (!workerMap[p.operarioId]) {
      workerMap[p.operarioId] = {
        operarioId: p.operarioId,
        nombre: p.operarioNombre || "Operario",
        totalHoras: 0,
        totalHa: 0,
        partesCount: 0
      };
    }
    workerMap[p.operarioId].totalHoras += (p.horasTrabajadas || 0);
    workerMap[p.operarioId].totalHa += (p.hectareasTrabajadas || 0);
    workerMap[p.operarioId].partesCount += 1;
  });

  const rendimientoPorOperario = Object.values(workerMap).sort((a, b) => b.totalHoras - a.totalHoras);

  const workerChartData = rendimientoPorOperario.map((w) => ({
    nombre: w.nombre.split(" ")[0] + (w.nombre.split(" ")[1] ? " " + w.nombre.split(" ")[1][0] + "." : ""),
    operarioId: w.operarioId,
    Horas: Number(w.totalHoras.toFixed(1)),
    Hectáreas: Number(w.totalHa.toFixed(1)),
    Partes: w.partesCount
  }));

  // Worker-specific weekly evolution or overall from live partes
  const days = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
  const weeklyData: { dia: string; fecha: string; horas: number; hectareas: number }[] = [];

  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const dateKey = d.toISOString().split("T")[0];
    const dayName = days[d.getDay()];

    const relevantPartes = partes.filter(p => {
      if (p.fecha !== dateKey) return false;
      if (selectedWorkerId !== "todos" && p.operarioId !== selectedWorkerId) return false;
      return true;
    });

    const h = relevantPartes.reduce((acc, p) => acc + (p.horasTrabajadas || 0), 0);
    const ha = relevantPartes.reduce((acc, p) => acc + (p.hectareasTrabajadas || 0), 0);

    weeklyData.push({
      dia: `${dayName} ${d.getDate()}`,
      fecha: dateKey,
      horas: Number(h.toFixed(1)),
      hectareas: Number(ha.toFixed(1))
    });
  }

  // Distribution by task category from live partes
  const laborCountMap: Record<string, number> = {};
  partes.forEach(p => {
    const labor = (p.laborNombre || "Sin labor").split("(")[0].trim();
    laborCountMap[labor] = (laborCountMap[labor] || 0) + (p.hectareasTrabajadas || p.horasTrabajadas || 1);
  });

  const distribucionLabores = Object.entries(laborCountMap)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([name, value]) => ({ name, value: Number(value.toFixed(1)) }));

  const selectedWorkerName = selectedWorkerId === "todos" 
    ? "Todo el equipo" 
    : users.find(u => u.id === selectedWorkerId)?.name || "Operario seleccionado";

  return (
    <div className="space-y-6 pb-12">
      {/* Top Welcome & KPI Cards */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Panel de Control y Supervisión
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Monitoreo en tiempo real de actividades agrícolas, horas y rendimientos en campo.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={onNavigateToNuevoParte}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs sm:text-sm font-semibold shadow-xs flex items-center gap-2 cursor-pointer transition-colors"
          >
            <Tractor className="w-4 h-4" />
            + Registrar Parte
          </button>
          <button
            onClick={onNavigateToPartes}
            className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 cursor-pointer transition-colors"
          >
            Ver Histórico
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Real-time Metric Cards (Calculated directly from live work parts) */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-600">Horas Mes</span>
            <div className="h-8 w-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-bold text-slate-900">{totalHorasMes} <span className="text-sm font-normal text-slate-500">h</span></p>
          <span className="text-[11px] text-emerald-600 font-medium">Acumulado mensual</span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-600">Superficie</span>
            <div className="h-8 w-8 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center">
              <Maximize2 className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-bold text-slate-900">{totalHaMes} <span className="text-sm font-normal text-slate-500">Ha</span></p>
          <span className="text-[11px] text-sky-600 font-medium">Hectáreas labradas</span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-600">Partes Hoy</span>
            <div className="h-8 w-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
              <Calendar className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-bold text-slate-900">{partesHoy}</p>
          <span className="text-[11px] text-amber-600 font-medium">Jornadas registradas</span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-600">Operarios</span>
            <div className="h-8 w-8 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-bold text-slate-900">{operariosActivos}</p>
          <span className="text-[11px] text-purple-600 font-medium">Activos en campo</span>
        </div>

        <div className="col-span-2 sm:col-span-1 bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-600">Total Partes</span>
            <div className="h-8 w-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-bold text-slate-900">{totalPartesMes}</p>
          <span className="text-[11px] text-slate-500 font-medium">Partes en el mes</span>
        </div>
      </div>

      {/* Main Charts Section: Worker Performance & Weekly Evolution */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Performance per worker (Weekly / Monthly) */}
        <div className="lg:col-span-2 bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5">
            <div>
              <div className="flex items-center gap-2">
                <TrendingUp className="w-5 h-5 text-emerald-600" />
                <h2 className="text-base font-bold text-slate-900">
                  Rendimiento por Trabajador
                </h2>
              </div>
              <p className="text-xs text-slate-500">
                Comparativa de {chartMetric === "horas" ? "horas trabajadas" : "hectáreas cubiertas"} acumuladas
              </p>
            </div>

            <div className="flex items-center gap-2">
              <div className="bg-slate-100 p-1 rounded-xl flex">
                <button
                  type="button"
                  onClick={() => setChartMetric("horas")}
                  className={`px-3 py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                    chartMetric === "horas"
                      ? "bg-white text-emerald-700 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Por Horas
                </button>
                <button
                  type="button"
                  onClick={() => setChartMetric("hectareas")}
                  className={`px-3 py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                    chartMetric === "hectareas"
                      ? "bg-white text-emerald-700 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Por Hectáreas
                </button>
              </div>
            </div>
          </div>

          <div className="h-64 sm:h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={workerChartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="nombre" tick={{ fontSize: 11, fill: "#475569" }} axisLine={{ stroke: "#cbd5e1" }} />
                <YAxis tick={{ fontSize: 11, fill: "#475569" }} axisLine={{ stroke: "#cbd5e1" }} />
                <Tooltip
                  contentStyle={{ backgroundColor: "#0f172a", borderRadius: "10px", color: "#fff", border: "none" }}
                  itemStyle={{ color: "#34d399" }}
                />
                <Bar 
                  dataKey={chartMetric === "horas" ? "Horas" : "Hectáreas"} 
                  fill={chartMetric === "horas" ? "#059669" : "#0284c7"} 
                  radius={[6, 6, 0, 0]} 
                />
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Worker leaderboard summary */}
          <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-3">
            {rendimientoPorOperario.filter(w => w.partesCount > 0).slice(0, 3).length > 0 ? (
              rendimientoPorOperario.filter(w => w.partesCount > 0).slice(0, 3).map((w, idx) => (
                <div key={w.operarioId} className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                  <div className="h-7 w-7 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold text-xs shrink-0">
                    {idx + 1}º
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-slate-800 truncate">{w.nombre}</p>
                    <p className="text-[11px] text-slate-500">
                      {w.totalHoras.toFixed(1)}h • {w.totalHa.toFixed(1)} Ha • {w.partesCount} partes
                    </p>
                  </div>
                </div>
              ))
            ) : (
              <div className="col-span-full py-2 text-center text-xs text-slate-400">
                Sin actividad registrada por operarios aún.
              </div>
            )}
          </div>
        </div>

        {/* Task category distribution */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Award className="w-5 h-5 text-emerald-600" />
              <h2 className="text-base font-bold text-slate-900">
                Distribución de Labores
              </h2>
            </div>
            <p className="text-xs text-slate-500 mb-4">
              Actividades agrícolas más recurrentes del período
            </p>

            <div className="h-48 w-full flex items-center justify-center">
              {distribucionLabores.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={distribucionLabores}
                      cx="50%"
                      cy="50%"
                      innerRadius={50}
                      outerRadius={75}
                      paddingAngle={3}
                      dataKey="value"
                    >
                      {distribucionLabores.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip 
                      contentStyle={{ backgroundColor: "#0f172a", borderRadius: "8px", color: "#fff", border: "none" }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div className="text-center p-6 text-xs text-slate-400">
                  Sin labores para representar en el gráfico.
                </div>
              )}
            </div>
          </div>

          <div className="space-y-1.5 pt-2 border-t border-slate-100">
            {distribucionLabores.length > 0 ? (
              distribucionLabores.map((item, index) => (
                <div key={item.name} className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <div 
                      className="w-2.5 h-2.5 rounded-full shrink-0" 
                      style={{ backgroundColor: COLORS[index % COLORS.length] }} 
                    />
                    <span className="text-slate-600 truncate max-w-[150px]">{item.name}</span>
                  </div>
                  <span className="font-semibold text-slate-800">{item.value} ud.</span>
                </div>
              ))
            ) : (
              <div className="py-2 text-center text-xs text-slate-400">
                A medida que añadas partes aparecerán las labores aquí.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Weekly Trajectory Chart with Worker Filter */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5">
          <div>
            <div className="flex items-center gap-2">
              <Calendar className="w-5 h-5 text-emerald-600" />
              <h2 className="text-base font-bold text-slate-900">
                Evolución Semanal de Actividad ({selectedWorkerName})
              </h2>
            </div>
            <p className="text-xs text-slate-500">
              Registro diario de horas y hectáreas de los últimos 7 días
            </p>
          </div>

          {/* Filter by worker */}
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-slate-400" />
            <select
              value={selectedWorkerId}
              onChange={(e) => setSelectedWorkerId(e.target.value)}
              className="h-9 px-3 rounded-xl border border-slate-300 bg-slate-50 text-xs font-semibold text-slate-700 focus:bg-white focus:border-emerald-600"
            >
              <option value="todos">Todo el personal (Consolidado)</option>
              {users.filter(u => u.role !== "admin").map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="h-64 sm:h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={weeklyData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
              <defs>
                <linearGradient id="colorHoras" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#059669" stopOpacity={0.8}/>
                  <stop offset="95%" stopColor="#059669" stopOpacity={0}/>
                </linearGradient>
                <linearGradient id="colorHa" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#0284c7" stopOpacity={0.8}/>
                  <stop offset="95%" stopColor="#0284c7" stopOpacity={0}/>
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
              <XAxis dataKey="dia" tick={{ fontSize: 11, fill: "#475569" }} axisLine={{ stroke: "#cbd5e1" }} />
              <YAxis tick={{ fontSize: 11, fill: "#475569" }} axisLine={{ stroke: "#cbd5e1" }} />
              <Tooltip 
                contentStyle={{ backgroundColor: "#0f172a", borderRadius: "10px", color: "#fff", border: "none" }}
              />
              <Legend verticalAlign="top" height={36} wrapperStyle={{ fontSize: "12px" }} />
              <Area type="monotone" dataKey="horas" name="Horas" stroke="#059669" fillOpacity={1} fill="url(#colorHoras)" />
              <Area type="monotone" dataKey="hectareas" name="Hectáreas (Ha)" stroke="#0284c7" fillOpacity={1} fill="url(#colorHa)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Stream of Latest Work Parts */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Últimas Labores Registradas en Tiempo Real
            </h2>
            <p className="text-xs text-slate-500">
              Supervisión inmediata de los partes completados por los operarios
            </p>
          </div>
          <button
            onClick={onNavigateToPartes}
            className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 flex items-center gap-1 cursor-pointer"
          >
            Ver todos los partes ({partes.length})
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="divide-y divide-slate-100">
          {partes.slice(0, 5).map((p) => (
            <div key={p.id} className="py-3 sm:py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="flex items-start gap-3">
                <div className="h-9 w-9 rounded-xl bg-emerald-100/70 text-emerald-800 flex items-center justify-center shrink-0 mt-0.5">
                  <Tractor className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-800">{p.laborNombre || "Labor sin especificar"}</span>
                    <span className="text-[10px] px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-mono">
                      {p.numeroParte}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    <span className="font-semibold text-slate-700">{p.operarioNombre || "Operario"}</span>
                    {p.fincaNombre ? (
                      <> en <span className="font-medium text-slate-700">{p.fincaNombre}</span></>
                    ) : " (sin finca)"}
                    {p.clienteNombre ? ` (${p.clienteNombre})` : ""}
                  </p>
                  {Array.isArray(p.maquinariaNombres) && p.maquinariaNombres.length > 0 && (
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Maq: {p.maquinariaNombres.join(", ")}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-3 pl-12 sm:pl-0">
                <div className="text-right">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-emerald-700">{p.horasTrabajadas}h</span>
                    <span className="text-xs text-slate-300">•</span>
                    <span className="text-xs font-bold text-sky-700">{p.hectareasTrabajadas} Ha</span>
                  </div>
                  <span className="text-[11px] text-slate-400">{p.fecha}</span>
                </div>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                  Completado
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
