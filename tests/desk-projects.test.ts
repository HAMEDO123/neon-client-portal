import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { boardSummary, phoneKey } from "../src/lib/desk-projects";

const steps = [
  { id: "visit", name: "Site visit", order: 0, sectionOrder: -1 },
  { id: "measure", name: "Measurements", order: 1, sectionOrder: 0 },
  { id: "pay", name: "Interior Design Payment", order: 2, sectionOrder: 0 },
  { id: "plan", name: "Skp 2D Plan", order: 4, sectionOrder: 1 },
  { id: "render", name: "Render photos", order: 11, sectionOrder: 1 },
];

describe("boardSummary", () => {
  it("reads a project nobody has touched as all to do", () => {
    const s = boardSummary(steps, []);
    assert.equal(s.total, 5);
    assert.equal(s.done, 0);
    assert.equal(s.next, "Site visit");
    assert.deepEqual(s.inProgress, []);
  });

  it("lists done and running steps in process order, and the first open one as next", () => {
    const s = boardSummary(steps, [
      { taskId: "plan", state: "IN_PROGRESS", excludedFromProgress: false },
      { taskId: "pay", state: "DONE", excludedFromProgress: false },
      { taskId: "measure", state: "DONE", excludedFromProgress: false },
      { taskId: "visit", state: "DONE", excludedFromProgress: false },
    ]);
    assert.deepEqual(s.doneSteps, ["Site visit", "Measurements", "Interior Design Payment"]);
    assert.deepEqual(s.inProgress, ["Skp 2D Plan"]);
    assert.equal(s.next, "Render photos");
  });

  it("counts work sent for review as in progress, and leaves excluded steps out", () => {
    const s = boardSummary(steps, [
      { taskId: "visit", state: "SUBMITTED", excludedFromProgress: false },
      { taskId: "measure", state: "TODO", excludedFromProgress: true },
    ]);
    assert.equal(s.total, 4);
    assert.deepEqual(s.inProgress, ["Site visit"]);
    assert.equal(s.next, "Interior Design Payment");
  });

  it("has no next step when everything is done", () => {
    const s = boardSummary(steps, steps.map((x) => ({ taskId: x.id, state: "DONE", excludedFromProgress: false })));
    assert.equal(s.done, 5);
    assert.equal(s.next, null);
  });
});

describe("phoneKey", () => {
  it("is the same for every way one number is written", () => {
    assert.equal(phoneKey("0795007774"), "795007774");
    assert.equal(phoneKey("+962 79 500 7774"), "795007774");
    assert.equal(phoneKey("962795007774"), "795007774");
  });
  it("is nothing for an empty or too short number", () => {
    assert.equal(phoneKey(null), null);
    assert.equal(phoneKey(""), null);
    assert.equal(phoneKey("12345"), null);
  });
});

describe("the desk route", () => {
  it("is shut without DESK_SECRET and never hands out a client's link or code", () => {
    const route = readFileSync("src/app/api/desk/projects/route.ts", "utf8");
    assert.match(route, /process\.env\.DESK_SECRET/);
    assert.match(route, /status: 404/);
    const store = readFileSync("src/lib/desk-projects-store.ts", "utf8");
    assert.doesNotMatch(store, /\btoken: true|accessCode: true/);
  });
});
