import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DAY_TASKS_HOUR, DAY_TASKS_URL, dayTasksCopy, dayTasksKey, tasksWord } from "@/lib/day-tasks-notice";
import { countByFilter, isTodaysWork, matchesFilter } from "@/lib/task-filters";

test("Arabic counting", () => {
  assert.equal(tasksWord(1), "مهمة وحدة");
  assert.equal(tasksWord(2), "مهمتين");
  assert.equal(tasksWord(4), "4 مهام");
  assert.equal(tasksWord(10), "10 مهام");
  assert.equal(tasksWord(11), "11 مهمة");
  assert.match(dayTasksCopy(3).title, /3 مهام/);
});

test("11:00, once a day, opening today's tasks", () => {
  assert.equal(DAY_TASKS_HOUR, 11);
  assert.equal(DAY_TASKS_URL, "/employee/tasks?filter=today");
  assert.equal(dayTasksKey("e1", "2026-12-17"), "DAY_TASKS:e1:2026-12-17");
});

test("the Today button counts what the notice counts", () => {
  const items = [
    { state: "TODO" as const, late: false, dueToday: true },
    { state: "IN_PROGRESS" as const, late: false, dueToday: true },
    { state: "SUBMITTED" as const, late: false, dueToday: true },
    { state: "DONE" as const, late: false, dueToday: true },
    { state: "TODO" as const, late: false, dueToday: false },
  ];
  assert.equal(countByFilter(items).today, 2);
  assert.equal(matchesFilter({ state: "TODO", late: false }, "today"), false);
  assert.equal(isTodaysWork("TODO", "2026-12-17", "2026-12-17"), true);
  assert.equal(isTodaysWork("SUBMITTED", "2026-12-17", "2026-12-17"), false);
  const store = readFileSync("src/lib/notifications/day-tasks-events.ts", "utf8");
  assert.match(store, /notIn: \["DONE", "SUBMITTED"\]/);
});
