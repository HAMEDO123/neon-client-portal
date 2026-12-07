"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { headlineOf, readSupplyLines, summaryOf, totalOf } from "@/lib/supply-requests";
import { requireAdmin } from "@/lib/admin-guard";
import { requireEmployee } from "@/lib/employee-session";
import { answering, Refusal, type Answer } from "@/lib/refusal";
import { saveFile } from "@/lib/storage";
import { readReceipt } from "@/lib/ai/receipts";
import { dispatchNotification } from "@/lib/notifications/engine";
import { correctedReceiptCount, countedReceiptAmount, readCountsBox, receiptPeriod } from "@/lib/payroll";
import { MANUAL, chargedHours } from "@/lib/attendance";
import { awayHoursOf, awayMinutesOf, readBreaks } from "@/lib/attendance-breaks";
import { syncAttendance, type SyncReport } from "@/lib/attendance-sync";
import {
  clearDeviceLog,
  createDeviceUser,
  removeDeviceUser,
  setClock,
  type DeviceAddress,
} from "@/lib/attendance-device";
import { currentDeviceAddress } from "@/lib/attendance-locate";
import { notifyAdmin } from "@/lib/admin-notifications";
import { getTimezone, getWorkHours } from "@/lib/settings";
import { personHours } from "@/lib/work-hours";
import { dayKeyToDate, todayKey, wallClockIn } from "@/lib/time";
import { appendLine, REPORT_LIMIT } from "@/lib/daily-report";
import type { PayBasis, SupplyRequestStatus } from "@/generated/prisma/enums";

// Office supply requests, expense receipts and attendance.
//
// The same rule as everywhere else in the employee portal: the employee comes
// from the session, and every employee-facing write is scoped by ownership.

function refreshEmployee() {
  revalidatePath("/employee/requests");
  revalidatePath("/employee", "layout");
}

function refreshAdmin() {
  revalidatePath("/admin/requests");
  revalidatePath("/admin/payroll");
}

// --- The day's own report --------------------------------------------------

/**
 * What the employee says happened today, in their own words.
 *
 * Upserted on (employee, day): writing again during the day edits the same
 * report rather than adding another note, so the manager reads one account of
 * Tuesday instead of seven fragments of it. There is no "submit once and it
 * locks" — somebody remembering at six o'clock what they did at eleven should
 * be able to add it.
 *
 * The manager is told once a day per person, not once per edit. A report that
 * is still being written should not buzz a phone every time a sentence lands.
 */
export async function saveDailyReport(formData: FormData) {
  const employee = await requireEmployee();

  const text = String(formData.get("text") ?? "").trim().slice(0, 4000);
  if (!text) throw new Error("Write something before sending it.");

  const timezone = await getTimezone();
  const dayKey = todayKey(timezone);

  await prisma.dailyReport.upsert({
    where: { employeeId_day: { employeeId: employee.id, day: dayKeyToDate(dayKey) } },
    create: { employeeId: employee.id, day: dayKeyToDate(dayKey), text },
    update: { text },
  });

  await notifyAdmin({
    type: "TASK_STATUS_CHANGED",
    title: `${employee.name} wrote today's report`,
    message: text.length > 200 ? `${text.slice(0, 200)}…` : text,
    url: "/admin/requests",
    // Keyed on the person and the day, so edits collapse into the one telling.
    dedupeKey: `DAILY_REPORT:${employee.id}:${dayKey}`,
    employeeId: employee.id,
  }).catch(() => null);

  revalidatePath("/employee/requests");
  revalidatePath("/admin/requests");
}

/**
 * One more thing done, added to today's report from the home screen.
 *
 * The report was a single box on another page, written at the end of the day
 * if it was written at all — which is the wrong moment for it: by six o'clock
 * the morning has gone. This adds a line where somebody already is, the moment
 * they finish something, and the long box still edits the same text afterwards.
 *
 * The manager is told once a day, on the same key as the long box, so a report
 * written in eight pieces is still one telling rather than eight.
 */
export async function addToDailyReport(formData: FormData): Promise<Answer> {
  return answering(async () => {
    const employee = await requireEmployee();

    const line = String(formData.get("line") ?? "").trim().slice(0, REPORT_LIMIT);
    if (!line) throw new Refusal("Write what you did before adding it.");

    const timezone = await getTimezone();
    const dayKey = todayKey(timezone);
    const day = dayKeyToDate(dayKey);

    // One after the other, as everything else here reads.
    const existing = await prisma.dailyReport.findUnique({
      where: { employeeId_day: { employeeId: employee.id, day } },
      select: { text: true },
    });

    // The studio's own clock, never the server's: a line stamped 15:40 for
    // something done at 18:40 is worse than no time at all.
    const text = appendLine(existing?.text ?? "", line, wallClockIn(timezone, new Date()));

    await prisma.dailyReport.upsert({
      where: { employeeId_day: { employeeId: employee.id, day } },
      create: { employeeId: employee.id, day, text },
      update: { text },
    });

    await notifyAdmin({
      type: "TASK_STATUS_CHANGED",
      title: `${employee.name} wrote today's report`,
      message: text.length > 200 ? `${text.slice(0, 200)}…` : text,
      url: "/admin/requests",
      dedupeKey: `DAILY_REPORT:${employee.id}:${dayKey}`,
      employeeId: employee.id,
    }).catch(() => null);

    revalidatePath("/employee");
    revalidatePath("/employee/requests");
    revalidatePath("/admin/requests");
  });
}

// --- Office supplies -------------------------------------------------------

/**
 * Asking to buy things — one request, as many lines as the trip has.
 *
 * The form posts three parallel lists (`lineName`, `lineQuantity`,
 * `lineCost`), which is what `getAll` gives back in the order they were typed.
 * Empty rows are dropped rather than refused: somebody who added a box and
 * changed their mind should not have to find and remove it.
 *
 * `item` and `estimatedCost` on the request itself stay filled — a headline
 * and the total — because every screen and notification already reads them,
 * and a request that suddenly had neither would go quiet in all of them.
 */
export async function createSupplyRequest(formData: FormData) {
  const employee = await requireEmployee();

  // Both shapes of the form — the website's list and the one thing the app
  // still sends. lib/supply-requests.ts says why that matters.
  const lines = readSupplyLines(formData);
  if (lines.length === 0) throw new Error("Add at least one thing to buy.");

  await prisma.supplyRequest.create({
    data: {
      employeeId: employee.id,
      item: headlineOf(lines).slice(0, 200),
      // The one line the notification and the decided table have room for.
      quantity: summaryOf(lines),
      note: String(formData.get("note") ?? "").trim().slice(0, 1000) || null,
      estimatedCost: totalOf(lines),
      urgent: formData.get("urgent") === "on",
      lines: { create: lines },
    },
  });

  refreshEmployee();
  refreshAdmin();
}

export async function cancelSupplyRequest(id: string) {
  const employee = await requireEmployee();

  // Own requests only, and only while the manager has not decided yet.
  await prisma.supplyRequest.deleteMany({
    where: { id, employeeId: employee.id, status: "PENDING" },
  });

  refreshEmployee();
  refreshAdmin();
}

export async function decideSupplyRequest(id: string, status: SupplyRequestStatus, formData?: FormData) {
  await requireAdmin();

  const decisionNote = String(formData?.get("decisionNote") ?? "").trim().slice(0, 500) || null;

  const request = await prisma.supplyRequest.update({
    where: { id },
    data: { status, decisionNote, decidedAt: new Date() },
    include: { employee: { select: { id: true, name: true } } },
  });

  const wording: Record<SupplyRequestStatus, string> = {
    PENDING: "is waiting for a decision",
    APPROVED: "was approved",
    REJECTED: "was not approved",
    PURCHASED: "has been bought",
  };

  await dispatchNotification({
    employeeId: request.employee.id,
    type: "SYSTEM_NOTIFICATION",
    title: "Supply request update",
    message: `Your request for ${request.item} ${wording[status]}.${decisionNote ? ` ${decisionNote}` : ""}`,
    url: "/employee/requests",
    // One notification per decision, so re-saving the same decision is silent.
    dedupeKey: `SUPPLY:${request.id}:${status}`,
  }).catch(() => {});

  refreshAdmin();
  refreshEmployee();
}

// --- Expense receipts (salary++) -------------------------------------------

/**
 * Stores a receipt's photo and reads it.
 *
 * It answers with a refusal rather than throwing one (lib/refusal.ts): "that
 * is not a photo" and "that photo could not be read" are the two things worth
 * telling somebody holding a receipt, and thrown they reached a production
 * page as "Minified React error #441". The phone API turns the answer back
 * into the `{ error }` it always sent.
 */
export async function submitReceipt(formData: FormData): Promise<Answer> {
  const employee = await requireEmployee();

  return answering(() => storeReceipt(employee.id, formData));
}

async function storeReceipt(employeeId: string, formData: FormData) {
  const photo = formData.get("photo");
  if (!(photo instanceof File) || photo.size === 0) throw new Refusal("Attach a photo of the receipt.");

  const saved = await saveFile(photo, `receipts/${employeeId}`, "image");
  const timezone = await getTimezone();

  const receipt = await prisma.expenseReceipt.create({
    data: {
      employeeId,
      imageUrl: saved.url,
      // The month it is sent in, and it stays there whatever date the reading
      // finds printed on it — see `receiptPeriod` for what following the
      // printed date did.
      periodMonth: receiptPeriod(todayKey(timezone)),
    },
  });

  // Read it straight away. A failure here leaves the row PENDING with a note
  // rather than losing the receipt.
  const result = await readReceipt(saved.url);

  if (result.ok) {
    const { reading } = result;
    await prisma.expenseReceipt.update({
      where: { id: receipt.id },
      data: {
        status: "ANALYZED",
        vendor: reading.vendor,
        receiptDate: reading.date ? new Date(`${reading.date}T00:00:00.000Z`) : null,
        rawAmount: reading.amount,
        countedAmount: countedReceiptAmount(reading.amount),
        currency: reading.currency,
        summary: reading.summary,
        aiNotes: reading.notes,
      },
    });
  } else {
    await prisma.expenseReceipt.update({
      where: { id: receipt.id },
      data: { status: "FAILED", aiNotes: result.error },
    });
  }

  refreshEmployee();
  refreshAdmin();
}

export async function deleteReceipt(id: string) {
  const employee = await requireEmployee();
  await prisma.expenseReceipt.deleteMany({ where: { id, employeeId: employee.id } });
  refreshEmployee();
  refreshAdmin();
}

/**
 * The manager corrects what the model read, and says what a receipt counts for.
 *
 * The cap is what somebody's receipt gets by itself — `submitReceipt` above is
 * the only way one of the team's reaches the table, and it never writes more.
 * The manager's own figure is not held to it: see `correctedReceiptCount` for
 * which of the two a saved form means. `countedAmount` is an optional field,
 * because the phone app posts this form without it.
 */
export async function correctReceipt(id: string, formData: FormData) {
  await requireAdmin();

  const rawAmount = Number(formData.get("rawAmount") ?? "");
  const amount = Number.isFinite(rawAmount) && rawAmount > 0 ? rawAmount : null;

  const stored = await prisma.expenseReceipt.findUnique({
    where: { id },
    select: { rawAmount: true, countedAmount: true },
  });
  // Taken back by whoever sent it while this page was open: nothing to correct.
  if (!stored) {
    refreshAdmin();
    return;
  }

  await prisma.expenseReceipt.update({
    where: { id },
    data: {
      rawAmount: amount,
      countedAmount: correctedReceiptCount(stored, amount, readCountsBox(formData.get("countedAmount"))),
      vendor: String(formData.get("vendor") ?? "").trim().slice(0, 120) || null,
      status: "ANALYZED",
    },
  });

  // The person who sent it sees what it counts for on their own list.
  refreshEmployee();
  refreshAdmin();
}

// --- Attendance ------------------------------------------------------------

/**
 * Records what one day cost somebody: hours late at the start, hours left
 * early at the end. Upserted on (employee, day) so the attendance device can
 * push the same shape later without creating duplicates.
 */
export async function setAttendance(formData: FormData) {
  await requireAdmin();

  const employeeId = String(formData.get("employeeId") ?? "");
  const day = String(formData.get("day") ?? "");
  const hoursRaw = Number(formData.get("delayHours") ?? 0);
  const earlyRaw = Number(formData.get("earlyHours") ?? 0);

  if (!employeeId || !/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error("Pick an employee and a day.");

  const delayHours = Number.isFinite(hoursRaw) ? Math.max(0, Math.min(hoursRaw, 24)) : 0;
  // Both ends, because a correction that can only fix one of them leaves the
  // other wrong and looking deliberate.
  const earlyHours = Number.isFinite(earlyRaw) ? Math.max(0, Math.min(earlyRaw, 24)) : 0;
  const date = new Date(`${day}T00:00:00.000Z`);

  // Written as MANUAL on both paths, and on update as well as create: editing a
  // day the device recorded is the manager saying the device was wrong about
  // it, so the row becomes theirs and the next sync leaves it alone
  // (`mayDeviceWrite` in lib/attendance.ts). Relying on the column default
  // would mark a corrected device row as DEVICE and let it be overwritten.
  await prisma.attendanceRecord.upsert({
    where: { employeeId_day: { employeeId, day: date } },
    create: {
      employeeId,
      day: date,
      delayHours,
      earlyHours,
      source: MANUAL,
      note: String(formData.get("note") ?? "").trim().slice(0, 200) || null,
    },
    update: {
      delayHours,
      earlyHours,
      source: MANUAL,
      note: String(formData.get("note") ?? "").trim().slice(0, 200) || null,
    },
  });

  refreshAdmin();
}

/** "1.5" → 1.5, "" → 0, and anything else is not a number of hours. */
function readHours(value: FormDataEntryValue | null): number | null {
  const text = String(value ?? "").trim();
  if (text === "") return 0;
  const hours = Number(text);
  if (!Number.isFinite(hours) || hours < 0 || hours > 24) return null;
  return Math.round(hours * 100) / 100;
}

/**
 * One day of the attendance month, as the manager says it was: hours late,
 * hours left early, and why. From a cell of the grid on /admin/attendance.
 *
 * The row becomes the manager's (MANUAL), so the device never writes over it
 * again — the same rule as the payroll screen's form. What the device saw
 * (arrived, left) is kept on the row; only the hours and the note change.
 *
 * What it costs is worked out rather than typed. On a day the device gave
 * times for, the charge is whatever the day fell short of the end this person
 * owed — the studio's day pushed back by how late they were and by every
 * minute of the step-outs typed here — so recording a step-out no longer
 * charges for it by itself. Only a day with no times at all is charged the
 * hours in the boxes, because then there is nothing to measure.
 * Answers in words rather than throwing them (lib/refusal.ts).
 */
export async function editAttendanceDay(formData: FormData): Promise<Answer> {
  return answering(async () => {
    await requireAdmin();

    const employeeId = String(formData.get("employeeId") ?? "");
    const day = String(formData.get("day") ?? "");
    if (!employeeId || !/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Refusal("That day could not be found.");

    const delayHours = readHours(formData.get("delayHours"));
    const earlyHours = readHours(formData.get("earlyHours"));
    if (delayHours == null || earlyHours == null) throw new Refusal("Hours are a number from 0 to 24.");

    // Out in the middle of the day and back, as many times as were typed.
    const away = readBreaks(formData.getAll("breakOut"), formData.getAll("breakBack"));
    if (!away.ok) throw new Refusal(away.error);
    const breaks = away.breaks;
    const awayHours = awayHoursOf(breaks);

    const person = await prisma.employee.findUnique({ where: { id: employeeId }, select: { id: true, dayFromArrival: true } });
    if (!person) throw new Refusal("That person could not be found.");

    const note = String(formData.get("note") ?? "").trim().slice(0, 200) || null;
    const date = dayKeyToDate(day);

    // One after the other, as every multi-query path here is.
    const existing = await prisma.attendanceRecord.findUnique({
      where: { employeeId_day: { employeeId, day: date } },
      select: { arrivedAt: true, departedAt: true },
    });
    const hours = await getWorkHours();
    const timeZone = await getTimezone();
    const shortHours = chargedHours({
      hours: personHours(hours, person),
      timeZone,
      dayKey: day,
      arrivedAt: existing?.arrivedAt ?? null,
      departedAt: existing?.departedAt ?? null,
      awayMinutes: awayMinutesOf(breaks),
      typed: { delayHours, earlyHours, awayHours },
    });

    await prisma.attendanceRecord.upsert({
      where: { employeeId_day: { employeeId, day: date } },
      create: { employeeId, day: date, delayHours, earlyHours, breaks, awayHours, shortHours, source: MANUAL, note },
      update: { delayHours, earlyHours, breaks, awayHours, shortHours, source: MANUAL, note },
    });

    refreshAdmin();
    revalidatePath("/admin/attendance");
  });
}

/** Takes one day's record away — on today, the device writes it again at its next read. */
export async function removeAttendanceDay(employeeId: string, day: string): Promise<Answer> {
  return answering(async () => {
    await requireAdmin();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Refusal("That day could not be found.");
    await prisma.attendanceRecord.deleteMany({ where: { employeeId, day: dayKeyToDate(day) } });
    refreshAdmin();
    revalidatePath("/admin/attendance");
  });
}

export async function deleteAttendance(id: string) {
  await requireAdmin();
  await prisma.attendanceRecord.delete({ where: { id } });
  refreshAdmin();
}

/**
 * Pairs somebody with their number on the fingerprint device, or clears it.
 *
 * The number is taken off whoever else held it first. It is unique — two people
 * must never share one finger, because attendance decides pay — but a manager
 * re-pairing a number that somebody else had is an ordinary thing to do when
 * staff change, and it should move rather than fail with a constraint error
 * they cannot act on.
 */
export async function setDeviceUserId(employeeId: string, formData: FormData) {
  await requireAdmin();

  const raw = String(formData.get("deviceUserId") ?? "").trim().slice(0, 32);
  const deviceUserId = raw === "" ? null : raw;

  if (deviceUserId) {
    await prisma.employee.updateMany({
      where: { deviceUserId, NOT: { id: employeeId } },
      data: { deviceUserId: null },
    });
  }

  await prisma.employee.update({ where: { id: employeeId }, data: { deviceUserId } });
  refreshAdmin();
}

/**
 * Asks the device for today's arrivals now, rather than waiting for the pass
 * that runs on its own.
 *
 * Today only, deliberately: the button is for "I have just enrolled somebody,
 * does it work", and a button on a payroll screen should not be able to reach
 * back into months that are settled. Reaching further is a decision, and a
 * decision belongs somewhere it has to be typed.
 */
export async function syncAttendanceNow(): Promise<SyncReport> {
  await requireAdmin();
  const report = await syncAttendance();
  refreshAdmin();
  return report;
}

export type DeviceWrite = { ok: true; message: string } | { ok: false; error: string };

/** Everything that writes to the machine goes through here: admin only, and it never throws at a screen. */
async function writeToDevice(work: (at: DeviceAddress) => Promise<string>): Promise<DeviceWrite> {
  await requireAdmin();

  const at = await currentDeviceAddress();
  if (!at) return { ok: false, error: "No device is configured on this server." };

  try {
    const message = await work(at);
    refreshAdmin();
    return { ok: true, message };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Adds somebody to the device.
 *
 * Creates the record only — the finger has to be enrolled at the machine by the
 * person themselves, and the message says so, because a manager who thinks this
 * finished the job will wonder for a week why nothing is recorded.
 */
export async function addDeviceUser(formData: FormData): Promise<DeviceWrite> {
  const deviceUserId = String(formData.get("deviceUserId") ?? "").trim().slice(0, 32);
  const name = String(formData.get("name") ?? "").trim().slice(0, 24);

  return writeToDevice(async (at) => {
    await createDeviceUser(at, { deviceUserId, name });
    return `${name} added as number ${deviceUserId}. Now enrol their finger at the device itself — that part cannot be done from here.`;
  });
}

/**
 * Removes somebody from the device, and unpairs them here.
 *
 * Both together on purpose: a pairing pointing at a slot that no longer exists
 * is a person the platform believes is being recorded and who is not.
 */
export async function deleteDeviceUser(formData: FormData): Promise<DeviceWrite> {
  // The uid comes from the form rather than being bound to the action, so the
  // screen can report what happened — a destructive button whose only feedback
  // is a row failing to disappear tells you nothing about why.
  const uid = Number(formData.get("uid"));
  const deviceUserId = String(formData.get("deviceUserId") ?? "");

  return writeToDevice(async (at) => {
    await removeDeviceUser(at, uid);
    const unpaired = await prisma.employee.updateMany({
      where: { deviceUserId },
      data: { deviceUserId: null },
    });
    return unpaired.count > 0
      ? `Removed from the device, and unpaired here.`
      : `Removed from the device.`;
  });
}

/**
 * Wipes the device's attendance log.
 *
 * Guarded by a typed word rather than a boolean: this destroys arrivals that
 * exist nowhere else, because a sync only ever records days from its cutoff
 * onward. A stray call with a default argument must not be able to do it.
 */
export async function clearDeviceAttendanceLog(formData: FormData): Promise<DeviceWrite> {
  if (String(formData.get("confirm") ?? "").trim().toUpperCase() !== "WIPE") {
    return { ok: false, error: 'Type WIPE to confirm. Nothing was cleared.' };
  }

  return writeToDevice(async (at) => {
    await clearDeviceLog(at);
    return "The device's log is empty. Anything it held that was never synced is gone.";
  });
}

export type ClockResult =
  | { ok: false; reason: "no-device" | "failed"; error?: string }
  | { ok: true; wallClock: string; driftSeconds: number };

/**
 * Puts the device's clock right from the server's own.
 *
 * Worth a button rather than a one-off script: this machine's backup battery is
 * dead, so it loses the date at every power cut, and a device that thinks it is
 * the year 2000 records arrivals nobody will ever look at. Setting it is the
 * one repair a manager can make from their desk.
 */
export async function setDeviceClockNow(): Promise<ClockResult> {
  await requireAdmin();

  const at = await currentDeviceAddress();
  if (!at) return { ok: false, reason: "no-device" };

  try {
    const timeZone = await getTimezone();
    const clock = await setClock(at, timeZone);
    refreshAdmin();
    return { ok: true, wallClock: clock.wallClock, driftSeconds: clock.driftSeconds };
  } catch (error) {
    return { ok: false, reason: "failed", error: error instanceof Error ? error.message : String(error) };
  }
}

export async function setEmployeePay(id: string, formData: FormData) {
  await requireAdmin();

  const amount = Number(formData.get("salaryAmount") ?? "");
  const basisRaw = String(formData.get("payBasis") ?? "MONTHLY");
  const payBasis: PayBasis = basisRaw === "WEEKLY" ? "WEEKLY" : "MONTHLY";

  await prisma.employee.update({
    where: { id },
    data: {
      salaryAmount: Number.isFinite(amount) && amount > 0 ? amount : null,
      payBasis,
    },
  });

  refreshAdmin();
  revalidatePath(`/admin/employees/${id}`);
}
