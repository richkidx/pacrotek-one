import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/server/db";
import { readDocument, verifySignature } from "@/server/storage";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sp = req.nextUrl.searchParams;
  if (!verifySignature(id, sp.get("exp") ?? "", sp.get("sig") ?? "")) return NextResponse.json({ error: { code: "FORBIDDEN", message: "Link expired or invalid" } }, { status: 403 });
  const doc = await prisma.document.findFirst({ where: { id, deletedAt: null } });
  if (!doc) return NextResponse.json({ error: { code: "NOT_FOUND", message: "Not found" } }, { status: 404 });
  const data = await readDocument(doc.storageKey);
  return new NextResponse(new Uint8Array(data), {
    headers: { "Content-Type": doc.mimeType, "Content-Disposition": `inline; filename="${doc.fileName.replace(/"/g, "")}"`, "Cache-Control": "private, max-age=60", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox" },
  });
}
