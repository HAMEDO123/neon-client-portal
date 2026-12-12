import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { deskProjects } from "@/lib/desk-projects-store";

// The WhatsApp desk recognising a client who already has a project with us
// (lib/desk-projects.ts; 2026-12-12). It reads this every few minutes, matches
// a chat to a project by phone or name, and answers that client by where the
// project stands instead of as a new client.
//
// GET → { projects: DeskProject[] }. Read only.
//
// Shut unless DESK_SECRET is set, like the cutoff and client-call routes beside it.

export const dynamic = "force-dynamic";

function authorised(request: Request) {
  const secret = process.env.DESK_SECRET;
  if (!secret) return false;
  const header = request.headers.get("authorization") ?? "";
  const given = Buffer.from(header.startsWith("Bearer ") ? header.slice(7) : "");
  const wanted = Buffer.from(secret);
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}

export async function GET(request: Request) {
  if (!authorised(request)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  try {
    return NextResponse.json({ projects: await deskProjects() });
  } catch (error) {
    console.error("[desk-projects]", error);
    return NextResponse.json({ error: "Could not read the projects." }, { status: 500 });
  }
}
