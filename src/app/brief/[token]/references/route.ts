import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { BOARD_HTML } from "@/lib/brief-board-page";
import { bootJson, cleanBoard } from "@/lib/brief-board";

// The design-reference board — the owner's "NEON design references" page — on
// its own link beside the style brief (2026-12-10: "like the survey, but
// separated; its output on the brief, in another section"). Opened by the same
// token as the brief, so nothing new to hand out and nobody else's to guess.
//
// GET  → the page, with this client's name and what they chose last time.
// POST { state, summary } → saved on the brief (board, boardAt); the page posts
//      after every change, a second or so after the last one.

export const dynamic = "force-dynamic";

const MAX_BYTES = 200_000;

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const brief = await prisma.styleBrief.findUnique({ where: { token }, select: { token: true, clientName: true, board: true } });
  if (!brief) return new NextResponse("Not found", { status: 404 });

  // Nothing saved yet → null, so the page keeps what this phone already has.
  const saved = brief.board ? cleanBoard((brief.board as { state?: unknown }).state) : null;
  const html = BOARD_HTML.replace("__NEON_BOOT__", bootJson({ token: brief.token, name: brief.clientName, saved }));
  return new NextResponse(html, {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" },
  });
}

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const brief = await prisma.styleBrief.findUnique({ where: { token }, select: { id: true } });
  if (!brief) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const raw = await request.text();
  if (raw.length > MAX_BYTES) return NextResponse.json({ error: "Too large." }, { status: 413 });
  let body: { state?: unknown; summary?: unknown };
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Send JSON." }, { status: 400 });
  }

  const state = cleanBoard(body.state);
  const summary = typeof body.summary === "string" ? body.summary.slice(0, 20_000) : "";
  await prisma.styleBrief.update({
    where: { id: brief.id },
    data: { board: { state, summary }, boardAt: new Date() },
  });
  revalidatePath(`/admin/briefs/${brief.id}`);
  revalidatePath(`/employee/briefs/${brief.id}`);
  return NextResponse.json({ ok: true });
}
