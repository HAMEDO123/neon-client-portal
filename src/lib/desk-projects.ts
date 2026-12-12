// What the WhatsApp desk needs to know about a client who already has a project
// with us (asked for on 2026-12-12: "تفتح برنامج نيون كلاينت وبتقارن الاسم والرقم
// … اذا مفتوح له بروجكت عندنا ما بترد عليه زي كأنه زبون جديد"). The desk matches a
// chat to a project by phone (and by name as a hint) and answers by where the
// project stands instead of selling it a design it already bought.
//
// Pure, so the reading of the board is tested; lib/desk-projects-store.ts reads
// the rows and src/app/api/desk/projects/route.ts hands them to the desk.

export type BoardStep = { id: string; name: string; order: number; sectionOrder: number };
export type BoardCell = { taskId: string; state: string; excludedFromProgress: boolean };

export type BoardSummary = {
  /** steps counted (excluded cells left out) */
  total: number;
  done: number;
  /** names of the finished steps, in process order */
  doneSteps: string[];
  /** started or sent for review */
  inProgress: string[];
  /** the first step in process order that nobody has finished or started */
  next: string | null;
};

const byProcess = (a: BoardStep, b: BoardStep) => a.sectionOrder - b.sectionOrder || a.order - b.order;

/** Where a project stands on the board. A step with no cell is still to do (rows are made lazily). */
export function boardSummary(steps: BoardStep[], cells: BoardCell[]): BoardSummary {
  const cellOf = new Map(cells.map((c) => [c.taskId, c]));
  const counted = [...steps].sort(byProcess).filter((s) => !cellOf.get(s.id)?.excludedFromProgress);
  const stateOf = (s: BoardStep) => cellOf.get(s.id)?.state ?? "TODO";
  const doneSteps = counted.filter((s) => stateOf(s) === "DONE").map((s) => s.name);
  const inProgress = counted.filter((s) => ["IN_PROGRESS", "SUBMITTED"].includes(stateOf(s))).map((s) => s.name);
  const next = counted.find((s) => ["TODO", "TOMORROW"].includes(stateOf(s)))?.name ?? null;
  return { total: counted.length, done: doneSteps.length, doneSteps, inProgress, next };
}

/**
 * The part of a phone number that identifies it whatever way it was typed:
 * the last nine digits (Jordan's 7XXXXXXXX), so "0795007774", "+962 79 500 7774"
 * and "962795007774" are one number. Fewer than eight digits is not a number.
 */
export function phoneKey(phone: string | null | undefined): string | null {
  const digits = String(phone ?? "").replace(/\D/g, "");
  if (digits.length < 8) return null;
  return digits.slice(-9);
}
