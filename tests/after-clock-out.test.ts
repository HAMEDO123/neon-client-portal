import { test } from "node:test";
import assert from "node:assert/strict";
import { shiftPastClockOut } from "../src/lib/after-clock-out";

// Sunday to Thursday plus Saturday, as the studio works.
const hours = { days: [0, 1, 2, 3, 4, 6] } as Parameters<typeof shiftPastClockOut>[0];

test("a job for today moves to the next working day once its person clocked out", () => {
  assert.deepEqual(shiftPastClockOut(hours, "2026-12-21", true, "2026-12-21", "2026-12-21"), {
    startKey: "2026-12-22",
    endKey: "2026-12-22",
    moved: true,
  });
});

test("Thursday after clock-out goes to Saturday, skipping Friday", () => {
  const moved = shiftPastClockOut(hours, "2026-12-24", true, "2026-12-24", "2026-12-24");
  assert.equal(moved.startKey, "2026-12-26");
});

test("nothing moves for somebody still in, or for a job that starts later", () => {
  assert.equal(shiftPastClockOut(hours, "2026-12-21", false, "2026-12-21", "2026-12-21").moved, false);
  assert.equal(shiftPastClockOut(hours, "2026-12-21", true, "2026-12-23", "2026-12-23").moved, false);
});

test("a job running past tomorrow keeps its end", () => {
  const moved = shiftPastClockOut(hours, "2026-12-21", true, "2026-12-21", "2026-12-24");
  assert.deepEqual([moved.startKey, moved.endKey], ["2026-12-22", "2026-12-24"]);
});
