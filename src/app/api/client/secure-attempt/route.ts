import { NextResponse } from "next/server";
import { clientProject } from "@/lib/client-auth";
import { reportSecureAttempt } from "@/lib/actions/secure-share-actions";

// The client's app saying that a secured proposal saw a screenshot or a screen
// recording attempted (ios/Client, Secure/SecureGuard.swift).
//
// Through the website's own `reportSecureAttempt`, which checks the project is
// secured, knows the kinds, and writes at most one line a minute for each —
// the manager reads it in the project's activity, beside the views.

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const { project, refusal } = await clientProject(request);
  if (!project) return NextResponse.json({ error: refusal.error }, { status: refusal.status });

  let body: { kind?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Send this as JSON." }, { status: 400 });
  }

  if (typeof body.kind === "string") await reportSecureAttempt(project.token, body.kind);
  return NextResponse.json({ ok: true });
}
