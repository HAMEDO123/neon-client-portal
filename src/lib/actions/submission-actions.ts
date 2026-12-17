"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/admin-guard";
import { requireEmployee } from "@/lib/employee-session";
import { taskForEmployee } from "@/lib/employee-tasks";
import { dispatchNotification } from "@/lib/notifications/engine";
import { submitProof } from "@/lib/task-proof";
import { proofFiles } from "@/lib/attachments";
import { describe, reviewInclude, sendBack, settle, type Subject } from "@/lib/submission-review";

// Finishing a task is a claim, not a fact.
//
// An employee marks work done by sending a photo of it; the task then sits in
// SUBMITTED until the manager looks at the photo and accepts or returns it.
// Only the manager's approval writes DONE, so the board always reflects work
// somebody has actually seen.
//
// The evidence is for one of two things — a cell on the project board, or a
// job the manager handed out by hand — and the review settles whichever it is.
// The employee's side of a hand-assigned job lives in my-assigned-actions.ts.

function refresh(subject?: Subject) {
  revalidatePath("/employee");
  revalidatePath("/employee/tasks");
  if (subject?.entryId) revalidatePath(`/employee/tasks/${subject.entryId}`);
  if (subject?.assignedTaskId) revalidatePath(`/employee/assigned/${subject.assignedTaskId}`);
  revalidatePath("/admin/tasks");
  revalidatePath("/admin/reviews");
  revalidatePath("/admin/analytics");
  revalidatePath("/admin/payroll");
}

/** The employee sends their evidence for a cell on the board. */
export async function submitTaskCompletion(entryId: string, formData: FormData) {
  const employee = await requireEmployee();

  const task = await taskForEmployee(employee.id, entryId);
  if (!task) throw new Error("Task not found.");

  // The rest is the same for a cell, a hand-assigned job and the phone, so it
  // lives in lib/task-proof.ts — the move check, the storage rule, SUBMITTED
  // rather than DONE, the record of the change, and the check that follows.
  const result = await submitProof(
    employee,
    { kind: "entry", id: task.id, state: task.state, name: `${task.task.name} — ${task.project.name}` },
    proofFiles(formData),
    String(formData.get("note") ?? "").trim().slice(0, 1000) || null
  );
  if (!result.ok) throw new Error(result.error);

  refresh({ entryId, assignedTaskId: null });
}

/** The manager accepts it: now it is done. */
export async function approveSubmission(submissionId: string, formData?: FormData) {
  await requireAdmin();

  const submission = await prisma.taskSubmission.update({
    where: { id: submissionId },
    data: {
      status: "APPROVED",
      reviewedAt: new Date(),
      reviewNote: String(formData?.get("reviewNote") ?? "").trim().slice(0, 500) || null,
    },
    include: reviewInclude,
  });

  await settle(submission, "DONE", submission.reviewNote);

  // Told once the answer has gone back to the manager, not before it: reaching
  // somebody's phones takes up to a second, and a page runs its actions one at
  // a time, so every approval used to wait on the notification of the one
  // before it.
  const subject = describe(submission);
  after(() =>
    dispatchNotification({
      employeeId: submission.employeeId,
      type: "SYSTEM_NOTIFICATION",
      title: "Work approved",
      message: `${subject.name} was approved.`,
      url: subject.url,
      entryId: subject.entryId,
      dedupeKey: `SUBMISSION_APPROVED:${submission.id}`,
    }).catch(() => {})
  );

  refresh(submission);
}

/** The manager sends it back, with a reason. */
export async function rejectSubmission(submissionId: string, formData?: FormData) {
  await requireAdmin();

  const reason = String(formData?.get("reviewNote") ?? "").trim().slice(0, 500) || null;
  const sent = await sendBack(submissionId, reason, "manager");

  // Told once the answer has gone back to the manager, not before it.
  after(() => sent.tell().catch(() => {}));

  refresh(sent.submission);
}
