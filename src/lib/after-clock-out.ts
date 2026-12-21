import { prisma } from "@/lib/db";
import { getTimezone, getWorkHours } from "@/lib/settings";
import { dateToDayKey, dayKeyIn, dayKeyToDate } from "@/lib/time";
import { nextWorkingDay, type WorkHours } from "@/lib/work-hours";

// Nothing lands on somebody's today once they have clocked out (2026-12-21, the
// owner: "اذا بصم خروج خلص ما تنزل عليه لليوم بتنزل ثاني يوم"). A job handed
// out, released from the plan or a routine, sent back, or made from a client
// call after the person has left is due on their next working day instead —
// otherwise the 11:59 PM rule charges an hour for work they could not have
// known about until the morning.
//
// "Clocked out" is what the device (or an approved app clock-out) recorded:
// today's `AttendanceRecord.departedAt`, at or before now — the same reading
// the location keeper uses (`hasClockedOut`). Nothing recorded means not left.

/**
 * Where a job's days go for somebody who has left for the day (pure, tested).
 * Only a job that runs over today moves: its start goes to the next working
 * day, and its end too when it would otherwise end before that. Anything
 * else is answered unchanged.
 */
export function shiftPastClockOut(
  hours: WorkHours,
  todayKey: string,
  clockedOut: boolean,
  startKey: string,
  endKey: string
): { startKey: string; endKey: string; moved: boolean } {
  if (!clockedOut || startKey > todayKey || endKey < todayKey) return { startKey, endKey, moved: false };
  const next = nextWorkingDay(hours, todayKey);
  return { startKey: next, endKey: endKey < next ? next : endKey, moved: true };
}

/** Has this person clocked out of today (studio calendar day)? */
export async function clockedOutToday(employeeId: string, todayKey: string, now = new Date()) {
  const row = await prisma.attendanceRecord.findFirst({
    where: { employeeId, day: dayKeyToDate(todayKey) },
    select: { departedAt: true },
  });
  return !!row?.departedAt && row.departedAt.getTime() <= now.getTime();
}

/**
 * The days a new or returned job should carry for this person, as Dates for
 * Prisma. Never throws: if attendance cannot be read the days stay as given.
 */
export async function daysAfterClockOut(employeeId: string, startDay: Date, endDay: Date, now = new Date()) {
  try {
    const [timeZone, hours] = await Promise.all([getTimezone(), getWorkHours()]);
    const todayKey = dayKeyIn(timeZone, now);
    const startKey = dateToDayKey(startDay)!;
    const endKey = dateToDayKey(endDay)!;
    if (startKey > todayKey || endKey < todayKey) return { startDay, endDay, moved: false };
    const out = await clockedOutToday(employeeId, todayKey, now);
    const shifted = shiftPastClockOut(hours, todayKey, out, startKey, endKey);
    if (!shifted.moved) return { startDay, endDay, moved: false };
    return { startDay: dayKeyToDate(shifted.startKey)!, endDay: dayKeyToDate(shifted.endKey)!, moved: true };
  } catch {
    return { startDay, endDay, moved: false };
  }
}
