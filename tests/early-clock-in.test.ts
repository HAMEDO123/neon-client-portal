import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pendingSentence } from "../src/lib/app-clock-store";
import { checkEarliestClockIn } from "../src/lib/app-clock";

// 2026-12-23: "اعمل البصمه قبل الساعه 11 لوائل بموافقة" — an app clock-in
// before the day starts, for somebody whose day runs from their clock-in,
// waits for the manager.
test("an early clock-in from the app waits for the manager", () => {
  const store = readFileSync("src/lib/app-clock-store.ts", "utf8");
  assert.match(store, /person\.dayFromArrival &&\s+dayKey < EARLIEST_CLOCK_IN_FROM &&\s+wallClockIn\(timeZone, now\) < \(await getWorkHours\(\)\)\.start/);
  assert.match(store, /"PENDING_IN"/);
  const review = readFileSync("src/lib/actions/app-clock-review-actions.ts", "utf8");
  assert.match(review, /early && !approve \? start/);
  const reminders = readFileSync("src/lib/notifications/clock-events.ts", "utf8");
  assert.match(reminders, /waitingAt\.get\(p\.id\)/);
  assert.match(pendingSentence("10:12 AM", "in"), /before the day starts/);
  assert.match(pendingSentence("7:02 PM"), /clock-out/);
});

// 2026-12-24: "من السبت البصمه عالساعه 10 دايما ممنوع قبل هيك" — for everybody.
test("nobody clocks in from the app before 10:00, from 2026-12-26", () => {
  assert.throws(() => checkEarliestClockIn("2026-12-26", "09:59"), /opens at 10:00/);
  assert.doesNotThrow(() => checkEarliestClockIn("2026-12-26", "10:00"));
  assert.doesNotThrow(() => checkEarliestClockIn("2026-12-26", "07:00", "out"), "a clock-out is never refused");
  assert.doesNotThrow(() => checkEarliestClockIn("2026-12-24", "06:59"), "days before it keep the approval");
  assert.match(readFileSync("src/lib/app-clock-store.ts", "utf8"), /checkEarliestClockIn\(dayKey, wallClockIn\(timeZone, now\), kind\)/);
});
