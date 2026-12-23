"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/admin-guard";
import { writeAppDay } from "@/lib/attendance-sync";
import { dispatchNotification } from "@/lib/notifications/engine";
import { getTimezone, getWorkHours } from "@/lib/settings";
import { formatTimeIn, instantAt } from "@/lib/time";
import { workDayKey } from "@/lib/attendance";

/**
 * The manager's answer to a clock-out asked for from the app (2026-12-20).
 * Approved, it becomes an app punch at the time it was asked — the day's
 * departure, as a scan would be — and the day is worked out again. Either way
 * the person is told. Decided once: a second press finds it already decided.
 *
 * An early clock-in (PENDING_IN, 2026-12-23) is decided here too: approved, it
 * counts at the time pressed; declined, at the day's start — they were there,
 * so they are not charged late, but the day does not end early either.
 */
export async function decideAppClockOut(attemptId: string, approve: boolean): Promise<void> {
  await requireAdmin();
  const attempt = await prisma.appClockAttempt.findUnique({
    where: { id: attemptId },
    select: { id: true, employeeId: true, at: true, outcome: true, latitude: true, longitude: true, accuracy: true },
  });
  if (!attempt || (attempt.outcome !== "PENDING" && attempt.outcome !== "PENDING_IN")) return;
  const early = attempt.outcome === "PENDING_IN";
  const timeZone = await getTimezone();
  const start = early ? instantAt(workDayKey(timeZone, attempt.at), (await getWorkHours()).start, timeZone) : null;

  const claimed = await prisma.appClockAttempt.updateMany({
    where: { id: attemptId, outcome: attempt.outcome },
    data: {
      outcome: approve ? "APPROVED" : "DECLINED",
      reason: early
        ? approve
          ? "Early clock-in approved by the manager"
          : "Early clock-in declined — counted from the start of the day"
        : approve
          ? "Approved by the manager"
          : "Declined by the manager",
    },
  });
  if (claimed.count === 0) return;

  const punchAt = early && !approve ? start : approve ? attempt.at : null;
  if (punchAt) {
    await prisma.appPunch.create({
      data: {
        employeeId: attempt.employeeId,
        at: punchAt,
        latitude: attempt.latitude ?? 0,
        longitude: attempt.longitude ?? 0,
        accuracy: attempt.accuracy,
      },
    });
    await writeAppDay(attempt.employeeId, punchAt);
  }

  const time = formatTimeIn(timeZone, attempt.at) ?? "";
  const startTime = start ? (formatTimeIn(timeZone, start) ?? "") : "";
  await dispatchNotification({
    employeeId: attempt.employeeId,
    type: "SYSTEM_NOTIFICATION",
    title: early
      ? approve
        ? "Early clock-in approved"
        : "Early clock-in not approved"
      : approve
        ? "Clock-out approved"
        : "Clock-out declined",
    message: early
      ? approve
        ? `Your clock-in from the app at ${time} was approved.`
        : `Your clock-in from the app at ${time} was not approved — it counts from ${startTime}.`
      : approve
        ? `Your clock-out from the app at ${time} was approved.`
        : `Your clock-out from the app at ${time} was not approved. Clock out on the fingerprint at the studio.`,
    url: "/employee",
    dedupeKey: `${early ? "APP_CLOCK_IN" : "APP_CLOCK_OUT"}:${attempt.id}`,
  }).catch(() => {});

  revalidatePath("/admin/attendance");
  revalidatePath("/admin/payroll");
  revalidatePath("/employee");
}
