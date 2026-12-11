/**
 * PACROTEK ONE demonstration data.
 *
 * ALL DATA CREATED HERE IS FICTIONAL DEMONSTRATION DATA. Customer names carry a
 * "(DEMO)" suffix; people, amounts, sites, POs and invoices are invented. Rate
 * card entries from the development brief are seeded as PENDING VERIFICATION and
 * must be confirmed by management before production use.
 *
 * Transactional records are created through the application's own services so
 * that every derived status is produced by the real business rules.
 */
import { PrismaClient, type Parish } from "@prisma/client";
import { seedBase } from "../src/server/seed/base";
import { hashPassword } from "../src/server/auth/password";
import { systemCtx, type Ctx } from "../src/server/auth/context";
import { createCustomer, addContact, addContract } from "../src/server/services/customers";
import { createProject, addTask } from "../src/server/services/projects";
import { createWorkOrder, transitionWorkOrder, assignTeam, allocatePurchaseOrder } from "../src/server/services/workorders";
import { createPurchaseOrder } from "../src/server/services/purchase-orders";
import { createInvoice, issueInvoice } from "../src/server/services/invoices";
import { recordPayment, verifyPayment } from "../src/server/services/payments";
import { submitExpense, decideExpense } from "../src/server/services/expenses";
import { createRateCard, verifyRateVersion } from "../src/server/services/ratecards";
import { addDays, addMonths, startOfMonth, todayJm } from "../src/lib/dates";
import { D } from "../src/lib/money";
import { seedOhsDemo } from "../src/server/seed/ohs-demo";

const prisma = new PrismaClient();
const PASSWORD = process.env.DEMO_PASSWORD || "Pacrotek!Demo2026";
const iso = (d: Date) => d.toISOString().slice(0, 10);

// Deterministic PRNG so the demo is reproducible.
let s = 20261210;
const rnd = () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
const between = (a: number, b: number) => Math.round(a + rnd() * (b - a));

const PARISH_CENTRES: Record<Parish, [number, number, string]> = {
  KINGSTON: [17.97, -76.79, "KGN"], ST_ANDREW: [18.03, -76.77, "STA"], ST_THOMAS: [17.93, -76.42, "STT"], PORTLAND: [18.15, -76.48, "POR"],
  ST_MARY: [18.33, -76.89, "STM"], ST_ANN: [18.40, -77.20, "SAN"], TRELAWNY: [18.43, -77.62, "TRE"], ST_JAMES: [18.45, -77.88, "SJA"],
  HANOVER: [18.40, -78.13, "HAN"], WESTMORELAND: [18.25, -78.13, "WES"], ST_ELIZABETH: [18.05, -77.75, "SEL"],
  MANCHESTER: [18.04, -77.50, "MAN"], CLARENDON: [17.97, -77.24, "CLA"], ST_CATHERINE: [18.00, -76.98, "SCA"],
};

async function main() {
  const force = process.argv.includes("--force");
  await seedBase(prisma);
  if ((await prisma.customer.count()) > 0 && !force) {
    console.log("Demo data already present – skipping (use `npm run db:reset` to rebuild).");
    return;
  }
  const today = todayJm();
  console.log("Seeding PACROTEK ONE demonstration data…");

  // ── Settings & exchange rates (DEMO values) ──
  await prisma.systemSetting.upsert({ where: { key: "company.name" }, create: { key: "company.name", value: "Pacrotek Limited" }, update: {} });
  for (let m = -15; m <= 0; m++) {
    const d = addMonths(startOfMonth(today), m);
    await prisma.exchangeRate.upsert({ where: { fromCurrency_toCurrency_effectiveDate: { fromCurrency: "USD", toCurrency: "JMD", effectiveDate: d } }, create: { fromCurrency: "USD", toCurrency: "JMD", rate: D(155.2 + (m + 15) * 0.18).toDecimalPlaces(4), effectiveDate: d, source: "DEMO" }, update: {} });
    await prisma.exchangeRate.upsert({ where: { fromCurrency_toCurrency_effectiveDate: { fromCurrency: "EUR", toCurrency: "JMD", effectiveDate: d } }, create: { fromCurrency: "EUR", toCurrency: "JMD", rate: D(167.5 + (m + 15) * 0.21).toDecimalPlaces(4), effectiveDate: d, source: "DEMO" }, update: {} });
  }

  // ── Employees (fictional) ──
  const people: Array<[string, string, string, string, boolean]> = [
    ["Andrea", "Campbell", "Managing Director", "Management", false],
    ["Marcus", "Reid", "Operations Manager", "Operations", false],
    ["Sasha", "Bennett", "Project Manager", "Operations", false],
    ["Kerry-Ann", "Morgan", "Finance Officer", "Finance", false],
    ["Delroy", "Grant", "HR Officer", "Human Resources", false],
    ["Tanisha", "Brown", "OHS Officer", "OHS", false],
    ["Omar", "Williams", "QA Inspector", "Quality", false],
    ["Jermaine", "Clarke", "Team Leader – Drive Test", "Field Operations", false],
    ["Kemar", "Thompson", "Drive Tester", "Field Operations", false],
    ["Rohan", "Francis", "Team Leader – Installation", "Field Operations", false],
    ["Dwayne", "Henry", "Field Technician", "Field Operations", false],
    ["Shane", "Lewis", "Rigger", "Field Operations", false],
    ["Craig", "Palmer", "Drive Tester", "Field Operations", true],
    ["Nicholas", "Edwards", "Field Technician", "Field Operations", true],
    ["Garfield", "Spence", "Rigger", "Field Operations", true],
    ["Romaine", "Walker", "Field Technician", "Field Operations", false],
  ];
  const emp: Record<string, string> = {};
  let n = 1;
  for (const [first, last, title, dept, contractor] of people) {
    const e = await prisma.employee.create({
      data: {
        employeeNumber: `EMP-${String(n++).padStart(3, "0")}`, firstName: first, lastName: last, jobTitle: title, department: dept,
        email: `${first.toLowerCase().replace(/[^a-z]/g, "")}.${last.toLowerCase()}@demo.pacrotek.local`, phone: `876-555-${String(1000 + n).slice(-4)}`,
        employmentType: contractor ? "CONTRACT" : "FULL_TIME", isContractor: contractor,
        salary: contractor ? null : D(between(180, 650) * 1000), payRate: contractor ? D(between(12, 22) * 1000) : null, payRateUnit: contractor ? "PER_SITE" : null,
        skills: dept === "Field Operations" ? ["Working at height", "Drive testing", "RF basics"].slice(0, between(1, 3)) : [],
        emergencyContact: "Demo contact 876-555-0000", hireDate: addDays(today, -between(200, 2000)), isDemo: true,
        ...(contractor ? { contractor: { create: { companyName: `${last} Field Services (DEMO)` } } } : {}),
      },
    });
    emp[`${first} ${last}`] = e.id;
    if (dept === "Field Operations") {
      await prisma.certification.createMany({ data: [
        { employeeId: e.id, name: "Working at Height", issuer: "Demo Training Institute", issuedDate: addDays(today, -400), expiryDate: addDays(today, between(-10, 380)) },
        { employeeId: e.id, name: "First Aid", issuer: "Demo Red Cross", issuedDate: addDays(today, -300), expiryDate: addDays(today, between(15, 700)) },
      ] });
    }
  }

  // ── Users: one per role ──
  const hash = await hashPassword(PASSWORD);
  const roleIds = new Map((await prisma.role.findMany()).map((r) => [r.key, r.id]));
  const users: Record<string, string> = {};
  const mkUser = async (key: string, email: string, name: string, roles: string[], extra: { employeeId?: string; customerId?: string } = {}) => {
    const u = await prisma.user.create({ data: { email, name, passwordHash: hash, ...extra, roles: { create: roles.map((r) => ({ roleId: roleIds.get(r)! })) } } });
    users[key] = u.id;
    return u;
  };
  await mkUser("md", "md@demo.pacrotek.local", "Andrea Campbell", ["MANAGING_DIRECTOR"], { employeeId: emp["Andrea Campbell"] });
  await mkUser("admin", "admin@demo.pacrotek.local", "System Administrator", ["SYSTEM_ADMIN"]);
  await mkUser("ops", "ops@demo.pacrotek.local", "Marcus Reid", ["OPERATIONS_MANAGER"], { employeeId: emp["Marcus Reid"] });
  await mkUser("pm", "pm@demo.pacrotek.local", "Sasha Bennett", ["PROJECT_MANAGER"], { employeeId: emp["Sasha Bennett"] });
  await mkUser("finance", "finance@demo.pacrotek.local", "Kerry-Ann Morgan", ["FINANCE_OFFICER"], { employeeId: emp["Kerry-Ann Morgan"] });
  await mkUser("hr", "hr@demo.pacrotek.local", "Delroy Grant", ["HR_OFFICER"], { employeeId: emp["Delroy Grant"] });
  await mkUser("ohs", "ohs@demo.pacrotek.local", "Tanisha Brown", ["OHS_OFFICER"], { employeeId: emp["Tanisha Brown"] });
  await mkUser("qa", "qa@demo.pacrotek.local", "Omar Williams", ["QA_INSPECTOR"], { employeeId: emp["Omar Williams"] });
  await mkUser("lead", "lead@demo.pacrotek.local", "Jermaine Clarke", ["TEAM_LEADER"], { employeeId: emp["Jermaine Clarke"] });
  await mkUser("tester", "tester@demo.pacrotek.local", "Kemar Thompson", ["DRIVE_TESTER"], { employeeId: emp["Kemar Thompson"] });
  await mkUser("tech", "tech@demo.pacrotek.local", "Dwayne Henry", ["FIELD_TECHNICIAN"], { employeeId: emp["Dwayne Henry"] });
  await mkUser("contractor", "contractor@demo.pacrotek.local", "Craig Palmer", ["CONTRACTOR"], { employeeId: emp["Craig Palmer"] });

  const md = systemCtx(users.md);
  const as = (key: string): Ctx => ({ ...systemCtx(users[key]), name: key });
  const finance = as("finance"), ops = as("ops");

  // ── Teams & vehicles ──
  const team = async (name: string, leader: string, members: string[], specialty: string, baseParish: Parish) =>
    (await prisma.team.create({ data: { name, leaderId: emp[leader], specialty, baseParish, members: { create: [leader, ...members].map((m) => ({ employeeId: emp[m], role: m === leader ? "Leader" : "Member" })) } } })).id;
  const T = {
    dtA: await team("Drive Test Team A", "Jermaine Clarke", ["Kemar Thompson"], "Drive testing", "ST_ANDREW"),
    dtB: await team("Drive Test Team B", "Craig Palmer", ["Romaine Walker"], "Drive testing", "ST_JAMES"),
    inst1: await team("Installation Crew 1", "Rohan Francis", ["Dwayne Henry", "Nicholas Edwards"], "RAN / antenna installation", "KINGSTON"),
    rig: await team("Rigging Crew", "Shane Lewis", ["Garfield Spence"], "Tower rigging & audits", "ST_CATHERINE"),
    inst2: await team("Indoor & Fibre Crew", "Romaine Walker", ["Nicholas Edwards"], "Indoor & fibre", "ST_JAMES"),
  };
  const veh = async (registration: string, make: string, model: string, year: number, driver: string, status: "AVAILABLE" | "MAINTENANCE" = "AVAILABLE") =>
    (await prisma.vehicle.create({ data: { registration, make, model, year, assignedDriverId: emp[driver], currentMileageKm: between(40, 180) * 1000, fuelType: "Diesel", insuranceExpiry: addDays(today, between(10, 300)), fitnessExpiry: addDays(today, between(5, 300)), registrationExpiry: addDays(today, between(30, 330)), nextServiceDate: addDays(today, between(-3, 60)), status, isDemo: true } })).id;
  const V = {
    hilux1: await veh("PD 4521 (DEMO)", "Toyota", "Hilux", 2021, "Jermaine Clarke"),
    hilux2: await veh("PE 1187 (DEMO)", "Toyota", "Hilux", 2022, "Craig Palmer"),
    navara: await veh("PC 9034 (DEMO)", "Nissan", "Navara", 2019, "Rohan Francis"),
    hiace: await veh("PF 2210 (DEMO)", "Toyota", "HiAce", 2020, "Shane Lewis"),
    dmax: await veh("PB 7765 (DEMO)", "Isuzu", "D-Max", 2018, "Romaine Walker", "MAINTENANCE"),
  };

  // ── Service types ──
  const st = new Map((await prisma.serviceType.findMany()).map((x) => [x.code, x.id]));

  // ── Customers (DEMO) ──
  const cust = async (name: string, currency: "JMD" | "USD", terms: number, contact: string, req: string) => {
    const c = await createCustomer(md, { name: `${name} (DEMO)`, billingAddress: "Demo address, Kingston, Jamaica", taxRegistration: `DEMO-TRN-${between(100, 999)}-${between(100, 999)}`, country: "Jamaica", preferredCurrency: currency, paymentTermsDays: terms, email: `ap@${name.toLowerCase().replace(/[^a-z]/g, "")}.demo`, phone: "876-555-0100", requirements: req, internalNotes: "Demonstration record – fictional figures." });
    await prisma.customer.update({ where: { id: c.id }, data: { isDemo: true } });
    await addContact(md, c.id, { name: contact, title: "Procurement Lead (demo)", email: `procurement@${name.toLowerCase().replace(/[^a-z]/g, "")}.demo`, phone: "876-555-0101", isPrimary: true });
    await addContact(md, c.id, { name: "Accounts Payable (demo)", title: "AP", email: `ap@${name.toLowerCase().replace(/[^a-z]/g, "")}.demo`, phone: null, isPrimary: false });
    return c;
  };
  const C = {
    digicel: await cust("Digicel", "JMD", 45, "Demo Contact A", "Acceptance via signed SSV report; site access requests 48h in advance."),
    ericsson: await cust("Ericsson", "USD", 60, "Demo Contact B", "Cluster reports in vendor template; PO required before mobilisation."),
    huawei: await cust("Huawei", "USD", 45, "Demo Contact C", "Photos before/after for every sector; QA checklist sign-off."),
    mbx: await cust("MBX Telecommunications", "JMD", 30, "Demo Contact D", "Invoices must quote PO and site ID."),
    bright: await cust("Brightcomms", "JMD", 30, "Demo Contact E", "Indoor works after hours only."),
    pti: await cust("Phoenix Tower International", "USD", 30, "Demo Contact F", "Tower climbs require PTI permit-to-work."),
  };
  const contracts: Record<string, string> = {};
  for (const [k, c] of Object.entries(C)) {
    const ct = await addContract(md, c.id, { reference: `MSA-${k.toUpperCase()}-2025`, title: "Master Services Agreement (demo)", startDate: iso(addDays(today, -500)), endDate: iso(addDays(today, k === "mbx" ? 45 : between(120, 500))), value: null, currency: c.preferredCurrency as "JMD", renewalNoticeDays: 60, notes: "Demo contract" });
    contracts[k] = ct.id;
  }

  // ── Rate cards ──  (brief examples → PENDING VERIFICATION; others demo-verified)
  const rc = async (name: string, rateType: "CUSTOMER_BILLING" | "CONTRACTOR_PAYMENT", service: string, unit: "PER_SITE" | "PER_WEEK" | "PER_CLUSTER", amount: string, currency: "JMD" | "USD", extra: Record<string, unknown> = {}, verify = true) => {
    const card = await createRateCard(finance, { name, rateType, serviceTypeId: st.get(service)!, unit, amount, currency, effectiveFrom: iso(addDays(today, -420)), customerId: null, contractId: null, parish: null, minBands: null, maxBands: null, minSectors: null, maxSectors: null, minSites: null, maxSites: null, notes: verify ? "Demo rate (fictional)." : "Example from development brief – requires management verification before production use.", ...extra } as never);
    await prisma.rateCard.update({ where: { id: card.id }, data: { isDemo: true } });
    if (verify) await verifyRateVersion(md, card.versions[0].id, "VERIFIED");
    return card;
  };
  for (const svc of ["SST", "SSV"]) {
    await rc(`${svc} 1–4 bands (example)`, "CUSTOMER_BILLING", svc, "PER_SITE", "38000", "JMD", { minBands: 1, maxBands: 4 }, false);
    await rc(`${svc} 5–8 bands (example)`, "CUSTOMER_BILLING", svc, "PER_SITE", "60000", "JMD", { minBands: 5, maxBands: 8 }, false);
    await rc(`${svc} tester pay 1–4 bands`, "CONTRACTOR_PAYMENT", svc, "PER_SITE", "15000", "JMD", { minBands: 1, maxBands: 4 });
    await rc(`${svc} tester pay 5–8 bands`, "CONTRACTOR_PAYMENT", svc, "PER_SITE", "22000", "JMD", { minBands: 5, maxBands: 8 });
  }
  await rc("Weekly drive testing (example)", "CUSTOMER_BILLING", "BENCHMARK", "PER_WEEK", "2750", "USD", {}, false);
  const clusterCard = await rc("Cluster drive testing (example)", "CUSTOMER_BILLING", "CLUSTER_DT", "PER_CLUSTER", "9500", "USD", {}, false);
  await rc("Cluster tester pay", "CONTRACTOR_PAYMENT", "CLUSTER_DT", "PER_CLUSTER", "250000", "JMD");
  await rc("RAN installation per site", "CUSTOMER_BILLING", "RAN_INSTALL", "PER_SITE", "1800", "USD", { customerId: C.huawei.id });
  await rc("Fibre & power per site", "CUSTOMER_BILLING", "FIBER_POWER", "PER_SITE", "250000", "JMD", { customerId: C.mbx.id });
  await rc("Indoor solution per building", "CUSTOMER_BILLING", "INDOOR", "PER_SITE", "480000", "JMD", { customerId: C.bright.id });
  await rc("Tower audit per site", "CUSTOMER_BILLING", "SITE_SURVEY", "PER_SITE", "650", "USD", { customerId: C.pti.id });
  await rc("Rigging per site", "CUSTOMER_BILLING", "RIGGING", "PER_SITE", "1200", "USD", { customerId: C.pti.id });

  // ── Sites across all 14 parishes ──
  const parishes = Object.keys(PARISH_CENTRES) as Parish[];
  const siteIds: Record<string, string[]> = {};
  const custOrder = [C.digicel, C.digicel, C.ericsson, C.huawei, C.mbx, C.bright, C.pti];
  let sn = 1;
  for (let i = 0; i < 42; i++) {
    const parish = parishes[i % 14];
    const [lat, lng, code] = PARISH_CENTRES[parish];
    const c = custOrder[i % custOrder.length];
    const site = await prisma.site.create({
      data: {
        siteCode: `JM-${code}-${String(sn++).padStart(3, "0")}`, name: `${pick(["Hill", "Bay", "Gardens", "Heights", "Park", "Cross", "Valley", "Town"])} ${code} ${i + 1} (demo)`,
        customerId: c.id, parish, latitude: D(lat + (rnd() - 0.5) * 0.08).toDecimalPlaces(6), longitude: D(lng + (rnd() - 0.5) * 0.1).toDecimalPlaces(6),
        siteType: pick(["Greenfield", "Rooftop", "Greenfield", "Indoor"]), towerType: pick(["Monopole", "Lattice", "Guyed"]), towerHeightM: D(between(18, 60)),
        technologies: ["4G LTE", ...(rnd() > 0.5 ? ["5G NR"] : []), "3G"], frequencyBands: ["B3", "B7", ...(rnd() > 0.5 ? ["B28", "n78"] : [])],
        accessRequirements: "Gate key with landlord (demo)", safetyInfo: "Fall-arrest required above 2m.", isDemo: true,
        sectors: { create: [1, 2, 3].map((k) => ({ sectorNumber: k, azimuthDeg: D(((k - 1) * 120 + between(0, 30)) % 360), mechanicalTilt: D(between(0, 4)), electricalTilt: D(between(2, 8)), bands: ["B3", "B7"] })) },
      },
    });
    (siteIds[c.id] ??= []).push(site.id);
  }

  // ── Projects ──
  const proj = async (name: string, c: { id: string }, svc: string, currency: "JMD" | "USD", value: string, budget: string, startOffset: number, endOffset: number, progress: number, status: "ACTIVE" | "COMPLETED" | "PLANNED", ck: string) => {
    const p = await createProject(md, { name, customerId: c.id, contractId: contracts[ck], contractReference: `MSA-${ck.toUpperCase()}-2025`, projectManagerId: users.pm, serviceTypeId: st.get(svc)!, status, startDate: iso(addDays(today, startOffset)), expectedEndDate: iso(addDays(today, endOffset)), contractValue: value, currency, estimatedBudget: budget, progressPercent: progress, acceptanceStatus: status === "COMPLETED" ? "ACCEPTED" : "PENDING", risks: "Weather delays during hurricane season (demo).", description: "Demonstration project." });
    await prisma.project.update({ where: { id: p.id }, data: { isDemo: true } });
    for (const [i, t] of ["Mobilisation & permits", "Field execution", "Reports & QA", "Customer acceptance"].entries()) {
      await addTask(md, p.id, { title: t, isMilestone: i === 3, status: progress >= (i + 1) * 25 ? "DONE" : progress >= i * 25 ? "IN_PROGRESS" : "TODO", startDate: iso(addDays(today, startOffset + i * 30)), dueDate: iso(addDays(today, startOffset + (i + 1) * 30)), dependsOnId: null });
    }
    return p;
  };
  const P = {
    sst: await proj("Island-wide SST/SSV Programme 2026", C.digicel, "SST", "JMD", "1500000", "650000", -330, 40, 70, "ACTIVE", "digicel"),
    bench: await proj("Network Benchmarking Q3–Q4", C.digicel, "BENCHMARK", "USD", "11000", "3200", -150, 20, 60, "ACTIVE", "digicel"),
    cluster: await proj("RAN Modernisation – Cluster Drive Tests", C.ericsson, "CLUSTER_DT", "USD", "76000", "22000", -300, 60, 75, "ACTIVE", "ericsson"),
    ran: await proj("5G Antenna & RRU Installation – Corporate Area", C.huawei, "RAN_INSTALL", "USD", "16200", "5200", -280, 30, 80, "ACTIVE", "huawei"),
    fibre: await proj("Fibre & Power Installation – St. Catherine", C.mbx, "FIBER_POWER", "JMD", "1500000", "420000", -360, -40, 100, "COMPLETED", "mbx"),
    indoor: await proj("Indoor Coverage Solutions – Montego Bay", C.bright, "INDOOR", "JMD", "1920000", "300000", -200, 45, 55, "ACTIVE", "bright"),
    towers: await proj("Tower Audits & Rigging Programme", C.pti, "SITE_SURVEY", "USD", "6500", "1800", -240, 20, 65, "ACTIVE", "pti"),
  };

  // ── Purchase orders ──
  const po = async (num: string, c: { id: string }, p: { id: string }, currency: "JMD" | "USD", daysAgo: number, items: Array<[string, string, number, string]>, expiry = 365) =>
    createPurchaseOrder(finance, { poNumber: num, customerId: c.id, projectId: p.id, dateReceived: iso(addDays(today, -daysAgo)), expiryDate: iso(addDays(today, -daysAgo + expiry)), currency, notes: "Demo PO", items: items.map(([description, svc, quantity, unitPrice]) => ({ description, serviceTypeId: st.get(svc)!, quantity: String(quantity), unitPrice })) });
  const PO = {
    sst: await po("DGL-PO-2026-0412", C.digicel, P.sst, "JMD", 320, [["SST 1–4 bands", "SST", 6, "38000"], ["SSV 5–8 bands", "SSV", 5, "60000"]]),
    bench: await po("DGL-PO-2026-0788", C.digicel, P.bench, "USD", 140, [["Weekly benchmarking drive test", "BENCHMARK", 4, "2750"]]),
    cluster: await po("ERI-4500087721", C.ericsson, P.cluster, "USD", 290, [["Cluster drive test", "CLUSTER_DT", 6, "9500"]]),
    ran: await po("HW-JM-PO-55102", C.huawei, P.ran, "USD", 270, [["RAN installation per site", "RAN_INSTALL", 8, "1800"]]),
    fibre: await po("MBX/PO/2026/031", C.mbx, P.fibre, "JMD", 350, [["Fibre & power installation per site", "FIBER_POWER", 6, "250000"]]),
    indoor: await po("BC-PO-1193", C.bright, P.indoor, "JMD", 190, [["Indoor coverage solution", "INDOOR", 3, "480000"]]),
    towers: await po("PTI-JM-24-7781", C.pti, P.towers, "USD", 230, [["Tower audit", "SITE_SURVEY", 4, "650"], ["Rigging works", "RIGGING", 2, "1200"]]),
  };

  // ── Work orders through the real workflow ──
  type Stage = "PAID" | "PARTIAL" | "INVOICED" | "OVERDUE" | "READY" | "NO_PO_DONE" | "ACCEPT_PENDING" | "REPORT" | "IN_PROGRESS" | "ASSIGNED" | "APPROVED" | "AWAITING_PO" | "REQUESTED";
  interface WoSpec { p: { id: string }; c: { id: string }; svc: string; currency: "JMD" | "USD"; rate: string; team: string; vehicle?: string; po?: { id: string; items: { id: string }[] }; poItem?: number; stage: Stage; daysAgo: number; bands?: number; scope: string; contractorRate?: string; invoiceRate?: string }
  const specs: WoSpec[] = [];
  const addWos = (base: Omit<WoSpec, "stage" | "daysAgo">, list: Array<[Stage, number]>) => list.forEach(([stage, daysAgo]) => specs.push({ ...base, stage, daysAgo }));
  addWos({ p: P.sst, c: C.digicel, svc: "SST", currency: "JMD", rate: "38000", team: T.dtA, vehicle: V.hilux1, po: PO.sst, poItem: 0, bands: 4, scope: "SST – 4 bands, 3 sectors", contractorRate: "15000" },
    [["PAID", 300], ["PAID", 270], ["PAID", 240], ["PAID", 200], ["INVOICED", 50], ["READY", 12]]);
  addWos({ p: P.sst, c: C.digicel, svc: "SSV", currency: "JMD", rate: "60000", team: T.dtB, vehicle: V.hilux2, po: PO.sst, poItem: 1, bands: 6, scope: "SSV – 6 bands, 3 sectors", contractorRate: "22000" },
    [["PAID", 285], ["PAID", 180], ["PARTIAL", 95], ["NO_PO_DONE", 20], ["ACCEPT_PENDING", 9]]);
  addWos({ p: P.sst, c: C.digicel, svc: "SST", currency: "JMD", rate: "38000", team: T.dtA, vehicle: V.hilux1, bands: 3, scope: "SST – 3 bands (additional sites)", contractorRate: "15000" },
    [["IN_PROGRESS", 0], ["AWAITING_PO", 0], ["REQUESTED", 0]]);
  addWos({ p: P.bench, c: C.digicel, svc: "BENCHMARK", currency: "USD", rate: "2750", team: T.dtB, vehicle: V.hilux2, po: PO.bench, poItem: 0, scope: "Weekly benchmarking – Corporate Area routes" },
    [["PAID", 130], ["PAID", 100], ["INVOICED", 14], ["ASSIGNED", 0]]);
  addWos({ p: P.cluster, c: C.ericsson, svc: "CLUSTER_DT", currency: "USD", rate: "9500", team: T.dtA, vehicle: V.hilux1, po: PO.cluster, poItem: 0, scope: "Cluster drive test – post-swap verification", contractorRate: "250000" },
    [["PAID", 260], ["PAID", 215], ["OVERDUE", 150], ["INVOICED", 70], ["READY", 25], ["APPROVED", 0]]);
  addWos({ p: P.ran, c: C.huawei, svc: "RAN_INSTALL", currency: "USD", rate: "1800", team: T.inst1, vehicle: V.navara, po: PO.ran, poItem: 0, scope: "Install 5G AAU + RRU, 3 sectors" },
    [["PAID", 250], ["PAID", 230], ["PAID", 190], ["PARTIAL", 120], ["OVERDUE", 85], ["REPORT", 6], ["IN_PROGRESS", 0], ["NO_PO_DONE", 30]]);
  addWos({ p: P.fibre, c: C.mbx, svc: "FIBER_POWER", currency: "JMD", rate: "250000", team: T.inst2, po: PO.fibre, poItem: 0, scope: "Fibre backhaul & AC power installation" },
    [["PAID", 330], ["PAID", 300], ["OVERDUE", 160], ["OVERDUE", 120], ["OVERDUE", 75]]);
  addWos({ p: P.indoor, c: C.bright, svc: "INDOOR", currency: "JMD", rate: "480000", team: T.inst2, po: PO.indoor, poItem: 0, scope: "Indoor DAS – hotel property" },
    [["PAID", 170], ["INVOICED", 12], ["IN_PROGRESS", 0], ["AWAITING_PO", 0]]);
  addWos({ p: P.towers, c: C.pti, svc: "SITE_SURVEY", currency: "USD", rate: "650", team: T.rig, vehicle: V.hiace, po: PO.towers, poItem: 0, scope: "Structural tower audit & report" },
    [["PAID", 210], ["PAID", 160], ["INVOICED", 15], ["ACCEPT_PENDING", 8]]);
  addWos({ p: P.towers, c: C.pti, svc: "RIGGING", currency: "USD", rate: "1200", team: T.rig, vehicle: V.hiace, po: PO.towers, poItem: 1, scope: "Antenna rigging & cable management" },
    [["PAID", 140], ["ASSIGNED", 0]]);

  const siteCursor: Record<string, number> = {};
  const nextSite = (customerId: string) => { const l = siteIds[customerId]; const i = (siteCursor[customerId] = ((siteCursor[customerId] ?? -1) + 1) % l.length); return l[i]; };
  const futureSlot: Record<string, number> = {};
  const done: Stage[] = ["PAID", "PARTIAL", "INVOICED", "OVERDUE", "READY", "NO_PO_DONE", "ACCEPT_PENDING", "REPORT"];
  const invoiced: Stage[] = ["PAID", "PARTIAL", "INVOICED", "OVERDUE"];
  let discrepancyMade = false;

  // process oldest first so historical assignments never overlap active ones
  specs.sort((a, b) => b.daysAgo - a.daysAgo);
  for (const sp of specs) {
    const completion = addDays(today, -sp.daysAgo);
    const wo = await createWorkOrder(ops, {
      customerId: sp.c.id, projectId: sp.p.id, siteId: nextSite(sp.c.id), serviceTypeId: st.get(sp.svc)!, scope: sp.scope, parish: null,
      bands: sp.bands ?? null, sectors: 3, poRequired: true, scheduledDate: null, scheduledEndDate: null, agreedRate: sp.rate, currency: sp.currency,
      rateCardVersionId: null, contractorRate: sp.contractorRate ?? null, contractorRateCurrency: sp.contractorRate ? "JMD" : null, estimatedCost: null, equipmentNotes: "Drive test kit / tools per standard list", fieldNotes: null,
    });
    if (sp.svc === "CLUSTER_DT") await prisma.workOrder.update({ where: { id: wo.id }, data: { rateCardVersionId: clusterCard.versions[0].id } });
    if (sp.stage === "REQUESTED") continue;
    await transitionWorkOrder(ops, wo.id, { track: "OPERATIONAL", toStatus: "AWAITING_APPROVAL", reason: null, override: false, evidence: null });
    await transitionWorkOrder(md, wo.id, { track: "OPERATIONAL", toStatus: "APPROVED", reason: null, override: false, evidence: null });
    if (sp.po && sp.stage !== "NO_PO_DONE" && sp.stage !== "AWAITING_PO") {
      await allocatePurchaseOrder(finance, wo.id, { purchaseOrderId: sp.po.id, poItemId: sp.po.items[sp.poItem ?? 0].id, amount: undefined, exceptionApprovalId: null });
    }
    if (sp.stage === "APPROVED" || sp.stage === "AWAITING_PO") continue;
    let start: Date, end: Date;
    if (done.includes(sp.stage)) { start = addDays(completion, -2); end = completion; }
    else { const slot = (futureSlot[sp.team] = (futureSlot[sp.team] ?? -1) + 1); start = addDays(today, slot * 4); end = addDays(start, 2); }
    await assignTeam(ops, wo.id, { teamId: sp.team, vehicleId: sp.vehicle ?? null, startDate: iso(start), endDate: iso(end), force: false, reason: null });
    if (sp.stage === "ASSIGNED") continue;
    const lead = as("lead");
    await transitionWorkOrder(lead, wo.id, { track: "OPERATIONAL", toStatus: "IN_PROGRESS", reason: null, override: false, evidence: null });
    if (sp.stage === "IN_PROGRESS") continue;
    await transitionWorkOrder(lead, wo.id, { track: "OPERATIONAL", toStatus: "FIELD_WORK_COMPLETED", reason: null, override: false, evidence: "All sectors tested; logs uploaded (demo)." });
    await transitionWorkOrder(lead, wo.id, { track: "OPERATIONAL", toStatus: "REPORT_SUBMITTED", reason: null, override: false, evidence: null });
    await prisma.workOrder.update({ where: { id: wo.id }, data: { actualStart: addDays(start, 0), actualCompletion: completion } });
    await prisma.workOrderStatusHistory.updateMany({ where: { workOrderId: wo.id }, data: { createdAt: completion } });
    // Field expenses linked to the work order
    const fieldUser = sp.team === T.dtA ? "lead" : sp.team === T.dtB ? "contractor" : "tech";
    const exp = async (category: string, amount: number, description: string) => {
      const e = await submitExpense(as(fieldUser), { expenseDate: iso(completion), category: category as never, description, amount: String(amount), currency: "JMD", paymentMethod: "Company card", vendor: null, employeeId: null, projectId: sp.p.id, workOrderId: wo.id, vehicleId: sp.vehicle ?? null, receiptDocumentId: null });
      if (sp.daysAgo > 3) await decideExpense(md, e.id, "APPROVED", "Demo approval");
    };
    await exp("FUEL", between(6, 18) * 1000, "Fuel – site visit");
    await exp("PER_DIEM", 5000, "Per diem – field team");
    if (rnd() > 0.5) await exp("ACCOMMODATION", between(15, 26) * 1000, "Overnight accommodation near site");
    if (sp.contractorRate) await exp("CONTRACTOR_PAYMENTS", Number(sp.contractorRate), "Drive tester payment per rate card");
    if (["INDOOR", "FIBER_POWER", "RAN_INSTALL"].includes(sp.svc)) await exp("MATERIALS", sp.svc === "RAN_INSTALL" ? between(40, 70) * 1000 : between(60, 140) * 1000, "Installation materials");
    if (sp.stage === "REPORT") continue;
    await transitionWorkOrder(as("qa"), wo.id, { track: "OPERATIONAL", toStatus: "QA_REVIEW", reason: null, override: false, evidence: null });
    await transitionWorkOrder(ops, wo.id, { track: "ACCEPTANCE", toStatus: "PENDING", reason: null, override: false, evidence: null });
    if (sp.stage === "ACCEPT_PENDING") continue;
    await transitionWorkOrder(ops, wo.id, { track: "ACCEPTANCE", toStatus: "ACCEPTED", reason: null, override: false, evidence: `Customer acceptance email ref DEMO-ACC-${wo.number}` });
    await prisma.workOrder.update({ where: { id: wo.id }, data: { acceptedAt: addDays(completion, 5) } });
    if (!invoiced.includes(sp.stage)) continue;

    // Invoice (one per work order). One Ericsson cluster deliberately invoiced at USD 9,000 vs agreed 9,500.
    const invoiceDate = addDays(completion, 7);
    let unitPrice = sp.rate;
    if (sp.svc === "CLUSTER_DT" && sp.stage === "INVOICED" && !discrepancyMade) { unitPrice = "9000"; discrepancyMade = true; }
    const terms = sp.stage === "OVERDUE" ? 30 : 45;
    const inv = await createInvoice(finance, {
      customerId: sp.c.id, projectId: sp.p.id, purchaseOrderId: null, type: "INVOICE", relatedInvoiceId: null, invoiceDate: iso(invoiceDate), dueDate: iso(addDays(invoiceDate, terms)),
      currency: sp.currency, notes: "Demo invoice", externalId: null, poExceptionApprovalId: null,
      lines: [{ workOrderId: wo.id, description: `${sp.scope} – ${wo.number}`, quantity: "1", unitPrice, taxRate: undefined }],
    });
    await issueInvoice(finance, inv.id);
    if (sp.stage === "INVOICED" || sp.stage === "OVERDUE") continue;
    const full = await prisma.invoice.findUniqueOrThrow({ where: { id: inv.id } });
    const amount = sp.stage === "PARTIAL" ? full.total.div(2).toDecimalPlaces(2).toFixed(2) : full.total.toFixed(2);
    const pay = await recordPayment(finance, { customerId: sp.c.id, reference: `DEMO-RCPT-${inv.number}`, paymentDate: iso(addDays(invoiceDate, between(20, 40) > sp.daysAgo ? 1 : between(20, 40))), amount, currency: sp.currency, method: "BANK_TRANSFER", bankAccount: "Demo operating account", notes: null, allocations: [{ invoiceId: inv.id, amount }] });
    await verifyPayment(md, pay.id, "VERIFIED");
    if (sp.stage === "PAID") await transitionWorkOrder(ops, wo.id, { track: "OPERATIONAL", toStatus: "CLOSED", reason: null, override: false, evidence: null });
  }

  // ── Overheads (monthly) & a few flagged / pending expenses ──
  for (let m = 11; m >= 0; m--) {
    const d = addDays(addMonths(startOfMonth(today), -m), 4);
    if (d > today) continue;
    for (const [cat, amt, desc] of [["OFFICE_EXPENSES", between(70, 95) * 1000, "Office rent & utilities"], ["INSURANCE", 45000, "Fleet & liability insurance"], ["BANK_CHARGES", between(3, 6) * 1000, "Bank charges"], ["EMPLOYEE_WAGES", 420000, "Administrative payroll (demo aggregate)"]] as const) {
      const e = await submitExpense(finance, { expenseDate: iso(d), category: cat as never, description: desc, amount: String(amt), currency: "JMD", paymentMethod: "Bank transfer", vendor: null, employeeId: null, projectId: null, workOrderId: null, vehicleId: null, receiptDocumentId: null });
      await decideExpense(md, e.id, "APPROVED", "Recurring overhead");
    }
  }
  // Pending approvals queue: a normal one, a high-value one, and a suspected duplicate.
  await submitExpense(as("tech"), { expenseDate: iso(addDays(today, -1)), category: "TOOLS", description: "Torque wrench set", amount: "18500", currency: "JMD", paymentMethod: "Cash", vendor: "Demo Hardware", employeeId: null, projectId: P.ran.id, workOrderId: null, vehicleId: null, receiptDocumentId: null });
  await submitExpense(as("lead"), { expenseDate: iso(addDays(today, -2)), category: "EQUIPMENT", description: "Replacement scanner receiver for drive test kit", amount: "1150", currency: "USD", paymentMethod: "Company card", vendor: "Demo RF Supplies", employeeId: null, projectId: P.sst.id, workOrderId: null, vehicleId: null, receiptDocumentId: null });
  for (let k = 0; k < 2; k++) await submitExpense(as("contractor"), { expenseDate: iso(addDays(today, -1)), category: "FUEL", description: "Fuel – Montego Bay run", amount: "12400", currency: "JMD", paymentMethod: "Cash", vendor: "Demo Service Station", employeeId: null, projectId: P.sst.id, workOrderId: null, vehicleId: V.hilux2, receiptDocumentId: null });

  // ── OHS demo items (Phase 4 UI) ──
  await prisma.incident.create({ data: { occurredAt: addDays(today, -6), type: "NEAR_MISS", severity: "HIGH", description: "Dropped object from tower platform – exclusion zone held (demo)", status: "INVESTIGATING" } });
  await prisma.incident.create({ data: { occurredAt: addDays(today, -40), type: "INCIDENT", severity: "LOW", description: "Minor hand abrasion during cable dressing (demo)", status: "CLOSED" } });

  // ── OHS document library (fictional documents) ──
  await seedOhsDemo(prisma);

  // ── Equipment & inventory (Phase 2 UI) ──
  for (const [tag, name, cat] of [["EQ-001", "Drive test phone kit #1", "Drive testing phones"], ["EQ-002", "Drive test phone kit #2", "Drive testing phones"], ["EQ-003", "Scanner receiver", "Test equipment"], ["EQ-004", "Laptop – DT analysis", "Laptops"], ["EQ-005", "GPS puck", "GPS devices"], ["EQ-006", "Full-body harness set", "PPE"]] as const) {
    await prisma.equipment.create({ data: { assetTag: tag, name: `${name} (demo)`, category: cat, serialNumber: `DEMO-SN-${between(10000, 99999)}`, condition: "GOOD", location: "Kingston store", purchaseDate: addDays(today, -between(100, 900)), value: D(between(80, 900) * 1000) } });
  }

  // Clear demo-era notifications older than today so the bell shows only current items.
  await prisma.notification.deleteMany({ where: { createdAt: { lt: addDays(new Date(), -1) } } });
  const counts = await Promise.all([prisma.workOrder.count(), prisma.invoice.count(), prisma.payment.count(), prisma.expense.count(), prisma.site.count()]);
  console.log(`Done. Work orders ${counts[0]}, invoices ${counts[1]}, payments ${counts[2]}, expenses ${counts[3]}, sites ${counts[4]}.`);
  console.log(`Demo logins (password "${PASSWORD}"): md@, admin@, ops@, pm@, finance@, hr@, ohs@, qa@, lead@, tester@, tech@, contractor@ demo.pacrotek.local`);
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
