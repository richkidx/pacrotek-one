/**
 * Plain-text extraction for search indexing (OHS library). The text is only
 * ever stored and matched as data: it is never executed, rendered as HTML or
 * passed to an AI model. Images are not OCR'd. Failures return null so an
 * upload never fails because its text could not be read.
 */
const MAX_CHARS = 500_000;
const TIMEOUT_MS = 15_000;

function clean(s: string): string {
  return s.replace(/\u0000/g, "").replace(/[ \t\f\v]+/g, " ").replace(/\s*\n\s*/g, "\n").trim().slice(0, MAX_CHARS);
}

function decodeXml(s: string): string {
  return s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_m, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, "&");
}

async function pdfText(buf: Buffer): Promise<string> {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(new Uint8Array(buf));
  const { text } = await extractText(pdf, { mergePages: true });
  return Array.isArray(text) ? text.join("\n") : text;
}

async function docxText(buf: Buffer): Promise<string> {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(buf);
  const parts = Object.keys(zip.files).filter((n) => /^word\/(document|header\d*|footer\d*)\.xml$/.test(n)).sort();
  let out = "";
  for (const n of parts) {
    const xml = await zip.file(n)!.async("string");
    out += decodeXml(xml.replace(/<w:tab\/>/g, " ").replace(/<\/w:p>|<w:br\/>/g, "\n").replace(/<[^>]+>/g, "")) + "\n";
    if (out.length > MAX_CHARS) break;
  }
  return out;
}

async function xlsxText(buf: Buffer): Promise<string> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await wb.xlsx.load(buf as any);
  const lines: string[] = [];
  wb.eachSheet((ws) => {
    lines.push(ws.name);
    ws.eachRow((row) => { lines.push((row.values as unknown[]).slice(1).map((v) => (v && typeof v === "object" ? ("text" in v ? String((v as { text: unknown }).text) : "result" in v ? String((v as { result: unknown }).result ?? "") : "") : String(v ?? ""))).join(" ")); });
  });
  return lines.join("\n");
}

export async function extractText(mimeType: string, buf: Buffer): Promise<string | null> {
  const work = (async () => {
    switch (mimeType) {
      case "application/pdf": return pdfText(buf);
      case "application/vnd.openxmlformats-officedocument.wordprocessingml.document": return docxText(buf);
      case "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": return xlsxText(buf);
      case "text/csv": return buf.toString("utf8");
      default: return null;
    }
  })();
  try {
    const text = await Promise.race([work, new Promise<null>((r) => setTimeout(() => r(null), TIMEOUT_MS))]);
    if (text == null) return null;
    const c = clean(text);
    return c.length ? c : null;
  } catch (e) {
    console.warn("[text-extract] could not read text:", (e as Error).message);
    return null;
  }
}
