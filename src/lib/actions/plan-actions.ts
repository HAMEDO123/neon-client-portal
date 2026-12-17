"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin-guard";
import { prisma } from "@/lib/db";
import { Refusal, answering, type Answer } from "@/lib/refusal";
import { dayKeyToDate } from "@/lib/time";
import { ensureTodaysPlan } from "@/lib/plan-store";

// The monthly plan, edited by the manager (2026-12-17: until now it was
// written straight into the database). A row not yet released (no job) is
// changed freely; a released one is already somebody's job, so it is changed
// on the job itself and refused here with a sentence saying so.

const PRIORITIES = ["LOW", "MEDIUM", "HIGH"] as const;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function refresh() {
  revalidatePath("/admin/plan");
}

function read(form: FormData) {
  const title = String(form.get("title") ?? "").trim().slice(0, 300);
  if (!title) throw new Refusal("Write what the task is.");
  const day = String(form.get("day") ?? "");
  if (!DAY.test(day)) throw new Refusal("Pick the day.");
  const hoursText = String(form.get("estimateHours") ?? "").trim();
  const hours = hoursText ? Number(hoursText) : null;
  if (hours != null && !(hours > 0 && hours <= 12)) throw new Refusal("Hours must be between 0 and 12.");
  return {
    title,
    day: dayKeyToDate(day),
    note: String(form.get("note") ?? "").trim().slice(0, 4000) || null,
    acceptance: String(form.get("acceptance") ?? "").trim().slice(0, 2000) || null,
    priority: PRIORITIES.find((value) => value === form.get("priority")) ?? "MEDIUM",
    estimateHours: hours,
  };
}

async function unreleased(id: string) {
  const row = await prisma.planTask.findUnique({ where: { id }, select: { id: true, job: { select: { id: true } } } });
  if (!row) throw new Refusal("That plan task is gone. Reload the page.");
  if (row.job) throw new Refusal("This one is already on their list as a job. Change it on the Tasks page.");
  return row;
}

/** Form: `employeeId`, `day` (YYYY-MM-DD), `title`, and optionally `note`, `acceptance`, `priority`, `estimateHours`. */
export async function addPlanTask(form: FormData): Promise<Answer> {
  return answering(async () => {
    await requireAdmin();
    const data = read(form);
    const person = await prisma.employee.findFirst({
      where: { id: String(form.get("employeeId") ?? ""), active: true, accessRole: "EMPLOYEE" },
      select: { id: true },
    });
    if (!person) throw new Refusal("Choose who it is for.");
    const last = await prisma.planTask.findFirst({
      where: { employeeId: person.id, day: data.day },
      orderBy: { position: "desc" },
      select: { position: true },
    });
    await prisma.planTask.create({ data: { ...data, employeeId: person.id, position: (last?.position ?? -1) + 1 } });
    // A row for today goes on their list now, as the scheduler would.
    await ensureTodaysPlan(new Date());
    refresh();
  });
}

/** The same form as `addPlanTask`, for a row not yet released; `day` moves it. */
export async function savePlanTask(id: string, form: FormData): Promise<Answer> {
  return answering(async () => {
    await requireAdmin();
    await unreleased(id);
    await prisma.planTask.update({ where: { id }, data: read(form) });
    await ensureTodaysPlan(new Date());
    refresh();
  });
}

/** Removes a row not yet released. */
export async function deletePlanTask(id: string): Promise<Answer> {
  return answering(async () => {
    await requireAdmin();
    await unreleased(id);
    await prisma.planTask.delete({ where: { id } });
    refresh();
  });
}
