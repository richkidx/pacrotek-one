import { describe, it, expect, beforeAll } from "vitest";
import JSZip from "jszip";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { prisma, resetDb, userCtx } from "../helpers";
import {
  createOhsDocument, addOhsVersion, updateOhsDocument, setOhsArchived, getOhsDocument, openOhsVersion, searchOhsDocuments,
  canOpenOhsFile, toPrefixQuery, ohsMetaSchema, type OhsMeta,
} from "@/server/services/ohs";
import { extractText } from "@/server/text-extract";
import type { Ctx } from "@/server/auth/context";

async function pdf(text: string) {
  const d = await PDFDocument.create(); const f = await d.embedFont(StandardFonts.Helvetica);
  d.addPage().drawText(text, { x: 40, y: 700, size: 11, font: f });
  return { name: "doc.pdf", type: "application/pdf", data: Buffer.from(await d.save()) };
}
async function docx(paragraphs: string[]) {
  const z = new JSZip();
  z.file("[Content_Types].xml", "<Types/>");
  z.file("word/document.xml", `<w:document><w:body>${paragraphs.map((p) => `<w:p><w:r><w:t>${p}</w:t></w:r></w:p>`).join("")}</w:body></w:document>`);
  return Buffer.from(await z.generateAsync({ type: "nodebuffer" }));
}
const meta = (m: Partial<OhsMeta> & Pick<OhsMeta, "title" | "type">): OhsMeta => ohsMetaSchema.parse({ tags: [], confidential: false, ...m });

let ohs: Ctx, tech: Ctx, finance: Ctx, hr: Ctx, portal: Ctx, pm: Ctx;
let procId: string, incidentId: string;
beforeAll(async () => {
  await resetDb();
  [ohs, tech, finance, hr, portal, pm] = await Promise.all(["OHS_OFFICER", "FIELD_TECHNICIAN", "FINANCE_OFFICER", "HR_OFFICER", "CUSTOMER_PORTAL", "PROJECT_MANAGER"].map((r) => userCtx(r)));
  procId = (await createOhsDocument(ohs, meta({ title: "Work at height procedure", type: "PROCEDURE", tags: ["climbing"] }), await pdf("Inspect the full body harness before every climb. Lightning stops work."))).id;
  incidentId = (await createOhsDocument(ohs, meta({ title: "Incident report – hand injury", type: "INCIDENT_REPORT", confidential: true }), await pdf("Medical treatment at clinic. Laceration to left hand."))).id;
});

describe("OHS document library", () => {
  it("numbers documents by type and indexes the PDF text", async () => {
    const d = await prisma.ohsDocument.findUniqueOrThrow({ where: { id: procId } });
    expect(d.number).toBe("OHS-PRO-0001");
    expect(d.contentText).toContain("harness");
    const v = await prisma.ohsDocumentVersion.findFirstOrThrow({ where: { ohsDocumentId: procId } });
    expect(v.textExtracted).toBe(true);
  });

  it("finds documents by words inside the file, with prefix matching and highlighted snippets", async () => {
    const { rows } = await searchOhsDocuments(tech, { q: "harn insp" });
    expect(rows.map((r) => r.id)).toEqual([procId]);
    expect(rows[0].snippet).toMatch(/⟦harness⟧/i);
    expect((await searchOhsDocuments(tech, { q: "OHS-PRO" })).rows.map((r) => r.id)).toEqual([procId]);
    expect((await searchOhsDocuments(tech, { q: "unrelated zebra" })).rows).toHaveLength(0);
  });

  it("treats search input as data, not tsquery syntax", async () => {
    expect(toPrefixQuery("a & b | !c:* ')")).toBe("a:* & b:* & c:*");
    expect(toPrefixQuery("&|!()")).toBeNull();
    await expect(searchOhsDocuments(tech, { q: "'); DROP TABLE ohs_documents; --" })).resolves.toBeTruthy();
    await expect(searchOhsDocuments(tech, { q: "&|!():*" })).resolves.toBeTruthy();
  });

  it("hides confidential documents from roles without ohs.confidential – in search, detail and file links", async () => {
    expect((await searchOhsDocuments(tech, { q: "laceration" })).rows).toHaveLength(0);
    expect((await searchOhsDocuments(finance, { status: "ALL" })).rows.map((r) => r.id)).not.toContain(incidentId);
    await expect(getOhsDocument(tech, incidentId)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(openOhsVersion(finance, incidentId)).rejects.toMatchObject({ code: "NOT_FOUND" });
    const v = await prisma.ohsDocumentVersion.findFirstOrThrow({ where: { ohsDocumentId: incidentId } });
    expect(await canOpenOhsFile(tech, v.documentId)).toBe(false);
    expect(await canOpenOhsFile(hr, v.documentId)).toBe(true);
    expect((await searchOhsDocuments(hr, { q: "laceration" })).rows.map((r) => r.id)).toEqual([incidentId]);
  });

  it("logs every opening of a confidential document", async () => {
    const url = await openOhsVersion(hr, incidentId);
    expect(url).toMatch(/^\/api\/documents\/.+\/download\?exp=/);
    expect(await prisma.auditLog.count({ where: { action: "ohs.document.open", entityId: incidentId, userId: hr.userId } })).toBe(1);
  });

  it("enforces write permissions on the server", async () => {
    await expect(createOhsDocument(tech, meta({ title: "Tech upload", type: "OTHER" }), await pdf("x"))).rejects.toMatchObject({ code: "FORBIDDEN" });
    // PM can write but not confidential documents.
    await expect(createOhsDocument(pm, meta({ title: "PM incident", type: "INCIDENT_REPORT", confidential: true }), await pdf("x"))).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(updateOhsDocument(pm, incidentId, meta({ title: "Renamed", type: "INCIDENT_REPORT" }))).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(searchOhsDocuments(portal, {})).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("keeps every version, searches the current one, and blocks changes to history", async () => {
    const z = await docx(["Revision two.", "Rescue kit must be at the tower base &amp; checked daily."]);
    const r = await addOhsVersion(ohs, procId, { name: "rev2.docx", type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", data: z }, "Annual review");
    expect(r.version).toBe(2);
    const d = await getOhsDocument(tech, procId);
    expect(d.versions.map((v) => v.version)).toEqual([2, 1]);
    expect((await searchOhsDocuments(tech, { q: "rescue kit" })).rows.map((x) => x.id)).toEqual([procId]);
    expect((await searchOhsDocuments(tech, { q: "lightning" })).rows).toHaveLength(0); // old text no longer current
    await expect(prisma.ohsDocumentVersion.deleteMany({ where: { ohsDocumentId: procId } })).rejects.toThrow(/OHS_VERSION_IMMUTABLE/);
  });

  it("archives with a reason, drops archived documents from the default search, and restores", async () => {
    await expect(setOhsArchived(ohs, procId, true, "")).rejects.toMatchObject({ code: "VALIDATION" });
    await setOhsArchived(ohs, procId, true, "Superseded");
    expect((await searchOhsDocuments(tech, { q: "rescue" })).rows).toHaveLength(0);
    expect((await searchOhsDocuments(tech, { q: "rescue", status: "ARCHIVED" })).rows).toHaveLength(1);
    await expect(addOhsVersion(ohs, procId, await pdf("x"), null)).rejects.toMatchObject({ code: "CONFLICT" });
    await setOhsArchived(ohs, procId, false, "Reinstated");
    expect((await prisma.ohsDocument.findUniqueOrThrow({ where: { id: procId } })).status).toBe("ACTIVE");
  });

  it("filters by review / expiry date", async () => {
    const today = new Date().toISOString().slice(0, 10);
    const past = new Date(Date.now() - 5 * 864e5).toISOString().slice(0, 10);
    const soon = new Date(Date.now() + 10 * 864e5).toISOString().slice(0, 10);
    const a = await createOhsDocument(ohs, meta({ title: "Overdue plan", type: "EMERGENCY_PLAN", reviewDate: past }), await pdf("plan"));
    const b = await createOhsDocument(ohs, meta({ title: "Cert", type: "CERTIFICATE", reviewDate: soon, effectiveDate: today }), await pdf("cert"));
    expect((await searchOhsDocuments(tech, { review: "overdue" })).rows.map((r) => r.id)).toEqual([a.id]);
    expect((await searchOhsDocuments(tech, { review: "due" })).rows.map((r) => r.id)).toEqual([b.id]);
  });

  it("rejects files whose content does not match their type and leaves no record", async () => {
    const before = await prisma.ohsDocument.count();
    await expect(createOhsDocument(ohs, meta({ title: "Fake", type: "OTHER" }), { name: "x.pdf", type: "application/pdf", data: Buffer.from("not a pdf") })).rejects.toMatchObject({ code: "VALIDATION" });
    expect(await prisma.ohsDocument.count()).toBe(before);
  });

  it("accepts the form's blank optional fields as 'none'", () => {
    const m = ohsMetaSchema.parse({ title: "Form doc", type: "OTHER", description: "", tags: [], confidential: false, siteId: "", projectId: "", workOrderId: "", employeeId: "", ownerId: "", effectiveDate: "", reviewDate: "" });
    expect([m.siteId, m.projectId, m.workOrderId, m.employeeId, m.ownerId, m.effectiveDate, m.reviewDate, m.description]).toEqual([null, null, null, null, null, null, null, null]);
    expect(() => ohsMetaSchema.parse({ title: "Bad dates", type: "OTHER", effectiveDate: "2026-05-01", reviewDate: "2026-04-01" })).toThrow(/Review/);
  });

  it("extracts text from CSV and ignores images", async () => {
    expect(await extractText("text/csv", Buffer.from("item,check\nharness,ok"))).toContain("harness");
    expect(await extractText("image/png", Buffer.from([0x89, 0x50]))).toBeNull();
  });
});
