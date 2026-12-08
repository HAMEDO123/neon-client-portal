import { NextResponse } from "next/server";
import { designDeptAuthorised } from "@/lib/design-dept";
import { sendWhatsApp } from "@/lib/whatsapp";

// The design department asks somebody for a project's missing input (the plan,
// the instructions, the colours, the client's brief) from the studio's own
// number: one short message with the link to send it through. It goes out as
// every message from here does — `sendWhatsApp` states `kind: "notification"`.

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!designDeptAuthorised(request)) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  let body: { phone?: unknown; text?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Send this as JSON." }, { status: 400 });
  }
  const phone = typeof body.phone === "string" ? body.phone : "";
  const text = typeof body.text === "string" ? body.text.trim().slice(0, 1500) : "";
  if (!phone || !text) return NextResponse.json({ error: "A phone number and a message are needed." }, { status: 400 });

  const result = await sendWhatsApp(phone, text);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 502 });
  return NextResponse.json({ ok: true });
}
