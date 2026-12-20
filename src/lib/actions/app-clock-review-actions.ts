"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/admin-guard";
import { writeAppDay } from "@/lib/attendance-sync";
import { dispatchNotification } from "@/lib/notifications/engine";
import { getTimezone } from "@/lib/settings";
import { formatTimeIn } from "@/lib/time";

/**
 * The manager's answer to a clock-out asked for from the app (2026-12-20).
 * Approved, it becomes an app punch at the time it was asked — the day's
 * departure, as a scan would be — and the day is worked out again. Either way
 * the person is told. Decided once: a second press finds it already decided.
 */
export async function decideAppClockOut(attemptId: string, approve: boolean): Promise<void> {
  await requireAdmin();
  const attempt = await prisma.appClockAttempt.findUnique({
    where: { id: attemptId },
    select: { id: true, employeeId: true, at: true, outcome: true, latitude: true, longitude: true, accuracy: true },
  });
  if (!attempt || attempt.outcome !== "PENDING") return;

  const claimed = await prisma.appClockAttempt.updateMany({
    where: { id: attemptId, outcome: "PENDING" },
    data: {
      outcome: approve ? "APPROVED" : "DECLINED",
      reason: approve ? "Approved by the manager" : "Declined by the manager",
    },
  });
  if (claimed.count === 0) return;

  if (approve) {
    await prisma.appPunch.create({
      data: {
        employeeId: attempt.employeeId,
        at: attempt.at,
        latitude: attempt.latitude ?? 0,
        longitude: attempt.longitude ?? 0,
        accuracy: attempt.accuracy,
      },
    });
    await writeAppDay(attempt.employeeId, attempt.at);
  }

  const time = formatTimeIn(await getTimezone(), attempt.at) ?? "";
  await dispatchNotification({
    employeeId: attempt.employeeId,
    type: "SYSTEM_NOTIFICATION",
    title: approve ? "Clock-out approved" : "Clock-out declined",
    message: approve
      ? `Your clock-out from the app at ${time} was approved.`
      : `Your clock-out from the app at ${time} was not approved. Clock out on the fingerprint at the studio.`,
    url: "/employee",
    dedupeKey: `APP_CLOCK_OUT:${attempt.id}`,
  }).catch(() => {});

  revalidatePath("/admin/attendance");
  revalidatePath("/admin/payroll");
  revalidatePath("/employee");
}
