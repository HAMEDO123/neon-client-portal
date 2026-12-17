import { prisma } from "@/lib/db";
import { saveFile } from "@/lib/storage";
import { notifyAdmin } from "@/lib/admin-notifications";
import { recordStateChange } from "@/lib/task-state-log";
import { canMove } from "@/lib/task-transitions";
import { visitOfTask } from "@/lib/site-visit-task-store";
import { proofAsVisitReport } from "@/lib/site-visit-report";
import { verifySubmission } from "@/lib/ai/verify-submission";
import { MAX_PROOF_FILES } from "@/lib/attachments";
import { answerNote, type RawCallAnswer } from "@/lib/client-calls";
import { carryUnansweredCall, readAnswerFor, recordCallAnswer, tellDesk } from "@/lib/client-call-store";
import type { TaskState } from "@/generated/prisma/enums";

// Handing in finished work, whichever screen it was handed in from.
//
// The web has done this from two nearly identical blocks — one for a cell on
// the project board, one for a job handed out by hand — and the phone needs
// the same thing a third time. Three copies of this would be three places for
// the parts that are easy to get wrong to drift: the move check, the storage
// rule that decides whether a PDF is allowed, the state that is deliberately
// not DONE, the record of the change, and the check that runs afterwards.
//
// So the caller does the one thing only it can — finding the work, scoped to
// the person asking — and hands over what it found. Nothing here re-derives
// ownership, exactly as `postChatMessage` does not re-derive who may post.

export type ProofSubject = {
  /** A cell on the project board, or a job the manager handed out. */
  kind: "entry" | "assigned";
  id: string;
  state: TaskState;
  /** What to call it when the manager is told. */
  name: string;
};

export type ProofResult =
  /** `carriedTo`: a client call nobody answered, moved to that day instead of handed in (no submission). */
  | { ok: true; submissionId: string; carriedTo?: string }
  | { ok: false; error: string };

/**
 * Records the evidence and moves the work to SUBMITTED.
 *
 * Never DONE: that word belongs to the manager, and this returns a refusal
 * rather than throwing so a route can answer with a status and a page can show
 * a sentence.
 */
export async function submitProof(
  employee: { id: string; name: string },
  subject: ProofSubject,
  /** One, or several sent together. */
  photos: File[],
  note: string | null,
  /**
   * For a client call (lib/client-calls.ts): whether a visit was booked, and
   * its day and place or why not. Ignored for every other job.
   */
  callAnswer?: RawCallAnswer
): Promise<ProofResult> {
  // A site visit is finished by writing it up, where the client is asked and
  // the manager approves — so photos sent from its job are that write-up, not a
  // submission beside it (lib/site-visit-report.ts). They used to be turned
  // away here, and the phone app offers its camera on every job: three of
  // Wael's visits in one morning came back as an error (2026-11-25).
  if (subject.kind === "assigned") {
    const visitId = await visitOfTask(subject.id);
    if (visitId) return proofAsVisitReport(employee, visitId, photos, note);
  }

  // Sending proof is a move like any other: work already with the manager, or
  // already approved, must not be submitted again.
  const move = canMove(subject.state, "SUBMITTED", "employee", true);
  if (!move.ok) return { ok: false, error: move.reason };

  if (photos.length === 0) {
    return { ok: false, error: "Attach a photo or a file of the finished work." };
  }
  if (photos.length > MAX_PROOF_FILES) {
    return { ok: false, error: `Up to ${MAX_PROOF_FILES} files can be sent together.` };
  }

  // A client call is not handed in without its answer, read before anything
  // is stored: a screenshot alone does not say whether a visit was booked.
  const call = subject.kind === "assigned" ? await readAnswerFor(subject.id, subject.state, callAnswer) : null;
  if (call && "error" in call) return { ok: false, error: call.error };

  // One after the other, and all of them before anything is written: a proof
  // missing the photo that could not be read is not what they meant to send.
  const urls: string[] = [];
  try {
    for (const photo of photos) {
      // A PDF, a drawing or a spreadsheet is proof too, and the "image" rule would
      // reject every one of them. The kind follows the file: photos keep their EXIF
      // rotation and recompression, anything else is stored as it was sent.
      const kind = photo.type.startsWith("image/") ? "image" : "document";
      urls.push((await saveFile(photo, `submissions/${employee.id}`, kind)).url);
    }
  } catch (error) {
    // saveFile refuses what it will not store and says what it accepts. That
    // sentence is the useful one, so it travels rather than being swallowed.
    return { ok: false, error: error instanceof Error ? error.message : "That file could not be saved." };
  }

  // Nobody picked up: not a hand-in. The job goes to the next working day with
  // the caller, and nothing waits for the manager (lib/client-calls.ts).
  if (call?.answer?.outcome === "NO_ANSWER") {
    const carried = await carryUnansweredCall(employee, call.call, call.answer.reason, urls, note, call.timeZone);
    return { ok: true, submissionId: "", carriedTo: carried.day };
  }

  // The desk's appointment book is asked before the submission is written, so
  // a time that clashes is refused while the person can still ring back.
  let deskNote: string | null = null;
  if (call?.answer) {
    const told = await tellDesk(call.call, call.answer, employee.name, call.timeZone);
    if (!told.ok) return { ok: false, error: told.error };
    deskNote = told.note;
    note = answerNote(call.answer, call.timeZone, note);
  }

  const submission = await prisma.taskSubmission.create({
    data: {
      ...(subject.kind === "entry" ? { entryId: subject.id } : { assignedTaskId: subject.id }),
      employeeId: employee.id,
      imageUrl: urls[0],
      extraUrls: urls.slice(1),
      note,
    },
    select: { id: true },
  });

  // Not DONE — that word belongs to the manager.
  if (subject.kind === "entry") {
    await prisma.projectTaskEntry.update({
      where: { id: subject.id },
      data: { state: "SUBMITTED", completedAt: null },
    });
  } else {
    await prisma.assignedTask.update({
      where: { id: subject.id },
      data: { state: "SUBMITTED", completedAt: null },
    });
  }

  await recordStateChange({
    ...(subject.kind === "entry" ? { entryId: subject.id } : { assignedTaskId: subject.id }),
    from: subject.state,
    to: "SUBMITTED",
    actor: "employee",
    actorEmployeeId: employee.id,
  });

  await notifyAdmin({
    type: "TASK_SUBMITTED",
    title: `${employee.name} finished a task`,
    message: `${subject.name}. ${urls.length === 1 ? "A photo is" : `${urls.length} files are`} waiting for your review.`,
    url: "/admin/reviews",
    dedupeKey: `TASK_SUBMITTED:${submission.id}`,
    entryId: subject.kind === "entry" ? subject.id : null,
    employeeId: employee.id,
  });

  if (call?.answer) await recordCallAnswer(employee, call.call, call.answer, deskNote ?? "", call.timeZone);

  // Checked against what was asked, in the background: reading a photo takes
  // long enough that waiting for it would leave the employee looking at a
  // spinner, and a check that fails must never undo work already handed in.
  // It writes only its own verdicts — never the task's state.
  void verifySubmission(submission.id).catch(() => null);

  return { ok: true, submissionId: submission.id };
}
