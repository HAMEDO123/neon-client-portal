// Which of somebody's tasks a list is showing.
//
// The list had three answers — open, completed, all — and "open" was one
// bucket holding work nobody had started, work under way, work waiting on the
// manager and work that was late, which are four different things to do next.
// The studio asked for them apart.
//
// Pure, because "late" decides what somebody is told they are behind on, and
// because both sides read it: the team's own list and the manager's week.

export const TASK_FILTERS = ["today", "open", "progress", "review", "late", "done", "all"] as const;
export type TaskFilter = (typeof TASK_FILTERS)[number];

type State = "TODO" | "IN_PROGRESS" | "SUBMITTED" | "DONE" | "TOMORROW";

/** What a list needs to know about one task to place it. */
export type Filterable = { state: State; late: boolean; dueToday?: boolean };

/**
 * Today: due today and still this person's to do — not sent for review, not
 * approved. The 11:00 notification counts exactly these and opens this list
 * (2026-12-17: «اشعار يومي لكل موظف بعدد التاسكات الي عليه عالساعه 11، وبس
 * يكبس عالاشعار يوديه عتاسكات اليوم»), so the number in it and the number on
 * the button agree. A list that does not know the day (`dueToday` unset)
 * shows nothing under it.
 */
export function isTodaysWork(state: State, dueDayKey: string | null | undefined, todayKey: string) {
  return state !== "DONE" && state !== "SUBMITTED" && dueDayKey === todayKey;
}

/**
 * The filter a URL names. Anything unreadable is the fallback rather than an
 * empty list, and `completed` — what "done" was called until now — still
 * means it, for a page somebody left open or bookmarked.
 */
export function readTaskFilter(value: unknown, fallback: TaskFilter = "open"): TaskFilter {
  if (value === "completed") return "done";
  return (TASK_FILTERS as readonly unknown[]).includes(value) ? (value as TaskFilter) : fallback;
}

/**
 * Late: the day it was due has gone and it has not been approved.
 *
 * The same reading as the countdown on the card, on purpose — whole days in
 * the studio's calendar, so something due today is not late however late in
 * the day it is — and the card says "2 days late" on exactly the tasks this
 * filter lists. Work sent for review still counts: it is late until somebody
 * approves it, which is what the card goes on saying about it too. Work with
 * no date cannot be late.
 */
export function isLate(state: State, dueDayKey: string | null | undefined, todayKey: string) {
  if (state === "DONE" || !dueDayKey) return false;
  return dueDayKey < todayKey;
}

/**
 * "Open" is what is still this person's to do. Work sent for review has left
 * their hands — it is the manager's move now — so it is not open, and the
 * studio asked for it out of that list: it has a button of its own. It comes
 * back by itself if the manager sends it back, because that returns it to in
 * progress.
 *
 * Late work is not open either — it is under Late and only there (the studio,
 * 2026-11-21: "remove the tasks labeled as late from the open tab so they
 * don't have to scroll for ages"). Open is today's and what is coming.
 */
export function matchesFilter(item: Filterable, filter: TaskFilter) {
  switch (filter) {
    case "all":
      return true;
    case "today":
      return item.dueToday === true && item.state !== "DONE" && item.state !== "SUBMITTED";
    case "open":
      return item.state !== "DONE" && item.state !== "SUBMITTED" && !item.late;
    case "progress":
      return item.state === "IN_PROGRESS";
    case "review":
      return item.state === "SUBMITTED";
    case "late":
      return item.late;
    case "done":
      return item.state === "DONE";
  }
}

/** How many tasks each filter would show, for the number on its button. */
export function countByFilter(items: readonly Filterable[]): Record<TaskFilter, number> {
  const counts = { today: 0, open: 0, progress: 0, review: 0, late: 0, done: 0, all: 0 };
  for (const item of items) {
    for (const filter of TASK_FILTERS) {
      if (matchesFilter(item, filter)) counts[filter] += 1;
    }
  }
  return counts;
}

/**
 * Which band a piece of work falls in when it is listed.
 *
 *   0 — due today
 *   1 — overdue
 *   2 — still to come
 *
 * The studio asked for today above everything, late work included: what is
 * overdue is already late and will still be late in an hour, while today is
 * the day somebody can still finish. Sorting by date alone put yesterday's
 * work above this morning's, so the first thing anybody saw was what they had
 * already missed.
 *
 * Work with no date at all needs no band of its own: it carries a date far in
 * the future ("9999-12-31"), which lands it in band 2 and last inside it, the
 * same place it has always sorted.
 */
export function dueBand(due: string, today: string): 0 | 1 | 2 {
  if (due === today) return 0;
  return due < today ? 1 : 2;
}
