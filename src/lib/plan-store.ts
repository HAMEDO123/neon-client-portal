import { prisma } from "@/lib/db";
import { daysAfterClockOut } from "@/lib/after-clock-out";
import { getTimezone, getWorkHours } from "@/lib/settings";
import { dayKeyIn, dayKeyToDate } from "@/lib/time";
import { isWorkingDay } from "@/lib/work-hours";

// The monthly plan (2026-12-17: "a monthly plan for the employees … a task for
// each employee depending on his role on each day").
//
// A `PlanTask` is written ahead of time; on its day it becomes that day's
// ordinary job (`AssignedTask.planTaskId`), exactly as a routine does — so the
// person's list, proof, the 11:59 PM rule and the phone app need nothing new.
// What is different about a plan job is only what happens to its proof: it is
// sent back by itself when the check finds something missing
// (lib/submission-review.ts `returnIfShort`).
//
// Deliberately not "use server".

function isUniqueViolation(error: unknown) {
  return typeof error === "object" && error !== null && (error as { code?: string }).code === "P2002";
}

/**
 * Today's plan jobs, for whoever is still on the team. Safe on every pass:
 * `planTaskId` is unique, so a second pass — or two at once — makes nothing
 * twice. A plan day the studio does not work is skipped, and a day the server
 * missed is not made up afterwards.
 */
export async function ensureTodaysPlan(now = new Date()) {
  const timeZone = await getTimezone();
  const dayKey = dayKeyIn(timeZone, now);
  if (!isWorkingDay(await getWorkHours(), dayKey)) return { day: dayKey, made: 0, working: false };

  const day = dayKeyToDate(dayKey);
  const rows = await prisma.planTask.findMany({
    where: { day, job: null, employee: { active: true, accessRole: "EMPLOYEE" } },
    orderBy: [{ employeeId: "asc" }, { position: "asc" }],
  });

  let made = 0;
  for (const row of rows) {
    try {
      // A row released after its person clocked out is due their next working day.
      const days = await daysAfterClockOut(row.employeeId, day, day, now);
      await prisma.assignedTask.create({
        data: {
          employeeId: row.employeeId,
          title: row.title,
          note: row.note,
          acceptance: row.acceptance,
          priority: row.priority,
          estimateHours: row.estimateHours,
          startDay: days.startDay,
          endDay: days.endDay,
          planTaskId: row.id,
        },
      });
      made++;
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
    }
  }
  return { day: dayKey, made, working: true };
}
