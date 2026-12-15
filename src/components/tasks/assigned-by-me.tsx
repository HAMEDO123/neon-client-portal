import type { AssignedTaskView } from "@/lib/assigned-tasks";
import { employeeStateLabel } from "@/lib/task-board";
import { dayLabel } from "@/lib/week";
import { cn } from "@/lib/utils";

// The jobs this person handed out, and only those (2026-12-15: "just her tasks
// that she assign but not mine"). A list to read: nothing here edits, moves or
// ticks a job — those stay the manager's, and the server refuses them anyway.

type Member = { id: string; name: string };

function due(dayKey: string) {
  const label = dayLabel(dayKey);
  return `${label.weekday} ${label.day} ${label.month}`;
}

export function AssignedByMe({ tasks, team }: { tasks: AssignedTaskView[]; team: Member[] }) {
  const nameOf = new Map(team.map((m) => [m.id, m.name]));

  return (
    <section className="glass flex flex-col gap-3 rounded-2xl p-4">
      <h2 className="text-sm font-semibold">Tasks you handed out</h2>
      {tasks.length === 0 ? (
        <p className="text-sm text-ink/60">Nothing handed out by you yet.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line">
          {tasks.map((task) => (
            <li key={task.id} className="flex items-start justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{task.title}</p>
                <p className="text-xs text-ink/60">
                  {nameOf.get(task.employeeId) ?? "Someone"} · due {due(task.endKey)}
                </p>
              </div>
              <span
                className={cn(
                  "shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium",
                  task.sentBack ? "bg-pink/15 text-pink" : task.state === "DONE" ? "bg-emerald/15 text-emerald" : "bg-ink/5 text-ink/70",
                )}
              >
                {employeeStateLabel(task.state, task.sentBack)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
