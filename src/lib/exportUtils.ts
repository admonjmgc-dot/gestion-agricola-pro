import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import type { ParteTrabajo, Cliente, Finca, Maquinaria, Cultivo, TrabajoAgricola, Fichaje, User } from "../types";

export function exportPartesToExcel(
  partes: ParteTrabajo[], 
  cliente?: Cliente | null,
  fileNamePrefix: string = "Informe_Labores_Agricolas"
) {
  const rows = partes.map((p, index) => ({
    "Nº Parte": p.numeroParte,
    "Fecha": p.fecha,
    "Operario": p.operarioNombre,
    "Cliente": p.clienteNombre,
    "Finca": p.fincaNombre,
    "Cultivo": p.cultivoNombre || "-",
    "Labor Realizada": p.laborNombre,
    "Horas Trabajadas": p.horasTrabajadas,
    "Hectáreas (Ha)": p.hectareasTrabajadas,
    "Jornadas Personal": p.jornadasPersonal !== null && p.jornadasPersonal !== undefined ? p.jornadasPersonal : "-",
    "Gasoil (Litros)": p.litrosGasoil !== null && p.litrosGasoil !== undefined ? p.litrosGasoil : "-",
    "Maquinaria": p.maquinariaNombres && p.maquinariaNombres.length > 0 ? p.maquinariaNombres.join(", ") : "-",
    "Aperos": p.aperosNombres && p.aperosNombres.length > 0 ? p.aperosNombres.join(", ") : "-",
    "Facturado Ext.": p.facturado ? "SÍ (Facturado)" : "NO (Pendiente)",
    "Observaciones / Descripción": p.descripcion || ""
  }));

  const totalHoras = partes.reduce((acc, p) => acc + (p.horasTrabajadas || 0), 0);
  const totalHa = partes.reduce((acc, p) => acc + (p.hectareasTrabajadas || 0), 0);
  const totalJornadas = partes.reduce((acc, p) => acc + (p.jornadasPersonal || 0), 0);
  const totalGasoil = partes.reduce((acc, p) => acc + (p.litrosGasoil || 0), 0);
  const totalFacturados = partes.filter(p => p.facturado).length;

  // Add summary row
  rows.push({
    "Nº Parte": "TOTALES",
    "Fecha": `${partes.length} partes`,
    "Operario": "",
    "Cliente": cliente ? cliente.nombre : "Todos los clientes",
    "Finca": "",
    "Cultivo": "",
    "Labor Realizada": "",
    "Horas Trabajadas": Number(totalHoras.toFixed(2)),
    "Hectáreas (Ha)": Number(totalHa.toFixed(2)),
    "Jornadas Personal": totalJornadas > 0 ? Number(totalJornadas.toFixed(1)) : "-",
    "Gasoil (Litros)": totalGasoil > 0 ? Number(totalGasoil.toFixed(1)) : "-",
    "Maquinaria": "",
    "Aperos": "",
    "Facturado Ext.": `${totalFacturados} facturados / ${partes.length - totalFacturados} pdtes.`,
    "Observaciones / Descripción": "Informe consolidado oficial"
  });

  const worksheet = XLSX.utils.json_to_sheet(rows);

  // Set column widths
  worksheet["!cols"] = [
    { wch: 14 }, // Nº Parte
    { wch: 12 }, // Fecha
    { wch: 22 }, // Operario
    { wch: 26 }, // Cliente
    { wch: 26 }, // Finca
    { wch: 18 }, // Cultivo
    { wch: 32 }, // Labor
    { wch: 16 }, // Horas
    { wch: 16 }, // Hectáreas
    { wch: 18 }, // Jornadas Personal
    { wch: 16 }, // Gasoil
    { wch: 35 }, // Maquinaria
    { wch: 35 }, // Aperos
    { wch: 20 }, // Facturado Ext.
    { wch: 45 }  // Observaciones
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Labores Agrícolas");

  const today = new Date().toISOString().split("T")[0];
  const finalFilename = `${fileNamePrefix}_${today}.xlsx`;
  XLSX.writeFile(workbook, finalFilename);
}

export function exportPartesToPDF(
  partes: ParteTrabajo[], 
  cliente?: Cliente | null,
  filtrosInfo?: string
) {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });

  const primaryColor: [number, number, number] = [34, 112, 62]; // Forest Green
  const darkText: [number, number, number] = [30, 41, 59];

  // Header Banner
  doc.setFillColor(...primaryColor);
  doc.rect(0, 0, 297, 24, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text("GESTIÓN AGRÍCOLA PRO", 14, 15);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text("INFORME OFICIAL DE LABORES Y TRABAJOS AGRÍCOLAS", 14, 21);

  doc.setFontSize(9);
  doc.text(`Fecha de emisión: ${new Date().toLocaleDateString("es-ES")}`, 235, 15);
  doc.text("Control Centralizado de Operarios", 235, 20);

  // Client & Metadata Box
  doc.setTextColor(...darkText);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text("DATOS DEL CLIENTE / EXPLOTACIÓN", 14, 34);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  if (cliente) {
    doc.text(`Cliente: ${cliente.nombre}`, 14, 40);
    doc.text(`CIF/NIF: ${cliente.cif || "N/D"}`, 14, 46);
    doc.text(`Contacto: ${cliente.contacto || "N/D"} - Tel: ${cliente.telefono || "N/D"}`, 14, 52);
    doc.text(`Dirección: ${cliente.direccion || "N/D"}`, 14, 58);
  } else {
    doc.text("Cliente: Todos los clientes registrados", 14, 40);
    doc.text(`Filtro aplicado: ${filtrosInfo || "Período completo"}`, 14, 46);
  }

  // Summary Metrics Box
  const totalHoras = partes.reduce((acc, p) => acc + (p.horasTrabajadas || 0), 0);
  const totalHa = partes.reduce((acc, p) => acc + (p.hectareasTrabajadas || 0), 0);
  const totalJornadas = partes.reduce((acc, p) => acc + (p.jornadasPersonal || 0), 0);

  doc.setFillColor(241, 245, 249);
  doc.roundedRect(195, 28, 88, 32, 2, 2, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text("RESUMEN DE JORNADAS", 200, 34);

  doc.setFontSize(10.5);
  doc.setTextColor(...primaryColor);
  doc.text(`Total Intervenciones: ${partes.length}`, 200, 40);
  doc.text(`Total Horas Trabajadas: ${totalHoras.toFixed(1)} h`, 200, 46);
  doc.text(`Total Superficie: ${totalHa.toFixed(1)} Ha ${totalJornadas > 0 ? `• Jornadas: ${totalJornadas.toFixed(1)}` : ""}`, 200, 52);

  // Interventions Table
  const tableData = partes.map((p) => [
    p.numeroParte || "-",
    p.fecha || "-",
    p.fincaNombre || "-",
    p.cultivoNombre || "-",
    p.operarioNombre || "-",
    p.laborNombre || "-",
    p.horasTrabajadas > 0 ? `${p.horasTrabajadas} h` : "-",
    p.hectareasTrabajadas > 0 ? `${p.hectareasTrabajadas} Ha` : "-",
    p.jornadasPersonal !== null && p.jornadasPersonal !== undefined && p.jornadasPersonal > 0 ? `${p.jornadasPersonal}` : "-",
    p.litrosGasoil !== null && p.litrosGasoil !== undefined ? `${p.litrosGasoil} L` : "-",
    Array.isArray(p.maquinariaNombres) && p.maquinariaNombres.length > 0 ? p.maquinariaNombres.join(", ") : "Manual",
    p.descripcion || "-"
  ]);

  autoTable(doc, {
    startY: 64,
    head: [[
      "Nº Parte",
      "Fecha",
      "Finca / Parcela",
      "Cultivo",
      "Operario",
      "Labor Realizada",
      "Horas",
      "Ha",
      "Jorn.",
      "Gasoil",
      "Maquinaria Empleada",
      "Observaciones"
    ]],
    body: tableData,
    theme: "striped",
    headStyles: {
      fillColor: primaryColor,
      textColor: [255, 255, 255],
      fontStyle: "bold",
      fontSize: 8
    },
    bodyStyles: {
      fontSize: 7.5,
      textColor: [30, 41, 59]
    },
    columnStyles: {
      0: { cellWidth: 17 },
      1: { cellWidth: 15 },
      2: { cellWidth: 25 },
      3: { cellWidth: 18 },
      4: { cellWidth: 23 },
      5: { cellWidth: 34 },
      6: { cellWidth: 13, halign: "right" },
      7: { cellWidth: 13, halign: "right" },
      8: { cellWidth: 13, halign: "right" },
      9: { cellWidth: 13, halign: "right" },
      10: { cellWidth: 38 },
      11: { cellWidth: 38 }
    },
    margin: { left: 14, right: 14 },
    didDrawPage: (data) => {
      // Signatures at page end or bottom
      const pageCount = doc.getNumberOfPages();
      doc.setFontSize(8);
      doc.setTextColor(148, 163, 184);
      doc.text(
        `Página ${data.pageNumber} de ${pageCount} - Documento generado automáticamente por Gestión Agrícola Pro`,
        14,
        205
      );
    }
  });

  // Signatures on last page
  const finalY = (doc as any).lastAutoTable?.finalY || 150;
  if (finalY < 170) {
    doc.setFontSize(9);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(71, 85, 105);

    // Left Signature
    doc.line(20, finalY + 22, 100, finalY + 22);
    doc.text("Firma del Operario / Responsable Técnico", 20, finalY + 27);

    // Right Signature
    doc.line(190, finalY + 22, 270, finalY + 22);
    doc.text("Conforme Cliente / Explotación Agraria", 190, finalY + 27);
  }

  const today = new Date().toISOString().split("T")[0];
  const nameSlug = cliente ? cliente.nombre.replace(/[^a-z0-9]/gi, "_") : "General";
  doc.save(`Informe_Labores_${nameSlug}_${today}.pdf`);
}

export function downloadCatalogTemplate(entity: string) {
  let sampleData: Record<string, any>[] = [];

  switch (entity) {
    case "clientes":
      sampleData = [
        {
          Nombre: "Agropecuaria Ejemplo S.L.",
          NIF: "B12345678",
          Domicilio: "Ctra. de Jaén Km 14",
          CodigoPostal: "14010",
          Localidad: "Córdoba",
          Provincia: "Córdoba",
          Procedencia: "Cooperativa Agrícola",
          Telefono: "957123456",
          Email: "contacto@ejemplo.com",
          Contacto: "Juan Martínez",
          Notas: "Facturación mensual agrupada"
        },
        {
          Nombre: "Finca Los Naranjos C.B.",
          NIF: "E87654321",
          Domicilio: "Camino Real s/n",
          CodigoPostal: "18230",
          Localidad: "Pinos Puente",
          Provincia: "Granada",
          Procedencia: "Recomendación / Boca a boca",
          Telefono: "600987654",
          Email: "info@losnaranjos.es",
          Contacto: "María Ramos",
          Notas: "Tratamientos periódicos"
        }
      ];
      break;

    case "procedencias":
      sampleData = [
        {
          Nombre: "Recomendación / Boca a boca",
          Descripcion: "Recomendado por otro agricultor o cliente habitual"
        },
        {
          Nombre: "Cooperativa Agrícola",
          Descripcion: "Derivado de la cooperativa comarcal"
        },
        {
          Nombre: "Feria del Campo / Evento",
          Descripcion: "Demostraciones en ferias agrícolas y maquinaria"
        }
      ];
      break;

    case "fincas":
      sampleData = [
        {
          Nombre: "Parcela Las Viñas",
          Cliente: "Agropecuaria Ejemplo S.L.",
          Poligono: "12",
          Parcela: "105",
          Superficie: 35.5,
          Localidad: "Córdoba",
          Cultivo: "Olivo (Picual)",
          Notas: "Riego instalado"
        }
      ];
      break;

    case "maquinaria":
      sampleData = [
        {
          Nombre: "Tractor John Deere 6175M",
          Tipo: "tractor",
          Matricula: "E-1234-BBB",
          Modelo: "John Deere 6175M 175CV",
          Estado: "operativo",
          Horas: 1250
        },
        {
          Nombre: "Cosechadora Claas Lexion 670",
          Tipo: "cosechadora",
          Matricula: "VE-7128-ABC",
          Modelo: "Claas Lexion 670",
          Estado: "operativo",
          Horas: 840
        }
      ];
      break;

    case "aperos":
      sampleData = [
        {
          Nombre: "Atomizador Fede Qi 3000L",
          Tipo: "atomizador",
          Modelo: "Fede Qi 3000 Litros",
          Matricula: "R-5678-CCC",
          "Número Serie": "FD-3000-884",
          Estado: "operativo",
          Horas: 480,
          Notas: "Boquillas cerámicas de baja deriva"
        },
        {
          Nombre: "Grada de Discos Rápida Ovlac 4m",
          Tipo: "grada",
          Modelo: "Ovlac Minidisc 400",
          Matricula: "Apero S/M",
          "Número Serie": "OVL-400-119",
          Estado: "operativo",
          Horas: 320,
          Notas: "Discos de 510mm al 85%"
        },
        {
          Nombre: "Sembradora Neumática Solà 6m",
          Tipo: "sembradora",
          Modelo: "Solà Neumasem 600",
          Matricula: "Apero S/M",
          "Número Serie": "SOL-600-244",
          Estado: "operativo",
          Horas: 210,
          Notas: "Tolva 2000L con dosificador eléctrico"
        }
      ];
      break;

    case "cultivos":
      sampleData = [
        {
          Nombre: "Olivo Tradicional",
          Variedad: "Picual",
          Ciclo: "permanente",
          Notas: "Secano"
        },
        {
          Nombre: "Cebada Cervecera",
          Variedad: "Pewter",
          Ciclo: "anual",
          Notas: "Siembra directa"
        }
      ];
      break;

    case "labores":
      sampleData = [
        {
          Nombre: "Tratamiento con Fungicida",
          Categoria: "tratamiento",
          Unidad: "hectareas",
          Descripcion: "Aplicación preventiva foliar"
        },
        {
          Nombre: "Poda Manual con Tijera Eléctrica",
          Categoria: "poda",
          Unidad: "horas",
          Descripcion: "Poda de aclareo de ramas secas"
        }
      ];
      break;

    case "operarios":
      sampleData = [
        {
          Nombre: "Pedro Sánchez Morales",
          DNI: "12345678A",
          Usuario: "12345678A",
          Contraseña: "1234",
          Email: "",
          Telefono: "611223344",
          Especialidad: "Tractorista y Maquinaria",
          "Carnet Fitosanitario": "Si"
        }
      ];
      break;
  }

  const ws = XLSX.utils.json_to_sheet(sampleData);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Plantilla");
  XLSX.writeFile(wb, `Plantilla_Importacion_${entity}.xlsx`);
}

export function parseFileSpreadsheet(file: File): Promise<any[]> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: "array" });
        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];
        const json = XLSX.utils.sheet_to_json(worksheet);
        resolve(json);
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = (err) => reject(err);
    reader.readAsArrayBuffer(file);
  });
}

function formatMinsHHMM(mins: number): string {
  const safe = Math.max(0, Math.round(mins || 0));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${h}h ${String(m).padStart(2, "0")}m`;
}

function formatGpsText(lat?: number | null, lng?: number | null, estado?: string): string {
  if (lat != null && lng != null) {
    return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
  }
  if (estado === "denegado") return "GPS denegado";
  if (estado === "manual_admin") return "Manual admin";
  return "-";
}

export function exportFichajesToExcel(
  fichajes: Fichaje[],
  users: User[],
  filtrosInfo?: string
) {
  const rows = fichajes.map((f) => ({
    "Fecha Entrada": f.fecha,
    "Operario": f.operarioNombre,
    "DNI": f.operarioDni || users.find((u) => u.id === f.operarioId)?.dni || "-",
    "Hora Entrada": f.horaEntrada || "-",
    "GPS Entrada": formatGpsText(f.entradaLat, f.entradaLng, f.entradaGpsEstado),
    "Fecha Salida": f.fechaSalida || (f.horaSalida ? f.fecha : "-"),
    "Hora Salida": f.horaSalida || "En curso",
    "GPS Salida": f.horaSalida ? formatGpsText(f.salidaLat, f.salidaLng, f.salidaGpsEstado) : "-",
    "Horas Decimal": Number((Number(f.horasCalculadas) || 0).toFixed(2)),
    "Duración": f.estado === "abierto" ? "En curso" : formatMinsHHMM(f.minutosTrabajados),
    "Estado": f.estado === "abierto" ? "Abierto" : f.editadoPorAdmin || f.estado === "corregido" ? "Corregido Admin" : f.estado === "pendiente_revision" ? "Pendiente entrada" : "Completado",
    "Observaciones": f.observaciones || ""
  }));

  const totalHoras = fichajes.reduce((acc, f) => acc + (Number(f.horasCalculadas) || 0), 0);
  const totalMins = fichajes.reduce((acc, f) => acc + (Number(f.minutosTrabajados) || 0), 0);

  rows.push({
    "Fecha Entrada": "TOTALES",
    "Operario": `${fichajes.length} registros`,
    "DNI": "",
    "Hora Entrada": "",
    "GPS Entrada": "",
    "Fecha Salida": "",
    "Hora Salida": "",
    "GPS Salida": "",
    "Horas Decimal": Number(totalHoras.toFixed(2)),
    "Duración": formatMinsHHMM(totalMins),
    "Estado": filtrosInfo || "Período completo",
    "Observaciones": ""
  });

  const workerMap = new Map<
    string,
    { nombre: string; dni: string; dias: Set<string>; registros: number; mins: number; horas: number; pendientes: number }
  >();
  for (const f of fichajes) {
    const existing = workerMap.get(f.operarioId) || {
      nombre: f.operarioNombre,
      dni: f.operarioDni || users.find((u) => u.id === f.operarioId)?.dni || "-",
      dias: new Set<string>(),
      registros: 0,
      mins: 0,
      horas: 0,
      pendientes: 0
    };
    if (f.fecha) existing.dias.add(f.fecha);
    existing.registros += 1;
    existing.mins += Number(f.minutosTrabajados) || 0;
    existing.horas += Number(f.horasCalculadas) || 0;
    if (f.estado === "abierto" || f.estado === "pendiente_revision") {
      existing.pendientes += 1;
    }
    workerMap.set(f.operarioId, existing);
  }

  const summaryRows = Array.from(workerMap.values()).map((w) => ({
    "Operario": w.nombre,
    "DNI": w.dni,
    "Días Fichados": w.dias.size,
    "Nº Registros": w.registros,
    "Total Horas Decimal": Number(w.horas.toFixed(2)),
    "Total Duración": formatMinsHHMM(w.mins),
    "Abiertos / Pendientes": w.pendientes
  }));

  const wsDetails = XLSX.utils.json_to_sheet(rows);
  wsDetails["!cols"] = [
    { wch: 14 },
    { wch: 24 },
    { wch: 14 },
    { wch: 13 },
    { wch: 22 },
    { wch: 14 },
    { wch: 13 },
    { wch: 22 },
    { wch: 14 },
    { wch: 14 },
    { wch: 18 },
    { wch: 35 }
  ];

  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  wsSummary["!cols"] = [
    { wch: 26 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 18 },
    { wch: 16 },
    { wch: 20 }
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, wsDetails, "Registro de Fichajes");
  XLSX.utils.book_append_sheet(wb, wsSummary, "Resumen por Operario");

  const today = new Date().toISOString().split("T")[0];
  XLSX.writeFile(wb, `Informe_Control_Horario_${today}.xlsx`);
}

export function exportFichajesToPDF(
  fichajes: Fichaje[],
  users: User[],
  filtrosInfo?: string
) {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const primaryColor: [number, number, number] = [34, 112, 62];
  const darkText: [number, number, number] = [30, 41, 59];

  doc.setFillColor(...primaryColor);
  doc.rect(0, 0, 297, 24, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(17);
  doc.text("GESTIÓN AGRÍCOLA PRO", 14, 14);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text("INFORME OFICIAL DE CONTROL HORARIO Y FICHAJES", 14, 20.5);

  doc.setFontSize(9);
  doc.text(`Fecha de emisión: ${new Date().toLocaleDateString("es-ES")}`, 235, 14);
  doc.text(`Filtro: ${filtrosInfo || "Período completo"}`, 235, 20);

  const totalHoras = fichajes.reduce((acc, f) => acc + (Number(f.horasCalculadas) || 0), 0);
  const totalMins = fichajes.reduce((acc, f) => acc + (Number(f.minutosTrabajados) || 0), 0);

  doc.setTextColor(...darkText);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("RESUMEN HORARIO TOTAL", 14, 34);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text(
    `Total fichajes: ${fichajes.length}   |   Tiempo total trabajado: ${formatMinsHHMM(totalMins)} (${totalHoras.toFixed(2)} h)`,
    14,
    40
  );

  const tableRows = fichajes.map((f) => [
    f.fecha || "-",
    f.operarioNombre || "-",
    f.operarioDni || users.find((u) => u.id === f.operarioId)?.dni || "-",
    f.horaEntrada || "--:--",
    formatGpsText(f.entradaLat, f.entradaLng, f.entradaGpsEstado),
    f.horaSalida || "En curso",
    f.horaSalida ? formatGpsText(f.salidaLat, f.salidaLng, f.salidaGpsEstado) : "-",
    f.estado === "abierto" ? "En curso" : `${formatMinsHHMM(f.minutosTrabajados)} (${(Number(f.horasCalculadas) || 0).toFixed(2)} h)`,
    f.editadoPorAdmin ? "Corregido Admin" : f.estado === "abierto" ? "Abierto" : f.estado === "pendiente_revision" ? "Pdte. revisión" : "Completado",
    f.observaciones || "-"
  ]);

  autoTable(doc, {
    startY: 46,
    head: [[
      "Fecha",
      "Trabajador",
      "DNI",
      "Entrada",
      "GPS Entrada",
      "Salida",
      "GPS Salida",
      "Horas",
      "Estado",
      "Observaciones"
    ]],
    body: tableRows,
    theme: "striped",
    headStyles: {
      fillColor: primaryColor,
      textColor: [255, 255, 255],
      fontStyle: "bold",
      fontSize: 8
    },
    bodyStyles: {
      fontSize: 7.5,
      textColor: [30, 41, 59]
    },
    margin: { left: 14, right: 14 },
    didDrawPage: (data) => {
      const pageCount = doc.getNumberOfPages();
      doc.setFontSize(8);
      doc.setTextColor(148, 163, 184);
      doc.text(
        `Página ${data.pageNumber} de ${pageCount} - Registro Horario Oficial Gestión Agrícola Pro`,
        14,
        205
      );
    }
  });

  const finalY = (doc as any).lastAutoTable?.finalY || 150;
  if (finalY < 172) {
    doc.setFontSize(9);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(71, 85, 105);
    doc.line(20, finalY + 20, 105, finalY + 20);
    doc.text("Firma Empresa / Administración", 20, finalY + 25);
    doc.line(185, finalY + 20, 270, finalY + 20);
    doc.text("Conforme Trabajador", 185, finalY + 25);
  }

  const today = new Date().toISOString().split("T")[0];
  doc.save(`Informe_Control_Horario_${today}.pdf`);
}
