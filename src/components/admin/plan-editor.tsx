"use client";

import { useState } from "react";
import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { addPlanTask, deletePlanTask, savePlanTask } from "@/lib/actions/plan-actions";
import { refusalOf } from "@/lib/ask";
import type { Answer } from "@/lib/refusal";
import { cn } from "@/lib/utils";

// The manager's editor for one person's monthly plan (app/admin/(dashboard)/plan).

export type PlanRow = {
  id: string;
  title: string;
  note: string | null;
  acceptance: string | null;
  priority: "LOW" | "MEDIUM" | "HIGH";
  estimateHours: number | null;
  /** The job's state once released; null while it is still only a plan. */
  jobState: string | null;
};
export type PlanDay = { key: string; rows: PlanRow[] };

const FIELD = "w-full rounded-lg border border-ink/12 bg-white/80 px-3 py-2 text-sm outline-none focus:border-cyan-strong";
const STATE: Record<string, string> = {
  TODO: "On their list",
  IN_PROGRESS: "In progress",
  SUBMITTED: "Sent for review",
  DONE: "Done",
  TOMORROW: "Tomorrow",
};

function dayLabel(key: string) {
  return new Date(`${key}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}

function Fields({ row, day }: { row?: PlanRow; day: string }) {
  return (
    <div className="grid gap-2">
      <input name="title" defaultValue={row?.title} placeholder="What the task is" className={FIELD} required />
      <textarea name="note" defaultValue={row?.note ?? ""} placeholder="Steps: what to do, where, and how to hand it in" rows={5} className={FIELD} />
      <textarea
        name="acceptance"
        defaultValue={row?.acceptance ?? ""}
        placeholder="Counts as done when (one line each, things a picture can show)"
        rows={3}
        className={FIELD}
      />
      <div className="grid grid-cols-3 gap-2">
        <input name="day" type="date" defaultValue={day} className={FIELD} required />
        <input name="estimateHours" type="number" step="0.25" min="0.25" max="12" defaultValue={row?.estimateHours ?? ""} placeholder="Hours" className={FIELD} />
        <select name="priority" defaultValue={row?.priority ?? "MEDIUM"} className={FIELD}>
          <option value="LOW">Low</option>
          <option value="MEDIUM">Medium</option>
          <option value="HIGH">High</option>
        </select>
      </div>
    </div>
  );
}

export function PlanEditor({ employeeId, today, days }: { employeeId: string; today: string; days: PlanDay[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(key: string, action: () => Promise<Answer>) {
    if (busy) return false;
    setBusy(key);
    setError(null);
    const refused = await refusalOf(action, "That did not go through. Try again.");
    setBusy(null);
    if (refused) setError(refused);
    return !refused;
  }

  function submit(key: string, action: (form: FormData) => Promise<Answer>) {
    return async (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      form.set("employeeId", employeeId);
      if (await run(key, () => action(form))) setOpen(null);
    };
  }

  const hours = (day: PlanDay) => day.rows.reduce((sum, row) => sum + (row.estimateHours ?? 0), 0);

  return (
    <div className="flex flex-col gap-4">
      {error && <p className="rounded-xl bg-red-50 px-4 py-2 text-sm text-red-700">{error}</p>}

      <section className="rounded-2xl border border-ink/8 bg-white/70 p-4">
        {open === "new" ? (
          <form onSubmit={submit("new", addPlanTask)} className="grid gap-3">
            <h3 className="text-sm font-semibold text-ink">Add a task to the plan</h3>
            <Fields day={today} />
            <div className="flex gap-2">
              <button className="rounded-full bg-ink px-4 py-2 text-sm font-semibold text-bg" disabled={!!busy}>
                {busy === "new" ? <Loader2 size={14} className="animate-spin" /> : "Add"}
              </button>
              <button type="button" onClick={() => setOpen(null)} className="rounded-full px-4 py-2 text-sm text-ink/60">
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <button onClick={() => setOpen("new")} className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink">
            <Plus size={16} /> Add a task
          </button>
        )}
      </section>

      {days.length === 0 && <p className="text-sm text-ink/55">Nothing planned for this person yet.</p>}

      {days.map((day) => (
        <section key={day.key} className={cn("rounded-2xl border border-ink/8 bg-white/70 p-4", day.key === today && "border-ink/30")}>
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="text-sm font-semibold text-ink">
              {dayLabel(day.key)}
              {day.key === today && <span className="ml-2 text-xs font-normal text-ink/50">Today</span>}
            </h3>
            <span className="text-xs tabular-nums text-ink/50">{hours(day)} h</span>
          </div>
          <ul className="mt-3 flex flex-col gap-2">
            {day.rows.map((row) => (
              <li key={row.id} className="rounded-xl border border-ink/8 bg-white/80 p-3">
                {open === row.id ? (
                  <form onSubmit={submit(row.id, (form) => savePlanTask(row.id, form))} className="grid gap-3">
                    <Fields row={row} day={day.key} />
                    <div className="flex gap-2">
                      <button className="rounded-full bg-ink px-4 py-2 text-sm font-semibold text-bg" disabled={!!busy}>
                        {busy === row.id ? <Loader2 size={14} className="animate-spin" /> : "Save"}
                      </button>
                      <button type="button" onClick={() => setOpen(null)} className="rounded-full px-4 py-2 text-sm text-ink/60">
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <div dir="auto" className="text-sm font-semibold text-ink">
                        {row.title}
                      </div>
                      <div className="mt-0.5 text-xs text-ink/50">
                        {row.estimateHours != null && `${row.estimateHours} h · `}
                        {row.jobState ? STATE[row.jobState] ?? row.jobState : "Planned"}
                        {row.priority !== "MEDIUM" && ` · ${row.priority.toLowerCase()}`}
                      </div>
                      {row.note && (
                        <details className="mt-1">
                          <summary className="cursor-pointer text-xs text-ink/50">Steps and proof</summary>
                          <p dir="auto" className="mt-1 whitespace-pre-line text-xs text-ink/70">
                            {row.note}
                            {row.acceptance && `\n\nCounts as done when:\n${row.acceptance}`}
                          </p>
                        </details>
                      )}
                    </div>
                    {!row.jobState && (
                      <div className="flex shrink-0 gap-1">
                        <button onClick={() => setOpen(row.id)} aria-label="Edit" className="rounded-full p-2 text-ink/60 hover:bg-ink/5">
                          <Pencil size={15} />
                        </button>
                        <button
                          onClick={() => {
                            if (window.confirm(`Remove "${row.title}" from the plan?`)) void run(`del:${row.id}`, () => deletePlanTask(row.id));
                          }}
                          aria-label="Remove"
                          className="rounded-full p-2 text-ink/60 hover:bg-ink/5"
                        >
                          {busy === `del:${row.id}` ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
