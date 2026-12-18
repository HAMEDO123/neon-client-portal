"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/admin-guard";
import { setSetting } from "@/lib/settings";
import { CLIENT_NOTICES_AUTO, readStudioNotice } from "@/lib/client-notices";
import { sendStudioNotice } from "@/lib/client-notice-store";
import { isApnsConfigured } from "@/lib/notifications/apns";

// The manager's side of notifications to clients (lib/client-notices.ts): what
// they type and send, and the switch for the ones the platform sends itself.
//
// `requireAdmin`, not `requireStaff`: a word to every client of the studio, on
// their own phones, is the manager's to say. Both answer with a sentence
// rather than throwing one, because a thrown message never reaches the page in
// production.

const PAGE = "/admin/client-notifications";

export type ClientNoticeResult = { ok: boolean; message: string } | null;

export async function sendClientNotice(_before: ClientNoticeResult, form: FormData): Promise<ClientNoticeResult> {
  try {
    await requireAdmin();
  } catch {
    return { ok: false, message: "Unlock editing and send again." };
  }

  const read = readStudioNotice({ title: form.get("title"), body: form.get("body") });
  if (!read.ok) return { ok: false, message: read.error };

  const audience = String(form.get("audience") ?? "");
  let projectId: string | null = null;
  if (audience !== "all") {
    const project = await prisma.project.findUnique({
      where: { id: audience },
      select: { id: true, name: true, publishState: true },
    });
    if (!project) return { ok: false, message: "Choose who it is for." };
    if (project.publishState !== "PUBLISHED") {
      return { ok: false, message: `${project.name} is not published, so its client cannot open the app yet.` };
    }
    projectId = project.id;
  } else if (form.get("confirmAll") !== "on") {
    // Every client at once cannot be taken back, so it is asked for twice.
    return { ok: false, message: "Tick the box to confirm sending to every client." };
  }

  let sent;
  try {
    sent = await sendStudioNotice({ projectId, title: read.title, body: read.body });
  } catch (error) {
    console.error("[client-notice] send", error);
    return { ok: false, message: "It could not be sent. Nothing was changed; try again." };
  }

  revalidatePath(PAGE);
  if (sent.projects === 0) return { ok: false, message: "There is no published project to send it to." };

  const inboxes = sent.projects === 1 ? "1 client's inbox" : `${sent.projects} clients' inboxes`;
  const phones = !isApnsConfigured()
    ? "This server has no Apple push key, so it is in the app's inbox and no phone rang."
    : sent.phones === 0
      ? "No phone has the app with notifications on yet, so nothing rang."
      : `It reached ${sent.reached} of ${sent.phones} phone${sent.phones === 1 ? "" : "s"}.`;
  return { ok: true, message: `Sent to ${inboxes}. ${phones}` };
}

/** Turns the automatic notifications on or off. */
export async function setClientAutoNotices(on: boolean): Promise<ClientNoticeResult> {
  try {
    await requireAdmin();
  } catch {
    return { ok: false, message: "Unlock editing and try again." };
  }
  await setSetting(CLIENT_NOTICES_AUTO, on ? "true" : "false");
  revalidatePath(PAGE);
  return { ok: true, message: on ? "Automatic notifications are on." : "Automatic notifications are off." };
}
