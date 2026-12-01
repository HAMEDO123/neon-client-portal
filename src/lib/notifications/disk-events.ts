import { statfs } from "node:fs/promises";
import { DISK_ALERT_EMPLOYEES_KEY, diskAlertCopy, diskAlertKey, diskAlertLevel, diskAlertRecipients } from "@/lib/disk-alert";
import { managerEmployeeId } from "@/lib/manager-account";
import { dispatchNotification } from "@/lib/notifications/engine";
import { getSetting, getTimezone } from "@/lib/settings";
import { firstVisibleFolder } from "@/lib/status-checks";
import { dayKeyIn, hourIn } from "@/lib/time";

// The PC's disk, looked at on every pass (rules in lib/disk-alert.ts). Measured
// through the backups folder, as the status screen's "The PC's disk" row is:
// that mount is the Windows drive itself, while "/" is Docker's virtual disk,
// which reports its own maximum rather than what is left on C:.
//
// Pushed to the manager's own row, so it reaches their phone, and to whoever
// AppSetting `disk_alert_employees` names (Salem). The admin feed
// (notifyAdmin) is a screen, and nobody opens a screen to learn that the site
// is about to stop. It reports rather than throws.

/** `test` sends a sample now, whatever the disk holds (`?job=disk&test=1`, behind CRON_SECRET). */
/** The PC's drive as the site sees it, or null when the backups folder is not mounted. */
export async function readPcDisk(): Promise<{ free: number; total: number } | null> {
  const folder = await firstVisibleFolder();
  if (!folder) return null;
  try {
    const stats = await statfs(folder);
    return { free: Number(stats.bavail) * Number(stats.bsize), total: Number(stats.blocks) * Number(stats.bsize) };
  } catch {
    return null;
  }
}

/** Whether this employee is one the disk alert goes to (and so sees the card). */
export async function watchesDisk(employeeId: string): Promise<boolean> {
  return diskAlertRecipients(null, await getSetting(DISK_ALERT_EMPLOYEES_KEY)).includes(employeeId);
}

export async function runDiskAlert(now: Date = new Date(), test = false) {
  const folder = await firstVisibleFolder();
  if (!folder) return { checked: false, reason: "the backups folder is not mounted" };

  const stats = await statfs(folder);
  const free = Number(stats.bavail) * Number(stats.bsize);
  const total = Number(stats.blocks) * Number(stats.bsize);
  const freeGb = Math.round((free / 1024 ** 3) * 10) / 10;
  const level = test ? "low" : diskAlertLevel(free);
  if (!level) return { checked: true, freeGb, level: null };

  const managerId = await managerEmployeeId();
  const recipients = diskAlertRecipients(managerId, await getSetting(DISK_ALERT_EMPLOYEES_KEY));
  if (!recipients.length) return { checked: true, freeGb, level, told: 0, reason: "nobody to tell" };

  const timeZone = await getTimezone();
  const real = diskAlertCopy(level, free, total);
  const copy = test ? { title: `🧪 Test · ${real.title}`, message: `${real.message} (This is a test: an alert like this comes under 30 GB free.)` } : real;
  const dedupeKey = test ? `disk-test:${now.getTime()}` : diskAlertKey(level, dayKeyIn(timeZone, now), hourIn(timeZone, now));
  let told = 0;
  for (const employeeId of recipients) {
    // The dedupe key is unique per notification row, so each person gets their own.
    const sent = await dispatchNotification({
      employeeId,
      type: "SYSTEM_NOTIFICATION",
      ...copy,
      url: employeeId === managerId ? "/admin" : "/employee",
      dedupeKey: `${dedupeKey}:${employeeId}`,
    }).catch(() => ({ created: false }));
    if (sent.created) told += 1;
  }
  return { checked: true, freeGb, level, told };
}
