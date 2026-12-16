"use server";

import { prisma } from "@/lib/db";
import { logActivity } from "@/lib/activity";
import { SECURE_ATTEMPTS, isSecureAttempt } from "@/lib/secure-share";

// Client side only (lib/actions/comment-actions.ts says why such an action is
// unguarded): the link is the credential, and all this can ever do is add a
// line to the activity of the project whose link was used.

/// A secured page saw its reader try to print, save or capture it. At most one
/// line a minute for each kind, so a held key does not fill the log.
export async function reportSecureAttempt(token: string, kind: string): Promise<void> {
  if (!isSecureAttempt(kind)) return;
  const project = await prisma.project.findUnique({
    where: { token },
    select: { id: true, secureShare: true, publishState: true },
  });
  if (!project || !project.secureShare || project.publishState !== "PUBLISHED") return;

  const detail = SECURE_ATTEMPTS[kind];
  const recent = await prisma.projectActivity.findFirst({
    where: { projectId: project.id, type: "secure_attempt", detail, createdAt: { gte: new Date(Date.now() - 60_000) } },
    select: { id: true },
  });
  if (recent) return;
  await logActivity(project.id, "secure_attempt", detail);
}
