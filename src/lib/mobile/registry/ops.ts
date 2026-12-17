import { requireAdmin, requireAdminRead, requireSiteVisitor } from "@/lib/admin-guard";
import { createLeadCheck, readLeadCheck } from "@/lib/lead-check-store";
import { prisma } from "@/lib/db";
import { getTimezone } from "@/lib/settings";
import { dayKeyToDate, todayKey } from "@/lib/time";
import { allSiteVisits, projectsForVisits, siteVisitsFor } from "@/lib/site-visit-queries";
import { VISIT_STATES } from "@/lib/site-visits";
import { attendanceMonthFor, attendanceOverview } from "@/lib/mobile/ops-attendance";
import { opsAutomationPreview, opsSettings } from "@/lib/mobile/ops-settings";
import { gatherStatus } from "@/lib/status-checks";
import {
  addDeviceUser,
  clearDeviceAttendanceLog,
  decideSupplyRequest,
  deleteAttendance,
  deleteDeviceUser,
  setAttendance,
  setDeviceClockNow,
  setDeviceUserId,
  syncAttendanceNow,
  editAttendanceDay,
  removeAttendanceDay,
} from "@/lib/actions/operations-actions";
import {
  assignSiteVisit,
  deleteSiteVisit,
  reportSiteVisit,
  scheduleSiteVisit,
  updateSiteVisit,
} from "@/lib/actions/site-visit-actions";
import { savePlanningNotes, saveWorkHours } from "@/lib/actions/settings-actions";
import { saveTimezone } from "@/lib/actions/whatsapp-actions";
import {
  createAutomationRule,
  deleteAutomationRule,
  setAutomationSwitch,
  updateAutomationRule,
} from "@/lib/actions/automation-actions";
import { bool, guarded, guardedAction, heard, oneOf, optParam, param, RpcError, str, type ActionRegistry, type ReadRegistry } from "@/lib/mobile/rpc";
import type { SupplyRequestStatus } from "@/generated/prisma/enums";

// The "ops" area of the phone API: attendance, requests (manager side), site
// visits (both sides) and settings. See lib/mobile/rpc.ts: keys are
// "ops/<name>"; every read is guarded(<the website page's guard>, …); an
// action calls the website's own server action.

export const reads: ReadRegistry = {
  // Mirrors admin/(dashboard)/attendance's device panel and pairing list.
  "ops/attendanceOverview": guarded(requireAdminRead, async () => attendanceOverview()),

  // Mirrors the same page's month grid, ?month=YYYY-MM.
  "ops/attendanceMonth": guarded(requireAdminRead, async (params) => attendanceMonthFor(optParam(params, "month"))),

  // Mirrors admin/(dashboard)/requests: today's reports and supply requests.
  "ops/requests": guarded(requireAdminRead, async () => {
    const requests = await prisma.supplyRequest.findMany({
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      take: 200,
      include: {
        employee: { select: { id: true, name: true, role: true, photoUrl: true } },
        // Same reason as the web card: `item` is a headline over these.
        lines: { orderBy: { position: "asc" } },
      },
    });

    const timezone = await getTimezone();
    const today = todayKey(timezone);
    const team = await prisma.employee.findMany({
      where: { active: true, accessRole: "EMPLOYEE" },
      orderBy: [{ order: "asc" }, { name: "asc" }],
      select: { id: true, name: true, role: true, photoUrl: true },
    });
    const reports = await prisma.dailyReport.findMany({
      where: { day: dayKeyToDate(today) },
      select: { employeeId: true, text: true, updatedAt: true },
    });

    return {
      pending: requests.filter((request) => request.status === "PENDING"),
      decided: requests.filter((request) => request.status !== "PENDING"),
      team,
      reports,
    };
  }),

  // Mirrors admin/(dashboard)/site-visits: every visit, for the manager.
  "ops/siteVisits": guarded(requireAdminRead, async () => allSiteVisits()),

  // The signed-in team member's own diary — the same rule the Tasks tab's
  // site-visits view follows: canLogSiteVisits, and never the manager (who
  // reads "ops/siteVisits" instead, and answers for nobody's visit).
  "ops/mySiteVisits": guarded(requireSiteVisitor, async (_params, actor) => {
    if (actor.type !== "EMPLOYEE") throw new Error("Unauthorized");
    const [visits, projects] = await Promise.all([siteVisitsFor(actor.id), projectsForVisits()]);
    return { visits, projects };
  }),

  // Mirrors admin/(dashboard)/settings, minus the delivery process (the tasks
  // area's ProcessSettingsView owns process sections, stage periods and what
  // each kind of work needs).
  "ops/settings": guarded(requireAdminRead, async () => opsSettings()),

  // The rules preview: runs today's rules and writes nothing (?preview=rules
  // on the website). A read, not an action, for exactly that reason.
  "ops/automationPreview": guarded(requireAdminRead, async () => opsAutomationPreview()),

  // The manager's network and server status: the site, its database, the PC,
  // the scheduled jobs, the backups, WhatsApp, push, and the way in and out
  // of the office — each a row with a state and the fact behind it
  // (lib/status-checks.ts; README, "Status screen"). The manager's alone: it
  // names the office's public IP and the shape of the machine. No website
  // page mirrors it, so the guard is the one the settings page is behind.
  // `{ checkedAt, server: [row], network: [row] }`, a row being
  // `{ id, title, state: "up" | "degraded" | "down" | "unknown", detail, value? }`.
  "ops/status": guarded(requireAdminRead, async () => gatherStatus()),
  // A lead-check list and its answers (lib/lead-check.ts): ?token=. The NEON Ads
  // engine reads what the person it was sent to ticked.
  "ops/leadcheck": guarded(requireAdminRead, async (params) => {
    const list = await readLeadCheck(param(params, "token"));
    if (!list) throw new RpcError("No such list.", 404);
    return list;
  }),
};

export const actions: ActionRegistry = {
  // --- Attendance ------------------------------------------------------------
  // setAttendance/deleteAttendance are the payroll screen's own actions
  // (src/app/admin/(dashboard)/payroll/page.tsx) — exposed from this area
  // because this is where the app's attendance screens live. Both carry the
  // website's own rules unchanged: written as MANUAL on every save (a
  // manager's figure wins, and correcting a device day re-marks it MANUAL so
  // the next sync leaves it alone), delayHours/earlyHours clamped to 0–24.
  "ops/setAttendance": async (input) => setAttendance(input.form),
  "ops/deleteAttendance": async (input) => deleteAttendance(str(input.args[0], "id")),
  // One day from the month's grid (components/admin/attendance-cell.tsx).
  //   edit:   form `employeeId`, `day`, `delayHours`, `earlyHours`, `note?`, and
  //           `breakOut` / `breakBack` as lists, one "HH:MM" pair per time out.
  //           Saving makes the day MANUAL: the device never writes over it.
  //   remove: args [employeeId, "YYYY-MM-DD"]
  "ops/editAttendanceDay": async (input) => heard(await editAttendanceDay(input.form)),
  "ops/removeAttendanceDay": async (input) =>
    heard(await removeAttendanceDay(str(input.args[0], "employeeId"), str(input.args[1], "day"))),
  "ops/setDeviceUserId": async (input) => setDeviceUserId(str(input.args[0], "employeeId"), input.form),
  "ops/syncAttendanceNow": async () => syncAttendanceNow(),
  "ops/setDeviceClockNow": async () => setDeviceClockNow(),
  "ops/addDeviceUser": async (input) => addDeviceUser(input.form),
  "ops/deleteDeviceUser": async (input) => deleteDeviceUser(input.form),
  "ops/clearDeviceAttendanceLog": async (input) => clearDeviceAttendanceLog(input.form),

  // --- Requests ----------------------------------------------------------------
  "ops/decideSupplyRequest": async (input) => {
    const id = str(input.args[0], "id");
    const status = oneOf(input.args[1], ["PENDING", "APPROVED", "REJECTED", "PURCHASED"] as const, "status");
    return decideSupplyRequest(id, status as SupplyRequestStatus, input.form);
  },

  // --- Site visits ---------------------------------------------------------
  // These answer with a refusal rather than throwing it; `heard` hands
  // the app the same `{ error }` it always got.
  "ops/scheduleSiteVisit": async (input) => heard(await scheduleSiteVisit(input.form)),
  "ops/updateSiteVisit": async (input) => heard(await updateSiteVisit(str(input.args[0], "id"), input.form)),
  "ops/reportSiteVisit": async (input) => {
    const id = str(input.args[0], "id");
    const state = oneOf(input.args[1], VISIT_STATES, "state");
    return heard(await reportSiteVisit(id, state, input.form));
  },
  "ops/deleteSiteVisit": async (input) => heard(await deleteSiteVisit(str(input.args[0], "id"))),
  // The manager handing a visit to somebody who keeps the diary — the website's
  // /admin/site-visits form, for the phone and for NEON Ads, which puts the
  // appointments the WhatsApp desk books on the visitor's list. Same form
  // (employeeId, title, scheduledAt?, location?, purpose?, clientName?,
  // clientPhone?, projectId?); `assignSiteVisit` is `requireAdmin` itself.
  "ops/assignSiteVisit": async (input) => heard(await assignSiteVisit(input.form)),

  // --- Settings --------------------------------------------------------------
  "ops/saveWorkHours": async (input) => saveWorkHours(input.form),
  "ops/savePlanningNotes": async (input) => savePlanningNotes(input.form),
  "ops/saveTimezone": async (input) => saveTimezone(input.form),
  "ops/createAutomationRule": async (input) => createAutomationRule(input.form),
  "ops/updateAutomationRule": async (input) => updateAutomationRule(str(input.args[0], "id"), input.form),
  "ops/deleteAutomationRule": async (input) => deleteAutomationRule(str(input.args[0], "id")),
  "ops/setAutomationSwitch": async (input) => setAutomationSwitch(bool(input.args[0])),
  // Make a lead-check list: form { title, intro?, leads (JSON array of { id?, name, phone?, project? }) }.
  // Answers { token }; the page is /check/<token>.
  "ops/leadcheck/create": guardedAction(requireAdmin, async ({ form }) => {
    let leads: unknown;
    try {
      leads = JSON.parse(String(form.get("leads") ?? ""));
    } catch {
      throw new RpcError("leads must be a JSON array.");
    }
    try {
      return await createLeadCheck(String(form.get("title") ?? ""), String(form.get("intro") ?? ""), leads);
    } catch (e) {
      throw new RpcError(e instanceof Error ? e.message : "Could not make the list.");
    }
  }),
};
