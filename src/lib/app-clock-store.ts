import { prisma } from "@/lib/db";
import { notifyAdmin } from "@/lib/admin-notifications";
import { APP_CLOCK_HOURS, APP_CLOCK_PLACES, asPunches, checkClockHours, checkEarliestClockIn, checkClockPlace, clockedInAlert, distanceMetres, isDoubleTap, mapLink, rawFix, readClockFix, readClockHours, readClockPlaces, refusedClockAlert, type ClockFix, type ClockKind } from "@/lib/app-clock";
import { getSetting, getTimezone, getWorkHours } from "@/lib/settings";
import { dayKeyToDate, formatTimeIn, instantAt, shiftDayKey, wallClockIn } from "@/lib/time";
import { DAY_TURNS_AT, EARLIEST_CLOCK_IN_FROM, workDayKey, type Punch } from "@/lib/attendance";
import { Refusal } from "@/lib/refusal";

// The database side of clocking in from the app (lib/app-clock.ts).
//
// Not "use server": every export of one of those is callable over the network,
// and these trust their caller to have checked who is asking.

/** Every app punch from `since` on, as the sync reads punches. */
export async function appPunchesSince(since: Date): Promise<Punch[]> {
  const rows = await prisma.appPunch.findMany({
    where: { at: { gte: since } },
    orderBy: { at: "asc" },
    select: { employeeId: true, at: true, employee: { select: { deviceUserId: true } } },
  });
  const numbers = new Map(rows.map((row) => [row.employeeId, row.employee.deviceUserId]));
  return asPunches(rows, (employeeId) => numbers.get(employeeId));
}

/** One person's app punches in a span, with where each was made. */
export async function appPunchesBetween(from: Date, to: Date, employeeId?: string) {
  return prisma.appPunch.findMany({
    where: { at: { gte: from, lt: to }, ...(employeeId ? { employeeId } : {}) },
    orderBy: { at: "asc" },
    select: {
      id: true,
      employeeId: true,
      at: true,
      latitude: true,
      longitude: true,
      accuracy: true,
      employee: { select: { name: true } },
    },
  });
}

type RawPosition = { latitude: unknown; longitude: unknown; accuracy: unknown; fixedAt: unknown };

/**
 * A press of "Clock in here" or "Clock out here", from the iPhone app or the website: the position
 * read, the punch kept — and the try written down either way, refused ones
 * included, with where the phone said it was. A refused try also tells the
 * manager (asked for on 2026-11-24: "خليه يحفظ كل محاولة بصمة من التلفون
 * وخليه يسجل الموقع"). Refusals still reach the caller as before.
 */
export async function clockInFromApp(employeeId: string, raw: RawPosition, source: "app" | "web", now: Date = new Date()) {
  const seen = rawFix(raw);
  const place = readClockPlaces(await getSetting(APP_CLOCK_PLACES))[employeeId] ?? null;
  const distance =
    place && seen.latitude !== null && seen.longitude !== null
      ? Math.round(distanceMetres({ latitude: seen.latitude, longitude: seen.longitude }, place))
      : null;
  const keep = (outcome: "RECORDED" | "REPEATED" | "REFUSED" | "PENDING" | "PENDING_IN", reason: string | null) =>
    prisma.appClockAttempt
      .create({
        data: { employeeId, at: now, source, outcome, reason, ...seen, distanceMetres: distance },
        select: { id: true },
      })
      .catch((error) => {
        // The record of a try must never undo the try itself.
        console.error("[app-clock-attempt]", error);
        return null;
      });

  try {
    const punch = await recordAppPunch(employeeId, readClockFix(raw, now), now);
    if (punch.pending) {
      // A clock-out from the app waits for the manager (2026-12-20, the owner:
      // "when he click on it it sends an approval from the manager").
      // A clock-in before the day starts, for somebody whose day runs from
      // their clock-in, waits too (2026-12-23: "اعمل البصمه قبل الساعه 11 لوائل
      // بموافقة").
      if (!punch.repeated) {
        const early = punch.kind === "in";
        const attempt = await keep(
          early ? "PENDING_IN" : "PENDING",
          early ? "Clock-in before the day starts — waiting for the manager's approval" : "Waiting for the manager's approval"
        );
        const who = await prisma.employee.findUnique({ where: { id: employeeId }, select: { name: true } });
        const fix = readClockFix(raw, now);
        await notifyAdmin({
          type: "ATTENDANCE",
          title: `${who?.name ?? "Somebody"} asks to clock ${early ? "in early" : "out"} from the app at ${formatTimeIn(await getTimezone(), now) ?? ""}`,
          message: `At ${fix.latitude.toFixed(6)}, ${fix.longitude.toFixed(6)} (±${Math.round(fix.accuracy)} m). Approve or decline it on Attendance. ${mapLink(fix)}`,
          url: "/admin/attendance#app",
          dedupeKey: `${early ? "APP_CLOCK_IN_REQUEST" : "APP_CLOCK_OUT_REQUEST"}:${attempt?.id ?? `${employeeId}:${now.toISOString()}`}`,
          employeeId,
        }).catch(() => undefined);
      }
      return punch;
    }
    await keep(punch.repeated ? "REPEATED" : "RECORDED", null);
    return punch;
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    const attempt = await keep("REFUSED", error.message);
    const who = await prisma.employee.findUnique({ where: { id: employeeId }, select: { name: true } });
    const kind: ClockKind = (await arrivedToday(employeeId, now).catch(() => false)) ? "out" : "in";
    await notifyAdmin({
      type: "ATTENDANCE",
      ...refusedClockAlert(who?.name ?? "Somebody", formatTimeIn(await getTimezone(), now) ?? "", error.message, seen, distance, kind),
      url: "/admin/attendance#app",
      dedupeKey: `APP_CLOCK_REFUSED:${attempt?.id ?? `${employeeId}:${now.toISOString()}`}`,
      employeeId,
    }).catch(() => undefined);
    throw error;
  }
}

/** Every try from the app in a span, newest first, refused ones included. */
export async function appClockAttemptsBetween(from: Date, to: Date) {
  return prisma.appClockAttempt.findMany({
    where: { at: { gte: from, lt: to } },
    orderBy: { at: "desc" },
    take: 300,
    select: {
      id: true,
      at: true,
      source: true,
      outcome: true,
      reason: true,
      latitude: true,
      longitude: true,
      accuracy: true,
      distanceMetres: true,
      employee: { select: { name: true } },
    },
  });
}

/**
 * Keeps one punch from the app, with its place: the clock-in when today has
 * no arrival yet, the clock-out once it has.
 *
 * Refused for anybody the manager has not turned it on for — the device is how
 * everybody else clocks in, and a button that worked for anyone would make the
 * device optional for the whole team. A second press inside a minute is the
 * same punch and answers with it.
 */
export async function recordAppPunch(employeeId: string, fix: ClockFix, now: Date = new Date()) {
  const person = await prisma.employee.findUnique({
    where: { id: employeeId },
    select: { appClockIn: true, active: true, dayFromArrival: true },
  });
  if (!person?.active || !person.appClockIn) {
    throw new Refusal("Clocking in from the app isn't on for you — use the fingerprint at the studio.");
  }
  // A second press inside a minute is the same punch, so a double tap is
  // never two reads.
  const last = await prisma.appPunch.findFirst({
    where: { employeeId },
    orderBy: { at: "desc" },
    select: { id: true, at: true },
  });
  if (last && isDoubleTap(last.at, now)) return { id: last.id, at: last.at, repeated: true, kind: null, pending: false };
  // Once today has an arrival (the fingerprint's or the app's) a press is the
  // clock-out — 2026-12-06: "عشان يبصم خروج من التطبيق". From 2026-11-21 until
  // then the app clocked in only and the clock-out was on the fingerprint at
  // the studio. A punch is a read like the device's, so the day's last read is
  // its departure and a later press moves it later, as a second scan would.
  const kind: ClockKind = (await arrivedToday(employeeId, now)) ? "out" : "in";

  // A clock-out from the app is a request, from anywhere: it counts once the
  // manager approves it on Attendance (`decideAppClockOut`), 2026-12-20.
  if (kind === "out") {
    const asked = await prisma.appClockAttempt.findFirst({
      where: { employeeId, outcome: "PENDING" },
      orderBy: { at: "desc" },
      select: { at: true },
    });
    if (asked && isDoubleTap(asked.at, now)) return { id: null, at: asked.at, repeated: true, kind, pending: true };
    return { id: null, at: now, repeated: false, kind, pending: true };
  }

  // And only from their place, for somebody the manager gave one
  // (APP_CLOCK_PLACES): "for wael clock in outside the office he should
  // around this coordinates 31.977115, 35.866423" — the clock-out too.
  const place = readClockPlaces(await getSetting(APP_CLOCK_PLACES))[employeeId];
  checkClockPlace(fix, place, kind);

  // And only inside their hours, when the manager set some on their page
  // (APP_CLOCK_HOURS) — the clock-in only; nobody is kept from going home.
  const hours = readClockHours(await getSetting(APP_CLOCK_HOURS))[employeeId];
  const timeZone = await getTimezone();
  checkClockHours(wallClockIn(timeZone, now), hours, kind);
  // And never before 10:00, from 2026-12-26 — for everybody.
  const dayKey = workDayKey(timeZone, now);
  checkEarliestClockIn(dayKey, wallClockIn(timeZone, now), kind);

  // Somebody whose day runs from their clock-in (Wael) gets an earlier end
  // for an early one, so a clock-in before the day starts waited for the
  // manager (2026-12-23 to 2026-12-25). Approved, it counts at the time
  // pressed; declined, at the day's start (`decideAppClockOut`). From
  // 2026-12-26 the 10:00 floor replaces the approval: 10:00–11:00 counts
  // at once.
  if (
    person.dayFromArrival &&
    dayKey < EARLIEST_CLOCK_IN_FROM &&
    wallClockIn(timeZone, now) < (await getWorkHours()).start
  ) {
    const asked = await prisma.appClockAttempt.findFirst({
      where: { employeeId, outcome: "PENDING_IN" },
      orderBy: { at: "desc" },
      select: { at: true },
    });
    if (asked && isDoubleTap(asked.at, now)) return { id: null, at: asked.at, repeated: true, kind, pending: true };
    return { id: null, at: now, repeated: false, kind, pending: true };
  }

  const row = await prisma.appPunch.create({
    data: { employeeId, at: now, latitude: fix.latitude, longitude: fix.longitude, accuracy: fix.accuracy },
    select: { id: true, at: true },
  });

  // The manager is told at once, with the exact spot — the owner, 2026-11-21:
  // "it must show me also the exact location he clocked in". The month's list
  // on /admin/attendance has the same punch with its map link.
  const who = await prisma.employee.findUnique({ where: { id: employeeId }, select: { name: true } });
  await notifyAdmin({
    type: "ATTENDANCE",
    ...clockedInAlert(who?.name ?? "Somebody", formatTimeIn(await getTimezone(), row.at) ?? "", fix, place ?? null, kind),
    url: "/admin/attendance",
    dedupeKey: `APP_CLOCK_IN:${row.id}`,
    employeeId,
  });
  return { ...row, repeated: false, kind, pending: false };
}

/**
 * Whether today already has an arrival for this person: a read from the
 * fingerprint or an app punch. Today is the working day (DAY_TURNS_AT), so a
 * press at 00:30 is last night's clock-out, as writeAppDay files it.
 */
export async function arrivedToday(employeeId: string, now: Date) {
  const timeZone = await getTimezone();
  const dayKey = workDayKey(timeZone, now);
  const record = await prisma.attendanceRecord.findUnique({
    where: { employeeId_day: { employeeId, day: dayKeyToDate(dayKey) } },
    select: { arrivedAt: true },
  });
  if (record?.arrivedAt) return true;
  const from = instantAt(dayKey, DAY_TURNS_AT, timeZone);
  if (!from) return false;
  if ((await prisma.appPunch.count({ where: { employeeId, at: { gte: from } } })) > 0) return true;
  // An early clock-in waiting for the manager is an arrival too: the next
  // press is the clock-out, not a second clock-in.
  return (await prisma.appClockAttempt.count({ where: { employeeId, outcome: "PENDING_IN", at: { gte: from } } })) > 0;
}

/**
 * What the home page's clock card shows about the app: null for anybody it is
 * not on for, and today's punches from it for whoever it is.
 */
export async function myAppClock(employeeId: string, dayKey: string, timeZone: string) {
  const person = await prisma.employee.findUnique({ where: { id: employeeId }, select: { appClockIn: true } });
  if (!person?.appClockIn) return null;

  // The working day, 05:00 to 05:00 (DAY_TURNS_AT): a clock-out after
  // midnight is still listed under the day it closes.
  const from = instantAt(dayKey, DAY_TURNS_AT, timeZone);
  const to = instantAt(shiftDayKey(dayKey, 1), DAY_TURNS_AT, timeZone);
  if (!from || !to) return { punches: [] };

  const rows = await appPunchesBetween(from, to, employeeId);
  return {
    punches: rows.map((row) => ({ time: formatTimeIn(timeZone, row.at) ?? "", link: mapLink(row) })),
  };
}

/** What somebody is told when their clock-out (or early clock-in) from the app is waiting for the manager. */
export function pendingSentence(time: string, kind: ClockKind | null = "out") {
  if (kind === "in") {
    return `Your clock-in at ${time} is before the day starts, so it was sent to the manager for approval. Approved, it counts from ${time}; otherwise from the start of the day.`;
  }
  return `Your clock-out at ${time} was sent to the manager for approval. It counts once approved.`;
}
