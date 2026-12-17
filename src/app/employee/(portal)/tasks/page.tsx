import Link from "next/link";
import { ListChecks } from "lucide-react";
import { requireEmployee } from "@/lib/employee-session";
import { getTimezone } from "@/lib/settings";
import { dayKeyIn, shiftDayKey } from "@/lib/time";
import { AssignedTaskCard } from "@/components/employee/assigned-task-card";
import { AssignedTaskDetail } from "@/components/employee/assigned-task-detail";
import { TaskListPane } from "@/components/employee/task-list-pane";
import { myAssignedTasks, tasksAssignedBy, type AssignedTaskView } from "@/lib/assigned-tasks";
import { EmptyState } from "@/components/ui/empty-state";
import { cn } from "@/lib/utils";
import { AssignWork } from "@/components/tasks/assign-work";
import { AssignedByMe } from "@/components/tasks/assigned-by-me";
import { SiteVisits } from "@/components/tasks/site-visits";
import { projectsForVisits, siteVisitsFor } from "@/lib/site-visit-queries";
import { prisma } from "@/lib/db";
import { chipClass, chipCountClass } from "@/components/tasks/filter-chip";
import {
  countByFilter,
  dueBand,
  isLate,
  matchesFilter,
  readTaskFilter,
  type Filterable,
  type TaskFilter,
} from "@/lib/task-filters";

// "Open" is still where the tab lands — what there is to do — and the four the
// studio asked for sit beside it, so work under way, work with the manager and
// work that is late are each one press away instead of one mixed list.
// "Completed" rather than "Done": it is the word on the cards below.
const FILTERS: { key: TaskFilter; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "open", label: "Open" },
  { key: "progress", label: "In progress" },
  { key: "review", label: "Sent for review" },
  { key: "late", label: "Late" },
  { key: "done", label: "Completed" },
  { key: "all", label: "All" },
];

// What an empty list says, which depends on what was asked for.
const EMPTY: Record<TaskFilter, { title: string; description: string }> = {
  today: {
    title: "Nothing left for today",
    description: "Everything due today is sent or done. Work you have sent in is under Sent for review.",
  },
  // Not "no tasks assigned": somebody whose work is all with the manager has
  // plenty assigned, and none of it is theirs to do right now.
  open: {
    title: "Nothing to do right now",
    description: "Work you have sent in is under Sent for review. New work appears here and you get a notification.",
  },
  all: {
    title: "No tasks assigned",
    description: "When an admin assigns you work, it appears here and you get a notification.",
  },
  progress: { title: "Nothing in progress", description: "Start a task and it is listed here." },
  review: {
    title: "Nothing waiting for review",
    description: "Work you send in stays here until the manager has looked at it.",
  },
  late: { title: "Nothing is late", description: "Work that passes its day without being approved shows here." },
  done: { title: "Nothing completed yet", description: "Tasks you finish will be listed here." },
};

// Everything on one list, soonest due first, whatever kind of work it is — a
// step on a project and a job from the manager compete for the same hours.
// One kind now: a job somebody was handed by name. A project's own steps are
// listed on the project (see the note in the page body), so there is nothing
// for the `kind` discriminator to tell apart any more.
type ListItem = Filterable & { kind: "assigned"; task: AssignedTaskView; due: string };

const PRIORITY_RANK = { HIGH: 0, MEDIUM: 1, LOW: 2 } as const;

export default async function EmployeeTasksPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string; view?: string; open?: string }>;
}) {
  const employee = await requireEmployee();
  const timezone = await getTimezone();
  const { filter, view, open } = await searchParams;

  // Whoever the manager has trusted to hand work out gets a second view of
  // this tab. Not the manager's two tables — those are a project-by-step
  // matrix and a seven-day grid, read on a desk, and on a phone they drag the
  // page sideways under their own headings. This is the same job without
  // them: a button, and the form asking who it is for and what it is.
  //
  // A view of the Tasks tab rather than a seventh destination, because the
  // phone's tab bar is already full and this is tasks either way.
  const assigning = employee.canAssignTasks && view === "studio";

  // The site-visit diary, for whoever keeps it. A third view of this tab
  // rather than a destination of its own, for the same reason Assign is one:
  // the phone's tab bar is full, and all three are this person's work.
  if (employee.canLogSiteVisits && view === "visits") {
    const [visits, projects] = await Promise.all([siteVisitsFor(employee.id), projectsForVisits()]);

    return (
      <div className="flex flex-col gap-4">
        <ViewSwitch view="visits" canAssign={employee.canAssignTasks} canVisit />
        <SiteVisits visits={visits} projects={projects} />
      </div>
    );
  }

  if (assigning) {
    const today = dayKeyIn(timezone, new Date());

    // Handing work out, and seeing only the jobs this person handed out —
    // never the manager's or anybody else's (2026-12-15, replacing 2026-11-19's
    // "cant see the status of them just hands them").
    const handedOut = await tasksAssignedBy(employee.id, shiftDayKey(today, -14));
    const team = await prisma.employee.findMany({
      where: { active: true, accessRole: "EMPLOYEE" },
      orderBy: [{ order: "asc" }, { name: "asc" }],
      select: { id: true, name: true, color: true, role: true, photoUrl: true },
    });

    return (
      <div className="flex flex-col gap-4">
        <ViewSwitch view="studio" canAssign canVisit={employee.canLogSiteVisits} />
        <AssignWork team={team} todayKey={today} />
        <AssignedByMe tasks={handedOut} team={team} />
      </div>
    );
  }

  const active = readTaskFilter(filter);
  const today = dayKeyIn(timezone, new Date());

  // **A project's own steps are not in this list.** The studio asked for that
  // on 2026-11-03: "ما يبينش عندهم كتاسك" — a step of the delivery process is
  // the project's work, and it is read on the project, so it is a tab there
  // (`/employee/projects/[id]/steps`) rather than a card mixed in with the
  // jobs somebody was handed by name.
  //
  // The steps themselves did not go anywhere: the same cards, the same detail
  // page at `/employee/tasks/[id]`, the same actions and the same
  // notifications. Only where they are listed changed.
  const assigned = await myAssignedTasks(employee.id, { includeDone: true });

  const everything: ListItem[] = assigned.map((task) => ({
    kind: "assigned" as const,
    task,
    due: task.endKey,
    state: task.state,
    late: isLate(task.state, task.endKey, today),
    dueToday: task.endKey === today,
  }));

  const counts = countByFilter(everything);
  const items = everything
    .filter((item) => matchesFilter(item, active))
    // Today first, then what is late, then what is to come (dueBand). Sorting
    // by date alone put yesterday above this morning, so the first thing
    // anybody saw on opening their work was what they had already missed.
    .sort(
      (a, b) =>
        dueBand(a.due, today) - dueBand(b.due, today) ||
        a.due.localeCompare(b.due) ||
        PRIORITY_RANK[a.task.priority] - PRIORITY_RANK[b.task.priority]
    );

  // On a desk the list and the open job sit side by side (the new UI,
  // 2026-11-18): the job asked for with ?open=, else the first in the list.
  const openId = items.some((item) => item.task.id === open) ? (open as string) : (items[0]?.task.id ?? null);
  const openDetail = openId ? await AssignedTaskDetail({ employeeId: employee.id, id: openId, panel: true }) : null;

  return (
    <div className="wide-page flex flex-col gap-4">
      {employee.canAssignTasks || employee.canLogSiteVisits ? (
        <ViewSwitch view="mine" canAssign={employee.canAssignTasks} canVisit={employee.canLogSiteVisits} />
      ) : (
        <h1 className="text-xl font-semibold text-ink">My Tasks</h1>
      )}

      {/* Wraps rather than scrolls: six buttons are two rows on a phone, and
          every one of them stays in sight. */}
      <div className="flex flex-wrap gap-2">
        {FILTERS.map((option) => (
          <Link
            key={option.key}
            href={`/employee/tasks?filter=${option.key}`}
            scroll={false}
            className={chipClass(option.key, active, counts[option.key])}
          >
            {option.label}
            <span className={chipCountClass(option.key, active)}>{counts[option.key]}</span>
          </Link>
        ))}
      </div>

      {items.length === 0 ? (
        <EmptyState
          className="mt-2"
          icon={ListChecks}
          title={EMPTY[active].title}
          description={EMPTY[active].description}
        />
      ) : (
        <>
          {/* A phone: the cards, each opening a page of its own. */}
          <div className="grid grid-cols-1 gap-3 lg:hidden">
            {items.map((item) => (
              <AssignedTaskCard key={item.task.id} task={item.task} timezone={timezone} />
            ))}
          </div>

          {/* A desk: the list, and the open job beside it. */}
          <div className="hidden gap-6 lg:grid lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:items-start">
            <TaskListPane
              rows={items.map((item) => ({ task: item.task, late: item.late }))}
              todayKey={today}
              openId={openId}
              hrefFor={(id) => `/employee/tasks?filter=${active}&open=${id}`}
            />
            {/* Held in place while the list scrolls beside it — asked for the
                day this shipped: a task picked from far down the list opened
                at the top of the page, out of sight. Each column scrolls on its
                own inside the visible frame. */}
            <div className="min-w-0 lg:sticky lg:top-4 lg:max-h-[calc(var(--app-height)-2rem)] lg:overflow-y-auto lg:pr-1">
              {openDetail}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * My own work, handing work out, and the site-visit diary.
 *
 * Only the views this person actually has are drawn — for somebody with
 * neither extra, the tab has one view, and a switch with a single destination
 * is a control that asks a question with one answer.
 */
function ViewSwitch({
  view,
  canAssign,
  canVisit,
}: {
  view: "mine" | "studio" | "visits";
  canAssign: boolean;
  canVisit: boolean;
}) {
  const options = [
    { key: "mine", label: "My tasks", href: "/employee/tasks", shown: true },
    { key: "studio", label: "Assign", href: "/employee/tasks?view=studio", shown: canAssign },
    { key: "visits", label: "Site visits", href: "/employee/tasks?view=visits", shown: canVisit },
  ].filter((option) => option.shown);

  return (
    <div className="flex flex-wrap gap-2">
      {options.map((option) => (
        <Link
          key={option.key}
          href={option.href}
          className={cn(
            "rounded-full border px-4 py-2 text-sm font-semibold transition-colors",
            view === option.key ? "border-ink bg-ink text-bg" : "border-ink/12 bg-white/60 text-ink/60"
          )}
        >
          {option.label}
        </Link>
      ))}
    </div>
  );
}
