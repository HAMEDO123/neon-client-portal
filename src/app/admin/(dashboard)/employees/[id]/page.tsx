import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, KeyRound, MapPin, Power, Smartphone } from "lucide-react";
import { prisma } from "@/lib/db";
import {
  resetEmployeePassword,
  revokeEmployeeAccount,
  setEmployeeActive,
  setAppClockRules,
  setEmployeePhoto,
  updateEmployeeAccount,
} from "@/lib/actions/admin-employee-actions";
import { PhotoPicker } from "@/components/employee/photo-picker";
import { Checkbox, TextInput, TextArea } from "@/components/admin/fields";
import { SaveButton, DeleteButton } from "@/components/admin/form-buttons";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/buttons";
import { formatDate } from "@/lib/format";
import { getSetting, getTimezone, getWorkHours } from "@/lib/settings";
import { APP_CLOCK_HOURS, APP_CLOCK_PLACES, DEFAULT_PLACE_RADIUS_METRES, readClockHours, readClockPlaces } from "@/lib/app-clock";
import { EmployeeWarnings } from "@/components/admin/employee-warnings";
import { EmployeeSales } from "@/components/admin/employee-sales";
import { monthSalesFor } from "@/lib/sales-queries";
import { periodOf } from "@/lib/payroll";
import { dayKeyToDate, formatDayIn, todayKey } from "@/lib/time";
import { nextWorkingDay } from "@/lib/work-hours";
import { DayPlanPanel } from "@/components/admin/day-plan-panel";
import { getDayPlan } from "@/lib/day-plan-store";
import { isAiConfigured } from "@/lib/ai/client";
import { PerformanceCard } from "@/components/admin/performance-card";
import { performanceFor, sinceDays, WINDOW_DAYS } from "@/lib/performance-queries";

export default async function AdminEmployeeDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const employee = await prisma.employee.findUnique({
    where: { id },
    include: {
      subscriptions: { where: { active: true }, orderBy: { createdAt: "desc" } },
      warnings: { orderBy: { createdAt: "asc" }, select: { id: true, reason: true, createdAt: true } },
      _count: { select: { notifications: true, assignedEntries: true } },
    },
  });
  if (!employee) notFound();
  const timezone = await getTimezone();
  const hours = await getWorkHours();
  const today = todayKey(timezone);
  // The next day anybody actually works, not simply the next date: planning a
  // Friday nobody is in for is a plan that was never going to happen. The date
  // is spelled out beside it, because "Tomorrow" on a Thursday means Sunday.
  const tomorrow = nextWorkingDay(hours, today);
  const tomorrowLabel = formatDayIn(timezone, dayKeyToDate(tomorrow)) ?? tomorrow;
  const period = periodOf(today);
  const sales = await monthSalesFor(employee.id, period);
  // Everybody else, for "who reviews their work". Themselves excluded: nobody
  // reviews their own work, so it is not offered in the first place.
  const colleagues = await prisma.employee.findMany({
    // Staff only: the manager already reviews everything by default, and
    // offering them here as though they were a colleague would be a second
    // route to the same thing.
    where: { active: true, accessRole: "EMPLOYEE", NOT: { id: employee.id } },
    select: { id: true, name: true },
    orderBy: [{ order: "asc" }, { createdAt: "asc" }],
  });

  // A proposed day is stored, so it is still here after a look at the board.
  // One after another, like every other read on this page.
  const planToday = await getDayPlan(employee.id, today);
  const planTomorrow = await getDayPlan(employee.id, tomorrow);

  // What the work itself has looked like lately, measured from what came out of
  // it rather than from how present somebody was.
  const performance = await performanceFor(employee.id, sinceDays());

  // What the app's clock-in button allows them, as set in the card below.
  const clockPlace = readClockPlaces(await getSetting(APP_CLOCK_PLACES))[employee.id] ?? null;
  const clockHours = readClockHours(await getSetting(APP_CLOCK_HOURS))[employee.id] ?? null;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link
          href="/admin/employees"
          className="inline-flex items-center gap-1.5 text-sm text-ink/45 hover:text-ink"
        >
          <ArrowLeft size={14} strokeWidth={1.75} />
          All employees
        </Link>

        <div className="mt-3 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold text-ink">{employee.name}</h1>
          <Badge tone={employee.active ? "success" : "neutral"}>
            {employee.active ? "Active" : "Disabled"}
          </Badge>
          {!employee.email && <Badge tone="warning">No account</Badge>}
        </div>
        <p className="mt-1 text-sm text-ink/50">
          Added {formatDate(employee.createdAt)} ·{" "}
          {employee.lastLoginAt ? `last signed in ${formatDate(employee.lastLoginAt)}` : "never signed in"}
        </p>
      </div>

      <div className="glass rounded-2xl p-6">
        <PhotoPicker
          name={employee.name}
          photo={employee.photoUrl}
          color={employee.color}
          action={setEmployeePhoto.bind(null, employee.id)}
          hint="Shown in chat, on task cards and in calls. They can change it themselves in their profile."
        />
      </div>

      <form
        action={updateEmployeeAccount.bind(null, employee.id)}
        className="glass grid grid-cols-1 gap-3 rounded-2xl p-6 sm:grid-cols-2"
      >
        <div className="sm:col-span-2">
          <h2 className="text-sm font-medium text-ink">Details</h2>
        </div>
        <TextInput label="Full name" name="name" defaultValue={employee.name} />
        <TextInput label="Email" name="email" type="email" defaultValue={employee.email ?? ""} required={false} />
        <TextInput label="Job title" name="role" defaultValue={employee.role ?? ""} required={false} />
        <TextInput label="Phone" name="phone" defaultValue={employee.phone ?? ""} required={false} />
        <TextInput
          label="Employee ID"
          name="employeeCode"
          defaultValue={employee.employeeCode ?? ""}
          required={false}
        />
        <TextInput
          label="Monthly sales target (projects)"
          name="monthlySalesTarget"
          type="number"
          defaultValue={employee.monthlySalesTarget}
          required={false}
        />

        {/* On for everybody, by the studio's decision: the whole team sees what
            clients write to the company number, is told when they do, and can
            answer. This is where it is taken away from one person — it covers
            answering as well as reading, and the notifications with them. */}
        <Checkbox
          className="sm:col-span-2"
          label="Can use the company WhatsApp"
          name="canReadWhatsApp"
          defaultChecked={employee.canReadWhatsApp}
          description="On for the whole team. They see the studio's WhatsApp at the top of their chats, are told when a client writes, and can reply as the studio's number. Untick to take all of that away from this person."
        />

        {/* Handing work out, not running the studio: a button and the same
            form you use, and not the board, the process, or approving
            finished work. */}
        <Checkbox
          className="sm:col-span-2"
          label="Can hand out tasks"
          name="canAssignTasks"
          defaultChecked={employee.canAssignTasks}
          description="Adds an Assign view to their Tasks tab: they choose who a job is for, what it is and which days it runs over. Approving finished work stays yours."
        />

        {/* The diary is written by whoever goes; you read it under Site
            visits. Nothing there lets you fill in a visit for them. */}
        <Checkbox
          className="sm:col-span-2"
          label="Keeps the site-visit diary"
          name="canLogSiteVisits"
          defaultChecked={employee.canLogSiteVisits}
          description="Adds a Site visits view to their Tasks tab: they schedule a visit, then say afterwards whether they went and what came of it. You see all of it."
        />

        {/* Says this form has the box, so an unticked one means "take it away". */}
        <input type="hidden" name="leadFinderField" value="present" />
        <Checkbox
          className="sm:col-span-2"
          label="Can use Lead Finder"
          name="canUseLeadFinder"
          defaultChecked={employee.canUseLeadFinder}
          description="Adds Lead Finder to their menu: the campaigns, the leads and the messages to them — the same app you open from yours."
        />

        {/* In your own words, because this is what a proposed day is built
            from: the trade, what they are normally given, what they never
            are, and how much fits in a day. */}
        <TextArea
          className="sm:col-span-2"
          label="What they usually do"
          name="playbook"
          rows={4}
          defaultValue={employee.playbook ?? ""}
        />

        {/* The rest of what a proposed day is built from. All optional: left
            empty, nothing about this person is invented to fill the gap. */}
        <TextArea
          label="What they can do"
          name="skills"
          rows={3}
          defaultValue={employee.skills ?? ""}
        />
        <TextArea
          label="Work of theirs worth copying"
          name="examples"
          rows={3}
          defaultValue={employee.examples ?? ""}
        />

        <TextInput
          label="Minutes of real work in their day"
          name="dailyCapacityMinutes"
          type="number"
          defaultValue={employee.dailyCapacityMinutes == null ? "" : String(employee.dailyCapacityMinutes)}
          required={false}
        />

        <label className="block">
          <span className="mb-1 block text-xs font-medium text-ink/50">Their work is reviewed by</span>
          <select
            name="reviewerId"
            defaultValue={employee.reviewerId ?? ""}
            className="w-full rounded-lg border border-ink/12 bg-white/70 px-3 py-2 text-sm outline-none focus:border-cyan-strong"
          >
            <option value="">The manager</option>
            {colleagues.map((person) => (
              <option key={person.id} value={person.id}>
                {person.name}
              </option>
            ))}
          </select>
        </label>

        <div className="flex items-end">
          <SaveButton label="Save details" />
        </div>
      </form>

      {/* What the app's clock-in button allows them — the manager's to set
          (2026-12-07: "المسموحات انا بحددهم ك ادمن على البرنامج"). Every punch
          keeps where it was made either way, on /admin/attendance. */}
      <form
        action={setAppClockRules.bind(null, employee.id)}
        className="glass grid grid-cols-1 gap-3 rounded-2xl p-6 sm:grid-cols-2"
      >
        <div className="sm:col-span-2">
          <h2 className="inline-flex items-center gap-2 text-sm font-medium text-ink">
            <MapPin size={15} strokeWidth={2} />
            Clocking in from the app
          </h2>
          <p className="mt-1 text-xs text-ink/45">
            Every punch from the app is saved with where it was made, and you are told with a map link. Leave a box
            empty for no limit.
          </p>
        </div>
        <Checkbox
          className="sm:col-span-2"
          label="Can clock in and out from the app"
          name="appClockIn"
          defaultChecked={employee.appClockIn}
          description="Adds a clock-in button to their home page and the phone app. Off: the fingerprint at the studio only."
        />
        <TextInput
          className="sm:col-span-2"
          label="Only from this place (coordinates or a Google Maps link)"
          name="place"
          placeholder="Empty = from anywhere"
          defaultValue={clockPlace ? `${clockPlace.latitude}, ${clockPlace.longitude}` : ""}
          required={false}
        />
        <TextInput
          label="Within (metres)"
          name="radiusMetres"
          type="number"
          defaultValue={clockPlace?.radiusMetres ?? DEFAULT_PLACE_RADIUS_METRES}
          required={false}
        />
        <div />
        <TextInput
          label="Clock-in opens at"
          name="from"
          type="time"
          defaultValue={clockHours?.from ?? ""}
          required={false}
        />
        <TextInput
          label="Clock-in closes at"
          name="until"
          type="time"
          defaultValue={clockHours?.until ?? ""}
          required={false}
        />
        <Checkbox
          className="sm:col-span-2"
          label="An early clock-in ends their day early"
          name="dayFromArrival"
          defaultChecked={employee.dayFromArrival}
          description="Clocking in before the studio opens, their day ends a full day's length after their clock-in — in at 9:00, done at 17:00. Late arrivals are counted as usual."
        />
        <div className="flex items-end">
          <SaveButton label="Save clock-in rules" />
        </div>
      </form>

      {/* Sits under what was just written about them: the box above is what
          this reads from, so the effect of filling it in is one card away. */}
      <DayPlanPanel
        employeeId={employee.id}
        name={employee.name}
        today={today}
        tomorrow={tomorrow}
        tomorrowLabel={tomorrowLabel}
        configured={isAiConfigured()}
        plans={{ [today]: planToday, [tomorrow]: planTomorrow }}
      />

      <EmployeeSales
        name={employee.name}
        projects={sales.projects}
        target={sales.target}
        period={period}
        timezone={timezone}
      />

      <PerformanceCard performance={performance} name={employee.name} days={WINDOW_DAYS} />

      <EmployeeWarnings
        employeeId={employee.id}
        name={employee.name}
        active={employee.active}
        warnings={employee.warnings}
        timezone={timezone}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <form action={resetEmployeePassword.bind(null, employee.id)} className="glass rounded-2xl p-6">
          <h2 className="inline-flex items-center gap-2 text-sm font-medium text-ink">
            <KeyRound size={15} strokeWidth={2} />
            Set a new password
          </h2>
          <p className="mt-1 text-xs text-ink/45">
            The employee is notified in-app that their password changed. Existing sessions stay valid until they
            expire.
          </p>
          <div className="mt-3">
            <TextInput
              label="New password"
              name="password"
              type="password"
              placeholder="At least 8 characters"
              defaultValue=""
            />
          </div>
          <div className="mt-3">
            <SaveButton label="Update password" />
          </div>
        </form>

        <div className="glass flex flex-col rounded-2xl p-6">
          <h2 className="inline-flex items-center gap-2 text-sm font-medium text-ink">
            <Power size={15} strokeWidth={2} />
            Account access
          </h2>
          <p className="mt-1 text-xs text-ink/45">
            Disabling takes effect on the employee&apos;s next request and stops all push to their devices. Their
            place on the task board is untouched.
          </p>

          <div className="mt-4 flex flex-wrap gap-2">
            <form action={setEmployeeActive.bind(null, employee.id, !employee.active)}>
              <button type="submit" className={buttonClasses(employee.active ? "outline" : "primary", "sm")}>
                {employee.active ? "Disable account" : "Enable account"}
              </button>
            </form>

            {employee.email && (
              <form>
                <DeleteButton
                  formAction={revokeEmployeeAccount.bind(null, employee.id)}
                  label="Revoke login"
                  confirmMessage={`Remove ${employee.name}'s email and password? They stay on the task board but can no longer sign in.`}
                />
              </form>
            )}
          </div>

          <div className="mt-auto pt-4 text-xs text-ink/45">
            <p className="inline-flex items-center gap-1.5">
              <Smartphone size={12} strokeWidth={2} />
              {employee.subscriptions.length} device
              {employee.subscriptions.length === 1 ? "" : "s"} receiving push ·{" "}
              {employee._count.notifications} notification
              {employee._count.notifications === 1 ? "" : "s"} sent
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
