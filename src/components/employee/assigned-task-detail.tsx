import Link from "next/link";
import {
  ArrowLeft,
  CalendarClock,
  CalendarRange,
  Camera,
  ClipboardList,
  FileText,
  Flag,
  MapPinned,
  MessageSquare,
  PackageCheck,
  PhoneCall,
} from "lucide-react";
import { prisma } from "@/lib/db";
import { linesOf } from "@/lib/task-types";
import { myAssignedTask } from "@/lib/assigned-tasks";
import { submissionsForAssignedTask } from "@/lib/submissions";
import { getTimezone } from "@/lib/settings";
import { formatDayIn, formatTimeIn } from "@/lib/time";
import { dayLabel, daysBetween } from "@/lib/week";
import { conversationFromKey, employeeChatUrl } from "@/lib/chat-conversations";
import { dueLabel } from "@/lib/chat-tasks";
import { PRIORITY_LABEL, employeeStateLabel } from "@/lib/task-board";
import { StatusControl } from "@/components/employee/status-control";
import { CompletionForm } from "@/components/employee/completion-form";
import { Countdown } from "@/components/employee/countdown";
import { AttachmentPreview } from "@/components/ui/attachment-preview";
import { ProofThumbs } from "@/components/ui/proof-thumbs";
import { AskAboutTask } from "@/components/employee/ask-about-task";
import { questionsAbout } from "@/lib/task-question-store";
import { callOfTask } from "@/lib/client-call-store";
import { PHONE_ONLY, telHref, visitWhenLabel } from "@/lib/client-calls";
import { ClientCallForm } from "@/components/employee/client-call-form";

// One job the manager handed out directly.
//
// Laid out like a task from the board, and working the same way — status,
// proof, the manager's verdict — because the employee should not have to learn
// two sets of rules for two kinds of work.
//
// A job handed out from a chat is the same job, with two things more: the
// exact moment it is due, and a way back to its card, where the manager and
// the others on it talk about it.
/**
 * One job, whole: what was asked, the time left, what counts as finished, the
 * status control and the camera, the questions and what was sent.
 *
 * Its own page on a phone, and the right-hand panel of the Tasks list on a
 * desk (the new UI, "list and detail side by side", 2026-11-18) — one
 * component, so the two can never disagree about what a job shows. Null when
 * the job is not this person's, which the page turns into a 404.
 */
export async function AssignedTaskDetail({
  employeeId,
  id,
  panel = false,
}: {
  employeeId: string;
  id: string;
  /** Inside the Tasks list's panel: no way back to the list, and its title is not the page's. */
  panel?: boolean;
}) {
  const employee = { id: employeeId };
  // Scoped to this employee: somebody else's job id is simply not found.
  const task = await myAssignedTask(employee.id, id);
  if (!task) return null;

  const timezone = await getTimezone();
  const submissions = await submissionsForAssignedTask(task.id);
  // A client the WhatsApp desk said to phone (lib/client-calls.ts).
  const call = await callOfTask(task.id);
  const fromChat = await prisma.chatTask.findFirst({
    where: { assignments: { some: { id: task.id } } },
    select: { id: true, dueAt: true, channel: { select: { key: true } } },
  });

  // What they have already asked about it, for the box at the foot of the page.
  const asked = (await questionsAbout(employee.id, "assigned", task.id)).map((question) => ({
    id: question.id,
    where: question.where,
    text: question.text,
    when: `${formatDayIn(timezone, question.at) ?? ""} · ${formatTimeIn(timezone, question.at) ?? ""}`,
  }));

  const chatConversation = fromChat ? conversationFromKey(fromChat.channel.key) : null;
  const chatHref =
    fromChat && chatConversation ? `${employeeChatUrl(chatConversation, employee.id)}?task=${fromChat.id}` : null;

  const days = daysBetween(task.startKey, task.endKey) + 1;
  const from = dayLabel(task.startKey);
  const to = dayLabel(task.endKey);
  const when =
    days === 1
      ? `${from.weekday} ${from.day} ${from.month}`
      : `${from.weekday} ${from.day} – ${to.weekday} ${to.day} ${to.month}`;

  return (
    <div className="flex flex-col gap-5">
      {!panel && (
        <Link
          href="/employee/tasks"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-ink/45 hover:text-ink"
        >
          <ArrowLeft size={15} strokeWidth={2} />
          My tasks
        </Link>
      )}

      <div>
        <div className="flex flex-wrap items-center gap-2">
          {task.siteVisitId ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-cyan/20 bg-cyan/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-cyan-strong">
              <MapPinned size={10} strokeWidth={2.5} />
              Site visit
            </span>
          ) : call ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-700">
              <PhoneCall size={10} strokeWidth={2.5} />
              Client call
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full border border-ink/10 bg-ink/[0.04] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-ink/50">
              <ClipboardList size={10} strokeWidth={2.5} />
              From the manager
            </span>
          )}
          {chatHref && (
            <Link
              href={chatHref}
              className="inline-flex items-center gap-1 rounded-full bg-cyan/15 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-strong transition-colors hover:bg-cyan/25"
            >
              <MessageSquare size={11} strokeWidth={2.5} />
              Open in chat
            </Link>
          )}
        </div>
        {panel ? (
          <h2 dir="auto" className="mt-2 text-2xl text-ink">
            {task.title}
          </h2>
        ) : (
          <h1 dir="auto" className="mt-2 text-xl font-semibold text-ink">
            {task.title}
          </h1>
        )}
      </div>

      {/* The time left is the thing to act on, so it sits above the detail. */}
      {task.state !== "DONE" && (
        <Countdown dueDay={task.endKey} timeZone={timezone} size="large" className="self-start" />
      )}

      <div className="glass grid grid-cols-2 gap-3 rounded-2xl p-4">
        <Detail icon={Flag} label="Priority" value={PRIORITY_LABEL[task.priority]} />
        <Detail icon={ClipboardList} label="Status" value={employeeStateLabel(task.state, task.sentBack)} />
        {fromChat && (
          <div className="col-span-2">
            <Detail icon={CalendarClock} label="Due" value={dueLabel(fromChat.dueAt, new Date(), timezone)} />
          </div>
        )}
        <div className="col-span-2">
          <Detail icon={CalendarRange} label={days === 1 ? "Day" : `${days} days`} value={when} />
        </div>
      </div>

      {/* Above the status control and the camera on purpose: what finishing
          means is the thing to read before deciding you have finished. */}
      {(task.deliverable || task.acceptance) && (
        <section className="glass rounded-2xl p-4">
          <h2 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink/40">
            <PackageCheck size={13} strokeWidth={2} />
            What counts as finished
          </h2>
          {task.deliverable && (
            <p dir="auto" className="mt-2 whitespace-pre-wrap text-sm text-ink/75">
              {task.deliverable}
            </p>
          )}
          {/* One line, one thing — each is checked on its own when the photo
              arrives, and a block of prose hides that they are separate. */}
          {task.acceptance && (
            <ul className="mt-2 flex flex-col gap-1.5 border-t border-ink/8 pt-2">
              {linesOf(task.acceptance).map((line, index) => (
                <li key={`${index}-${line}`} dir="auto" className="flex gap-2 text-sm text-ink/65">
                  <span aria-hidden className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-ink/25" />
                  {line}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {call && (
        <section className="glass rounded-2xl p-4">
          <h2 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink/40">
            <PhoneCall size={13} strokeWidth={2} />
            The client
          </h2>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p dir="auto" className="text-base font-semibold text-ink">
                {call.clientName ?? call.clientPhone}
              </p>
              <p dir="ltr" className="text-sm text-ink/60">
                {call.clientPhone}
              </p>
            </div>
            <a
              href={telHref(call.clientPhone)}
              className="inline-flex min-h-11 items-center gap-2 rounded-full bg-emerald-600 px-5 text-sm font-semibold text-white"
            >
              <PhoneCall size={16} strokeWidth={2.25} />
              Call
            </a>
          </div>
          <p dir="rtl" className="mt-3 rounded-lg bg-pink/10 px-3 py-2 text-sm font-semibold text-pink-strong">
            {PHONE_ONLY}
          </p>
          {call.outcome && (
            <p dir="auto" className="mt-3 whitespace-pre-wrap border-t border-ink/8 pt-3 text-sm text-ink/70">
              {call.outcome === "BOOKED" && call.visitAt
                ? `✅ Visit booked: ${visitWhenLabel(call.visitAt, timezone)} — ${call.visitPlace ?? ""}`
                : `❌ No visit booked: ${call.reason ?? ""}`}
            </p>
          )}
        </section>
      )}

      <section>
        <h2 className="text-xs font-semibold uppercase tracking-wider text-ink/40">Update status</h2>
        <div className="mt-2">
          <StatusControl entryId={task.id} state={task.state} kind="assigned" />
        </div>
      </section>

      {/* A site visit is finished in the diary — where the account is written,
          the client is asked and the manager approves — so the camera is not
          offered here: a photo sent against the job would be a second record of
          the same visit, and the server turns it away. */}
      {task.siteVisitId ? (
        <Link
          href="/employee/tasks?view=visits"
          className="glass flex items-center justify-between gap-3 rounded-2xl p-4 transition-colors hover:bg-white/80"
        >
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-ink">Write the visit up</span>
            <span className="mt-0.5 block text-xs text-ink/55">
              Under Site visits — say what came of it, or that it did not happen.
            </span>
          </span>
          <MapPinned size={18} strokeWidth={2} className="shrink-0 text-cyan-strong" />
        </Link>
      ) : call && task.state !== "DONE" && !(task.state === "SUBMITTED" && call.outcome) ? (
        <ClientCallForm taskId={task.id} resent={submissions.length > 0} />
      ) : (
        <CompletionForm entryId={task.id} state={task.state} kind="assigned" />
      )}

      {task.note && (
        <section className="glass rounded-2xl p-4">
          <h2 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink/40">
            <FileText size={13} strokeWidth={2} />
            {task.siteVisitId ? "About the visit" : call ? "About the client" : "Notes from the manager"}
          </h2>
          <p dir="auto" className="mt-2 whitespace-pre-wrap text-sm text-ink/70">
            {task.note}
          </p>
        </section>
      )}

      {/* A job that came from a chat is discussed under its own card there —
          "Open in chat", above — so a second place to ask is not offered. */}
      {!fromChat && <AskAboutTask kind="assigned" id={task.id} asked={asked} />}

      {submissions.length > 0 && (
        <section className="glass rounded-2xl p-4">
          <h2 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink/40">
            <Camera size={13} strokeWidth={2} />
            What you sent
          </h2>
          <ul className="mt-3 flex flex-col gap-3">
            {submissions.map((submission) => (
              <li key={submission.id} className="flex gap-3">
                <a href={submission.imageUrl} target="_blank" rel="noreferrer" className="shrink-0">
                  <AttachmentPreview
                    url={submission.imageUrl}
                    alt="What you sent"
                    className="h-16 w-16 rounded-lg border border-ink/10 object-cover"
                  />
                </a>
                <div className="min-w-0 flex-1">
                  <span
                    className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                      submission.status === "APPROVED"
                        ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-700"
                        : submission.status === "REJECTED"
                          ? "border-pink/20 bg-pink/10 text-pink-strong"
                          : "border-purple/20 bg-purple/10 text-purple-strong"
                    }`}
                  >
                    {submission.status === "PENDING" ? "Waiting for review" : submission.status.toLowerCase()}
                  </span>
                  <p className="mt-1 text-[11px] text-ink/40">
                    {formatDayIn(timezone, submission.createdAt)} · {formatTimeIn(timezone, submission.createdAt)}
                  </p>
                  {submission.reviewNote && (
                    <p dir="auto" className="mt-1 whitespace-pre-line text-sm text-ink/70">
                      {submission.reviewNote}
                    </p>
                  )}
                  <ProofThumbs urls={submission.extraUrls} label="What you sent" className="mt-2" />
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Detail({ icon: Icon, label, value }: { icon: typeof Flag; label: string; value: string }) {
  return (
    <div>
      <p className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-ink/40">
        <Icon size={12} strokeWidth={2} />
        {label}
      </p>
      <p className="mt-1 text-sm font-medium text-ink">{value}</p>
    </div>
  );
}
