import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { readDeskCard } from "@/lib/client-calls";
import { CallRefusal, createClientCallTask } from "@/lib/client-call-store";

// The WhatsApp desk handing a client to phone to whoever takes its calls
// (lib/client-calls.ts; 2026-11-29). It calls this when it posts its "📞 زبون
// لازم تحكوا معه" card to the team group, and the call becomes a job.
//
// POST { chatId, name, phone, asked, intent, talk: [], when } → { taskId, created }
// `created: false` is a call already open for that client: the same job.
//
// Shut unless DESK_SECRET is set, like the cutoff route beside it.

export const dynamic = "force-dynamic";

function authorised(request: Request) {
  const secret = process.env.DESK_SECRET;
  if (!secret) return false;
  const header = request.headers.get("authorization") ?? "";
  const given = Buffer.from(header.startsWith("Bearer ") ? header.slice(7) : "");
  const wanted = Buffer.from(secret);
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}

export async function POST(request: Request) {
  if (!authorised(request)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Send JSON." }, { status: 400 });
  }
  const read = readDeskCard(body);
  if (!read.ok) return NextResponse.json({ error: read.error }, { status: 400 });
  try {
    const result = await createClientCallTask(read.card);
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    if (error instanceof CallRefusal) return NextResponse.json({ error: error.message }, { status: 409 });
    throw error;
  }
}
