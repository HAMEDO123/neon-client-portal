"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/admin-guard";
import { EMPLOYEE_COLORS } from "@/lib/task-board";
import { DEFAULT_SALES_TARGET } from "@/lib/sales";
import { dispatchNotification } from "@/lib/notifications/engine";
import { saveEmployeePhoto } from "@/lib/employee-photo";
import { getSetting, setSetting } from "@/lib/settings";
import { APP_CLOCK_HOURS, APP_CLOCK_PLACES, DEFAULT_PLACE_RADIUS_METRES, readClockHours, readClockPlaces, readHourMinute, readPlaceText } from "@/lib/app-clock";

// Admin-only management of employee accounts. Each action re-checks the admin
// session: these are public POST endpoints, and the layout's redirect is a
// convenience for the browser, not a security boundary.

function refresh() {
  revalidatePath("/admin/employees");
  revalidatePath("/admin/tasks");
}

// A face shows on far more than the two pages above — every chat row, task
// card, call tile and the person's own portal — so changing one refreshes both
// portals whole.
function refreshFace() {
  revalidatePath("/admin", "layout");
  revalidatePath("/employee", "layout");
}

const MIN_PASSWORD_LENGTH = 8;

function readAccountFields(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim();
  const emailRaw = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
  const role = String(formData.get("role") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();
  const employeeCode = String(formData.get("employeeCode") ?? "").trim();
  const targetRaw = String(formData.get("monthlySalesTarget") ?? "").trim();
  // How this person is usually worked, for whoever plans their day.
  const playbook =
    String(formData.get("playbook") ?? "")
      .trim()
      .slice(0, 4000) || null;
  const skills =
    String(formData.get("skills") ?? "")
      .trim()
      .slice(0, 2000) || null;
  const examples =
    String(formData.get("examples") ?? "")
      .trim()
      .slice(0, 2000) || null;
  const reviewerId = String(formData.get("reviewerId") ?? "") || null;
  const capacityRaw = String(formData.get("dailyCapacityMinutes") ?? "").trim();
  // A checkbox: present means ticked, absent means cleared. Read from the same
  // form as everything else, so taking the permission away is a save like any
  // other rather than a separate button somebody has to find.
  const canReadWhatsApp = formData.get("canReadWhatsApp") !== null;
  const canAssignTasks = formData.get("canAssignTasks") !== null;
  const canLogSiteVisits = formData.get("canLogSiteVisits") !== null;
  // Only read where the form carries the box: the phone app's employee form
  // predates it, and an absent box must not take the permission away.
  const canUseLeadFinder = formData.has("leadFinderField") ? formData.get("canUseLeadFinder") !== null : undefined;

  if (!name) throw new Error("Full name is required.");
  if (emailRaw && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailRaw)) {
    throw new Error("That email address does not look valid.");
  }

  // An empty box means the default target rather than none at all.
  const target = targetRaw === "" ? DEFAULT_SALES_TARGET : Math.round(Number(targetRaw));
  if (!Number.isFinite(target) || target < 0) {
    throw new Error("The monthly sales target must be a whole number, zero or more.");
  }

  // An empty box means "no answer", which leaves the studio's day as it is. A
  // typed zero means the same thing: nobody has a working day of no minutes,
  // and reading it literally would propose an empty day for ever.
  const capacity = capacityRaw === "" ? null : Math.round(Number(capacityRaw));
  if (capacity !== null && (!Number.isFinite(capacity) || capacity < 0)) {
    throw new Error("The daily capacity must be a whole number of minutes, zero or more.");
  }

  return {
    name,
    email: emailRaw || null,
    role: role || null,
    phone: phone || null,
    employeeCode: employeeCode || null,
    monthlySalesTarget: target,
    canReadWhatsApp,
    canAssignTasks,
    canLogSiteVisits,
    ...(canUseLeadFinder === undefined ? {} : { canUseLeadFinder }),
    playbook,
    skills,
    examples,
    dailyCapacityMinutes: capacity === 0 ? null : capacity,
    reviewerId,
  };
}

async function hashPassword(password: string) {
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
  }
  return bcrypt.hash(password, 10);
}

export async function createEmployeeAccount(formData: FormData) {
  await requireAdmin();
  const fields = readAccountFields(formData);
  const password = String(formData.get("password") ?? "");

  if (fields.email && !password) throw new Error("Set a password for the account.");

  const existing = fields.email ? await prisma.employee.findUnique({ where: { email: fields.email } }) : null;
  if (existing) throw new Error("An employee with that email already exists.");

  const count = await prisma.employee.count();

  await prisma.employee.create({
    data: {
      ...fields,
      // The company WhatsApp is the whole team's, by the studio's decision —
      // and the form that creates somebody has no tick for it, which read here
      // as "cleared" and would have left every new person without it. It is
      // taken away, where it should be, on their own page afterwards.
      canReadWhatsApp: true,
      passwordHash: password ? await hashPassword(password) : null,
      color: EMPLOYEE_COLORS[count % EMPLOYEE_COLORS.length],
      order: count,
      // Defaults are created up front so the engine never has to guess what
      // someone wants before they have visited their settings.
      preference: { create: {} },
    },
  });

  refresh();
}

export async function updateEmployeeAccount(id: string, formData: FormData) {
  await requireAdmin();
  const fields = readAccountFields(formData);

  if (fields.email) {
    const clash = await prisma.employee.findFirst({
      where: { email: fields.email, NOT: { id } },
      select: { id: true },
    });
    if (clash) throw new Error("Another employee already uses that email.");
  }

  // Nobody reviews their own work. A select that offered it would be a mistake
  // waiting to be made, so the rule is enforced here rather than only hidden.
  await prisma.employee.update({
    where: { id },
    data: { ...fields, reviewerId: fields.reviewerId === id ? null : fields.reviewerId },
  });
  refresh();
}

/**
 * Retires every way a phone can be reached for somebody being disabled.
 *
 * Both channels, because there are two: PushSubscription is the browser's, and
 * DeviceToken is the iOS app's. Only the first was retired here until
 * 2026-11-05, so a disabled account kept its APNS tokens — and the APNS sender
 * (notifications/engine.ts) selects on `deviceToken.active` and never looks at
 * whose account it is, so Amro's iPhone had a live token on the morning he was
 * switched off. The app is now the main channel, which made the half that was
 * missing the half that matters.
 */
async function retireDevices(id: string) {
  await prisma.pushSubscription.updateMany({ where: { employeeId: id }, data: { active: false } });
  await prisma.deviceToken.updateMany({ where: { employeeId: id }, data: { active: false } });
}

export async function setEmployeeActive(id: string, active: boolean) {
  await requireAdmin();
  await prisma.employee.update({ where: { id }, data: { active } });

  // Sessions are checked against `active` on every request, so disabling is
  // immediate. Retiring the devices as well stops a disabled account's phone
  // from buzzing with anything already queued. Re-enabling leaves them retired
  // on purpose: a token comes back the moment the person opens the app, and
  // reviving one that has sat dead for weeks only spends a push on a device
  // that may be long gone.
  if (!active) await retireDevices(id);

  refresh();
}

export async function resetEmployeePassword(id: string, formData: FormData) {
  await requireAdmin();
  const password = String(formData.get("password") ?? "");
  const passwordHash = await hashPassword(password);

  await prisma.employee.update({ where: { id }, data: { passwordHash } });

  await dispatchNotification({
    employeeId: id,
    type: "SYSTEM_NOTIFICATION",
    title: "Password changed",
    message: "An administrator set a new password for your account.",
    url: "/employee/profile",
    dedupeKey: `SYSTEM_NOTIFICATION:password:${id}:${Date.now()}`,
  }).catch(() => {});

  refresh();
}

/** Frees the email/password without deleting the person from the board. */
export async function revokeEmployeeAccount(id: string) {
  await requireAdmin();
  await prisma.employee.update({
    where: { id },
    data: { email: null, passwordHash: null, active: false },
  });
  await retireDevices(id);
  refresh();
}

/**
 * Sets somebody's face, or takes it away again.
 *
 * An empty file means "remove": the column goes back to null and every screen
 * draws their initials again, which is the state every employee starts in.
 */
export async function setEmployeePhoto(id: string, formData: FormData) {
  await requireAdmin();

  const photoUrl = await saveEmployeePhoto(id, formData.get("photo"));
  await prisma.employee.update({ where: { id }, data: { photoUrl } });
  refresh();
  refreshFace();
}

/**
 * What somebody may do with the app's clock-in button, set by the manager on
 * their page (2026-12-07: "المسموحات انا بحددهم ك ادمن على البرنامج"): whether
 * they have the button at all, from where (an empty place = anywhere), between
 * which hours they may clock in (empty = any hour), and whether an early
 * clock-in moves the end of their day earlier.
 */
export async function setAppClockRules(employeeId: string, formData: FormData) {
  await requireAdmin();
  const appClockIn = formData.get("appClockIn") !== null;
  const dayFromArrival = formData.get("dayFromArrival") !== null;

  const placeText = String(formData.get("place") ?? "").trim();
  const place = placeText ? readPlaceText(placeText) : null;
  if (placeText && !place) {
    throw new Error("Couldn't read that place. Paste coordinates like 31.977, 35.866 or a full Google Maps link.");
  }
  const radiusText = String(formData.get("radiusMetres") ?? "").trim();
  const radius = radiusText === "" ? DEFAULT_PLACE_RADIUS_METRES : Math.round(Number(radiusText));
  if (!Number.isFinite(radius) || radius < 20) throw new Error("The distance must be 20 metres or more.");

  const fromText = String(formData.get("from") ?? "").trim();
  const untilText = String(formData.get("until") ?? "").trim();
  const from = fromText ? readHourMinute(fromText) : null;
  const until = untilText ? readHourMinute(untilText) : null;
  if ((fromText && !from) || (untilText && !until)) throw new Error("Write the hours like 08:00.");
  if (from && until && from >= until) throw new Error("The first hour must come before the last.");

  await prisma.employee.update({ where: { id: employeeId }, data: { appClockIn, dayFromArrival } });

  const places: Record<string, unknown> = readClockPlaces(await getSetting(APP_CLOCK_PLACES));
  if (place) places[employeeId] = { ...place, radiusMetres: radius };
  else delete places[employeeId];
  await setSetting(APP_CLOCK_PLACES, JSON.stringify(places));

  const hours: Record<string, unknown> = readClockHours(await getSetting(APP_CLOCK_HOURS));
  if (from || until) hours[employeeId] = { from, until };
  else delete hours[employeeId];
  await setSetting(APP_CLOCK_HOURS, JSON.stringify(hours));

  revalidatePath(`/admin/employees/${employeeId}`);
  revalidatePath("/employee", "layout");
}
