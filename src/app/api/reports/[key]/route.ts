import { NextResponse } from "next/server";
import { route } from "@/server/api";
import { runReport, toCsv, toPdf, toXlsx } from "@/server/services/reports";
import { getSetting } from "@/server/services/settings";
import { audit } from "@/server/audit";

export const GET = route(async ({ ctx, req, params }) => {
  const sp = req.nextUrl.searchParams;
  const report = await runReport(ctx, params.key, Object.fromEntries(sp));
  const format = sp.get("format") ?? "json";
  if (format === "json") return report;
  await audit(null, ctx, "report.export", "report", params.key, { after: { format, filters: Object.fromEntries(sp) } });
  const name = `${params.key}-${new Date().toISOString().slice(0, 10)}`;
  if (format === "csv") return new NextResponse(toCsv(report), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}.csv"` } });
  if (format === "xlsx") return new NextResponse(new Uint8Array(await toXlsx(report)), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${name}.xlsx"` } });
  if (format === "pdf") return new NextResponse(new Uint8Array(await toPdf(report, String(await getSetting("company.name")))), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${name}.pdf"` } });
  return report;
});
