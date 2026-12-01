import { statfs } from "node:fs/promises";
import { diskAlertCopy, diskAlertKey, diskAlertLevel } from "@/lib/disk-alert";
import { managerEmployeeId } from "@/lib/manager-account";
import { dispatchNotification } from "@/lib/notifications/engine";
import { getTimezone } from "@/lib/settings";
import { firstVisibleFolder } from "@/lib/status-checks";
import { dayKeyIn, hourIn } from "@/lib/time";

// The PC's disk, looked at on every pass (rules in lib/disk-alert.ts). Measured
// through the backups folder, as the status screen's "The PC's disk" row is:
// that mount is the Windows drive itself, while "/" is Docker's virtual disk,
// which reports its own maximum rather than what is left on C:.
//
// Pushed to the manager's own row, so it reaches their phone. The admin feed
// (notifyAdmin) is a screen, and nobody opens a screen to learn that the site
// is about to stop. It reports rather than throws.

export async function runDiskAlert(now: Date = new Date()) {
  const folder = await firstVisibleFolder();
  if (!folder) return { checked: false, reason: "the backups folder is not mounted" };

  const stats = await statfs(folder);
  const free = Number(stats.bavail) * Number(stats.bsize);
  const total = Number(stats.blocks) * Number(stats.bsize);
  const freeGb = Math.round((free / 1024 ** 3) * 10) / 10;
  const level = diskAlertLevel(free);
  if (!level) return { checked: true, freeGb, level: null };

  const managerId = await managerEmployeeId();
  if (!managerId) return { checked: true, freeGb, level, told: false, reason: "no manager row" };

  const timeZone = await getTimezone();
  const sent = await dispatchNotification({
    employeeId: managerId,
    type: "SYSTEM_NOTIFICATION",
    ...diskAlertCopy(level, free, total),
    url: "/admin",
    dedupeKey: diskAlertKey(level, dayKeyIn(timeZone, now), hourIn(timeZone, now)),
  });
  return { checked: true, freeGb, level, told: sent.created };
}
