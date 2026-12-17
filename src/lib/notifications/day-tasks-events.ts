import { prisma } from "@/lib/db";
import { dispatchNotification } from "@/lib/notifications/engine";
import { getTimezone, getWorkHours } from "@/lib/settings";
import { dayKeyIn, dayKeyToDate, hourIn } from "@/lib/time";
import { isWorkingDay } from "@/lib/work-hours";
import { DAY_TASKS_HOUR, DAY_TASKS_URL, dayTasksCopy, dayTasksKey } from "@/lib/day-tasks-notice";

/**
 * At 11:00 on a working day, everybody on the team with work due today is
 * told how many tasks — the same count as the Today button on their list
 * (`isTodaysWork`: due today, not sent for review, not approved). Nobody with
 * none is told anything. Safe on every pass: the key is per person per day.
 * `force` sends it now whatever the hour (`?job=daytasks`), for testing;
 * `only` (`&employee=<id>`) sends it to that one person, under a test key of
 * its own, so the real one that day still goes out.
 */
export async function runDayTasksNotice(now = new Date(), force = false, only?: string) {
  const timeZone = await getTimezone();
  const dayKey = dayKeyIn(timeZone, now);
  if (!force && hourIn(timeZone, now) !== DAY_TASKS_HOUR) return { day: dayKey, skipped: "not 11:00" };
  if (!isWorkingDay(await getWorkHours(), dayKey)) return { day: dayKey, skipped: "day off" };

  const due = await prisma.assignedTask.groupBy({
    by: ["employeeId"],
    where: {
      endDay: dayKeyToDate(dayKey),
      state: { notIn: ["DONE", "SUBMITTED"] },
      employee: { active: true, accessRole: "EMPLOYEE" },
      ...(only ? { employeeId: only } : {}),
    },
    _count: { _all: true },
  });

  const sent: { employeeId: string; count: number; created: boolean }[] = [];
  for (const row of due) {
    const count = row._count._all;
    const copy = dayTasksCopy(count);
    const outcome = await dispatchNotification({
      employeeId: row.employeeId,
      type: "TASK_TODAY_SCHEDULE",
      title: copy.title,
      message: copy.message,
      url: DAY_TASKS_URL,
      dedupeKey: only
        ? `${dayTasksKey(row.employeeId, dayKey)}:TEST:${now.toISOString().slice(0, 16)}`
        : dayTasksKey(row.employeeId, dayKey),
      metadata: { day: dayKey, count },
    });
    sent.push({ employeeId: row.employeeId, count, created: outcome.created });
  }
  return { day: dayKey, sent };
}
