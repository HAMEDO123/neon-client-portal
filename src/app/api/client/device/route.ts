import { NextResponse } from "next/server";
import { clientProject } from "@/lib/client-auth";
import { readDeviceToken, readLanguage } from "@/lib/client-notices";
import { registerClientDevice, retireClientDevice } from "@/lib/client-notice-store";

// A client's phone saying where notifications for this project should go, and
// taking that back when it signs out.
//
// Scoped by the project's token like everything else the app does: a phone can
// only register itself for the project it is signed in to.

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const { project, refusal } = await clientProject(request);
  if (!project) return NextResponse.json({ error: refusal.error }, { status: refusal.status });

  const body = await request.json().catch(() => null);
  const token = readDeviceToken(body?.token);
  const bundleId = typeof body?.bundleId === "string" ? body.bundleId.trim().slice(0, 120) : "";
  if (!token || !bundleId) {
    return NextResponse.json({ error: "Send the device token and the app's bundle id." }, { status: 400 });
  }

  await registerClientDevice(project.id, {
    token,
    bundleId,
    sandbox: body?.sandbox === true,
    language: readLanguage(body?.language),
    appVersion: typeof body?.appVersion === "string" ? body.appVersion.trim().slice(0, 40) || null : null,
  });
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  const { project, refusal } = await clientProject(request);
  if (!project) return NextResponse.json({ error: refusal.error }, { status: refusal.status });

  const body = await request.json().catch(() => null);
  const token = readDeviceToken(body?.token);
  if (!token) return NextResponse.json({ error: "Send the device token." }, { status: 400 });

  await retireClientDevice(project.id, token);
  return NextResponse.json({ ok: true });
}
