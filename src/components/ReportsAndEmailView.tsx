import React, { useState, useEffect } from "react";
import { 
  FileText, 
  FileSpreadsheet, 
  Mail, 
  Download, 
  Search, 
  Calendar, 
  Building2, 
  CheckCircle2, 
  Send, 
  Clock, 
  Maximize2,
  X,
  AlertCircle,
  History
} from "lucide-react";
import type { ParteTrabajo, Cliente, EmailDispatchLog, User } from "../types";
import { exportPartesToExcel, exportPartesToPDF } from "../lib/exportUtils";

interface ReportsAndEmailViewProps {
  partes: ParteTrabajo[];
  clientes: Cliente[];
  users: User[];
}

export const ReportsAndEmailView: React.FC<ReportsAndEmailViewProps> = ({
  partes,
  clientes,
  users
}) => {
  const [selectedClienteId, setSelectedClienteId] = useState<string>(clientes[0]?.id || "");
  const [fechaDesde, setFechaDesde] = useState<string>("");
  const [fechaHasta, setFechaHasta] = useState<string>("");

  // Email modal states
  const [isEmailModalOpen, setIsEmailModalOpen] = useState<boolean>(false);
  const [recipientEmail, setRecipientEmail] = useState<string>("");
  const [emailSubject, setEmailSubject] = useState<string>("");
  const [emailMessage, setEmailMessage] = useState<string>("");
  const [emailFormat, setEmailFormat] = useState<"PDF" | "Excel" | "Ambos">("PDF");
  const [sendingEmail, setSendingEmail] = useState<boolean>(false);
  const [emailFeedback, setEmailFeedback] = useState<string | null>(null);

  // Email history
  const [emailHistory, setEmailHistory] = useState<EmailDispatchLog[]>([]);

  const selectedCliente = clientes.find((c) => c.id === selectedClienteId);

  // Fetch email history
  const loadEmailHistory = async () => {
    try {
      const res = await fetch("/api/emails/history");
      if (res.ok) {
        const data = await res.json();
        setEmailHistory(data);
      }
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    loadEmailHistory();
  }, []);

  // Update email default inputs when client changes
  useEffect(() => {
    if (selectedCliente) {
      setRecipientEmail(selectedCliente.email || "admonjmgc@gmail.com");
      setEmailSubject(`Informe Detallado de Labores Agrícolas - ${selectedCliente.nombre}`);
      setEmailMessage(
        `Estimado/a ${selectedCliente.contacto || selectedCliente.nombre},\n\nLe adjuntamos el informe oficial de trabajos y jornadas agrícolas completadas en sus parcelas.\n\nAtentamente,\nDepartamento Técnico - Gestión Agrícola Pro`
      );
    }
  }, [selectedCliente]);

  // Filtered parts for selected client and date range
  const filteredPartes = partes.filter((p) => {
    if (selectedClienteId && p.clienteId !== selectedClienteId) return false;
    if (fechaDesde && p.fecha < fechaDesde) return false;
    if (fechaHasta && p.fecha > fechaHasta) return false;
    return true;
  });

  const totalHoras = filteredPartes.reduce((acc, p) => acc + (p.horasTrabajadas || 0), 0);
  const totalHa = filteredPartes.reduce((acc, p) => acc + (p.hectareasTrabajadas || 0), 0);
  const totalJornadas = filteredPartes.reduce((acc, p) => acc + (p.jornadasPersonal || 0), 0);

  const handleExportExcel = () => {
    exportPartesToExcel(filteredPartes, selectedCliente, `Informe_Labores_${selectedCliente?.nombre || "General"}`);
  };

  const handleExportPDF = () => {
    const filterInfo = fechaDesde || fechaHasta ? `Desde ${fechaDesde || "inicio"} hasta ${fechaHasta || "hoy"}` : undefined;
    exportPartesToPDF(filteredPartes, selectedCliente, filterInfo);
  };

  const handleSendEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recipientEmail || !emailSubject) return;

    setSendingEmail(true);
    setEmailFeedback(null);

    try {
      const res = await fetch("/api/emails/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          destinatario: recipientEmail,
          clienteNombre: selectedCliente ? selectedCliente.nombre : "General",
          asunto: emailSubject,
          formato: emailFormat,
          mensaje: emailMessage
        })
      });

      if (!res.ok) {
        throw new Error("Error al enviar el correo");
      }

      const data = await res.json();
      setEmailFeedback(`¡Informe enviado exitosamente a ${recipientEmail}!`);
      loadEmailHistory();

      setTimeout(() => {
        setIsEmailModalOpen(false);
        setEmailFeedback(null);
      }, 2000);
    } catch (err: any) {
      setEmailFeedback("Error al procesar el envío de correo.");
    } finally {
      setSendingEmail(false);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Generador de Informes y Envío por Correo
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Informes detallados de labores por cliente en Excel, PDF y envío automatizado
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleExportExcel}
            className="px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs sm:text-sm font-semibold shadow-xs flex items-center gap-2 cursor-pointer transition-colors"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Descargar en Excel
          </button>
          <button
            onClick={handleExportPDF}
            className="px-3.5 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs sm:text-sm font-semibold shadow-xs flex items-center gap-2 cursor-pointer transition-colors"
          >
            <FileText className="w-4 h-4" />
            Descargar en PDF
          </button>
          <button
            onClick={() => setIsEmailModalOpen(true)}
            className="px-3.5 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs sm:text-sm font-semibold shadow-xs flex items-center gap-2 cursor-pointer transition-colors"
          >
            <Mail className="w-4 h-4" />
            Enviar por Correo Electrónico
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 mb-1">
              Seleccionar Cliente / Explotación
            </label>
            <select
              value={selectedClienteId}
              onChange={(e) => setSelectedClienteId(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-slate-50 text-slate-900 font-medium text-sm focus:bg-white focus:border-emerald-600"
            >
              <option value="">-- Todos los Clientes (Informe Global) --</option>
              {clientes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre} {c.cif ? `(${c.cif})` : ""}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 mb-1">
              Fecha Desde
            </label>
            <input
              type="date"
              value={fechaDesde}
              onChange={(e) => setFechaDesde(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-slate-50 text-slate-900 font-medium text-sm focus:bg-white focus:border-emerald-600"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 mb-1">
              Fecha Hasta
            </label>
            <input
              type="date"
              value={fechaHasta}
              onChange={(e) => setFechaHasta(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-slate-50 text-slate-900 font-medium text-sm focus:bg-white focus:border-emerald-600"
            />
          </div>
        </div>

        {/* Client details card if selected */}
        {selectedCliente && (
          <div className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div>
              <span className="font-bold text-slate-800">{selectedCliente.nombre}</span>
              <span className="text-slate-400 mx-2">•</span>
              <span className="text-slate-600">CIF: {selectedCliente.cif || "N/D"}</span>
              <span className="text-slate-400 mx-2">•</span>
              <span className="text-slate-600">Email: {selectedCliente.email || "Sin email"}</span>
              <span className="text-slate-400 mx-2">•</span>
              <span className="text-slate-600">Contacto: {selectedCliente.contacto} ({selectedCliente.telefono})</span>
            </div>
            <div className="flex items-center gap-3">
              <span className="bg-emerald-50 text-emerald-800 font-semibold px-2.5 py-1 rounded-lg border border-emerald-200">
                {filteredPartes.length} Intervenciones
              </span>
              <span className="bg-sky-50 text-sky-800 font-semibold px-2.5 py-1 rounded-lg border border-sky-200">
                {totalHoras.toFixed(1)} Horas
              </span>
              <span className="bg-slate-100 text-slate-800 font-semibold px-2.5 py-1 rounded-lg">
                {totalHa.toFixed(1)} Hectáreas
              </span>
              {totalJornadas > 0 && (
                <span className="bg-purple-50 text-purple-800 font-semibold px-2.5 py-1 rounded-lg border border-purple-200">
                  {totalJornadas.toFixed(1)} Jornadas
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Interventions Preview Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-800">
            Vista Previa del Informe ({filteredPartes.length} trabajos realizados)
          </h2>
          <span className="text-xs text-slate-500">
            Listo para exportación certificada a PDF o Excel
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-slate-100/70 text-slate-600 border-b border-slate-200 uppercase text-[11px] font-bold tracking-wider">
              <tr>
                <th className="py-3 px-4">Fecha</th>
                <th className="py-3 px-4">Finca / Parcela</th>
                <th className="py-3 px-4">Labor Realizada</th>
                <th className="py-3 px-4">Operario</th>
                <th className="py-3 px-4 text-right">Horas</th>
                <th className="py-3 px-4 text-right">Hectáreas</th>
                <th className="py-3 px-4 text-right">Jornadas</th>
                <th className="py-3 px-4">Maquinaria</th>
                <th className="py-3 px-4">Observaciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredPartes.length > 0 ? (
                filteredPartes.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono font-medium text-slate-800">{p.fecha}</td>
                    <td className="py-3 px-4">
                      <span className="font-semibold text-slate-900 block">{p.fincaNombre || "Sin finca"}</span>
                      <span className="text-[11px] text-slate-500">{p.cultivoNombre || "-"}</span>
                    </td>
                    <td className="py-3 px-4 font-bold text-emerald-900">{p.laborNombre || "Sin especificar"}</td>
                    <td className="py-3 px-4 text-slate-700">{p.operarioNombre || "Operario"}</td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-emerald-700">
                      {p.horasTrabajadas > 0 ? `${p.horasTrabajadas} h` : "-"}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-sky-700">
                      {p.hectareasTrabajadas > 0 ? `${p.hectareasTrabajadas} Ha` : "-"}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-purple-700">
                      {p.jornadasPersonal !== null && p.jornadasPersonal !== undefined && p.jornadasPersonal > 0 ? `${p.jornadasPersonal}` : "-"}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 max-w-[200px] truncate">
                      {(Array.isArray(p.maquinariaNombres) && p.maquinariaNombres.join(", ")) || "Labor manual"}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500 max-w-xs truncate">
                      {p.descripcion || "-"}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-400">
                    No hay labores registradas para los filtros seleccionados.
                  </td>
                </tr>
              )}
            </tbody>
            {filteredPartes.length > 0 && (
              <tfoot className="bg-slate-50 font-bold text-slate-900 border-t-2 border-slate-200">
                <tr>
                  <td colSpan={4} className="py-3 px-4 text-right uppercase text-xs">
                    Totales Acumulados:
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-emerald-800 text-sm">
                    {totalHoras.toFixed(1)} h
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-sky-800 text-sm">
                    {totalHa.toFixed(1)} Ha
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-purple-800 text-sm">
                    {totalJornadas > 0 ? totalJornadas.toFixed(1) : "-"}
                  </td>
                  <td colSpan={2} className="py-3 px-4 text-xs text-slate-500 font-normal">
                    Certificado para facturación
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Email Dispatch Audit Log */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5">
        <div className="flex items-center gap-2 mb-3">
          <History className="w-5 h-5 text-emerald-600" />
          <h2 className="text-base font-bold text-slate-900">
            Historial de Informes Enviados por Correo
          </h2>
        </div>
        <p className="text-xs text-slate-500 mb-4">
          Registro auditable de envíos realizados a clientes y supervisores
        </p>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 uppercase text-[10px] font-bold">
              <tr>
                <th className="py-2.5 px-3">Fecha y Hora</th>
                <th className="py-2.5 px-3">Destinatario</th>
                <th className="py-2.5 px-3">Cliente</th>
                <th className="py-2.5 px-3">Asunto</th>
                <th className="py-2.5 px-3">Formato</th>
                <th className="py-2.5 px-3">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {emailHistory.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-3 font-mono text-slate-500">
                    {new Date(item.fecha).toLocaleString("es-ES")}
                  </td>
                  <td className="py-2.5 px-3 font-medium text-slate-800">{item.destinatario}</td>
                  <td className="py-2.5 px-3 text-slate-600">{item.clienteNombre}</td>
                  <td className="py-2.5 px-3 font-semibold text-slate-700">{item.asunto}</td>
                  <td className="py-2.5 px-3 font-mono font-bold text-emerald-700">{item.formato}</td>
                  <td className="py-2.5 px-3">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                      <CheckCircle2 className="w-3 h-3" /> Enviado
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal: Enviar por Correo Electrónico */}
      {isEmailModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <Mail className="w-5 h-5 text-emerald-600" />
                <h3 className="text-base font-bold text-slate-900">
                  Enviar Informe por Correo Electrónico
                </h3>
              </div>
              <button
                onClick={() => setIsEmailModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {emailFeedback && (
              <div className="mt-3 p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center gap-2 text-xs text-emerald-800 font-semibold">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{emailFeedback}</span>
              </div>
            )}

            <form onSubmit={handleSendEmail} className="py-4 space-y-3.5 text-xs sm:text-sm">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Destinatario (Email) *</label>
                <input
                  type="email"
                  required
                  value={recipientEmail}
                  onChange={(e) => setRecipientEmail(e.target.value)}
                  placeholder="ejemplo@cliente.com"
                  className="w-full h-10 px-3 rounded-xl border border-slate-300"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Asunto del Correo *</label>
                <input
                  type="text"
                  required
                  value={emailSubject}
                  onChange={(e) => setEmailSubject(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 font-medium"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Formato de Archivo Adjunto</label>
                <div className="grid grid-cols-3 gap-2">
                  {(["PDF", "Excel", "Ambos"] as const).map((fmt) => (
                    <button
                      type="button"
                      key={fmt}
                      onClick={() => setEmailFormat(fmt)}
                      className={`py-2 px-3 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                        emailFormat === fmt
                          ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                          : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {fmt}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Mensaje para el Cliente</label>
                <textarea
                  rows={4}
                  value={emailMessage}
                  onChange={(e) => setEmailMessage(e.target.value)}
                  className="w-full p-3 rounded-xl border border-slate-300 text-xs leading-relaxed"
                />
              </div>

              <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsEmailModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={sendingEmail}
                  className="px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                >
                  {sendingEmail ? (
                    <span>Enviando informe...</span>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5" />
                      <span>Enviar Informe Ahora</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
