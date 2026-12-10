import { route } from "@/server/api";
import { importSites } from "@/server/services/sites";
import { validateUpload } from "@/server/storage";
import { AppError } from "@/server/errors";
import { assertCan } from "@/server/auth/context";

/** Bulk site import from .xlsx or .csv (multipart form field "file"). */
export const POST = route(async ({ ctx, req }) => {
  assertCan(ctx, "sites.write");
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw new AppError("VALIDATION", "Attach an .xlsx or .csv file");
  const buf = Buffer.from(await file.arrayBuffer());
  const type = file.name.toLowerCase().endsWith(".csv") ? "text/csv" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  validateUpload(file.name, type, buf);
  let rows: Record<string, unknown>[] = [];
  if (type === "text/csv") {
    const lines = buf.toString("utf8").split(/\r?\n/).filter((l) => l.trim());
    const split = (l: string) => (l.match(/("([^"]|"")*"|[^,]*)(,|$)/g) ?? []).map((c) => c.replace(/,$/, "").replace(/^"|"$/g, "").replace(/""/g, '"').trim()).slice(0, -1);
    const header = split(lines[0]);
    rows = lines.slice(1).map((l) => Object.fromEntries(split(l).map((v, i) => [header[i] ?? `col${i}`, v])));
  } else {
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    const ws = wb.worksheets[0];
    const header: string[] = [];
    ws.getRow(1).eachCell((c, i) => (header[i] = String(c.value ?? "")));
    ws.eachRow((row, n) => {
      if (n === 1) return;
      const o: Record<string, unknown> = {};
      row.eachCell((c, i) => (o[header[i] ?? `col${i}`] = typeof c.value === "object" && c.value !== null && "result" in c.value ? (c.value as { result: unknown }).result : c.value));
      rows.push(o);
    });
  }
  if (rows.length > 5000) throw new AppError("VALIDATION", "Import is limited to 5,000 rows per file");
  return importSites(ctx, rows, { customerId: (form.get("customerId") as string) || null, projectId: (form.get("projectId") as string) || null });
});
