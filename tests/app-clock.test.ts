import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  checkClockHours,
  readClockHours,
  readHourMinute,
  readPlaceText,
  appPunchKey,
  asPunches,
  DOUBLE_TAP_SECONDS,
  isDoubleTap,
  mapLink,
  readClockFix,
  checkClockPlace,
  clockedInAlert,
  distanceMetres,
  readClockPlaces,
  DEFAULT_PLACE_RADIUS_METRES,
  recordedPunches,
  rawFix,
  refusedClockAlert,
} from "../src/lib/app-clock";
import { attendanceFromPunches } from "../src/lib/attendance";
import { DEFAULT_WORK_HOURS } from "../src/lib/work-hours";
import { Refusal } from "../src/lib/refusal";

// Clocking in from the app, with where it was done — asked for Wael on
// 2026-11-17: "بس يبصم من البرنامج يسجل البصمة باللوكيشن الي هو موجود فيه".

const read = (...path: string[]) => readFileSync(join(process.cwd(), ...path), "utf8");
const now = new Date("2026-11-17T08:00:00Z");
const fresh = { latitude: 31.9539, longitude: 35.9106, accuracy: 12, fixedAt: "2026-11-17T07:59:30Z" };

describe("the position a punch is made with", () => {
  it("is taken when it is real and fresh", () => {
    assert.deepEqual(readClockFix(fresh, now), { latitude: 31.9539, longitude: 35.9106, accuracy: 12 });
  });

  it("is required — a punch without a place is refused in words", () => {
    for (const bad of [
      { ...fresh, latitude: null },
      { ...fresh, longitude: "x" },
      { ...fresh, latitude: 91 },
      { ...fresh, latitude: 0, longitude: 0 },
      { ...fresh, accuracy: undefined },
      { ...fresh, fixedAt: "yesterday" },
    ]) {
      assert.throws(() => readClockFix(bad, now), Refusal, JSON.stringify(bad));
    }
  });

  it("is not an old one from the drive over, nor from a phone whose clock runs ahead", () => {
    assert.throws(() => readClockFix({ ...fresh, fixedAt: "2026-11-17T07:57:00Z" }, now), /old/);
    assert.throws(() => readClockFix({ ...fresh, fixedAt: "2026-11-17T08:05:00Z" }, now), /clock is ahead/);
  });

  it("is not a guess that covers half the city", () => {
    assert.throws(() => readClockFix({ ...fresh, accuracy: 8000 }, now), /precise location/);
  });
});

describe("a punch from the app", () => {
  it("pressed twice inside a minute is one punch", () => {
    const last = new Date("2026-11-17T07:59:30Z");
    assert.equal(isDoubleTap(last, now), true);
    assert.equal(isDoubleTap(new Date(now.getTime() - DOUBLE_TAP_SECONDS * 1000), now), false);
    assert.equal(isDoubleTap(null, now), false);
  });

  it("is filed under the person's device number, so it and the fingerprint make one day", () => {
    const punches = asPunches(
      [
        { employeeId: "wael", at: new Date("2026-11-17T16:10:00Z") },
        { employeeId: "nobody-on-the-device", at: new Date("2026-11-17T08:00:00Z") },
      ],
      (id) => (id === "wael" ? "4" : null)
    );
    assert.deepEqual(
      punches.map((punch) => [punch.deviceUserId, punch.fromApp]),
      [
        ["4", true],
        [appPunchKey("nobody-on-the-device"), true],
      ]
    );

    // In at the door at 11:00 Amman, out from a site at 19:10.
    const hours = { ...DEFAULT_WORK_HOURS, days: [0, 1, 2, 3, 4, 6] };
    const days = attendanceFromPunches(
      [{ deviceUserId: "4", at: new Date("2026-11-17T08:00:00Z") }, punches[0]],
      hours,
      "Asia/Amman"
    );
    assert.equal(days.length, 1);
    assert.equal(days[0].arrivedLocal, "11:00 AM");
    assert.equal(days[0].departedLocal, "7:10 PM");
    assert.equal(days[0].appReads, 1);
  });

  it("written without the device keeps the reads the day already has", () => {
    const arrived = new Date("2026-11-17T08:00:00Z");
    const left = new Date("2026-11-17T15:00:00Z");
    assert.deepEqual(
      recordedPunches({ source: "DEVICE", arrivedAt: arrived, departedAt: left }, "4").map((p) => p.at),
      [arrived, left]
    );
    // The manager's arrival is not a read; the device's departure is.
    assert.deepEqual(
      recordedPunches({ source: "ARRIVAL", arrivedAt: arrived, departedAt: left }, "4").map((p) => p.at),
      [left]
    );
    assert.deepEqual(recordedPunches({ source: "MANUAL", arrivedAt: arrived, departedAt: left }, "4"), []);
    assert.deepEqual(recordedPunches(null, "4"), []);
  });

  it("opens on a map anywhere", () => {
    assert.equal(mapLink({ latitude: 31.9539, longitude: 35.9106 }), "https://www.google.com/maps?q=31.953900,35.910600");
  });
});

describe("where it is wired in", () => {
  it("is read by every sync beside the device's own log", () => {
    const sync = read("src", "lib", "attendance-sync.ts");
    assert.match(sync, /\[\.\.\.devicePunches, \.\.\.\(sinceAt \? await appPunchesSince\(sinceAt\) : \[\]\)\]/);
    // A punch from a site lands without waiting for the device, after any sync already running.
    assert.match(sync, /export async function writeAppDay[\s\S]*?if \(running\) await running/);
  });

  it("is only for whoever the manager turned it on for", () => {
    const store = read("src", "lib", "app-clock-store.ts");
    assert.match(store, /if \(!person\?\.active \|\| !person\.appClockIn\) \{\s*throw new Refusal/);
  });

  it("takes the person from the session and the time from the server, on the site and in the phone app", () => {
    const action = read("src", "lib", "actions", "app-clock-actions.ts");
    assert.match(action, /const employee = await requireEmployee\(\);/);
    assert.match(action, /clockInFromApp\(employee\.id, position, "web", now\)/);
    const phone = read("src", "lib", "mobile", "registry", "me.ts");
    assert.match(phone, /"me\/clock": guarded\(requireEmployee/);
    assert.match(phone, /"me\/clock": guardedAction\(requireEmployee/);
  });

  // 2026-11-21 to 2026-12-06 the app clocked in only, and the clock-out was
  // on the fingerprint. Then: "عشان يبصم خروج من التطبيق" — once today has an
  // arrival, a press is the clock-out, from the same place, with the manager told.
  it("clocks out too, once today has an arrival", () => {
    const store = read("src", "lib", "app-clock-store.ts");
    assert.doesNotMatch(store, /You're already clocked in today/);
    assert.match(store, /const kind: ClockKind = \(await arrivedToday\(employeeId, now\)\) \? "out" : "in";/);
    assert.match(store, /checkClockPlace\(fix, place, kind\);/);
    // Today is the working day, so a press at 00:30 closes last night.
    assert.match(store, /const dayKey = workDayKey\(timeZone, now\);/);
    const phone = read("src", "lib", "mobile", "registry", "me.ts");
    assert.match(phone, /clockedIn: punches\.length > 0 \|\| record\?\.arrivedAt != null/);
    assert.match(phone, /clockedOut: record\?\.departedAt != null/);
    const card = read("ios", "Sources", "Features", "Me", "AppClockCard.swift");
    assert.doesNotMatch(card, /Clock out on the fingerprint at the studio/);
    assert.match(card, /if isIn \{\s*NeonButton\(buttonTitle\(clock\)[\s\S]*?confirmingOut = true/);
    assert.match(card, /\.confirmationDialog\(L\("Clock out now\?"\)/);
    const web = read("src", "components", "employee", "clock-card.tsx");
    assert.match(web, /<AppClockButton label=\{done \? "Clock out again" : "Clock out here"\} \/>/);
    assert.doesNotMatch(web, /Clock out on the fingerprint at the studio\./);
  });

  it("says clock out, not clock in, when it is one", () => {
    const at = (latitude: number, longitude: number, accuracy = 20) => ({ latitude, longitude, accuracy });
    const place = { latitude: 31.977115, longitude: 35.866423, radiusMetres: 300 };
    assert.throws(() => checkClockPlace(at(31.9515, 35.9239), place, "out"), /km from where you clock out from the app\. Clock out there/);
    assert.equal(clockedInAlert("Wael", "7:02 PM", at(31.97802, 35.866423, 12), place, "out").title, "Wael clocked out from the app at 7:02 PM");
    assert.match(refusedClockAlert("Wael", "7:02 PM", "x", { latitude: null, longitude: null, accuracy: null }, null, "out").title, /tried to clock out/);
  });

  // 2026-12-06, "ليش البصمة عند وائل مش طالعة": the card read get/me/clock
  // from a .task on a Group holding only `if clock.allowed`, and SwiftUI
  // never runs a task on an empty Group, so the card never appeared.
  it("is read by the Today page, so the phone card can appear at all", () => {
    const today = read("ios", "Sources", "Features", "Me", "TodayView.swift");
    assert.match(today, /readFresh\("me\/clock", as: AppClockCard\.AppClock\.self\)/);
    assert.match(today, /if let appClock, appClock\.allowed \{\s*AppClockCard\(clock: appClock\)/);
    assert.match(today, /async let clockTask: Void = loadClock\(\)/);
    const card = read("ios", "Sources", "Features", "Me", "AppClockCard.swift");
    assert.doesNotMatch(card, /\.task \{/);
    assert.match(card, /let clock: AppClock\n/);
  });

  // 2026-12-06: "بدي تبينلي عالصفحة الرئيسية للكل اي ساعه بصم ومتى لازم يبصم خروج".
  it("puts everybody's clock-in and clock-out-by on the phone's Today", () => {
    const route = read("src", "app", "api", "mobile", "today", "route.ts");
    assert.match(route, /const clock = await myClockDay\(employee\.id, day\.dayKey, day\.hours, timeZone\)/);
    assert.match(route, /clock: \{ \.\.\.clock, timeZone \}/);
    const today = read("ios", "Sources", "Features", "Me", "TodayView.swift");
    assert.match(today, /if let clock = day\.clock, clock\.working \{\s*DayClockCard\(clock: clock\)/);
    const model = read("ios", "Sources", "Features", "Me", "StaffModels.swift");
    assert.match(model, /var clock: TodayClock\? = nil/);
  });

  it("shows the manager where each one was made", () => {
    const page = read("src", "app", "admin", "(dashboard)", "attendance", "page.tsx");
    assert.match(page, /<AppPunchList punches=\{appPunches\}/);
  });
});

// The owner, 2026-11-21: Wael clocks in from the app only around
// 31.977115, 35.866423.
describe("a place to clock in from", () => {
  const place = { latitude: 31.977115, longitude: 35.866423, radiusMetres: 300 };
  const at = (latitude: number, longitude: number, accuracy = 20) => ({ latitude, longitude, accuracy });

  it("measures distance on the Earth", () => {
    // 0.001° of latitude is about 111 m.
    const metres = distanceMetres(place, { latitude: 31.978115, longitude: 35.866423 });
    assert.ok(metres > 105 && metres < 117, String(metres));
  });

  it("takes a punch around the place and refuses one away from it", () => {
    assert.doesNotThrow(() => checkClockPlace(at(31.977115, 35.866423), place));
    assert.doesNotThrow(() => checkClockPlace(at(31.979, 35.8664), place), "about 210 m");
    assert.throws(() => checkClockPlace(at(31.9515, 35.9239), place), /km from where you clock in/);
    assert.doesNotThrow(() => checkClockPlace(at(31.9515, 35.9239), null), "nobody's place, anywhere");
  });

  it("lets a fix's uncertainty help only so far", () => {
    // About 390 m away: in with 100 m of uncertainty, not with less.
    assert.doesNotThrow(() => checkClockPlace(at(31.9806, 35.8664, 100), place));
    assert.throws(() => checkClockPlace(at(31.9806, 35.8664, 10), place));
    assert.throws(() => checkClockPlace(at(31.99, 35.8664, 3000), place), "3 km of doubt proves nothing");
  });

  it("reads the saved places, with 300 m when none is named", () => {
    const places = readClockPlaces('{"w1":{"latitude":31.977115,"longitude":35.866423},"bad":{"latitude":"x"}}');
    assert.deepEqual(places, { w1: { latitude: 31.977115, longitude: 35.866423, radiusMetres: DEFAULT_PLACE_RADIUS_METRES } });
    assert.deepEqual(readClockPlaces("not json"), {});
    assert.deepEqual(readClockPlaces(null), {});
  });

  // "it must show me also the exact location he clocked in"
  it("tells the manager the exact spot of every clock-in", () => {
    const alert = clockedInAlert("Wael", "11:02 AM", at(31.97802, 35.866423, 12), place);
    assert.equal(alert.title, "Wael clocked in from the app at 11:02 AM");
    assert.match(alert.message, /^At 31\.978020, 35\.866423 \(±12 m\) — 101 m from their place\. https:\/\/www\.google\.com\/maps\?q=31\.978020,35\.866423$/);
    const store = read("src", "lib", "app-clock-store.ts");
    assert.match(store, /await notifyAdmin\(\{\s*type: "ATTENDANCE",\s*\.\.\.clockedInAlert\(/);
  });

  it("is checked on the clock-in", () => {
    const store = read("src", "lib", "app-clock-store.ts");
    assert.match(store, /const place = readClockPlaces\(await getSetting\(APP_CLOCK_PLACES\)\)\[employeeId\];\s*checkClockPlace\(fix, place, kind\);/);
  });
});

describe("every try from the app is kept (2026-11-24)", () => {
  it("reads whatever position came, and never refuses", () => {
    const seen = rawFix({ latitude: "31.97", longitude: 35.86, accuracy: 12, fixedAt: "2026-11-24T08:00:00Z" });
    assert.equal(seen.latitude, 31.97);
    assert.equal(seen.accuracy, 12);
    assert.equal(seen.fixedAt?.toISOString(), "2026-11-24T08:00:00.000Z");
    const blank = rawFix({ latitude: 0, longitude: 0, accuracy: -1, fixedAt: "yesterday" });
    assert.deepEqual(blank, { latitude: null, longitude: null, accuracy: null, fixedAt: null });
  });
  it("tells the manager why it was refused and where the phone was", () => {
    const alert = refusedClockAlert("Wael", "11:02 AM", "You're 2.4 km from where you clock in from the app.", { latitude: 31.99, longitude: 35.87, accuracy: 15 }, 2400);
    assert.equal(alert.title, "Wael tried to clock in from the app at 11:02 AM — refused");
    assert.match(alert.message, /2\.4 km from where/);
    assert.match(alert.message, /31\.990000, 35\.870000 \(±15 m\) — 2400 m from their place/);
    assert.match(alert.message, /google\.com\/maps\?q=31\.990000,35\.870000/);
    assert.match(refusedClockAlert("Wael", "11:02 AM", "x", { latitude: null, longitude: null, accuracy: null }, null).message, /No location came with it/);
  });
  it("is how both the phone and the website clock in", () => {
    const src = (...parts: string[]) => readFileSync(join(process.cwd(), ...parts), "utf8");
    assert.match(src("src", "lib", "mobile", "registry", "me.ts"), /clockInFromApp\(me\.id, \{[^}]+\}, "app", now\)/);
    assert.match(src("src", "lib", "actions", "app-clock-actions.ts"), /clockInFromApp\(employee\.id, position, "web", now\)/);
    assert.doesNotMatch(src("src", "lib", "mobile", "registry", "me.ts"), /recordAppPunch\(/);
  });
});

describe("the clock-in rules the manager sets", () => {
  it("reads hours, padding a single-digit hour and dropping nonsense", () => {
    assert.equal(readHourMinute("8:30"), "08:30");
    assert.equal(readHourMinute("08:30"), "08:30");
    assert.equal(readHourMinute("25:00"), null);
    assert.equal(readHourMinute("soon"), null);
    assert.deepEqual(readClockHours('{"a":{"from":"07:00"},"b":{"from":"x"},"c":{"until":"12:00"}}'), {
      a: { from: "07:00", until: null },
      c: { from: null, until: "12:00" },
    });
    assert.deepEqual(readClockHours("not json"), {});
  });

  it("refuses a clock-in outside the hours, never a clock-out", () => {
    const hours = { from: "07:00", until: "12:00" };
    assert.throws(() => checkClockHours("06:59", hours, "in"), /opens at 07:00/);
    assert.throws(() => checkClockHours("12:01", hours, "in"), /closed at 12:00/);
    assert.doesNotThrow(() => checkClockHours("07:00", hours, "in"));
    assert.doesNotThrow(() => checkClockHours("12:00", hours, "in"));
    assert.doesNotThrow(() => checkClockHours("18:30", hours, "out"));
    assert.doesNotThrow(() => checkClockHours("05:10", null, "in"));
  });

  it("reads a place from coordinates or a Google Maps link", () => {
    assert.deepEqual(readPlaceText("31.977115, 35.866423"), { latitude: 31.977115, longitude: 35.866423 });
    assert.deepEqual(readPlaceText("https://www.google.com/maps/@31.9771,35.8664,17z"), { latitude: 31.9771, longitude: 35.8664 });
    assert.deepEqual(readPlaceText("https://maps.google.com/?q=31.96,35.82"), { latitude: 31.96, longitude: 35.82 });
    assert.equal(readPlaceText("https://maps.app.goo.gl/abc"), null);
    assert.equal(readPlaceText("95.1, 35.8"), null);
  });
});
