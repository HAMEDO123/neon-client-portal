import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { hasAdminSession } from "@/lib/session-token";
import { buildBriefPdf } from "@/lib/brief-pdf";

// A client's style brief as a PDF, from the manager's brief page (lib/brief-pdf.ts).

export const dynamic = "force-dynamic";
// Every picture on the board is fetched and shrunk first.
export const maxDuration = 60;

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  // A route handler is a public URL — the layout's redirect never runs for one —
  // so it checks for itself, and answers 404 like the others.
  if (!(await hasAdminSession())) return new NextResponse("Not found", { status: 404 });

  const { id } = await context.params;
  const brief = await prisma.styleBrief.findUnique({ where: { id }, include: { project: { select: { name: true } } } });
  if (!brief) return new NextResponse("Not found", { status: 404 });

  return buildBriefPdf({
    clientName: brief.clientName,
    clientPhone: brief.clientPhone,
    spaceType: brief.spaceType,
    answers: brief.answers,
    submittedAt: brief.submittedAt,
    createdAt: brief.createdAt,
    projectName: brief.project?.name ?? null,
    board: brief.board,
    boardAt: brief.boardAt,
  });
}
