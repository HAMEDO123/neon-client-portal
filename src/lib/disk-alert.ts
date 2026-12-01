// Telling the manager the PC's disk is filling up (2026-11-30: "ضيف التنبيه").
//
// On 2026-11-30 drive C reached 0 MB free. Docker froze, the database could
// not write, and clients.neonjo.com was down for about fifty minutes. The status
// screen's "The PC's disk" row could have warned of it, but only to somebody
// who opened that screen.
// So the ten-minute pass now looks at the same drive (statfs of the backups
// folder, which is on C:) and pushes to the manager's phone:
//
//   - under 30 GB free: once a day;
//   - under 10 GB free: every three hours until something is done.
//
// Pure, and tested: where it turns, what it says, and how often.

const GB = 1024 ** 3;

/** Below this much free space the manager is told, once a day. */
export const DISK_LOW_BELOW = 30 * GB;
/** Below this much the warning repeats every three hours. */
export const DISK_CRITICAL_BELOW = 10 * GB;
const CRITICAL_REPEAT_HOURS = 3;

export type DiskAlertLevel = "low" | "critical";

export function diskAlertLevel(freeBytes: number): DiskAlertLevel | null {
  if (!Number.isFinite(freeBytes) || freeBytes < 0) return null;
  if (freeBytes < DISK_CRITICAL_BELOW) return "critical";
  if (freeBytes < DISK_LOW_BELOW) return "low";
  return null;
}

/**
 * The notification's dedupe key: one a day for low, one per three-hour block for
 * critical. `hour` is the studio's hour of the day (0–23).
 */
export function diskAlertKey(level: DiskAlertLevel, dayKey: string, hour: number): string {
  if (level === "low") return `disk-low:${dayKey}`;
  const block = Math.floor(Math.max(0, Math.min(23, hour)) / CRITICAL_REPEAT_HOURS);
  return `disk-critical:${dayKey}:${block}`;
}

function gb(bytes: number): string {
  return (bytes / GB).toFixed(bytes < 10 * GB ? 1 : 0);
}

export function diskAlertCopy(level: DiskAlertLevel, freeBytes: number, totalBytes: number): { title: string; message: string } {
  const free = `${gb(freeBytes)} GB free of ${gb(totalBytes)} GB`;
  if (level === "critical") {
    return {
      title: "⚠️ The PC's disk is almost full",
      message: `${free} on drive C. When it fills, the site stops (as on 30 Nov). Free some space now.`,
    };
  }
  return {
    title: "The PC's disk is getting full",
    message: `${free} on drive C. Free some space before it fills and the site stops.`,
  };
}

/**
 * Who else is told besides the manager: AppSetting `disk_alert_employees`, a
 * JSON list of employee ids (2026-12-01: "دايما ابعث الي ولسالم", so Salem).
 * Anything unreadable is nobody extra, never an error.
 */
export const DISK_ALERT_EMPLOYEES_KEY = "disk_alert_employees";

export function diskAlertRecipients(managerId: string | null, stored: string | null): string[] {
  let extra: unknown = [];
  try {
    extra = stored ? JSON.parse(stored) : [];
  } catch {
    extra = [];
  }
  const ids = [managerId, ...(Array.isArray(extra) ? extra : [])].filter(
    (id): id is string => typeof id === "string" && id.trim().length > 0
  );
  return [...new Set(ids)];
}
