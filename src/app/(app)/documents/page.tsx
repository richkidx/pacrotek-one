import { pageCtx } from "@/server/page";
import { prisma } from "@/server/db";
import { PageHeader } from "@/components/layout/shell";
import { Badge, Alert } from "@/components/ui";
import { DataTable } from "@/components/data-table";
import { plain } from "@/components/format";
import { signDocumentUrl } from "@/server/storage";
import { can } from "@/server/auth/context";

export const metadata = { title: "Documents" };
export default async function Page() {
  const ctx = await pageCtx("dashboard.view");
  const where = can(ctx, "finance.view") || can(ctx, "users.manage") ? {} : { uploadedById: ctx.userId };
  const docs = await prisma.document.findMany({ where: { ...where, deletedAt: null, OR: [{ entityType: null }, { entityType: { not: "ohs_document" } }] }, orderBy: { createdAt: "desc" }, take: 300 });
  return (
    <>
      <PageHeader title="Documents" crumbs={[{ label: "Documents" }]} actions={<Badge tone="purple">Phase 2 – full library</Badge>} description="Files are stored privately and opened through short-lived signed links." />
      <Alert tone="blue" className="mb-4">Upload is available today on expenses (receipts). OHS documents have their own library under OHS. A general document library (folders, versioning, OCR, linking to any record) is Phase 2.</Alert>
      <DataTable exportName="documents" rows={plain(docs.map((d) => ({ ...d, href: signDocumentUrl(d.id), sizeKb: Math.round(d.sizeBytes / 1024) })))} emptyText="No documents uploaded yet."
        columns={[{ key: "fileName", label: "File", link: "{href}" }, { key: "category", label: "Category", type: "badge" }, { key: "entityType", label: "Linked to" }, { key: "sizeKb", label: "KB", type: "number" }, { key: "createdAt", label: "Uploaded", type: "date" }]} />
    </>
  );
}
