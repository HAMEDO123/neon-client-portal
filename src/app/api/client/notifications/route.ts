import { NextResponse } from "next/server";
import { clientProject } from "@/lib/client-auth";
import { clientInbox, markNoticesRead } from "@/lib/client-notice-store";

// The client's inbox: what the studio has told them, newest first, and
// marking it read. Scoped by the project's token.

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { project, refusal } = await clientProject(request);
  if (!project) return NextResponse.json({ error: refusal.error }, { status: refusal.status });

  return NextResponse.json(await clientInbox(project.id));
}

/** `{ ids: [...] }` marks those read; `{ all: true }` marks every one. */
export async function POST(request: Request) {
  const { project, refusal } = await clientProject(request);
  if (!project) return NextResponse.json({ error: refusal.error }, { status: refusal.status });

  const body = await request.json().catch(() => null);
  const ids = Array.isArray(body?.ids)
    ? body.ids.filter((id: unknown): id is string => typeof id === "string").slice(0, 200)
    : null;
  if (!ids && body?.all !== true) {
    return NextResponse.json({ error: "Say which notifications, or all of them." }, { status: 400 });
  }

  const unread = await markNoticesRead(project.id, ids);
  return NextResponse.json({ ok: true, unread });
}
