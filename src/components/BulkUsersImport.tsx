import React, { useState } from "react";
import * as XLSX from "xlsx";
import { Download, Upload, X, CheckCircle2, AlertCircle, FileSpreadsheet } from "lucide-react";

interface Props {
  onClose: () => void;
  onDone: () => void;
}

interface Row { nombre: string; usuario: string; contrasena: string; rol: string }
interface BulkResult { creados: number; errores: Array<{ fila: number; usuario?: string; error: string }> }

const norm = (s: any) =>
  String(s ?? "").trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");

export function downloadUsersTemplate() {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([
    ["Nombre", "Usuario", "Contraseña", "Rol"],
    ["Juan Pérez García", "juan.perez", "Clave-2026", "operario"],
    ["Ana López Ruiz", "ana.lopez", "Clave-2027", "operario maquinaria"]
  ]);
  ws["!cols"] = [{ wch: 30 }, { wch: 20 }, { wch: 18 }, { wch: 22 }];
  XLSX.utils.book_append_sheet(wb, ws, "Usuarios");
  const help = XLSX.utils.aoa_to_sheet([
    ["Cómo rellenar la plantilla"],
    ["1. Borre las dos filas de ejemplo y escriba una fila por trabajador."],
    ["2. Nombre: nombre y apellidos."],
    ["3. Usuario: sin espacios (letras, números, punto o guion). No puede repetirse."],
    ["4. Contraseña: mínimo 6 caracteres."],
    ["5. Rol: escriba «operario» o «operario maquinaria». Si lo deja vacío será «operario»."],
    ["6. Guarde el archivo y súbalo en «Alta masiva de usuarios»."]
  ]);
  help["!cols"] = [{ wch: 90 }];
  XLSX.utils.book_append_sheet(wb, help, "Instrucciones");
  XLSX.writeFile(wb, "plantilla_alta_usuarios.xlsx");
}

export const BulkUsersImport: React.FC<Props> = ({ onClose, onDone }) => {
  const [rows, setRows] = useState<Row[]>([]);
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<BulkResult | null>(null);

  const onFile = async (file: File | null) => {
    setError(null);
    setResult(null);
    setRows([]);
    if (!file) return;
    setFileName(file.name);
    try {
      const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const raw: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
      if (raw.length < 2) throw new Error("El archivo no tiene filas de datos.");
      const head = raw[0].map(norm);
      const idx = (names: string[]) => head.findIndex((h) => names.includes(h));
      const iN = idx(["nombre", "name", "nombreyapellidos"]);
      const iU = idx(["usuario", "username", "user"]);
      const iP = idx(["contrasena", "password", "clave"]);
      const iR = idx(["rol", "role", "perfil"]);
      if (iN < 0 || iU < 0 || iP < 0) throw new Error("No encuentro las columnas Nombre, Usuario y Contraseña. Use la plantilla descargada.");
      const parsed: Row[] = raw
        .slice(1)
        .map((r) => ({
          nombre: String(r[iN] ?? "").trim(),
          usuario: String(r[iU] ?? "").trim(),
          contrasena: String(r[iP] ?? "").trim(),
          rol: iR >= 0 ? String(r[iR] ?? "").trim() : ""
        }))
        .filter((r) => r.nombre || r.usuario || r.contrasena);
      if (parsed.length === 0) throw new Error("No hay ninguna fila con datos.");
      if (parsed.length > 500) throw new Error("Máximo 500 usuarios por archivo.");
      setRows(parsed);
    } catch (e: any) {
      setError(e?.message || "No se pudo leer el archivo Excel.");
    }
  };

  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/users/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ users: rows })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok && !data.errores) throw new Error(data.error || "No se pudo completar el alta masiva.");
      setResult({ creados: data.creados || 0, errores: data.errores || [] });
      if ((data.creados || 0) > 0) onDone();
    } catch (e: any) {
      setError(e?.message || "No se pudo completar el alta masiva.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2"><FileSpreadsheet className="w-5 h-5 text-emerald-600" /> Alta masiva de usuarios (Excel)</h3>
          <button onClick={onClose} className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"><X className="w-5 h-5" /></button>
        </div>

        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-2">
          <p><b>1.</b> Descargue la plantilla y rellene una fila por trabajador: nombre, usuario, contraseña y rol.</p>
          <button onClick={downloadUsersTemplate} className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-white border border-slate-300 font-semibold text-slate-800">
            <Download className="w-4 h-4" /> Descargar plantilla Excel
          </button>
          <p><b>2.</b> Suba el archivo ya rellenado:</p>
          <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer">
            <Upload className="w-4 h-4" /> Elegir archivo
            <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => onFile(e.target.files?.[0] || null)} />
          </label>
          {fileName && <span className="ml-2 text-slate-600">{fileName}</span>}
        </div>

        {error && <div className="p-3 rounded-xl text-xs font-semibold bg-red-50 text-red-800 border border-red-200 flex items-center gap-2"><AlertCircle className="w-4 h-4 shrink-0" /> {error}</div>}

        {rows.length > 0 && !result && (
          <div className="space-y-3">
            <p className="text-sm font-semibold text-slate-800">{rows.length} fila(s) leídas. Revise antes de crear:</p>
            <div className="border border-slate-200 rounded-xl overflow-x-auto max-h-56">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-600"><tr><th className="p-2 text-left">Nombre</th><th className="p-2 text-left">Usuario</th><th className="p-2 text-left">Contraseña</th><th className="p-2 text-left">Rol</th></tr></thead>
                <tbody>
                  {rows.slice(0, 50).map((r, i) => (
                    <tr key={i} className="border-t border-slate-100"><td className="p-2">{r.nombre}</td><td className="p-2 font-mono">{r.usuario}</td><td className="p-2">{"•".repeat(Math.min(8, r.contrasena.length))}</td><td className="p-2">{r.rol || "operario"}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            {rows.length > 50 && <p className="text-[11px] text-slate-500">Se muestran las 50 primeras.</p>}
            <button onClick={send} disabled={busy} className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-bold">
              {busy ? "Creando usuarios…" : `Crear ${rows.length} usuario(s)`}
            </button>
          </div>
        )}

        {result && (
          <div className="space-y-3">
            <div className={`p-3 rounded-xl text-sm font-semibold flex items-center gap-2 ${result.creados > 0 ? "bg-emerald-50 text-emerald-800 border border-emerald-200" : "bg-red-50 text-red-800 border border-red-200"}`}>
              <CheckCircle2 className="w-4 h-4" /> {result.creados} usuario(s) creados. {result.errores.length > 0 ? `${result.errores.length} fila(s) con errores.` : ""}
            </div>
            {result.errores.length > 0 && (
              <ul className="text-xs space-y-1 max-h-48 overflow-y-auto">
                {result.errores.map((er, i) => (
                  <li key={i} className="p-2 rounded-lg bg-red-50 text-red-800">Fila {er.fila}{er.usuario ? ` (${er.usuario})` : ""}: {er.error}</li>
                ))}
              </ul>
            )}
            <button onClick={onClose} className="w-full py-3 rounded-xl border border-slate-300 text-sm font-bold text-slate-700">Cerrar</button>
          </div>
        )}
      </div>
    </div>
  );
};
