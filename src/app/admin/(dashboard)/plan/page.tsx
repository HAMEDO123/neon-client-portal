import Link from "next/link";
import { prisma } from "@/lib/db";
import { getTimezone } from "@/lib/settings";
import { dateToDayKey, dayKeyIn, dayKeyToDate, shiftDayKey } from "@/lib/time";
import { cn } from "@/lib/utils";
import { PlanEditor, type PlanDay } from "@/components/admin/plan-editor";

// The monthly plan (lib/plan-store.ts), seen and edited by the manager
// (2026-12-17): one person at a time, day by day, from a few days back to the
// end of what is planned. Rows not yet released are edited here; released ones
// are already jobs on the person's list.

export const metadata = { title: "Monthly plan" };

export default async function PlanPage({ searchParams }: { searchParams: Promise<{ employee?: string }> }) {
  const { employee } = await searchParams;
  const timezone = await getTimezone();
  const today = dayKeyIn(timezone, new Date());

  const team = await prisma.employee.findMany({
    where: { active: true, accessRole: "EMPLOYEE" },
    orderBy: [{ order: "asc" }, { name: "asc" }],
    select: { id: true, name: true, _count: { select: { planTasks: { where: { day: { gte: dayKeyToDate(today) } } } } } },
  });
  const chosen = team.find((person) => person.id === employee) ?? team.find((person) => person._count.planTasks > 0) ?? team[0];

  const rows = chosen
    ? await prisma.planTask.findMany({
        where: { employeeId: chosen.id, day: { gte: dayKeyToDate(shiftDayKey(today, -3)) } },
        orderBy: [{ day: "asc" }, { position: "asc" }],
        select: {
          id: true,
          day: true,
          title: true,
          note: true,
          acceptance: true,
          priority: true,
          estimateHours: true,
          job: { select: { id: true, state: true } },
        },
      })
    : [];

  const days: PlanDay[] = [];
  for (const row of rows) {
    const key = dateToDayKey(row.day) as string;
    let day = days.at(-1);
    if (!day || day.key !== key) days.push((day = { key, rows: [] }));
    day.rows.push({
      id: row.id,
      title: row.title,
      note: row.note,
      acceptance: row.acceptance,
      priority: row.priority,
      estimateHours: row.estimateHours,
      jobState: row.job?.state ?? null,
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold text-ink">Monthly plan</h1>
        <p className="mt-1 text-sm text-ink/55">
          Each person&apos;s planned tasks, day by day. On its day a task goes on their list by itself. Edit or remove a task
          until then; once it is on their list, change it on the Tasks page.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {team.map((person) => (
          <Link
            key={person.id}
            href={`/admin/plan?employee=${person.id}`}
            className={cn(
              "rounded-full border px-4 py-2 text-sm font-semibold",
              person.id === chosen?.id ? "border-ink bg-ink text-bg" : "border-ink/12 bg-white/60 text-ink/60"
            )}
          >
            {person.name}
            <span className="ml-1.5 text-xs opacity-60">{person._count.planTasks}</span>
          </Link>
        ))}
      </div>

      {chosen && <PlanEditor key={chosen.id} employeeId={chosen.id} today={today} days={days} />}
    </div>
  );
}
