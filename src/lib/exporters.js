import Papa from "papaparse";
import { toast } from "./notify.js";
import writeExcelFile from "write-excel-file/universal-single-thread";
import jsPDF from "jspdf";
import html2canvas from "html2canvas";
import { downloadBlob } from "./utils.js";

export function exportRows(rows, filename, format) {
  if (format === "csv") {
    downloadBlob(Papa.unparse(rows), `${filename}.csv`, "text/csv");
  } else if (format === "excel") {
    // Write-only .xlsx export. Replaces SheetJS "xlsx" 0.18.5 from npm, which has
    // unpatched security advisories (GHSA-4r6h-8v6p-xvw6, GHSA-5pgg-2g8v-p4x9).
    const headers = rows.length ? Object.keys(rows[0]) : [];
    const toCell = (v) =>
      v === undefined || v === null || v === "" ? null
        : typeof v === "number" || typeof v === "boolean" || v instanceof Date ? v
        : String(v);
    // write-excel-file crashes on a sheet with no cells, so an empty export gets one note cell.
    const sheet = headers.length
      ? [headers, ...rows.map((r) => headers.map((h) => toCell(r[h])))]
      : [["No data to export"]];
    writeExcelFile(sheet)
      .toBlob()
      .then((blob) => downloadBlob(blob, `${filename}.xlsx`, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
      .catch((err) => {
        console.error("Excel export failed", err);
        toast("Excel export failed. Please try CSV instead.", { tone: "error" });
      });
  } else if (format === "json") {
    downloadBlob(JSON.stringify(rows, null, 2), `${filename}.json`, "application/json");
  }
}

export async function exportNodeAsPdf(node, filename) {
  const canvas = await html2canvas(node, { scale: 2, backgroundColor: "#ffffff" });
  const imgData = canvas.toDataURL("image/png");
  const pdf = new jsPDF({ unit: "pt", format: "a4" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const ratio = Math.min(pageWidth / canvas.width, pageHeight / canvas.height);
  const w = canvas.width * ratio;
  const h = canvas.height * ratio;
  pdf.addImage(imgData, "PNG", (pageWidth - w) / 2, 24, w, h);
  pdf.save(filename);
}
