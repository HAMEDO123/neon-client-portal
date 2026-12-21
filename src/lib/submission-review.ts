import { prisma } from "@/lib/db";
import { clockedOutToday } from "@/lib/after-clock-out";
import { dispatchNotification } from "@/lib/notifications/engine";
import { taskUrl } from "@/lib/notifications/types";
import { recordStateChange } from "@/lib/task-state-log";
import { getTimezone, getWorkHours } from "@/lib/settings";
import { WARN_MINUTES, chargesForSendingBack, redeployDay, redeploysOn, warningCopy, warningKey } from "@/lib/task-cutoff";
import { chargeSentBack } from "@/lib/deduction-store";
import { dateToDayKey, dayKeyIn, dayKeyToDate, wallClockIn } from "@/lib/time";
import { minutesOf, nextWorkingDay } from "@/lib/work-hours";
import { gapsFrom, questionsFrom, type CriterionCheck, type Outcome } from "@/lib/verification";

// Settling a piece of evidence: what approving and sending back do to the work
// it was for. Shared by the manager's review (lib/actions/submission-actions.ts)
// and by the check that sends a monthly-plan job back by itself
// (`returnIfShort`), so a job sent back by either is due again, warned and
// told the same way.
//
// Deliberately not "use server": nothing here checks who is asking.

export type Subject = { entryId: string | null; assignedTaskId: string | null };

export const reviewInclude = {
  entry: { include: { task: { select: { name: true } } } },
  assignedTask: { select: { title: true } },
} as const;

/** What a submission is evidence for: its name, and the page the employee reads it on. */
export function describe(submission: Subject & {
  entry: { task: { name: string } } | null;
  assignedTask: { title: string } | null;
}) {
  if (submission.entryId && submission.entry) {
    return { name: submission.entry.task.name, url: taskUrl(submission.entryId), entryId: submission.entryId };
  }
  return {
    name: submission.assignedTask?.title ?? "Your task",
    url: `/employee/assigned/${submission.assignedTaskId}`,
    entryId: null,
  };
}

/**
 * Moves the work the evidence was for into its next state, and writes down
 * that it moved. The state is read first because the record is of a change:
 * "approved" means nothing without what it was approved from.
 */
export async function settle(
  subject: Subject,
  state: "DONE" | "IN_PROGRESS",
  reason?: string | null,
  actor: "manager" | "system" = "manager"
) {
  const data = { state, completedAt: state === "DONE" ? new Date() : null };

  if (subject.entryId) {
    const before = await prisma.projectTaskEntry.findUnique({
      where: { id: subject.entryId },
      select: { state: true },
    });
    await prisma.projectTaskEntry.update({ where: { id: subject.entryId }, data });
    if (before) {
      await recordStateChange({
        entryId: subject.entryId,
        from: before.state,
        to: state,
        actor,
        reason,
      });
    }
  } else if (subject.assignedTaskId) {
    const before = await prisma.assignedTask.findUnique({
      where: { id: subject.assignedTaskId },
      select: { state: true },
    });
    await prisma.assignedTask.update({ where: { id: subject.assignedTaskId }, data });
    if (before) {
      await recordStateChange({
        assignedTaskId: subject.assignedTaskId,
        from: before.state,
        to: state,
        actor,
        reason,
      });
    }
  }
}


/**
 * A job sent back is due again — today, while there is time to fix it
 * (lib/task-cutoff.ts redeployDay) — so the 11:59 PM rule sees it. Answers
 * the day in words for the notification, or null when the day did not move.
 */
export async function redeploy(assignedTaskId: string, employeeId: string) {
  const task = await prisma.assignedTask.findUnique({
    where: { id: assignedTaskId },
    select: { startDay: true, endDay: true, siteVisitId: true },
  });
  // A site visit's job is finished in the diary, never by proof.
  if (!task || task.siteVisitId) return null;
  const [timeZone, hours] = await Promise.all([getTimezone(), getWorkHours()]);
  const now = new Date();
  const todayKey = dayKeyIn(timeZone, now);
  if (!redeploysOn(todayKey)) return null;
  // Sent back after its owner clocked out: due their next working day instead.
  const day = (await clockedOutToday(employeeId, todayKey, now))
    ? nextWorkingDay(hours, todayKey)
    : redeployDay(hours, todayKey);
  const endKey = dateToDayKey(task.endDay);
  const startKey = dateToDayKey(task.startDay) ?? day;
  if (endKey !== day) {
    await prisma.assignedTask.update({
      where: { id: assignedTaskId },
      data: { endDay: dayKeyToDate(day), ...(startKey > day ? { startDay: dayKeyToDate(day) } : {}) },
    });
  }
  if (day !== todayKey) return `on ${day}`;

  // Sent back after the 10:59 PM warning went out: the cutoff charges only
  // somebody warned that evening, so this is their warning. Keyed like the
  // scheduler's own, so nobody is warned twice.
  if ((minutesOf(wallClockIn(timeZone, now)) ?? 0) >= WARN_MINUTES) {
    await dispatchNotification({
      employeeId,
      type: "WARNING",
      ...warningCopy(1),
      url: "/employee/tasks?filter=open",
      dedupeKey: warningKey(employeeId, todayKey),
    }).catch(() => null);
  }
  return "today";
}


/**
 * Sends one piece of evidence back: REJECTED with the reason, the work in
 * progress again, a hand-given job due again today. Answers the submission
 * and `tell`, which sends the person the "Work sent back" notification — left
 * to the caller, so the manager's page can send it after answering.
 */
export async function sendBack(submissionId: string, reason: string | null, actor: "manager" | "system") {
  const submission = await prisma.taskSubmission.update({
    where: { id: submissionId },
    data: { status: "REJECTED", reviewedAt: new Date(), reviewNote: reason },
    include: reviewInclude,
  });

  // Back to being worked on, not back to untouched: the employee has already
  // done something, and the history of the attempt is kept.
  await settle(submission, "IN_PROGRESS", reason, actor);
  const dueAgain = submission.assignedTaskId ? await redeploy(submission.assignedTaskId, submission.employeeId) : null;

  const subject = describe(submission);
  // On 2026-11-19 only, being sent back cost an hour there and then
  // (chargesForSendingBack) — the board's steps as well as hand-given jobs.
  const todayKey = dayKeyIn(await getTimezone(), new Date());
  const charged = chargesForSendingBack(todayKey)
    ? await chargeSentBack({
        submissionId: submission.id,
        employeeId: submission.employeeId,
        assignedTaskId: submission.assignedTaskId,
        name: subject.name,
        dayKey: todayKey,
      }).catch(() => null)
    : null;

  const tell = () =>
    dispatchNotification({
      employeeId: submission.employeeId,
      type: "SYSTEM_NOTIFICATION",
      title: "Work sent back",
      message:
        (reason ? `${subject.name} needs more work: ${reason}` : `${subject.name} was sent back for more work.`) +
        (charged != null ? ` One hour's pay (${charged.toFixed(2)} JOD) was taken off.` : "") +
        (dueAgain ? ` Due again ${dueAgain} by 11:59 PM.` : ""),
      url: subject.url,
      entryId: subject.entryId,
      dedupeKey: `SUBMISSION_REJECTED:${submission.id}`,
    }).then(() => undefined);

  return { submission, tell };
}

/** How long a proof is left to be completed before it can be sent back by itself. */
export const RETURN_GRACE_MS = 5 * 60 * 1000;

/**
 * Maintenance jobs are never sent back by the check — they wait for the
 * manager (2026-12-20, the owner: «تاسكات الصيانه سيبك منها»).
 */
export function neverReturnedByItself(title: string | null | undefined): boolean {
  return /صيان/.test(title ?? "");
}

/** The outcomes of a check that send a plan job back by itself. */
export function returnsByItself(outcome: Outcome): boolean {
  return outcome === "changes-requested" || outcome === "clarification-required";
}

const clip = (text: string, most: number) => (text.length > most ? `${text.slice(0, most - 1).trimEnd()}…` : text);

/**
 * What the person is told when the job comes back by itself — in detail, in
 * Arabic, as the team reads it (2026-12-17, the owner: "when you send back a
 * task that is not complete explain why and what they should do by detail").
 * For every item short of met: what was asked, what the check saw in what was
 * sent, what is missing, and what to send; then how to hand it in again.
 */
export function returnReason(checks: CriterionCheck[]): string {
  const short = checks.filter((check) => check.verdict === "not-met" || check.verdict === "partly" || check.verdict === "cannot-tell");
  const gaps = new Map(gapsFrom(checks).map((gap) => [gap.required, gap.gap]));
  const asks = new Map(questionsFrom(checks).map((question) => [question.required, question.question]));
  const items = short.map((check, index) => {
    const missing = gaps.get(check.required) ?? asks.get(check.required) ?? "ما في إشي بالإثبات بيبيّن هاد.";
    return [
      `${index + 1}) المطلوب: ${clip(check.required, 200)}`,
      check.evidence ? `   اللي شفناه باللي بعتته: ${clip(check.evidence, 220)}` : "   اللي شفناه باللي بعتته: ما في إشي بيخص هاد البند.",
      `   الناقص: ${clip(missing, 220)}`,
      `   شو تعمل: ابعت صورة أو سكرين شوت بتبيّن بوضوح: ${clip(check.required, 160)}.`,
    ].join("\n");
  });
  const done = checks.filter((check) => check.verdict === "met").length;
  return [
    `رجعت المهمة لحالها لأنه الإثبات ناقص ${short.length === 1 ? "ببند واحد" : `بـ ${short.length} بنود`}${done ? ` (و${done} ${done === 1 ? "بند تمام" : "بنود تمام"})` : ""}:`,
    "",
    ...items,
    "",
    "كيف تكمّلها: ارفع اللي ناقص على نفس المهمة. الصور اللي بعتتها قبل بتنحسب مع الجديدة، فما في داعي تعيدها. ولازم تنبعت قبل 11:59 الليل.",
  ]
    .join("\n")
    .slice(0, 2000);
}

/**
 * A monthly-plan job whose proof the check found short goes straight back to
 * its owner (2026-12-17: "if she sends it without a screenshot of the model,
 * it should be sent back automatically"). Only plan jobs, only a submission
 * still waiting, and only a definite gap or something the proof does not
 * show — "needs-human" (taste, quality) still waits for the manager.
 */
export async function returnIfShort(
  submissionId: string,
  outcome: Outcome,
  checks: CriterionCheck[],
  graceMs = RETURN_GRACE_MS
) {
  if (!returnsByItself(outcome)) return false;
  const first = await prisma.taskSubmission.findUnique({
    where: { id: submissionId },
    select: { status: true, assignedTask: { select: { planTaskId: true, title: true } } },
  });
  if (!first || first.status !== "PENDING" || !first.assignedTask?.planTaskId) return false;
  if (neverReturnedByItself(first.assignedTask.title)) return false;

  // Never send back a proof that is still arriving (2026-12-17, the owner: «تأكد منيح من الصور عشان ما
  // تنحسبله مش معموله وهو مخلصها»). Wait, then send back only if this is still the newest proof for the
  // job and still waiting: a later part is checked with this one (verify-submission gathers them) and
  // decides on its own. A restart in between is picked up by `sweepShortProofs` on the next scheduler pass.
  await new Promise((resolve) => setTimeout(resolve, graceMs));
  return sendBackIfStillShort(submissionId, returnReason(checks));
}

/**
 * The second half of `returnIfShort`, after the wait: still waiting, still the
 * newest proof for its job — then claimed (PENDING → REJECTED in one write, so
 * the timer and the sweep can never both send it back) and sent back.
 */
async function sendBackIfStillShort(submissionId: string, reason: string) {
  const submission = await prisma.taskSubmission.findUnique({
    where: { id: submissionId },
    select: { status: true, createdAt: true, assignedTaskId: true, assignedTask: { select: { title: true } } },
  });
  if (!submission || submission.status !== "PENDING" || !submission.assignedTaskId) return false;
  if (neverReturnedByItself(submission.assignedTask?.title)) return false;
  const newer = await prisma.taskSubmission.count({
    where: { assignedTaskId: submission.assignedTaskId, id: { not: submissionId }, createdAt: { gt: submission.createdAt } },
  });
  if (newer > 0) return false;

  const claimed = await prisma.taskSubmission.updateMany({
    where: { id: submissionId, status: "PENDING" },
    data: { status: "REJECTED" },
  });
  if (claimed.count === 0) return false;

  const sent = await sendBack(submissionId, reason, "system");
  await sent.tell().catch(() => {});
  return true;
}

/**
 * Proofs sent from this moment on are swept; older ones waiting today were
 * left to the manager on purpose (Salem's of 2026-12-17, 19:01).
 */
export const SWEEP_FROM = new Date("2026-12-17T17:45:00Z");

/**
 * The scheduler's half of the automatic send-back (2026-12-17: a rebuild of
 * the site in the middle of the wait lost Salem's). Every pass looks for plan
 * jobs' proofs the check found short, still waiting, older than the wait and
 * no older than a day, and finishes what the timer would have done — with the
 * reason rebuilt from the checks stored for that proof.
 */
export async function sweepShortProofs(now = new Date(), graceMs = RETURN_GRACE_MS) {
  const since = new Date(Math.max(SWEEP_FROM.getTime(), now.getTime() - 24 * 3600_000));
  const waiting = await prisma.taskSubmission.findMany({
    where: {
      status: "PENDING",
      outcome: { in: ["changes-requested", "clarification-required"] },
      createdAt: { gte: since, lte: new Date(now.getTime() - graceMs) },
      assignedTask: { planTaskId: { not: null } },
    },
    select: { id: true, checks: { orderBy: { createdAt: "asc" }, select: { required: true, evidence: true, verdict: true, gap: true } } },
  });
  let sent = 0;
  for (const row of waiting) {
    const checks = row.checks.map((check) => ({ ...check, verdict: check.verdict as CriterionCheck["verdict"] }));
    if (await sendBackIfStillShort(row.id, returnReason(checks)).catch(() => false)) sent += 1;
  }
  return { looked: waiting.length, sent };
}
