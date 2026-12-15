import { prisma } from "@/lib/db";
import { dateToDayKey, dayKeyToDate } from "@/lib/time";
import { isSentBack } from "@/lib/task-board";
import { weekDayKeys } from "@/lib/week";

// Work the manager hands out directly, outside any project.
//
// "Go and negotiate with the supplier, two days" has no cell on the board — it
// is a job for a person over a span of days. Stored as two calendar days rather
// than timestamps, because that is how it is decided and how it is read.

export type AssignedTaskView = {
  id: string;
  employeeId: string;
  title: string;
  note: string | null;
  /** What to hand in, and what counts as finished. Both optional. */
  deliverable: string | null;
  acceptance: string | null;
  startKey: string;
  endKey: string;
  state: "TODO" | "IN_PROGRESS" | "SUBMITTED" | "DONE" | "TOMORROW";
  priority: "LOW" | "MEDIUM" | "HIGH";
  /**
   * Set when this job stands for a site visit (lib/site-visit-task-store.ts).
   * Such a job is finished by writing the visit up in the diary, never here,
   * so a screen showing one offers the way there instead of the camera.
   */
  siteVisitId: string | null;
  /** Set when this is one day of a routine task (lib/routine-store.ts). */
  routineId: string | null;
  /**
   * Sent back and not handed in again (`isSentBack`). Shown as "Rejected" in
   * place of the state, which says nothing about why it is open again.
   */
  sentBack: boolean;
};

function toView(row: {
  id: string;
  employeeId: string;
  title: string;
  note: string | null;
  deliverable: string | null;
  acceptance: string | null;
  startDay: Date;
  endDay: Date;
  state: AssignedTaskView["state"];
  priority: AssignedTaskView["priority"];
  siteVisitId: string | null;
  routineId: string | null;
  submissions: { status: "PENDING" | "APPROVED" | "REJECTED" }[];
}): AssignedTaskView {
  return {
    id: row.id,
    employeeId: row.employeeId,
    title: row.title,
    note: row.note,
    deliverable: row.deliverable,
    acceptance: row.acceptance,
    startKey: dateToDayKey(row.startDay)!,
    endKey: dateToDayKey(row.endDay)!,
    state: row.state,
    priority: row.priority,
    siteVisitId: row.siteVisitId,
    routineId: row.routineId,
    sentBack: isSentBack(row.state, row.submissions[0]?.status),
  };
}

// `acceptance` earns its place here rather than being fetched where it is
// needed: it is what a submitted photo is checked against, and for a job handed
// out by hand there is no step behind it carrying a standard. Unselected, the
// check has nothing to compare to and every one of these reads "there was
// nothing to check it against" — which is exactly what it did.
const view = {
  id: true,
  employeeId: true,
  title: true,
  note: true,
  deliverable: true,
  acceptance: true,
  startDay: true,
  endDay: true,
  state: true,
  priority: true,
  siteVisitId: true,
  routineId: true,
  // The latest hand-in only, for `sentBack`.
  submissions: { orderBy: { createdAt: "desc" }, take: 1, select: { status: true } },
} as const;

/**
 * Every job overlapping the week containing `anchorDayKey`.
 *
 * Overlapping, not starting in: a job that runs from last Thursday into this
 * Tuesday is this week's work too, and the week that shows only what began in
 * it would hide the thing somebody is doing right now.
 */
export async function assignedTasksForWeek(anchorDayKey: string) {
  const keys = weekDayKeys(anchorDayKey);
  const rows = await prisma.assignedTask.findMany({
    where: {
      startDay: { lte: dayKeyToDate(keys[keys.length - 1]) },
      endDay: { gte: dayKeyToDate(keys[0]) },
    },
    orderBy: [{ startDay: "asc" }, { createdAt: "asc" }],
    select: view,
  });

  return rows.map(toView);
}

/** One employee's own jobs, for their portal. */
export async function myAssignedTasks(employeeId: string, options?: { includeDone?: boolean }) {
  const rows = await prisma.assignedTask.findMany({
    where: {
      employeeId,
      ...(options?.includeDone ? {} : { NOT: { state: "DONE" } }),
    },
    orderBy: [{ endDay: "asc" }, { priority: "desc" }],
    select: view,
  });

  return rows.map(toView);
}

/** One job, but only if it belongs to this employee. */
export async function myAssignedTask(employeeId: string, id: string) {
  const row = await prisma.assignedTask.findFirst({ where: { id, employeeId }, select: view });
  return row ? toView(row) : null;
}

export function countMyOpenAssignedTasks(employeeId: string) {
  return prisma.assignedTask.count({ where: { employeeId, NOT: { state: "DONE" } } });
}

/**
 * The jobs one employee handed out (`assignedById`), for their Assign view —
 * never a job the manager handed out, and nobody else's (2026-12-15, the
 * owner: Sally sees "just her tasks that she assign but not mine", with no
 * access to the team's tasks). Read only: editing, moving, ticking and
 * approving stay the manager's (`refuseAssigner`). Still open, or due on or
 * after `sinceDayKey`.
 */
export async function tasksAssignedBy(employeeId: string, sinceDayKey: string) {
  const rows = await prisma.assignedTask.findMany({
    where: {
      assignedById: employeeId,
      OR: [{ NOT: { state: "DONE" } }, { endDay: { gte: dayKeyToDate(sinceDayKey) } }],
    },
    orderBy: [{ endDay: "desc" }, { createdAt: "desc" }],
    take: 100,
    select: view,
  });

  return rows.map(toView);
}
