import { route } from "@/server/api";
import { prisma } from "@/server/db";
import { signDocumentUrl } from "@/server/storage";
import { can } from "@/server/auth/context";
import { AppError } from "@/server/errors";
import { canOpenOhsFile, OHS_ENTITY } from "@/server/services/ohs";

/** Issues a short-lived signed URL after checking the caller may see the document. */
export const GET = route(async ({ ctx, params }) => {
  const doc = await prisma.document.findFirst({ where: { id: params.id, deletedAt: null }, include: { expenses: { select: { submittedById: true } } } });
  if (!doc) throw new AppError("NOT_FOUND", "Document not found");
  if (doc.entityType === OHS_ENTITY) {
    if (!(await canOpenOhsFile(ctx, doc.id))) throw new AppError("NOT_FOUND", "Document not found");
    return { url: signDocumentUrl(doc.id) };
  }
  const own = doc.uploadedById === ctx.userId || doc.expenses.some((e) => e.submittedById === ctx.userId);
  const allowed = own || (doc.entityType === "expense" ? can(ctx, "expenses.read_all") : doc.entityType === "work_order" ? can(ctx, "workorders.read_all") : can(ctx, "finance.view") || can(ctx, "projects.read"));
  if (!allowed) throw new AppError("FORBIDDEN", "You do not have access to this document");
  return { url: signDocumentUrl(doc.id) };
});
