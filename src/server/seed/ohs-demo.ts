/**
 * Demonstration OHS documents (fictional content, generated as PDFs).
 * Idempotent: does nothing if any OHS document already exists.
 */
import type { PrismaClient } from "@prisma/client";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { systemCtx } from "../auth/context";
import { createOhsDocument, addOhsVersion, type OhsMeta } from "../services/ohs";
import { addDays, todayJm } from "@/lib/dates";

async function pdf(title: string, paragraphs: string[]): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let page = doc.addPage([595, 842]);
  let y = 790;
  page.drawText("PACROTEK – DEMONSTRATION DOCUMENT (fictional)", { x: 50, y: 815, size: 8, font, color: rgb(0.5, 0.5, 0.5) });
  page.drawText(title, { x: 50, y, size: 15, font: bold }); y -= 30;
  for (const p of paragraphs) {
    const words = p.split(" "); let line = "";
    const flush = () => { if (y < 60) { page = doc.addPage([595, 842]); y = 790; } page.drawText(line, { x: 50, y, size: 10, font }); y -= 14; line = ""; };
    for (const w of words) { if (font.widthOfTextAtSize(line + " " + w, 10) > 495) flush(); line = line ? `${line} ${w}` : w; }
    if (line) flush();
    y -= 8;
  }
  return Buffer.from(await doc.save());
}

export async function seedOhsDemo(prisma: PrismaClient) {
  if ((await prisma.ohsDocument.count()) > 0) return { created: 0 };
  const ohsUser = await prisma.user.findFirst({ where: { email: "ohs@demo.pacrotek.local" } });
  const owner = ohsUser ?? (await prisma.user.findFirst({ where: { roles: { some: { role: { key: "MANAGING_DIRECTOR" } } } } }));
  if (!owner) return { created: 0 };
  const ctx = { ...systemCtx(owner.id), isSystem: false, name: owner.name };
  const today = todayJm();
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const sites = await prisma.site.findMany({ take: 3, orderBy: { siteCode: "asc" }, select: { id: true, siteCode: true } });
  const project = await prisma.project.findFirst({ where: { name: { contains: "Antenna" } }, select: { id: true } });
  const emp = await prisma.employee.findFirst({ where: { department: "Field Operations" }, select: { id: true, firstName: true, lastName: true } });

  const base: Omit<OhsMeta, "title" | "type"> = { description: null, tags: [], confidential: false, siteId: null, projectId: null, workOrderId: null, employeeId: null, ownerId: owner.id, effectiveDate: iso(addDays(today, -120)), reviewDate: null };
  const items: Array<[Partial<OhsMeta> & Pick<OhsMeta, "title" | "type">, string[]]> = [
    [{ title: "OHS policy statement", type: "POLICY", tags: ["policy", "commitment"], reviewDate: iso(addDays(today, 240)), description: "Company commitment to safe work for employees, contractors and the public." },
      ["Pacrotek is committed to preventing injury and ill health in all field operations across Jamaica.", "Every person has the authority to stop work they believe is unsafe. No job is so urgent that it cannot be done safely.", "Contractors are held to the same safety standards as employees. Incidents and near misses must be reported the same day."]],
    [{ title: "Work at height and tower climbing procedure", type: "PROCEDURE", tags: ["work at height", "climbing", "harness", "rescue"], reviewDate: iso(addDays(today, 180)), description: "Minimum requirements before and during any climb above 2 metres." },
      ["Scope: all tower, monopole, rooftop and mast work above 2 metres.", "Before climbing: confirm a valid climbing certificate and rescue at height certificate, complete the pre-climb checklist and inspect the full-body harness, lanyards and fall arrest device. Remove from service any harness with cut webbing or damaged stitching.", "Maintain 100% tie-off at all times using twin lanyards. A minimum of two trained climbers must be on site and a rescue kit must be at the base of the structure.", "Stop climbing when sustained wind speed exceeds 40 km/h, during rain on painted steel, or when lightning is within 10 km. Apply the 30/30 rule: wait 30 minutes after the last thunder.", "Establish an exclusion zone below the work area and use tool lanyards to prevent dropped objects."]],
    [{ title: "Tower rescue plan", type: "EMERGENCY_PLAN", tags: ["rescue", "emergency", "work at height"], reviewDate: iso(addDays(today, -10)), description: "Rescue of a suspended or injured climber within 10 minutes." },
      ["Suspension trauma can become life-threatening within minutes. A rescue must begin immediately and the casualty brought to the ground within 10 minutes.", "The rescue climber uses the pre-rigged rescue kit and descender. The ground person calls emergency services on 110 and gives the site ID and GPS coordinates.", "Nearest hospitals and access routes are listed on the site safety sheet."]],
    [{ title: "Risk assessment – antenna and RRU installation", type: "RISK_ASSESSMENT", tags: ["rru", "antenna", "lifting", "rf exposure"], siteId: sites[0]?.id ?? null, projectId: project?.id ?? null, reviewDate: iso(addDays(today, 20)) },
      ["Hazards: falls from height, dropped objects, manual handling of RRUs up to 25 kg, RF exposure from live sectors, electrical shock from DC power.", "Controls: 100% tie-off, exclusion zone, rope and pulley lifting with tag lines, RF shutdown confirmed with the operator NOC before working in front of live antennas, isolation and lock-out of the DC power plant.", "Residual risk: medium. Review after any incident or change in method."]],
    [{ title: "Method statement – microwave link installation", type: "METHOD_STATEMENT", tags: ["microwave", "alignment", "rigging"] },
      ["Sequence: site induction, toolbox talk, mount installation, dish hoisting with gin pole, coarse alignment, fine alignment using RSL readings, weatherproofing of connectors, cable dressing and earthing.", "Dishes above 0.6 m require a second rigger and a tag line. Do not hoist in wind above 30 km/h."]],
    [{ title: "Hot work permit", type: "PERMIT_TO_WORK", tags: ["hot work", "welding", "fire"], reviewDate: iso(addDays(today, 300)) },
      ["Required for welding, cutting, grinding or any open flame on or near telecommunications structures and shelters.", "A fire extinguisher must be within reach, combustibles removed within 10 metres, and a fire watch maintained for 30 minutes after work ends."]],
    [{ title: "Toolbox talk – heat stress and hydration", type: "TOOLBOX_TALK", tags: ["heat", "hydration", "toolbox"] },
      ["Jamaica's midday heat can cause heat exhaustion and heat stroke, especially when climbing in full PPE.", "Drink water every 20 minutes, take shaded rest breaks, schedule heavy climbing for the morning and watch colleagues for confusion, dizziness or stopping sweating."]],
    [{ title: "Safety data sheet – cable pulling lubricant", type: "SAFETY_DATA_SHEET", tags: ["sds", "chemical", "fibre"], reviewDate: iso(addDays(today, 400)) },
      ["Product: water-based cable pulling lubricant (demo product).", "First aid: eye contact – rinse with water for 15 minutes. Skin contact – wash with soap and water.", "Storage: keep container closed, store between 5 and 40 degrees Celsius. Not classified as hazardous."]],
    [{ title: "Monthly harness and lanyard inspection checklist", type: "INSPECTION", tags: ["harness", "inspection", "ppe"], reviewDate: iso(addDays(today, 12)) },
      ["Check webbing for cuts, burns and chemical damage; stitching intact; buckles and D-rings free of cracks and corrosion; energy absorber pack not deployed; inspection label legible.", "Any failed item is tagged DO NOT USE and removed from service. Record serial numbers of all harnesses inspected."]],
    [{ title: "Incident report – dropped object near miss", type: "INCIDENT_REPORT", tags: ["near miss", "dropped object"], confidential: true, siteId: sites[1]?.id ?? null, employeeId: emp?.id ?? null },
      ["A spanner fell approximately 25 metres from the tower platform and landed inside the exclusion zone. No injury.", "Immediate cause: tool not tethered. Corrective action: tool lanyards issued to all climbers and checked at the pre-climb briefing.", "Witness statements and medical check notes are attached to the original report (demo)."]],
  ];
  if (emp) items.push([{ title: `Rescue at height certificate – ${emp.firstName} ${emp.lastName}`, type: "CERTIFICATE", tags: ["certificate", "rescue", "training"], employeeId: emp.id, effectiveDate: iso(addDays(today, -700)), reviewDate: iso(addDays(today, 25)) },
    [`This certifies that ${emp.firstName} ${emp.lastName} completed rescue at height training (demo certificate).`, "Valid for two years from the date of issue."]]);

  let first: string | null = null;
  for (const [m, text] of items) {
    const meta = { ...base, ...m } as OhsMeta;
    const data = await pdf(m.title, text);
    const o = await createOhsDocument(ctx, meta, { name: `${m.title.replace(/[^\w ]+/g, "").replace(/ +/g, "-").toLowerCase()}.pdf`, type: "application/pdf", data });
    first ??= m.type === "PROCEDURE" ? o.id : null;
  }
  if (first) {
    const data = await pdf("Work at height and tower climbing procedure (rev. 2)", [...items[1][1], "Revision 2: added the lightning 30/30 rule and the requirement for tool lanyards on every climb."]);
    await addOhsVersion(ctx, first, { name: "work-at-height-procedure-rev2.pdf", type: "application/pdf", data }, "Annual review – lightning rule and tool lanyards added");
  }
  return { created: items.length };
}
