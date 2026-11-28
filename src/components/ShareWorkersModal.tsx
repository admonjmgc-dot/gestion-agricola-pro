import React, { useState } from "react";
import { 
  X, 
  Copy, 
  Check, 
  Smartphone, 
  MessageSquare, 
  Flame, 
  ShieldCheck, 
  Users,
  QrCode,
  AlertTriangle,
  Lock,
  Edit3,
  Save,
  CheckCircle2,
  Key
} from "lucide-react";
import type { User } from "../types";
import { getPublicAppUrl, PUBLIC_SHARED_URL_FALLBACK } from "../lib/appUrl";

interface ShareWorkersModalProps {
  isOpen: boolean;
  onClose: () => void;
  users?: User[];
}

export const ShareWorkersModal: React.FC<ShareWorkersModalProps> = ({
  isOpen,
  onClose,
  users = []
}) => {
  const [copied, setCopied] = useState<boolean>(false);
  const [showQR, setShowQR] = useState<boolean>(false);
  const [customUrl, setCustomUrl] = useState<string>(() => {
    try {
      return localStorage.getItem("agro_custom_public_url") || "";
    } catch (e) {
      return "";
    }
  });
  const [isEditingUrl, setIsEditingUrl] = useState<boolean>(false);
  const [urlSavedFeedback, setUrlSavedFeedback] = useState<boolean>(false);

  if (!isOpen) return null;

  const publicCommonUrl = customUrl.trim() || getPublicAppUrl();
  const operariosList = users.filter((u) => u.role !== "admin" && u.active);

  const handleCopyUrl = async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(publicCommonUrl);
      } else {
        const input = document.createElement("input");
        input.value = publicCommonUrl;
        document.body.appendChild(input);
        input.select();
        document.execCommand("copy");
        document.body.removeChild(input);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch (e) {
      console.warn("Error al copiar al portapapeles:", e);
    }
  };

  const handleSaveCustomUrl = () => {
    try {
      if (customUrl.trim()) {
        localStorage.setItem("agro_custom_public_url", customUrl.trim());
      } else {
        localStorage.removeItem("agro_custom_public_url");
      }
      setIsEditingUrl(false);
      setUrlSavedFeedback(true);
      setTimeout(() => setUrlSavedFeedback(false), 2500);
    } catch (e) {}
  };

  const whatsappMessage = encodeURIComponent(
    `Hola! Aquí tenéis el enlace oficial de Gestión Agrícola Pro para fichar vuestra jornada y rellenar los partes de trabajo:\n${publicCommonUrl}\n\nCada uno debéis entrar con vuestro DNI (o usuario) y la contraseña asignada. Podéis guardarlo en la pantalla de inicio del teléfono como una aplicación.`
  );
  const whatsappUrl = `https://api.whatsapp.com/send?text=${whatsappMessage}`;
  const qrImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(publicCommonUrl)}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto animate-fade-in">
      <div className="bg-white rounded-3xl max-w-xl w-full shadow-2xl border border-slate-200 overflow-hidden my-4 max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="bg-gradient-to-r from-emerald-800 via-emerald-900 to-slate-900 p-5 sm:p-6 text-white relative shrink-0">
          <button
            onClick={onClose}
            className="absolute top-4 right-4 p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
            title="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
          
          <div className="flex items-center gap-2 mb-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-400 text-slate-950">
              <Flame className="w-3.5 h-3.5 fill-current text-amber-950" /> Firebase Blaze Activo
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-700/80 text-emerald-100 border border-emerald-500/40">
              <ShieldCheck className="w-3.5 h-3.5" /> Enlace Único Común
            </span>
          </div>

          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
            Enlace Común de Acceso
          </h2>
          <p className="text-xs sm:text-sm text-emerald-200 mt-1">
            Un único enlace para todos los trabajadores. Cada uno introduce su usuario y contraseña para acceder a sus funciones permitidas.
          </p>
        </div>

        {/* Scrollable Content */}
        <div className="p-5 sm:p-6 space-y-5 text-slate-700 overflow-y-auto">
          {/* Important Explanation on Error 403 & Publishing */}
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-xs space-y-2">
            <div className="flex items-center gap-2 text-amber-950 font-bold text-sm">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>Instrucciones para evitar el Error 403</span>
            </div>
            <p className="text-amber-900 leading-relaxed">
              El error 403 se producía porque se compartía el enlace de desarrollo interno (<code className="bg-amber-100 px-1 py-0.5 rounded font-mono font-bold text-amber-950">ais-dev</code>), el cual está restringido solo para la cuenta de Google del administrador.
            </p>
            <p className="text-amber-900 leading-relaxed">
              El enlace <strong>público oficial</strong> es el que facilitamos abajo (<code className="bg-amber-100 px-1 py-0.5 rounded font-mono font-bold text-amber-950">ais-pre</code>). Para que esté 100% activo en Internet para cualquier teléfono móvil externo:
            </p>
            <div className="bg-white p-3 rounded-xl border border-amber-200 text-xs text-amber-950 font-medium space-y-1">
              <p className="font-bold">👉 Pasos para publicarlo en Google AI Studio:</p>
              <ol className="list-decimal list-inside space-y-0.5 text-[11px] text-amber-900">
                <li>Localice el botón <b>&quot;Publish&quot;</b> (o <b>&quot;Publicar&quot; / &quot;Share&quot;</b>) en la barra superior derecha de AI Studio.</li>
                <li>Haga clic en él para confirmar la publicación del proyecto.</li>
                <li>Una vez publicado, pase a los operarios el enlace común que tiene aquí copiado. ¡Nunca más dará error 403!</li>
              </ol>
            </div>
          </div>

          {/* Unified Common URL Box */}
          <div className="bg-slate-50 p-4 sm:p-5 rounded-2xl border border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                <Smartphone className="w-4 h-4 text-emerald-600" />
                URL Común Oficial para Todos los Operarios
              </label>
              <button
                type="button"
                onClick={() => setIsEditingUrl(!isEditingUrl)}
                className="text-[11px] font-bold text-emerald-700 hover:text-emerald-800 flex items-center gap-1 cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>{isEditingUrl ? "Cerrar edición" : "Personalizar URL"}</span>
              </button>
            </div>

            {isEditingUrl ? (
              <div className="space-y-2 pt-1">
                <div className="flex items-center gap-2">
                  <input
                    type="url"
                    value={customUrl}
                    onChange={(e) => setCustomUrl(e.target.value)}
                    placeholder={PUBLIC_SHARED_URL_FALLBACK}
                    className="flex-1 px-3.5 py-2 text-xs sm:text-sm font-mono border border-slate-300 rounded-xl bg-white focus:outline-emerald-600"
                  />
                  <button
                    type="button"
                    onClick={handleSaveCustomUrl}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Save className="w-4 h-4" />
                    <span>Guardar</span>
                  </button>
                </div>
                <p className="text-[11px] text-slate-500">
                  Puede personalizar la dirección web si dispone de dominio propio o hosting externo.
                </p>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <div className="flex-1 bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 font-mono text-xs sm:text-sm text-slate-900 truncate select-all font-semibold">
                  {publicCommonUrl}
                </div>
                <button
                  type="button"
                  onClick={handleCopyUrl}
                  className={`px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm flex items-center gap-1.5 transition-all shadow-xs cursor-pointer ${
                    copied 
                      ? "bg-emerald-600 text-white" 
                      : "bg-slate-900 hover:bg-slate-800 text-white"
                  }`}
                >
                  {copied ? (
                    <>
                      <Check className="w-4 h-4 stroke-[3]" />
                      <span>¡Copiado!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      <span>Copiar Enlace</span>
                    </>
                  )}
                </button>
              </div>
            )}

            {urlSavedFeedback && (
              <p className="text-xs text-emerald-700 font-semibold flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> Enlace guardado en el navegador.
              </p>
            )}

            {/* Action Buttons: WhatsApp & QR */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="p-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
              >
                <MessageSquare className="w-4 h-4" />
                <span>Compartir por WhatsApp</span>
              </a>

              <button
                type="button"
                onClick={() => setShowQR(!showQR)}
                className="p-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs flex items-center justify-center gap-2 border border-slate-300 transition-colors cursor-pointer"
              >
                <QrCode className="w-4 h-4 text-slate-700" />
                <span>{showQR ? "Ocultar Código QR" : "Mostrar Código QR"}</span>
              </button>
            </div>
          </div>

          {/* QR View */}
          {showQR && (
            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 flex flex-col items-center text-center animate-fade-in space-y-2">
              <p className="text-xs font-semibold text-slate-700">
                Los operarios pueden escanear este código QR con la cámara de su teléfono móvil:
              </p>
              <div className="p-3 bg-white rounded-2xl shadow-xs border border-slate-200 inline-block">
                <img 
                  src={qrImageUrl} 
                  alt="Código QR de acceso general" 
                  className="w-44 h-44 object-contain"
                  loading="lazy"
                />
              </div>
              <span className="text-[11px] text-slate-500 font-mono truncate max-w-xs">{publicCommonUrl}</span>
            </div>
          )}

          {/* Respecting Access & Permissions List */}
          <div className="border border-slate-200 rounded-2xl p-4 sm:p-5 bg-white space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                  <Lock className="w-4 h-4 text-emerald-600" />
                  Control de Permisos y Accesos Asignados
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Cada usuario solo ve lo que tiene autorizado según su rol asignado:
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3 bg-emerald-50/70 border border-emerald-200 rounded-xl space-y-1">
                <span className="font-bold text-emerald-950 block text-xs flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                  Operarios de Campo
                </span>
                <p className="text-[11px] text-emerald-800 leading-snug">
                  Al entrar con su DNI/usuario y contraseña, acceden a su pantalla inicial con dos opciones: <strong>Fichar Jornada (Entrada/Salida con GPS)</strong> y <strong>Crear Parte de Trabajo</strong>, además de su historial personal. <strong>No pueden</strong> ver precios, facturación, fichajes ajenos ni configuración.
                </p>
              </div>

              <div className="p-3 bg-slate-100 border border-slate-200 rounded-xl space-y-1">
                <span className="font-bold text-slate-900 block text-xs flex items-center gap-1">
                  <Key className="w-3.5 h-3.5 text-slate-700" />
                  Administradores
                </span>
                <p className="text-[11px] text-slate-700 leading-snug">
                  Acceso completo al panel de control, supervisión de todos los partes, altas en Excel, tarifas, catálogos, facturación y seguridad.
                </p>
              </div>
            </div>

            {/* List of authorized users */}
            {operariosList.length > 0 && (
              <div className="pt-2 border-t border-slate-100">
                <span className="text-[11px] font-bold text-slate-600 block mb-2">
                  Usuarios de operarios activos en el sistema ({operariosList.length}):
                </span>
                <div className="divide-y divide-slate-100 max-h-32 overflow-y-auto">
                  {operariosList.map((op) => (
                    <div key={op.id} className="py-1.5 flex items-center justify-between text-xs">
                      <div>
                        <span className="font-bold text-slate-800">{op.name}</span>
                        <span className="text-slate-400 ml-2 font-mono">
                          {op.dni ? `DNI: ${op.dni}` : `Usuario: ${op.username}`}
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-500">
                        Acceso:{" "}
                        <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 px-1.5 py-0.5 rounded font-semibold">
                          {op.passwordHash || op.password ? "Clave personal asignada" : "Pendiente de asignar"}
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* How to install on mobile */}
          <div className="bg-slate-50 border border-slate-200/90 rounded-2xl p-4 space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
              <Smartphone className="w-4 h-4 text-emerald-600" />
              Instrucciones para los operarios: Guardar como App en el móvil
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-600">
              <div className="p-3 bg-white rounded-xl border border-slate-200">
                <p className="font-bold text-slate-800 mb-1">Android (Google Chrome):</p>
                <ol className="list-decimal list-inside space-y-1 text-slate-600">
                  <li>Abrir el enlace en Chrome.</li>
                  <li>Pulsar los tres puntos (⋮) arriba a la derecha.</li>
                  <li>Seleccionar <b>&quot;Añadir a la pantalla de inicio&quot;</b>.</li>
                </ol>
              </div>

              <div className="p-3 bg-white rounded-xl border border-slate-200">
                <p className="font-bold text-slate-800 mb-1">iPhone (Safari):</p>
                <ol className="list-decimal list-inside space-y-1 text-slate-600">
                  <li>Abrir el enlace en Safari.</li>
                  <li>Pulsar el botón Compartir (icono cuadrado con flecha ↑).</li>
                  <li>Seleccionar <b>&quot;Añadir a pantalla de inicio&quot;</b>.</li>
                </ol>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer"
          >
            Entendido y Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};
