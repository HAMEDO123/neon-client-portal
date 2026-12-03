import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { getSetting, getTimezone, getWorkHours } from "@/lib/settings";
import { dayKeyToDate, todayKey } from "@/lib/time";
import { dispatchNotification } from "@/lib/notifications/engine";
import { notifyAdmin } from "@/lib/admin-notifications";
import { syncVisitTaskQuietly } from "@/lib/site-visit-task-store";
import { WHATSAPP_DESK_URL } from "@/lib/whatsapp-desk-proxy";
import {
  CALL_ACCEPTANCE,
  CALL_DELIVERABLE,
  callDay,
  callTaskNote,
  callTaskTitle,
  callTitleStart,
  deskSlotOf,
  readCallAnswer,
  visitTitleFor,
  visitWhenLabel,
  type CallAnswer,
  type DeskCallCard,
  type RawCallAnswer,
} from "@/lib/client-calls";

// The client calls the WhatsApp desk hands out, kept (lib/client-calls.ts has
// the rules and the words).
//
// One client is never handed out twice while a call to them is open: the desk
// posts the same card again in the morning, and it is the same job.
//
// And once a call is handed in, or the manager took it off the list, the same
// client is not handed out for it again (2026-12-03: "تأكد انه اذا سلمهم ما
// يرجعوا يطلعوله"). The two calls are told apart: a first call, and a call to
// confirm an appointment the desk arranged.

/** AppSetting: the employee id the desk's calls go to. Wael's on 2026-11-29. */
export const CLIENT_CALL_EMPLOYEE_KEY = "client_call_employee";

const jobUrl = (id: string) => `/employee/assigned/${id}`;

export class CallRefusal extends Error {}

/** Hands a client to call to whoever takes the desk's calls. */
export async function createClientCallTask(card: DeskCallCard): Promise<{ taskId: string; created: boolean; employee: string }> {
  const employeeId = await getSetting(CLIENT_CALL_EMPLOYEE_KEY);
  const employee = employeeId
    ? await prisma.employee.findFirst({
        where: { id: employeeId, active: true, accessRole: "EMPLOYEE" },
        select: { id: true, name: true },
      })
    : null;
  if (!employee) throw new CallRefusal("Nobody is set to take the desk's client calls.");

  const open = await prisma.clientCall.findFirst({
    where: { deskChatId: card.chatId, outcome: null, task: { state: { not: "DONE" } } },
    orderBy: { createdAt: "desc" },
    select: { taskId: true },
  });
  if (open) return { taskId: open.taskId, created: false, employee: employee.name };

  const handedIn = await prisma.clientCall.findFirst({
    where: {
      deskChatId: card.chatId,
      task: { title: { startsWith: callTitleStart(card) } },
      OR: [{ outcome: { not: null } }, { task: { state: { in: ["SUBMITTED", "DONE"] } } }],
    },
    select: { id: true },
  });
  if (handedIn) throw new CallRefusal("This client's call was already handed in.");
  const dropped = await prisma.clientCallDropped.findUnique({
    where: { deskChatId_confirm: { deskChatId: card.chatId, confirm: Boolean(card.appointment) } },
    select: { id: true },
  });
  if (dropped) throw new CallRefusal("The manager took this client's call off the list.");

  const [timeZone, hours] = await Promise.all([getTimezone(), getWorkHours()]);
  const day = dayKeyToDate(callDay(card.when, todayKey(timeZone), hours));
  const title = callTaskTitle(card);

  const task = await prisma.assignedTask.create({
    data: {
      employeeId: employee.id,
      title,
      note: callTaskNote(card),
      deliverable: CALL_DELIVERABLE,
      acceptance: CALL_ACCEPTANCE,
      startDay: day,
      endDay: day,
      priority: "HIGH",
      clientCall: { create: { deskChatId: card.chatId, clientName: card.name, clientPhone: card.phone } },
    },
    select: { id: true },
  });

  await dispatchNotification({
    employeeId: employee.id,
    type: "TASK_ASSIGNED",
    title: "New Task Assigned",
    message: `${title} — today's job.`,
    url: jobUrl(task.id),
    dedupeKey: `ASSIGNED_TASK:${task.id}`,
    metadata: { days: 1 },
  }).catch(() => null);

  refresh(task.id);
  return { taskId: task.id, created: true, employee: employee.name };
}

/** The call a job stands for, or null for any other job. */
export function callOfTask(taskId: string) {
  return prisma.clientCall.findUnique({
    where: { taskId },
    select: {
      id: true,
      taskId: true,
      deskChatId: true,
      clientName: true,
      clientPhone: true,
      outcome: true,
      reason: true,
      visitAt: true,
      visitPlace: true,
      answeredAt: true,
      siteVisitId: true,
    },
  });
}

type Call = NonNullable<Awaited<ReturnType<typeof callOfTask>>>;

/**
 * What a proof for this job has to answer. Null when the job is not a call.
 *
 * More photos sent while the first answer is with the manager need no second
 * answer; a call sent back is answered again.
 */
export async function readAnswerFor(
  taskId: string,
  state: string,
  raw: RawCallAnswer | undefined
): Promise<{ call: Call; answer: CallAnswer | null; timeZone: string } | { error: string } | null> {
  const call = await callOfTask(taskId);
  if (!call) return null;
  const timeZone = await getTimezone();
  const given = raw ?? { outcome: "", reason: "", visitAt: "", place: "" };
  if (state === "SUBMITTED" && call.outcome && !given.outcome) return { call, answer: null, timeZone };
  const read = readCallAnswer(given, timeZone);
  if (!read.ok) {
    // A phone build from before the question has no way to give it.
    return { error: raw?.outcome ? read.error : `${read.error} If the app does not ask, update it or send this from the website.` };
  }
  return { call, answer: read.answer, timeZone };
}

/**
 * Tells the desk, before anything is written: a booking that clashes with
 * another appointment in its book is refused with the desk's own sentence, so
 * the person can ring back with another time. A desk that cannot be reached
 * does not stop the visit — it is said in the note instead.
 */
export async function tellDesk(
  call: Call,
  answer: CallAnswer,
  by: string,
  timeZone: string
): Promise<{ ok: true; note: string } | { ok: false; error: string }> {
  const secret = process.env.DESK_SECRET;
  if (!secret) return { ok: true, note: "Not put in the desk's appointment book: the desk is not linked here." };
  const body =
    answer.outcome === "BOOKED"
      ? { outcome: "BOOKED", start: deskSlotOf(answer.visitAt, timeZone), place: answer.place }
      : { outcome: "NOT_BOOKED", reason: answer.reason };
  try {
    const response = await fetch(`${WHATSAPP_DESK_URL}/api/calls/result`, {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, chatId: call.deskChatId, name: call.clientName, phone: call.clientPhone, by }),
      signal: AbortSignal.timeout(15_000),
    });
    const reply = (await response.json().catch(() => ({}))) as { error?: string; id?: string };
    if (response.status === 409) {
      return { ok: false, error: `The desk refused this time: ${reply.error ?? "it clashes with another appointment"}. Agree another time with the client.` };
    }
    if (!response.ok) return { ok: true, note: `The desk answered ${response.status}: ${reply.error ?? "not booked there"}.` };
    return { ok: true, note: answer.outcome === "BOOKED" ? "In the desk's appointment book." : "The desk was told." };
  } catch (error) {
    console.error("[client-call] the desk could not be reached", error);
    return { ok: true, note: "The desk could not be reached, so it is not in its appointment book." };
  }
}

/**
 * Writes the answer down. Booked makes the site visit at once — or moves the
 * one an earlier answer made — and it becomes a job on its day like any visit
 * (lib/site-visit-task-store.ts). Not booked calls off a visit an earlier
 * answer made, if it has not happened.
 */
export async function recordCallAnswer(
  employee: { id: string; name: string },
  call: Call,
  answer: CallAnswer,
  deskNote: string,
  timeZone: string
): Promise<void> {
  const earlier = call.siteVisitId
    ? await prisma.siteVisit.findUnique({ where: { id: call.siteVisitId }, select: { id: true, state: true } })
    : null;
  const stillPlanned = earlier?.state === "PLANNED" ? earlier : null;

  if (answer.outcome === "BOOKED") {
    const visit = stillPlanned
      ? await prisma.siteVisit.update({
          where: { id: stillPlanned.id },
          data: { scheduledAt: answer.visitAt, location: answer.place },
          select: { id: true },
        })
      : await prisma.siteVisit.create({
          data: {
            employeeId: employee.id,
            title: visitTitleFor(call.clientName, call.clientPhone),
            location: answer.place,
            clientName: call.clientName,
            clientPhone: call.clientPhone,
            purpose: "زيارة انحجزت بمكالمة من الديسك.",
            scheduledAt: answer.visitAt,
          },
          select: { id: true },
        });
    await prisma.clientCall.update({
      where: { id: call.id },
      data: {
        outcome: "BOOKED",
        reason: null,
        visitAt: answer.visitAt,
        visitPlace: answer.place,
        answeredAt: new Date(),
        siteVisitId: visit.id,
        deskNote,
      },
    });
    await syncVisitTaskQuietly(visit.id, timeZone);
    await notifyAdmin({
      type: "TASK_STATUS_CHANGED",
      title: `${employee.name} booked a site visit by phone`,
      message: `${call.clientName ?? call.clientPhone} — ${visitWhenLabel(answer.visitAt, timeZone)} — ${answer.place}`,
      url: "/admin/site-visits",
      dedupeKey: `CLIENT_CALL_BOOKED:${call.id}:${answer.visitAt.toISOString()}`,
      employeeId: employee.id,
    }).catch(() => null);
  } else {
    if (stillPlanned) {
      await prisma.siteVisit.update({
        where: { id: stillPlanned.id },
        data: { state: "CANCELLED", report: `ما انحجز بعد المكالمة: ${answer.reason}`, reportedAt: new Date() },
      });
      await syncVisitTaskQuietly(stillPlanned.id, timeZone);
    }
    await prisma.clientCall.update({
      where: { id: call.id },
      data: { outcome: "NOT_BOOKED", reason: answer.reason, visitAt: null, visitPlace: null, answeredAt: new Date(), deskNote },
    });
  }
  revalidatePath("/admin/site-visits");
  revalidatePath("/employee/tasks");
}

function refresh(taskId: string) {
  revalidatePath("/employee");
  revalidatePath("/employee/tasks");
  revalidatePath(jobUrl(taskId));
  revalidatePath("/admin/tasks");
}
