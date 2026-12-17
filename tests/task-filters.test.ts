import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { TASK_FILTERS, countByFilter, dueBand, isLate, matchesFilter, readTaskFilter } from "../src/lib/task-filters";

// Which of somebody's tasks a list shows: in progress, sent for review, late,
// done. "Late" is the one that decides what a person is told they are behind
// on, so it is the one pinned hardest.

const read = (...parts: string[]) => readFileSync(join(process.cwd(), ...parts), "utf8").replace(/\r\n/g, "\n");

describe("late", () => {
  const today = "2026-10-10";

  it("is a day that has gone, never the day itself", () => {
    assert.equal(isLate("TODO", "2026-10-09", today), true);
    assert.equal(isLate("IN_PROGRESS", "2026-09-30", today), true);
    // Due today is not late, however late in the day it is — the card says
    // "Due today" until midnight, and the filter must not disagree with it.
    assert.equal(isLate("TODO", "2026-10-10", today), false);
    assert.equal(isLate("TODO", "2026-10-11", today), false);
  });

  it("stops at approval, not at sending", () => {
    // Sent in but not approved: the card goes on saying "2 days late", and a
    // filter that dropped it would hide the very thing waiting on the manager.
    assert.equal(isLate("SUBMITTED", "2026-10-08", today), true);
    assert.equal(isLate("DONE", "2026-10-01", today), false);
  });

  it("cannot be said of work with no date", () => {
    assert.equal(isLate("TODO", null, today), false);
    assert.equal(isLate("IN_PROGRESS", undefined, today), false);
    assert.equal(isLate("TODO", "", today), false);
  });
});

describe("the filters", () => {
  const items = [
    { state: "TODO", late: false },
    { state: "TODO", late: true },
    { state: "TOMORROW", late: false },
    { state: "IN_PROGRESS", late: false },
    { state: "IN_PROGRESS", late: true },
    { state: "SUBMITTED", late: false },
    { state: "SUBMITTED", late: true },
    { state: "DONE", late: false },
    { state: "DONE", late: false },
  ] as const;

  it("each show one kind of work", () => {
    const shown = (filter: (typeof TASK_FILTERS)[number]) => items.filter((item) => matchesFilter(item, filter)).length;
    assert.equal(shown("all"), 9);
    assert.equal(shown("open"), 3);
    assert.equal(shown("progress"), 2);
    assert.equal(shown("review"), 2);
    assert.equal(shown("late"), 3);
    assert.equal(shown("done"), 2);
  });

  // Sent for review is the manager's move, not this person's: the studio asked
  // for it out of the open list. Late or not, it is under its own button.
  it("leave work that is with the manager out of what is open", () => {
    assert.equal(matchesFilter({ state: "SUBMITTED", late: false }, "open"), false);
    assert.equal(matchesFilter({ state: "SUBMITTED", late: true }, "open"), false);
    assert.equal(matchesFilter({ state: "SUBMITTED", late: true }, "review"), true);
    assert.equal(matchesFilter({ state: "DONE", late: false }, "open"), false);
    // Sent back by the manager is in progress again, and so open again.
    for (const state of ["TODO", "IN_PROGRESS", "TOMORROW"] as const) {
      assert.equal(matchesFilter({ state, late: false }, "open"), true, state);
    }
  });

  // Late work is under Late and nowhere else: the open list was mostly late
  // work, and the studio asked for it out so today's is not scrolled for.
  it("leave late work out of what is open", () => {
    for (const state of ["TODO", "IN_PROGRESS", "TOMORROW"] as const) {
      assert.equal(matchesFilter({ state, late: true }, "open"), false, state);
      assert.equal(matchesFilter({ state, late: true }, "late"), true, state);
    }
  });

  // The number on a button and the list under it are worked out separately on
  // every screen; they are only ever the same number because of this.
  it("are counted by the same rule they are shown by", () => {
    const counts = countByFilter(items);
    for (const filter of TASK_FILTERS) {
      assert.equal(counts[filter], items.filter((item) => matchesFilter(item, filter)).length, filter);
    }
    assert.deepEqual(countByFilter([]), { today: 0, open: 0, progress: 0, review: 0, late: 0, done: 0, all: 0 });
  });

  it("are read from a URL without ever showing an empty page for a bad one", () => {
    assert.equal(readTaskFilter("late"), "late");
    assert.equal(readTaskFilter("review"), "review");
    assert.equal(readTaskFilter(undefined), "open");
    assert.equal(readTaskFilter("nonsense"), "open");
    assert.equal(readTaskFilter(["late"]), "open");
    assert.equal(readTaskFilter(undefined, "all"), "all");
    // What "done" was called until now, on a page somebody left open.
    assert.equal(readTaskFilter("completed"), "done");
  });
});

// Every one of these typechecks, builds and looks right with the rule quietly
// written a second time — which is how a button comes to say 3 over a list of 2.
describe("one reading of a task's standing, on every screen", () => {
  it("is what the team's list and the manager's week both use", () => {
    for (const file of [
      ["src", "app", "employee", "(portal)", "tasks", "page.tsx"],
      ["src", "components", "admin", "week-board.tsx"],
    ]) {
      const source = read(...file);
      assert.match(source, /from "@\/lib\/task-filters"/, file.join("/"));
      assert.match(source, /countByFilter\(/, file.join("/"));
      assert.match(source, /matchesFilter\(/, file.join("/"));
      assert.match(source, /isLate\(/, file.join("/"));
    }
  });

  // A project's own steps are not in the task list any more.
  //
  // The studio asked for that on 2026-11-03 — "ما يبينش عندهم كتاسك" — and a
  // step is read on the project instead, at
  // /employee/projects/[id]/steps. This pins both halves, because the way it
  // would come undone is somebody re-adding `allTasks` to the task list to
  // "fix" an empty screen, and nothing else would notice: it typechecks, it
  // lints, it builds, and every card still works.
  //
  // The lateness rule those cards were filtered by is still checked, in the
  // phone's copy below — the phone is still handed both lists.
  it("keeps a project's steps out of the task list and on the project", () => {
    const page = read("src", "app", "employee", "(portal)", "tasks", "page.tsx");
    assert.doesNotMatch(page, /allTasks\(/, "the task list must not read the project board");
    assert.doesNotMatch(page, /kind === "board"/);

    const steps = read("src", "app", "employee", "(portal)", "projects", "[id]", "steps", "page.tsx");
    assert.match(steps, /allTasks\(employee\.id, undefined, id\)/, "scoped to this person and this project");
    assert.match(steps, /planForTasks\(steps\)/, "the cards still count down to the stage's deadline");
    assert.match(steps, /<TaskCard/, "the same card, not a second one to keep in step");
  });
});

// The phone app counts and narrows the list itself (it is handed everything
// once, by `me/tasks/mine`). So it has to be handed the "late" this page works
// out, and keep the same six rules — a second reading in another language is
// the one that drifts without a single check noticing.
describe("the phone app's list", () => {
  it("is handed late by the rule the website's page uses", () => {
    const registry = read("src", "lib", "mobile", "registry", "me.ts");
    assert.match(registry, /"me\/tasks\/mine": guarded\(requireEmployee/);
    assert.match(registry, /const deadline = plan\.get\(task\.id\)\?\.dueBy \?\? null;/);
    assert.match(registry, /late: isLate\(task\.state, deadline \? dayKeyIn\(timezone, deadline\) : null, today\)/);
    assert.match(registry, /late: isLate\(job\.state, job\.endKey, today\)/);
  });

  it("narrows by the same six rules", () => {
    const swift = read("ios", "Sources", "Features", "Tasks", "TaskListFilter.swift");
    assert.match(swift, /case open, progress, review, late, done, all/);
    assert.match(swift, /case \.all: return true/);
    assert.match(swift, /case \.open: return item\.state != "DONE" && item\.state != "SUBMITTED"/);
    assert.match(swift, /case \.progress: return item\.state == "IN_PROGRESS"/);
    assert.match(swift, /case \.review: return item\.state == "SUBMITTED"/);
    assert.match(swift, /case \.late: return item\.late/);
    assert.match(swift, /case \.done: return item\.state == "DONE"/);
  });
});

describe("a task wears its priority", () => {
  it("as the whole card, from one place", () => {
    const priority = read("src", "components", "tasks", "priority.ts");
    assert.match(priority, /HIGH: "task-high"/);
    for (const card of ["task-card.tsx", "assigned-task-card.tsx"]) {
      const source = read("src", "components", "employee", card);
      assert.match(source, /!done && PRIORITY_CARD\[task\.priority\]/, card);
      assert.equal(/const PRIORITY_STYLE/.test(source), false, `${card} has its own colours again`);
    }
    assert.match(read("src", "components", "admin", "week-board.tsx"), /from "@\/components\/tasks\/priority"/);
  });

  // .glass paints its background outside any layer, so a bg-* utility on the
  // card does nothing at all: the class has to exist in the stylesheet, and
  // beat the portal's own .glass.
  it("with a class the stylesheet actually defines", () => {
    const css = read("src", "app", "globals.css");
    assert.match(css, /\.employee-shell \.glass\.task-high \{/);
    assert.match(css, /\.employee-shell \.glass\.task-low \{/);
    assert.ok(
      css.indexOf(".employee-shell .glass.task-high") > css.indexOf(".employee-shell .glass,"),
      "the priority wash has to come after the portal's own .glass"
    );
  });
});

describe("what comes first in a list of work", () => {
  const today = "2026-10-26";

  it("puts today above everything, late work included", () => {
    assert.equal(dueBand(today, today), 0);
    assert.equal(dueBand("2026-10-25", today), 1, "yesterday is late, and still under today");
    assert.equal(dueBand("2026-10-27", today), 2);
  });

  it("leaves work with no date where it has always been: last", () => {
    // It carries a date far in the future rather than a band of its own.
    assert.equal(dueBand("9999-12-31", today), 2);
    assert.ok("9999-12-31" > "2026-10-27", "and last inside that band");
  });

  it("orders a whole list today, then late, then what is to come", () => {
    const due = ["2026-10-27", "2026-10-24", "2026-10-26", "9999-12-31", "2026-10-25"];
    const sorted = [...due].sort((a, b) => dueBand(a, today) - dueBand(b, today) || a.localeCompare(b));
    assert.deepEqual(sorted, ["2026-10-26", "2026-10-24", "2026-10-25", "2026-10-27", "9999-12-31"]);
  });
});
