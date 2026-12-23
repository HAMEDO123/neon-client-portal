import { ChevronRight, Fingerprint } from "lucide-react";
import { decideAppClockOut } from "@/lib/actions/app-clock-review-actions";
import { prisma } from "@/lib/db";
import { readClock, readDeviceUsers, type DeviceClock, type DeviceUser } from "@/lib/attendance-device";
import { currentDeviceAddress } from "@/lib/attendance-locate";
import { mappedByDeviceUser } from "@/lib/attendance-store";
import { MAX_DRIFT_SECONDS } from "@/lib/attendance-sync";
import { buildMonth, monthBounds, monthKeyFor, type MonthEntry } from "@/lib/attendance-month";
import { periodOf } from "@/lib/pay-period";
import { setDeviceUserId } from "@/lib/actions/operations-actions";
import { getTimezone, getWorkHours } from "@/lib/settings";
import { dateToDayKey, dayKeyToDate, formatDayIn, formatTimeIn, instantAt, shiftDayKey, todayKey } from "@/lib/time";
import { AttendanceConsole } from "@/components/admin/attendance-console";
import { AttendanceMonth } from "@/components/admin/attendance-month";
import { storedBreaks } from "@/lib/attendance-breaks";
import { countedHours } from "@/lib/attendance";
import type { WorkHours } from "@/lib/work-hours";
import { DeviceUsers } from "@/components/admin/device-users";
import { SaveButton } from "@/components/admin/form-buttons";
import { SectionBar } from "@/components/admin/section-bar";
import { appClockAttemptsBetween, appPunchesBetween } from "@/lib/app-clock-store";
import { mapLink } from "@/lib/app-clock";
import { officeLocation } from "@/lib/mobile/location-service";
import { metresBetween } from "@/lib/staff-location";

// The fingerprint machine's own screen: is it there, is its clock right, who is
// enrolled on it, who those people are here, and what it has recorded lately.
//
// This page does read the device on render, which the payroll screen
// deliberately does not — that is the difference between a page about payroll
// and a page about the machine. It is written to degrade rather than fail: an
// unplugged device makes this say so, in place of the status, and everything
// else on the page still works.

export const dynamic = "force-dynamic";

export default async function AttendanceDevicePage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const { month: askedMonth } = await searchParams;
  // Where it is now — the router can move it, and the platform follows.
  const at = await currentDeviceAddress();
  const timezone = await getTimezone();

  let clock: DeviceClock | null = null;
  let users: DeviceUser[] = [];
  let reachError: string | null = null;

  if (at) {
    try {
      // One after the other: the device holds few connections and refuses new
      // ones once they are used up.
      clock = await readClock(at, timezone);
      users = await readDeviceUsers(at);
    } catch (error) {
      reachError = error instanceof Error ? error.message : String(error);
    }
  }

  const mapped = await mappedByDeviceUser();
  const employees = await prisma.employee.findMany({
    // Everybody the device can be paired to, the manager included — this screen
    // is where that pairing is managed, so excluding them here would make their
    // own number unpairable.
    where: { active: true },
    orderBy: { order: "asc" },
    select: { id: true, name: true, role: true, deviceUserId: true },
  });
  // The month on screen, and everything recorded in it. The bounds are day keys
  // turned into the UTC midnights the `@db.Date` column actually stores, so the
  // query never depends on the server's own offset — the same conversion the
  // sync writes with.
  // The pay period we are in, not the calendar month: on the 3rd the studio is
  // still working the period that began on the 5th before (lib/pay-period.ts).
  const thisMonth = periodOf(todayKey(timezone));
  const monthKey = monthKeyFor(askedMonth, todayKey(timezone));
  const bounds = monthBounds(monthKey);
  const workHours = await getWorkHours();

  const monthRecords = await prisma.attendanceRecord.findMany({
    where: { day: { gte: dayKeyToDate(bounds.from), lte: dayKeyToDate(bounds.to) } },
    orderBy: [{ day: "asc" }],
    include: { employee: { select: { id: true, name: true, active: true, openHours: true } } },
  });

  const entries: MonthEntry[] = monthRecords.flatMap((row) => {
    const dayKey = dateToDayKey(row.day);
    // A row with no readable day is left out rather than placed somewhere: a
    // day in the wrong column is worse than a day missing from the grid.
    return dayKey
      ? [
          {
            employeeId: row.employeeId,
            dayKey,
            delayHours: row.delayHours,
            earlyHours: row.earlyHours,
            awayHours: row.awayHours,
            shortHours: row.shortHours,
            breaks: storedBreaks(row.breaks),
            // A departure the device actually recorded, not an assumption
            // about a day that has none.
            clockedOut: row.departedAt !== null,
            source: row.source,
            note: row.note,
          },
        ]
      : [];
  });

  // Everybody on the team now, plus anybody who has a day this month and has
  // since left — their month must still read correctly rather than losing its
  // days because they are no longer on the list.
  const seen = new Set(employees.map((person) => person.id));
  const people = [
    ...employees.map((person) => ({ id: person.id, name: person.name, active: true })),
    ...monthRecords
      .map((row) => row.employee)
      .filter((person) => !seen.has(person.id) && (seen.add(person.id), true))
      .map((person) => ({ id: person.id, name: person.name, active: person.active })),
  ];

  const month = buildMonth({ monthKey, hours: workHours, todayKey: todayKey(timezone), people, entries });

  // Clock-ins made from the app this month, each with where (lib/app-clock.ts).
  const appFrom = instantAt(bounds.from, "00:00", timezone);
  const appTo = instantAt(shiftDayKey(bounds.to, 1), "00:00", timezone);
  const appPunches = appFrom && appTo ? await appPunchesBetween(appFrom, appTo) : [];
  const appTries = appFrom && appTo ? await appClockAttemptsBetween(appFrom, appTo) : [];
  const office = appPunches.length > 0 ? await officeLocation() : null;

  const driftBad = clock ? Math.abs(clock.driftSeconds) > MAX_DRIFT_SECONDS : false;

  return (
    <div>
      <h1 className="font-display text-2xl font-semibold text-bark">Attendance</h1>
      <p className="mt-1 text-sm text-bark/50">
        The fingerprint machine on the wall. It records arrivals; payroll turns them into hours late. A figure you type
        on the payroll screen is never overwritten by it.
      </p>

      {/* The new UI (2026-11-18): what was recorded first — the month is what
          this page is opened for — and the machine itself after it, with a
          bar of the sections that stays at the top while the page scrolls. */}
      <div className="mt-6">
        <SectionBar
          label="Attendance"
          items={[
            { id: "month", label: "The month" },
            { id: "times", label: "Clock times" },
            ...(appPunches.length > 0 || appTries.length > 0 ? [{ id: "app", label: "From the app" }] : []),
            { id: "device", label: "The device" },
            { id: "pairing", label: "Pair people" },
          ]}
        />
      </div>

      {/* --- What it has recorded, a month at a time ---------------------- */}
      <section id="month" className="scroll-mt-20">
        <AttendanceMonth month={month} thisMonth={thisMonth} />
      </section>

      <section id="times" className="scroll-mt-20">
        <ClockTimes rows={monthRecords} timezone={timezone} monthKey={monthKey} hours={workHours} />
      </section>

      <section id="app" className="scroll-mt-20">
        <AppPunchList punches={appPunches} timezone={timezone} office={office} />
        <AppTryList tries={appTries} timezone={timezone} />
      </section>

      <section id="device" className="mt-14 scroll-mt-20">
        <h2 className="text-2xl text-ink">The device</h2>
        {/* --- Is it there, and is its clock right? ------------------------- */}
        <div className="mt-4 rounded-2xl border border-warm-line bg-card p-5">
          <p className="flex items-center gap-2 text-sm font-medium text-bark">
            <Fingerprint size={16} strokeWidth={1.75} className="shrink-0 text-clay" />
            {at ? `${at.ip}:${at.port}` : "No device configured"}
          </p>

          {!at && (
            <p className="mt-2 text-xs text-bark/55">
              Set ATTENDANCE_DEVICE_IP for this to do anything. Without it the scheduled pass simply does nothing, which
              is the right behaviour on a machine that has no device.
            </p>
          )}

          {reachError && (
            <p className="mt-2 text-xs text-amber-700">
              The device did not answer: {reachError}. It may be switched off, or on a different network from this
              server.
            </p>
          )}

          {clock && (
            <dl className="mt-3 grid gap-3 sm:grid-cols-3">
              <Fact label="Its clock reads">{clock.wallClock}</Fact>
              <Fact label="Out by">
                <span className={driftBad ? "text-amber-700" : undefined}>
                  {Math.abs(clock.driftSeconds) < 90
                    ? `${clock.driftSeconds}s`
                    : `${Math.round(clock.driftSeconds / 60)} minutes`}
                </span>
              </Fact>
              <Fact label="Enrolled">{users.length}</Fact>
            </dl>
          )}

          {driftBad && (
            <p className="mt-3 text-xs text-amber-700">
              Nothing will be recorded while it is this far out — the times would be wrong. Press “Set its clock”. If it
              keeps drifting back, its backup battery needs replacing.
            </p>
          )}
        </div>

        <AttendanceConsole />

        {/* --- Who the device knows, and the three things that change it ---- */}
        <DeviceUsers
          users={users.map((user) => ({
            uid: user.uid,
            deviceUserId: user.deviceUserId,
            name: user.name,
            isAdmin: user.isAdmin,
          }))}
          paired={[...mapped.values()].map((person) => ({
            deviceUserId: person.deviceUserId as string,
            name: person.name,
            active: person.active,
          }))}
          canReach={Boolean(at) && !reachError}
        />
      </section>

      <section id="pairing" className="mt-14 scroll-mt-20">
        {/* --- Pairing ------------------------------------------------------ */}
        <h2 className="text-2xl text-ink">Pair people</h2>
        <p className="mt-1 text-xs text-bark/45">
          By the device’s number, never by name: the two lists of names rarely match, and a wrong pair takes money from
          the wrong person with nothing on screen to say why.
        </p>

        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {employees.map((employee) => (
            <form
              key={employee.id}
              action={setDeviceUserId.bind(null, employee.id)}
              className="flex items-center gap-2 rounded-xl border border-warm-line bg-card px-3 py-2"
            >
              <span className="min-w-0 flex-1 truncate text-sm text-bark">
                {employee.name}
                {employee.role && <span className="ml-1.5 text-xs text-bark/40">{employee.role}</span>}
              </span>
              <input
                name="deviceUserId"
                defaultValue={employee.deviceUserId ?? ""}
                placeholder="number"
                inputMode="numeric"
                aria-label={`Device number for ${employee.name}`}
                className="w-20 rounded-lg border border-warm-line bg-paper-soft px-2 py-1.5 text-sm text-bark outline-none focus:border-clay"
              />
              <SaveButton label="Pair" />
            </form>
          ))}
        </div>
      </section>
    </div>
  );
}

/**
 * Every clock-in and clock-out made from the app this month, and where.
 *
 * They count exactly as reads on the device do — the grid above already has
 * them — so this is only the part the device cannot say: the place. Shown as a
 * link to a map and as a distance from the office, because "where was he" is
 * the one question somebody clocking in from a site raises.
 */
function AppPunchList({
  punches,
  timezone,
  office,
}: {
  punches: Awaited<ReturnType<typeof appPunchesBetween>>;
  timezone: string;
  office: { latitude: number; longitude: number } | null;
}) {
  if (punches.length === 0) return null;

  const away = (punch: { latitude: number; longitude: number }) => {
    if (!office) return null;
    const metres = metresBetween(punch, office);
    return metres < 1000
      ? `${Math.round(metres)} m from the office`
      : `${(metres / 1000).toFixed(1)} km from the office`;
  };

  return (
    <section className="mt-8">
      <h2 className="font-display text-lg font-semibold text-bark">Clocked from the app</h2>
      <p className="mt-1 text-sm text-bark/50">
        Each one counts like a fingerprint read and is already in the month above. Tap a time to see where it was made.
      </p>
      <div className="mt-3 overflow-x-auto rounded-2xl border border-warm-line bg-white">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-wider text-bark/40">
            <tr>
              <th className="px-4 py-2 font-medium">Who</th>
              <th className="px-4 py-2 font-medium">Day</th>
              <th className="px-4 py-2 font-medium">Time</th>
              <th className="px-4 py-2 font-medium">Where</th>
            </tr>
          </thead>
          <tbody>
            {punches.map((punch) => (
              <tr key={punch.id} className="border-t border-warm-line">
                <td className="px-4 py-2 text-bark">{punch.employee.name}</td>
                <td className="px-4 py-2 text-bark/70">{formatDayIn(timezone, punch.at)}</td>
                <td className="px-4 py-2 tabular-nums text-bark">{formatTimeIn(timezone, punch.at)}</td>
                <td className="px-4 py-2">
                  <a
                    href={mapLink(punch)}
                    target="_blank"
                    rel="noreferrer"
                    className="font-medium text-cyan-700 underline"
                  >
                    Open map
                  </a>
                  <span className="ml-2 text-xs text-bark/50">
                    {[away(punch), punch.accuracy != null ? `±${Math.round(punch.accuracy)} m` : null]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/**
 * Every press of "Clock in here" this month, kept or refused, newest first —
 * so "he never tried" and "he tried and was turned away" can be told apart.
 */
function AppTryList({
  tries,
  timezone,
}: {
  tries: Awaited<ReturnType<typeof appClockAttemptsBetween>>;
  timezone: string;
}) {
  if (tries.length === 0) return null;
  const said = {
    RECORDED: "Clocked in",
    REPEATED: "Double tap — same punch",
    REFUSED: "Refused",
    PENDING: "Clock-out — waiting for you",
    PENDING_IN: "Early clock-in — waiting for you",
    APPROVED: "Clock-out approved",
    DECLINED: "Clock-out declined",
  } as Record<string, string>;
  const tone = (outcome: string) =>
    outcome === "REFUSED" || outcome === "DECLINED" ? "text-red-700" : outcome === "PENDING" || outcome === "PENDING_IN" ? "text-amber-700" : "text-emerald-700";
  return (
    <section className="mt-8">
      <h2 className="font-display text-lg font-semibold text-bark">Every try from the app</h2>
      <p className="mt-1 text-sm text-bark/50">
        Each press of &ldquo;Clock in here&rdquo;, kept or refused, with where the phone said it was. A try the phone could
        not send at all (no internet, location off before a position came) cannot reach here.
      </p>
      <div className="mt-3 overflow-x-auto rounded-2xl border border-warm-line bg-white">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-wider text-bark/40">
            <tr>
              <th className="px-4 py-2 font-medium">Who</th>
              <th className="px-4 py-2 font-medium">When</th>
              <th className="px-4 py-2 font-medium">Result</th>
              <th className="px-4 py-2 font-medium">Where</th>
            </tr>
          </thead>
          <tbody>
            {tries.map((attempt) => (
              <tr key={attempt.id} className="border-t border-warm-line align-top">
                <td className="px-4 py-2 text-bark">
                  {attempt.employee.name}
                  <span className="ml-1 text-xs text-bark/40">{attempt.source === "app" ? "iPhone" : "website"}</span>
                </td>
                <td className="px-4 py-2 tabular-nums text-bark/70">
                  {formatDayIn(timezone, attempt.at)} · {formatTimeIn(timezone, attempt.at)}
                </td>
                <td className="px-4 py-2">
                  <span className={`font-medium ${tone(attempt.outcome)}`}>{said[attempt.outcome] ?? attempt.outcome}</span>
                  {attempt.reason ? <span className="block text-xs text-bark/60">{attempt.reason}</span> : null}
                  {attempt.outcome === "PENDING" || attempt.outcome === "PENDING_IN" ? (
                    <span className="mt-1 flex gap-2">
                      <form action={decideAppClockOut.bind(null, attempt.id, true)}>
                        <button className="rounded-full bg-emerald-600 px-3 py-1 text-xs font-medium text-white">Approve</button>
                      </form>
                      <form action={decideAppClockOut.bind(null, attempt.id, false)}>
                        <button className="rounded-full border border-red-300 px-3 py-1 text-xs font-medium text-red-700">Decline</button>
                      </form>
                    </span>
                  ) : null}
                </td>
                <td className="px-4 py-2">
                  {attempt.latitude != null && attempt.longitude != null ? (
                    <>
                      <a
                        href={mapLink({ latitude: attempt.latitude, longitude: attempt.longitude })}
                        target="_blank"
                        rel="noreferrer"
                        className="font-medium text-cyan-700 underline"
                      >
                        Open map
                      </a>
                      <span className="ml-2 text-xs text-bark/50">
                        {[
                          attempt.distanceMetres != null ? `${Math.round(attempt.distanceMetres)} m from their place` : null,
                          attempt.accuracy != null ? `±${Math.round(attempt.accuracy)} m` : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </>
                  ) : (
                    <span className="text-xs text-bark/50">No location came with it</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/**
 * When each person actually touched the machine, to the minute.
 *
 * The grid above answers "was anybody in on the 3rd"; this answers the other
 * question a manager opens this screen with — "what time did they come in, and
 * what time did they leave". A tooltip was not enough: it cannot be read down
 * a column, and it is the first thing asked when somebody disputes an hour.
 *
 * Newest first, because the day being argued about is almost always today.
 */
function ClockTimes({
  rows,
  timezone,
  monthKey,
  hours,
}: {
  rows: {
    id: string;
    day: Date;
    arrivedAt: Date | null;
    departedAt: Date | null;
    delayHours: number;
    earlyHours: number;
    awayHours: number;
    shortHours: number;
    breaks: unknown;
    source: string;
    employee: { name: string; openHours: boolean };
  }[];
  timezone: string;
  monthKey: string;
  /** The studio's day, for the cap on an hourly day (countedHours). */
  hours: WorkHours;
}) {
  const withTimes = [...rows].filter((row) => row.arrivedAt !== null);

  // One section per day, newest first, people alphabetical inside it. A flat
  // list of every read in a month is the same information and unreadable: the
  // question is nearly always "what happened on this day", and a month of rows
  // makes that a scroll rather than a glance.
  const byDay = new Map<string, typeof withTimes>();
  for (const row of withTimes) {
    const key = dateToDayKey(row.day) ?? "";
    byDay.set(key, [...(byDay.get(key) ?? []), row]);
  }

  const days = [...byDay.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([dayKey, entries]) => ({
      dayKey,
      entries: [...entries].sort((a, b) => a.employee.name.localeCompare(b.employee.name)),
      // What the day cost, so a closed section still answers the question the
      // screen is opened with.
      //
      // The one number payroll multiplies, not the three facts added up: the
      // day is eight hours however it is worked, so a late start that was
      // stayed for and a step-out that was made up cost nothing, and adding
      // them here would show a deduction nobody is taking.
      hoursOff: Math.round(entries.reduce((total, row) => total + row.shortHours, 0) * 100) / 100,
      missing: entries.filter((row) => row.departedAt === null).length,
    }));

  return (
    <section className="mt-6 rounded-2xl border border-warm-line bg-card p-5">
      <h2 className="text-sm font-medium text-bark">Clock in and out · {monthKey}</h2>
      <p className="mt-0.5 text-xs text-bark/45">
        The times the machine read, on the studio&rsquo;s own clock. Only days the device recorded appear here — a
        figure you typed has an amount but no times.
      </p>

      {days.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-warm-line px-3 py-6 text-center text-xs text-bark/40">
          No reads recorded this month yet.
        </p>
      ) : (
        <div className="mt-4 flex flex-col gap-2">
          {days.map((day, index) => (
            // `details` rather than a state hook: this page is rendered on the
            // server, and a disclosure that needs no JavaScript is one that
            // works before the page has finished loading.
            <details
              key={day.dayKey}
              open={index === 0}
              className="group rounded-xl border border-warm-line/70 bg-paper-soft/40 open:bg-paper-soft/70"
            >
              <summary className="flex cursor-pointer list-none items-center gap-3 px-3 py-2.5 text-sm">
                <ChevronRight
                  size={14}
                  strokeWidth={2}
                  className="shrink-0 text-bark/30 transition-transform group-open:rotate-90"
                />
                <span className="font-medium tabular-nums text-bark">
                  {formatDayIn(timezone, dayKeyToDate(day.dayKey))}
                </span>
                <span className="text-xs text-bark/40">
                  {day.entries.length} {day.entries.length === 1 ? "person" : "people"}
                </span>

                <span className="ml-auto flex items-center gap-3 text-xs">
                  {day.missing > 0 && <span className="text-amber-700">{day.missing} no clock-out</span>}
                  <span
                    className={
                      day.hoursOff > 0 ? "font-medium tabular-nums text-amber-700" : "tabular-nums text-bark/30"
                    }
                  >
                    {day.hoursOff > 0 ? `${day.hoursOff}h off` : "full days"}
                  </span>
                </span>
              </summary>

              <div className="overflow-x-auto border-t border-warm-line/60 px-3 pb-2">
                <table className="w-full min-w-[46rem] text-left text-sm">
                  <thead className="text-xs uppercase tracking-wider text-bark/35">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Employee</th>
                      <th className="py-2 pr-3 font-medium">In</th>
                      <th className="py-2 pr-3 font-medium">Step out</th>
                      <th className="py-2 pr-3 font-medium">Step back</th>
                      <th className="py-2 pr-3 font-medium">Out</th>
                      <th className="py-2 pr-3 font-medium">Worked</th>
                      <th className="py-2 text-right font-medium">Hours off</th>
                    </tr>
                  </thead>
                  <tbody>
                    {day.entries.map((row) => {
                      const off = Math.round(row.shortHours * 100) / 100;
                      // What they were actually here for, less any step-out.
                      // The only figure an open-hours day is paid on, and worth
                      // seeing on every day: it answers "was that a full one"
                      // without anybody adding up two times in their head.
                      const worked =
                        row.arrivedAt && row.departedAt
                          ? Math.round(
                              ((row.departedAt.getTime() - row.arrivedAt.getTime()) / 3_600_000 - row.awayHours) * 100
                            ) / 100
                          : null;
                      // Paid by the hour, so the day counts up to the studio's
                      // eight and no further — there is no overtime here. The
                      // hours actually worked are still said beside it: the
                      // figure that is paid should never be the only one on
                      // screen when they differ.
                      const counts =
                        worked != null && row.employee.openHours
                          ? Math.round(countedHours(worked, hours) * 100) / 100
                          : null;
                      // The manager types these in the studio's own clock and
                      // they are stored as "HH:MM", so they are the only times on
                      // this screen that must NOT go through formatTimeIn: there
                      // is no instant to convert, and converting one would move it.
                      const stepped = storedBreaks(row.breaks);
                      return (
                        <tr key={row.id} className="border-t border-warm-line/50">
                          <td className="py-2 pr-3 font-medium text-bark">{row.employee.name}</td>
                          <td className="py-2 pr-3 tabular-nums text-bark/70">
                            {formatTimeIn(timezone, row.arrivedAt)}
                          </td>
                          {/* The day in the order it happened: in, out for a
                              while, back, gone. Both halves are the manager's
                              own "HH:MM", printed exactly as typed. */}
                          <td className="py-2 pr-3 tabular-nums">
                            {stepped.length > 0 ? (
                              <span className="text-bark/70">{stepped.map((item) => item.out).join(", ")}</span>
                            ) : (
                              <span className="text-bark/30">—</span>
                            )}
                          </td>
                          <td className="py-2 pr-3 tabular-nums">
                            {stepped.length > 0 ? (
                              <span className="text-bark/70">{stepped.map((item) => item.back).join(", ")}</span>
                            ) : (
                              <span className="text-bark/30">—</span>
                            )}
                          </td>
                          <td className="py-2 pr-3 tabular-nums">
                            {row.departedAt ? (
                              <span className="text-bark/70">{formatTimeIn(timezone, row.departedAt)}</span>
                            ) : (
                              // Said in words rather than left blank: a blank
                              // here reads as "stayed to the end", which is the
                              // one thing the device cannot tell anybody.
                              <span className="text-amber-700">no clock-out</span>
                            )}
                          </td>
                          <td className="py-2 pr-3 tabular-nums">
                            {worked == null ? (
                              <span className="text-bark/30">—</span>
                            ) : counts != null && counts < worked ? (
                              <>
                                <span className="font-medium text-bark">{counts}h</span>
                                <span className="ml-1 text-xs text-bark/40">of {worked}h</span>
                              </>
                            ) : (
                              <span className="text-bark/70">{worked}h</span>
                            )}
                          </td>
                          <td
                            className={`py-2 text-right tabular-nums ${off > 0 ? "font-medium text-amber-700" : "text-bark/30"}`}
                          >
                            {off > 0 ? `${off}h` : "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </details>
          ))}
        </div>
      )}
    </section>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[11px] uppercase tracking-wider text-bark/40">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium text-bark">{children}</dd>
    </div>
  );
}
