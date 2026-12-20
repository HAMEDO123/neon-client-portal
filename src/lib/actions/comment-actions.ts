"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/admin-guard";
import { refreshProject } from "@/lib/project-paths";
import { logActivity } from "@/lib/activity";
import { after } from "next/server";
import { notifyAdmin } from "@/lib/admin-notifications";
import { managerEmployeeId } from "@/lib/manager-account";
import { dispatchNotification } from "@/lib/notifications/engine";

// Two audiences in one file, so each half says which it is. Adding an action
// here means deciding which side it belongs to first.

// ---------- Client (access is gated by possession of the project link, not a login) ----------
//
// Deliberately unguarded: a client has no login, and the link is the credential.
// The project is found by its token, so a comment can only ever be written
// against the project whose link was used.

export async function createComment(token: string, formData: FormData) {
  const project = await prisma.project.findUnique({ where: { token } });
  if (!project) throw new Error("Not found.");

  const authorName = String(formData.get("authorName") ?? "").trim() || project.clientName;
  const message = String(formData.get("message") ?? "").trim();
  const refLabel = String(formData.get("refLabel") ?? "").trim() || null;
  if (!message) return;

  const comment = await prisma.comment.create({
    data: { projectId: project.id, authorName, message, refLabel, authorType: "CLIENT" },
  });
  await logActivity(project.id, "commented", refLabel ?? undefined);
  // The manager is told at once (2026-12-20: "لما حدا يكتب فيد باك خليها يوصلنا
  // اشعار") — the admin bell and their phone. After the answer, so a slow push
  // never holds up the client's page.
  after(() => tellManagerOfFeedback(project.id, project.name, comment.id, authorName, refLabel, message));
  revalidatePath(`/p/${token}`);
}

async function tellManagerOfFeedback(
  projectId: string,
  projectName: string,
  commentId: string,
  authorName: string,
  refLabel: string | null,
  message: string
) {
  const title = `New feedback from ${authorName} on ${projectName}`;
  const text = (refLabel ? `${refLabel}: ` : "") + (message.length > 180 ? `${message.slice(0, 177)}…` : message);
  const url = `/admin/projects/${projectId}/comments`;
  await notifyAdmin({ type: "CHAT_MESSAGE", title, message: text, url, dedupeKey: `CLIENT_FEEDBACK:${commentId}` });
  const managerId = await managerEmployeeId().catch(() => null);
  if (managerId) {
    await dispatchNotification({
      employeeId: managerId,
      type: "SYSTEM_NOTIFICATION",
      title,
      message: text,
      url,
      dedupeKey: `CLIENT_FEEDBACK:${commentId}`,
    }).catch(() => undefined);
  }
}

// ---------- The studio ----------
//
// `requireStaff`, not `requireAdmin`: the team works a project the same way the
// manager does. Everything above this line stays open, because the client has
// no session to check.

export async function resolveComment(projectId: string, id: string, status: "OPEN" | "RESOLVED") {
  await requireStaff();
  await prisma.comment.update({ where: { id }, data: { status } });
  refreshProject(projectId, { tab: "comments" });
}

export async function deleteComment(projectId: string, id: string) {
  await requireStaff();
  await prisma.comment.delete({ where: { id } });
  refreshProject(projectId, { tab: "comments" });
}
